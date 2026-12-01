/**
 * One-time recipe embedding index builder.
 * Usage (from repo root or server/):
 *   node server/scripts/build-index.js
 *
 * Requires GEMINI_API_KEY and GEMINI_EMBED_MODEL=gemini-embedding-001 in server/.env
 */

import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { enrichRecipes } from '../rag/enrich.js';
import { embedTexts, getEmbedModelName, EMBED_MAX_CHARS } from '../rag/embeddings.js';
import { buildEmbeddingText, computeDatasetHash } from '../rag/recipes.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const RECIPES_PATH = path.join(ROOT, 'data/pakistani_recipes.json');
const INDEX_PATH = path.join(ROOT, 'data/recipes.index.json');

dotenv.config({ path: path.join(__dirname, '../.env') });
dotenv.config({ path: path.join(ROOT, '.env') });

const BATCH_SIZE = 5;
const DELAY_BETWEEN_BATCHES_MS = 400;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  const started = Date.now();
  const recipes = JSON.parse(fs.readFileSync(RECIPES_PATH, 'utf8'));
  if (!Array.isArray(recipes) || recipes.length === 0) {
    throw new Error('No recipes found in data/pakistani_recipes.json');
  }

  const modelName = getEmbedModelName();
  if (!process.env.GEMINI_EMBED_MODEL) {
    console.warn(
      `GEMINI_EMBED_MODEL not set; defaulting to ${modelName}. Add it to server/.env.`
    );
  }

  console.log(`Building index for ${recipes.length} recipes with ${modelName}...`);
  console.log(`Embed text capped at ~${EMBED_MAX_CHARS} chars (~2048 tokens).\n`);
  console.log('Derived fields (review these):');
  console.log('-'.repeat(80));

  const enriched = enrichRecipes(recipes);
  const prepared = enriched.map((row, index) => {
    const embeddingText = buildEmbeddingText({
      recipe_name: row.recipe_name,
      category: row.category,
      region: row.region,
      spiceLevel: row.spiceLevel,
      tags: row.tags,
      diet: row.diet,
      ingredients: row.ingredients,
      instructions: row.instructions,
    });
    console.log(
      `${String(index + 1).padStart(3, ' ')}. [${row.diet.padEnd(14)} | ${row.region.padEnd(13)} | ${row.spiceLevel.padEnd(6)}] ${row.recipe_name}`
    );
    return {
      ...row,
      embeddingText,
    };
  });

  console.log('-'.repeat(80));
  console.log(`Embedding documents in batches of ${BATCH_SIZE}...\n`);

  const items = [];
  for (let start = 0; start < prepared.length; start += BATCH_SIZE) {
    const batch = prepared.slice(start, start + BATCH_SIZE);
    const batchNo = Math.floor(start / BATCH_SIZE) + 1;
    const totalBatches = Math.ceil(prepared.length / BATCH_SIZE);
    console.log(`Batch ${batchNo}/${totalBatches}: ${batch.map((b) => b.recipe_name).join(', ')}`);

    const vectors = await embedTexts(
      batch.map((row) => row.embeddingText),
      'RETRIEVAL_DOCUMENT'
    );

    for (let i = 0; i < batch.length; i += 1) {
      const row = batch[i];
      const embedding = vectors[i];
      items.push({
        id: row.id,
        recipe_name: row.recipe_name,
        category: row.category,
        cuisine: row.cuisine,
        servings: row.servings,
        diet: row.diet,
        allergens: row.allergens,
        region: row.region,
        spiceLevel: row.spiceLevel,
        difficulty: row.difficulty,
        mainProtein: row.mainProtein,
        isNoCook: row.isNoCook,
        source: row.source || null,
        tags: row.tags,
        totalMinutes: row.totalMinutes,
        preparation_time: row.preparation_time,
        cooking_time: row.cooking_time,
        ingredientNames: (row.ingredients || []).map((ing) => String(ing?.name || '').toLowerCase()).filter(Boolean),
        embedding,
      });
      console.log(`  ok ${row.recipe_name} (${embedding.length}d, text ${row.embeddingText.length} chars)`);
    }

    if (start + BATCH_SIZE < prepared.length) {
      await sleep(DELAY_BETWEEN_BATCHES_MS);
    }
  }

  const datasetHash = computeDatasetHash(RECIPES_PATH);
  const payload = {
    model: modelName,
    datasetHash,
    builtAt: new Date().toISOString(),
    recipeCount: items.length,
    items,
  };

  fs.writeFileSync(INDEX_PATH, JSON.stringify(payload));
  const elapsedSec = ((Date.now() - started) / 1000).toFixed(1);
  console.log(`\nWrote ${INDEX_PATH}`);
  console.log(`Saved model="${modelName}" for ${items.length} recipes`);
  console.log(`Done in ${elapsedSec}s`);
}

main().catch((err) => {
  console.error('\nIndex build failed:', err.message || err);
  process.exit(1);
});
