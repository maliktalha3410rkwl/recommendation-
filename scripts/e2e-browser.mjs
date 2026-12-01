/**
 * Headless Chrome CDP E2E test for Recipes RAG, expand, like/dislike/save, Saved page,
 * refinement, fallback banner, and server-stopped error + Retry state.
 *
 * Usage:
 *   node scripts/e2e-browser.mjs part1 [viteUrl]
 *   node scripts/e2e-browser.mjs part2 [viteUrl]
 */
import assert from 'assert';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SCREENSHOT_DIR = path.join(ROOT, 'docs/screenshots');
fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

const PART = process.argv[2] || 'part1';
const VITE_URL = process.argv[3] || 'http://localhost:5173';
const CDP_URL = process.env.CDP_URL || 'http://127.0.0.1:9222';

class CdpClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.ws = null;
    this.nextId = 1;
    this.pending = new Map();
  }

  async connect() {
    this.ws = new WebSocket(this.wsUrl);
    await new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
    this.ws.addEventListener('message', (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || 'CDP error'));
        else resolve(msg.result);
      }
    });
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression: `(async () => { ${expression} })()`,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.text || JSON.stringify(res.exceptionDetails));
    }
    return res.result?.value;
  }

  async screenshot(filename, scrollSelector = null) {
    if (scrollSelector) {
      await this.evaluate(`
        const el = document.querySelector(${JSON.stringify(scrollSelector)});
        if (el) el.scrollIntoView({ behavior: 'instant', block: 'center' });
      `);
      await sleep(250);
    }
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    const outPath = path.join(SCREENSHOT_DIR, filename);
    fs.writeFileSync(outPath, Buffer.from(data, 'base64'));
    console.log(`  Saved screenshot: docs/screenshots/${filename}`);
  }

  close() {
    this.ws?.close();
  }
}

async function getPageWsUrl() {
  const targets = await fetch(`${CDP_URL}/json/list`).then((r) => r.json());
  let page = targets.find((t) => t.type === 'page');
  if (!page) {
    page = await fetch(`${CDP_URL}/json/new?${encodeURIComponent(VITE_URL)}`, { method: 'PUT' }).then((r) => r.json());
  }
  return page.webSocketDebuggerUrl;
}

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitFor(cdp, fnBody, timeoutMs = 45000, label = 'condition') {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const ok = await cdp.evaluate(fnBody);
    if (ok) return ok;
    await sleep(400);
  }
  throw new Error(`Timed out waiting for: ${label}`);
}

