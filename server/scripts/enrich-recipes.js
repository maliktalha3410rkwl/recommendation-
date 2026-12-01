import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { enrichRecipes, formatDerivedReviewMarkdown } from '../rag/enrich.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const RECIPES_PATH = path.join(ROOT, 'data/pakistani_recipes.json');
const ENRICHED_PATH = path.join(ROOT, 'data/recipes.enriched.json');
const REVIEW_MD_PATH = path.join(ROOT, 'docs/derived_labels_review.md');

function main() {
  const recipes = JSON.parse(fs.readFileSync(RECIPES_PATH, 'utf8'));
  const enriched = enrichRecipes(recipes);

  fs.writeFileSync(ENRICHED_PATH, JSON.stringify(enriched, null, 2) + '\n', 'utf8');

  const md = formatDerivedReviewMarkdown(enriched);
  fs.mkdirSync(path.dirname(REVIEW_MD_PATH), { recursive: true });
  fs.writeFileSync(REVIEW_MD_PATH, md, 'utf8');

  console.log(`Enriched ${enriched.length} recipes -> ${ENRICHED_PATH}`);
  console.log(`Saved review markdown -> ${REVIEW_MD_PATH}\n`);
  console.log(
    `${'#'.padStart(3)} | ${'Recipe'.padEnd(36)} | ${'Diet'.padEnd(14)} | ${'Region'.padEnd(13)} | ${'Spice'.padEnd(6)} | ${'Diff'.padEnd(6)} | ${'Protein'.padEnd(17)} | ${'Min'.padStart(3)} | Allergens`
  );
  console.log('-'.repeat(135));
  enriched.forEach((r, i) => {
    const allergens = r.allergens.length ? r.allergens.join(',') : 'none';
    console.log(
      `${String(i + 1).padStart(3)} | ${r.recipe_name.slice(0, 36).padEnd(36)} | ${r.diet.padEnd(14)} | ${r.region.padEnd(13)} | ${r.spiceLevel.padEnd(6)} | ${r.difficulty.padEnd(6)} | ${r.mainProtein.slice(0, 17).padEnd(17)} | ${String(r.totalMinutes).padStart(3)} | ${allergens}`
    );
  });
}

main();
