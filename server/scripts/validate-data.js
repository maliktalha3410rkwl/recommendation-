import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { parseMinutes } from '../rag/recipes.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const RECIPES_PATH = path.join(ROOT, 'data/pakistani_recipes.json');
const PRICES_PATH = path.join(ROOT, 'data/ingredient_prices.json');

function buildPriceLookup(rawPrices) {
  const names = new Set();
  if (Array.isArray(rawPrices)) {
    for (const entry of rawPrices) {
      if (entry?.canonicalName) names.add(entry.canonicalName.trim().toLowerCase());
      for (const a of entry?.aliases || []) {
        if (a) names.add(String(a).trim().toLowerCase());
      }
    }
  } else if (rawPrices && typeof rawPrices === 'object') {
    for (const [key, val] of Object.entries(rawPrices)) {
      names.add(key.trim().toLowerCase());
      if (val?.canonicalName) names.add(val.canonicalName.trim().toLowerCase());
      for (const a of val?.aliases || []) {
        if (a) names.add(String(a).trim().toLowerCase());
      }
    }
  }
  return names;
}

function hasValidTimeString(value) {
  if (typeof value !== 'string' || !value.trim()) return false;
  if (/^\s*0\s*(minutes?|mins?|min|hours?|hrs?|hr)?\s*$/i.test(value)) return true;
  return parseMinutes(value) > 0;
}

function main() {
  const errors = [];
  const recipes = JSON.parse(fs.readFileSync(RECIPES_PATH, 'utf8'));
  const rawPrices = JSON.parse(fs.readFileSync(PRICES_PATH, 'utf8'));
  const priceLookup = buildPriceLookup(rawPrices);

  if (!Array.isArray(recipes) || recipes.length === 0) {
    throw new Error('data/pakistani_recipes.json must be a non-empty array');
  }

  const seenNames = new Map();
  const missingIngredients = new Set();

  recipes.forEach((r, idx) => {
    const label = `Recipe #${idx + 1} (${r?.recipe_name || 'unnamed'})`;
    if (typeof r?.recipe_name !== 'string' || !r.recipe_name.trim()) {
      errors.push(`${label}: missing recipe_name`);
    } else {
      const key = r.recipe_name.trim().toLowerCase();
      if (seenNames.has(key)) {
        errors.push(`${label}: duplicate recipe_name (also at #${seenNames.get(key)})`);
      } else {
        seenNames.set(key, idx + 1);
      }
    }

    for (const field of ['category', 'cuisine']) {
      if (typeof r?.[field] !== 'string' || !r[field].trim()) {
        errors.push(`${label}: missing ${field}`);
      }
    }

    if (typeof r?.servings !== 'number' || !Number.isFinite(r.servings) || r.servings <= 0) {
      errors.push(`${label}: servings must be a positive number`);
    }

    if (!hasValidTimeString(r?.preparation_time)) {
      errors.push(`${label}: unparseable preparation_time "${r?.preparation_time}"`);
    }
    if (!hasValidTimeString(r?.cooking_time)) {
      errors.push(`${label}: unparseable cooking_time "${r?.cooking_time}"`);
    }

    if (!Array.isArray(r?.ingredients) || r.ingredients.length === 0) {
      errors.push(`${label}: ingredients must be a non-empty array`);
    } else {
      r.ingredients.forEach((ing, ingIdx) => {
        if (typeof ing?.name !== 'string' || !ing.name.trim()) {
          errors.push(`${label}: ingredient #${ingIdx + 1} missing name`);
        } else if (!priceLookup.has(ing.name.trim().toLowerCase())) {
          missingIngredients.add(ing.name.trim());
        }
        if (typeof ing?.quantity !== 'string' || !ing.quantity.trim()) {
          errors.push(`${label}: ingredient #${ingIdx + 1} (${ing?.name}) missing quantity`);
        }
      });
    }

    if (!Array.isArray(r?.instructions) || r.instructions.length === 0) {
      errors.push(`${label}: instructions must be a non-empty array`);
    } else if (r.instructions.some((s) => typeof s !== 'string' || !s.trim())) {
      errors.push(`${label}: instructions contain an empty step`);
    }

    if (!Array.isArray(r?.serving_suggestions)) {
      errors.push(`${label}: serving_suggestions must be an array`);
    }
  });

  if (missingIngredients.size > 0) {
    errors.push(
      `Ingredients missing from data/ingredient_prices.json (${missingIngredients.size}): ${[...missingIngredients].join(', ')}`
    );
  }

  if (errors.length > 0) {
    console.error('Dataset validation FAILED:\n' + errors.map((e) => ` - ${e}`).join('\n'));
    process.exit(1);
  }

  console.log(`Dataset validation PASSED: ${recipes.length} recipes, 0 duplicates, all times parseable, all ingredients mapped in price file.`);
}

main();
