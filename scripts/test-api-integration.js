/**
 * Live API integration tests against the running Express server.
 * Usage: node scripts/test-api-integration.js [baseUrl]
 */
import assert from 'assert';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { deriveAllergens, deriveDiet } from '../server/rag/diet.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const BASE_URL = process.argv[2] || 'http://localhost:3001';

const recordedResponses = [];

async function postJson(endpoint, body, baseUrl = BASE_URL) {
  const res = await fetch(`${baseUrl}${endpoint}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
  const text = await res.text();
  recordedResponses.push({ endpoint, status: res.status, text });
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  return { status: res.status, headers: res.headers, json, text };
}

async function main() {
  console.log(`Running live API integration tests against ${BASE_URL}...\n`);

  // 0. Health check
  const health = await fetch(`${BASE_URL}/api/health`).then((r) => r.json());
  assert.strictEqual(health.ok, true, 'Health check failed');
  console.log('✓ /api/health OK');

  // 1. Vegetarian + 20-30 min
  const vegRes = await postJson('/api/recommend', {
    category: 'recipes',
    preferences: {
      diet: 'Vegetarian',
      cuisine: 'Pakistani & South Asian',
      cookingTime: '20 - 30 minutes',
      allergies: 'None',
      budget: 'Moderate (Rs)',
    },
    freeText: 'aloo sabzi',
  });
  assert.strictEqual(vegRes.status, 200, `Veg status ${vegRes.status}: ${vegRes.text}`);
  assert.strictEqual(vegRes.json.retrievalFallback, false, 'Veg should use RAG');
  assert(vegRes.json.recommendations.length >= 1, 'Veg expected recommendations');
  for (const r of vegRes.json.recommendations) {
    const d = deriveDiet(r.ingredients);
    assert(d === 'Vegetarian' || d === 'Vegan', `Veg returned non-veg dish ${r.title} (${d})`);
    assert(r.basedOn, `Veg card ${r.title} missing basedOn`);
  }
  console.log(`✓ Vegetarian + 20-30 min OK (${vegRes.json.recommendations.map((r) => r.title).join(', ')})`);

  // 2. Halal + time + free text (Roman Urdu)
  const halalRes = await postJson('/api/recommend', {
    category: 'recipes',
    preferences: {
      diet: 'Halal',
      cuisine: 'Pakistani & South Asian',
      cookingTime: '40 - 50 minutes',
      allergies: 'None',
      budget: 'Moderate (Rs)',
    },
    freeText: 'ghar mein chicken, chawal, dahi hai, 4 log, spicy kuch banao',
  });
  assert.strictEqual(halalRes.status, 200, `Halal status ${halalRes.status}: ${halalRes.text}`);
  assert.strictEqual(halalRes.json.retrievalFallback, false, 'Halal should use RAG');
  assert(halalRes.json.recommendations.some((r) => r.basedOn), 'Halal expected basedOn');
  console.log(`✓ Halal + Roman Urdu freeText OK (${halalRes.json.recommendations.map((r) => r.title).join(', ')})`);

  // 3. Nut-Free (assert no nut recipe returned)
  const nutFreeRes = await postJson('/api/recommend', {
    category: 'recipes',
    preferences: {
      diet: 'Vegetarian',
      cuisine: 'Pakistani & South Asian',
      cookingTime: '1 hour+ (Slow Cook / Weekend)',
      allergies: 'Nut-Free',
      budget: 'Moderate (Rs)',
    },
    freeText: 'kheer or sweet dessert',
  });
  assert.strictEqual(nutFreeRes.status, 200, `Nut-Free status ${nutFreeRes.status}: ${nutFreeRes.text}`);
  for (const r of nutFreeRes.json.recommendations) {
    const allergens = deriveAllergens(r.ingredients);
    assert(!allergens.includes('nuts'), `Nut-Free violated in ${r.title}: ${JSON.stringify(r.ingredients)}`);
  }
  console.log(`✓ Nut-Free OK (0 nut ingredients in ${nutFreeRes.json.recommendations.map((r) => r.title).join(', ')})`);

  // 4. Impossible filter (Vegan + Under 15 min + free text "beef") => fallback banner
  const impossibleRes = await postJson('/api/recommend', {
    category: 'recipes',
    preferences: {
      diet: 'Vegan',
      cuisine: 'Pakistani & South Asian',
      cookingTime: 'Under 15 minutes (Quick)',
      allergies: 'None',
      budget: 'Moderate (Rs)',
    },
    freeText: 'beef',
  });
  assert.strictEqual(impossibleRes.status, 200, `Impossible status ${impossibleRes.status}`);
  assert.strictEqual(impossibleRes.json.retrievalFallback, true, 'Impossible filter must trigger fallback banner');
  assert.strictEqual(impossibleRes.json.retrievalFallbackReason, 'hard_filter_empty', 'Expected hard_filter_empty reason');
  for (const r of impossibleRes.json.recommendations) {
    assert.strictEqual(deriveDiet(r.ingredients), 'Vegan', `Vegan filter violated in impossible test: ${r.title}`);
  }
  console.log(`✓ Vegan + Under 15 + "beef" => fallback banner (${impossibleRes.json.retrievalFallbackReason}) OK`);

  // 5. cuisine=Chinese => cuisine_out_of_dataset
  const chineseRes = await postJson('/api/recommend', {
    category: 'recipes',
    preferences: {
      diet: 'Halal',
      cuisine: 'Chinese & Asian',
      cookingTime: '20 - 30 minutes',
      allergies: 'None',
      budget: 'Moderate (Rs)',
    },
    freeText: 'chicken fried rice',
  });
  assert.strictEqual(chineseRes.status, 200, `Chinese status ${chineseRes.status}`);
  assert.strictEqual(chineseRes.json.retrievalFallback, true, 'Chinese must fall back');
  assert.strictEqual(chineseRes.json.retrievalFallbackReason, 'cuisine_out_of_dataset', 'Expected cuisine_out_of_dataset');
  console.log('✓ cuisine=Chinese & Asian => cuisine_out_of_dataset OK');

  // 6. Fashion still works
  const fashionRes = await postJson('/api/recommend', {
    category: 'fashion',
    preferences: {
      audience: 'Women',
      style: 'Modern Eastern & Smart Casual',
      occasion: 'Eid & Festive Gathering',
      budget: 'Mid-range (Rs)',
      season: 'Summer',
      colors: 'Soft Pastels',
    },
    freeText: 'light breathable lawn',
  });
  assert.strictEqual(fashionRes.status, 200, `Fashion status ${fashionRes.status}: ${fashionRes.text}`);
  assert.strictEqual(fashionRes.json.recommendations.length, 3, 'Fashion must return 3 cards');
  console.log(`✓ Fashion OK (${fashionRes.json.recommendations.map((r) => r.title).join(', ')})`);

  // 7. Travel still works
  const travelRes = await postJson('/api/recommend', {
    category: 'travel',
    preferences: {
      tripScope: 'Domestic',
      destinationType: 'Northern Areas & Mountains',
      budget: 'Mid-range (Rs)',
      days: '5 - 7 Days (1 Week)',
      travelStyle: 'Family Friendly (All Ages)',
    },
    freeText: 'Hunza family trip',
  });
  assert.strictEqual(travelRes.status, 200, `Travel status ${travelRes.status}: ${travelRes.text}`);
  assert.strictEqual(travelRes.json.recommendations.length, 3, 'Travel must return 3 cards');
  console.log(`✓ Travel OK (${travelRes.json.recommendations.map((r) => r.title).join(', ')})`);

  // 8. Invalid body => 400
  const badCat = await postJson('/api/recommend', { category: 'invalid_cat' });
  assert.strictEqual(badCat.status, 400, `Expected 400 for bad category, got ${badCat.status}`);
  const badPrefs = await postJson('/api/recommend', { category: 'recipes', preferences: ['not-an-object'] });
  assert.strictEqual(badPrefs.status, 400, `Expected 400 for array preferences, got ${badPrefs.status}`);
  console.log('✓ Invalid body => 400 OK');

  // 9. Optional killed-embedding server check if KILLED_EMBED_URL is set
  const killedUrl = process.env.KILLED_EMBED_URL;
  if (killedUrl) {
    const killedRes = await postJson(
      '/api/recommend',
      {
        category: 'recipes',
        preferences: { diet: 'Halal', cuisine: 'Pakistani & South Asian', cookingTime: '40 - 50 minutes', allergies: 'None' },
        freeText: 'chicken karahi',
      },
      killedUrl
    );
    assert.strictEqual(killedRes.status, 200, `Killed embed expected 200 fallback, got ${killedRes.status}`);
    assert.strictEqual(killedRes.json.retrievalFallback, true, 'Killed embed must set retrievalFallback=true');
    assert(
      killedRes.json.retrievalFallbackReason === 'index_model_mismatch' || killedRes.json.retrievalFallbackReason === 'embed_failed',
      `Unexpected fallback reason: ${killedRes.json.retrievalFallbackReason}`
    );
    console.log(`✓ Killed embedding server => 200 fallback (${killedRes.json.retrievalFallbackReason}) OK`);
  }

  // Verify no API key / AIza leak in any recorded network response
  for (const r of recordedResponses) {
    assert(!r.text.includes('AIza'), `API key leak detected in response for ${r.endpoint}!`);
  }

  const outPath = path.join(ROOT, 'data/eval/last_api_integration.json');
  fs.writeFileSync(
    outPath,
    JSON.stringify(
      {
        timestamp: new Date().toISOString(),
        baseUrl: BASE_URL,
        testsPassed: killedUrl ? 9 : 8,
        noKeyLeakVerified: true,
        samples: recordedResponses.map((r) => ({ endpoint: r.endpoint, status: r.status, length: r.text.length })),
      },
      null,
      2
    ) + '\n',
    'utf8'
  );
  console.log(`\nALL LIVE API INTEGRATION TESTS PASSED (saved summary -> ${outPath})`);
}

main().catch((err) => {
  console.error('\n✗ API INTEGRATION TEST FAILED:', err.message);
  process.exit(1);
});
