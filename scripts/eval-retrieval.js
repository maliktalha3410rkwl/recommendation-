/**
 * Retrieval evaluation script: computes Hit@5 and MRR over data/eval/queries.json.
 * Usage: node scripts/eval-retrieval.js
 */
import '../server/rag/env.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { retrieveRecipes, resetRecipeCaches } from '../server/rag/recipes.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const QUERIES_PATH = path.join(ROOT, 'data/eval/queries.json');

async function main() {
  resetRecipeCaches();
  const queries = JSON.parse(fs.readFileSync(QUERIES_PATH, 'utf8'));

  let hitsAt5 = 0;
  let rrSum = 0;
  const rows = [];

  for (const q of queries) {
    const res = await retrieveRecipes({
      preferences: q.preferences,
      freeText: q.query,
      feedback: { liked: [], disliked: [] },
    });

    const top5 = (res.hits || []).slice(0, 5).map((h) => h.recipe_name);
    const expectedSet = new Set(q.expected.map((e) => e.toLowerCase()));

    let firstRank = 0;
    for (let i = 0; i < top5.length; i += 1) {
      if (expectedSet.has(top5[i].toLowerCase())) {
        firstRank = i + 1;
        break;
      }
    }

    const hit = firstRank > 0;
    const rr = hit ? 1 / firstRank : 0;
    if (hit) hitsAt5 += 1;
    rrSum += rr;

    rows.push({
      id: q.id,
      query: q.query,
      tier: res.tier,
      hit,
      rank: firstRank || '-',
      top5,
      expected: q.expected,
    });

    console.log(
      `${q.id} | hit=${hit ? 'YES' : 'NO '} | rank=${String(firstRank || '-').padEnd(2)} | tier=${res.tier} | top1=${top5[0] || '(none)'}`
    );
  }

  const hitRate = hitsAt5 / queries.length;
  const mrr = rrSum / queries.length;
  console.log(`\nHit@5: ${hitsAt5}/${queries.length} = ${hitRate.toFixed(3)}`);
  console.log(`MRR@5: ${mrr.toFixed(3)}`);

  const outPath = path.join(ROOT, 'data/eval/last_eval.json');
  fs.writeFileSync(
    outPath,
    JSON.stringify({ total: queries.length, hitsAt5, hitAt5: hitRate, mrr, rows }, null, 2) + '\n',
    'utf8'
  );
  console.log(`Saved detailed eval results -> ${outPath}`);
}

main().catch((err) => {
  console.error('eval-retrieval failed:', err);
  process.exit(1);
});