async function runPart1(cdp) {
  console.log('[E2E Part 1] Opening Vite app:', VITE_URL);
  await cdp.send('Page.navigate', { url: VITE_URL });
  await waitFor(cdp, `return document.querySelectorAll('form textarea').length > 0;`, 15000, 'HomePage form');
  await sleep(400);
  await cdp.screenshot('01_home_initial.png');

  // Enter Roman Urdu freeText and submit
  await cdp.evaluate(`
    const ta = document.querySelector('form textarea');
    const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
    setter.call(ta, 'ghar mein chicken, chawal, dahi hai, 4 log, spicy kuch banao');
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    const btn = [...document.querySelectorAll('button[type="submit"]')].find(b => b.textContent.includes('Generate'));
    btn.click();
  `);

  await waitFor(
    cdp,
    `return document.querySelectorAll('article').length >= 1 && !document.body.innerText.includes('Working…');`,
    45000,
    'RAG recipe cards'
  );
  await sleep(500);

  const ragState = await cdp.evaluate(`
    const cards = [...document.querySelectorAll('article')];
    const hasBasedOn = cards.some(c => c.innerText.includes('Based on:'));
    const hasCost = cards.some(c => c.innerText.includes('Rs') || c.innerText.includes('estimate unavailable'));
    return { count: cards.length, hasBasedOn, hasCost };
  `);
  assert(ragState.count >= 1, 'Expected at least 1 recipe card');
  assert(ragState.hasBasedOn, 'Expected "Based on:" on RAG card');
  assert(ragState.hasCost, 'Expected cost label on RAG card');
  await cdp.screenshot('02_recipes_rag_cards.png', 'article');

  // Expand card 1
  await cdp.evaluate(`
    const readMore = [...document.querySelectorAll('article button')].find(b => b.textContent.includes('Read more'));
    readMore.click();
  `);
  await sleep(300);
  const expanded = await cdp.evaluate(`
    return document.body.innerText.includes('INGREDIENTS') || document.body.innerText.includes('Ingredients');
  `);
  assert(expanded, 'Expected expanded Ingredients section');
  await cdp.screenshot('03_card_expanded.png', 'article');

  // Like card 1, Dislike card 2 (if exists), Save card 1
  await cdp.evaluate(`
    const cards = [...document.querySelectorAll('article')];
    const likeBtn = [...cards[0].querySelectorAll('button')].find(b => b.textContent.trim() === 'Like');
    likeBtn?.click();
    if (cards[1]) {
      const dislikeBtn = [...cards[1].querySelectorAll('button')].find(b => b.textContent.trim() === 'Dislike');
      dislikeBtn?.click();
    }
    const saveBtn = [...cards[0].querySelectorAll('button')].find(b => b.textContent.trim() === 'Save');
    saveBtn?.click();
  `);
  await sleep(300);
  const reacted = await cdp.evaluate(`
    const text = document.querySelector('article').innerText;
    return text.includes('Liked') && text.includes('Saved');
  `);
  assert(reacted, 'Expected Liked and Saved states on card 1');

  // RefinementBox
  await cdp.evaluate(`
    const inputs = [...document.querySelectorAll('input[type="text"], textarea')];
    const refInput = inputs.find(el => (el.placeholder || '').toLowerCase().includes('refine') || (el.placeholder || '').toLowerCase().includes('spicy') || el !== document.querySelector('form textarea'));
    if (!refInput) return false;
    const proto = refInput.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(refInput, 'make it less spicy and quicker');
    refInput.dispatchEvent(new Event('input', { bubbles: true }));
    const refBtn = [...document.querySelectorAll('button')].find(b => b.textContent.toLowerCase().includes('refine'));
    refBtn?.click();
    return true;
  `);
  await waitFor(
    cdp,
    `return !document.body.innerText.includes('Refining recommendations') && document.querySelectorAll('article').length >= 1;`,
    45000,
    'Refinement completion'
  );
  await sleep(400);
  await cdp.screenshot('04_after_refinement.png', 'article');

  // Navigate to Saved Page
  await cdp.evaluate(`
    const savedLink = [...document.querySelectorAll('a')].find(a => a.getAttribute('href') === '/saved' || a.textContent.includes('Saved'));
    savedLink.click();
  `);
  await waitFor(
    cdp,
    `return window.location.pathname === '/saved' && document.querySelectorAll('article').length >= 1;`,
    10000,
    'Saved page with saved card'
  );
  await sleep(400);
  await cdp.screenshot('05_saved_page.png', 'article');

  // Back to Home and trigger Cuisine = Chinese & Asian fallback banner
  await cdp.evaluate(`
    const homeLink = [...document.querySelectorAll('a')].find(a => a.getAttribute('href') === '/');
    homeLink.click();
  `);
  await waitFor(cdp, `return document.querySelectorAll('form select').length >= 2;`, 10000, 'Back to Home');
  await cdp.evaluate(`
    const selects = [...document.querySelectorAll('form select')];
    const cuisineSel = selects.find(s => [...s.options].some(o => o.value === 'Chinese & Asian'));
    Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set.call(cuisineSel, 'Chinese & Asian');
    cuisineSel.dispatchEvent(new Event('change', { bubbles: true }));
    const btn = [...document.querySelectorAll('button[type="submit"]')].find(b => b.textContent.includes('Generate'));
    btn.click();
  `);
  await waitFor(
    cdp,
    `return Boolean(document.querySelector('[data-testid="fallback-banner"]'));`,
    45000,
    'Fallback banner for Chinese & Asian'
  );
  await sleep(400);
  const bannerText = await cdp.evaluate(`return document.querySelector('[data-testid="fallback-banner"]').innerText;`);
  assert(bannerText.toLowerCase().includes('cuisine'), `Unexpected fallback banner: ${bannerText}`);
  await cdp.screenshot('06_fallback_banner.png', '[data-testid="fallback-banner"]');
  console.log('✓ E2E Part 1 passed (RAG cards, Based on, expand, like/dislike/save, refinement, Saved page, fallback banner).');
}

async function runPart2(cdp) {
  console.log('[E2E Part 2] Testing error state + Retry with backend stopped...');
  await cdp.evaluate(`
    const btn = [...document.querySelectorAll('button[type="submit"]')].find(b => b.textContent.includes('Generate'));
    btn.click();
  `);
  await waitFor(
    cdp,
    `return document.body.innerText.includes('Retry') && (document.body.innerText.includes('Couldn’t generate') || document.body.innerText.includes('generate recommendations'));`,
    25000,
    'Error banner with Retry button'
  );
  await sleep(400);
  await cdp.evaluate(`
    const retryBtn = [...document.querySelectorAll('button')].find(b => b.textContent.includes('Retry'));
    retryBtn?.scrollIntoView({ behavior: 'instant', block: 'center' });
  `);
  await sleep(250);
  await cdp.screenshot('07_error_retry.png');
  console.log('✓ E2E Part 2 passed (error banner + Retry button verified with backend stopped).');
}

async function main() {
  const wsUrl = await getPageWsUrl();
  const cdp = new CdpClient(wsUrl);
  await cdp.connect();
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');

  try {
    if (PART === 'part1') await runPart1(cdp);
    else if (PART === 'part2') await runPart2(cdp);
    else throw new Error(`Unknown part: ${PART}`);
  } finally {
    cdp.close();
  }
}

main().catch((err) => {
  console.error('E2E failed:', err);
  process.exit(1);
});
