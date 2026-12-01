import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { embedText, getEmbedModelName, truncateForEmbedding } from './embeddings.js';
import {
  deriveAllergens,
  deriveDiet,
  recipeMatchesAllergies,
  recipeMatchesDietPreference,
} from './diet.js';
import { expandRomanUrduQuery } from './synonyms.js';
import { computeRecipeCost, scoreBudgetPreference } from './cost.js';
import { cosineSimilarity } from './vector.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const INDEX_PATH = path.resolve(__dirname, '../../data/recipes.index.json');
const RECIPES_PATH = path.resolve(__dirname, '../../data/pakistani_recipes.json');

const QUERY_EMBED_TTL_MS = 10 * 60 * 1000;
const REGIONAL_CUISINES = new Set(['punjabi', 'sindhi', 'pashtun', 'balochi', 'kashmiri']);

let indexCache = null;
let recipesById = null;
const queryEmbeddingCache = new Map();

export function getRetrievalConfig() {
  const topK = Number(process.env.RAG_TOP_K);
  const minScore = Number(process.env.RAG_MIN_SCORE);
  const hybridEnv = String(process.env.RAG_HYBRID ?? 'true').toLowerCase();
  return {
    topK: Number.isFinite(topK) && topK > 0 ? Math.round(topK) : 10,
    minK: 5,
    minScore: Number.isFinite(minScore) && minScore >= 0 ? minScore : 0.71,
    hybrid: hybridEnv !== 'false' && hybridEnv !== '0',
  };
}

export function computeDatasetHash(recipesPath = RECIPES_PATH) {
  const raw = fs.readFileSync(recipesPath);
  return crypto.createHash('sha256').update(raw).digest('hex');
}

export function parseMinutes(value) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.max(0, Math.round(value));
  }
  const text = String(value || '').trim().toLowerCase();
  if (!text) return 0;

  let total = 0;
  let matchedUnit = false;

  const hourRegex = /(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|hr|h)\b/g;
  for (const m of text.matchAll(hourRegex)) {
    total += Number(m[1]) * 60;
    matchedUnit = true;
  }

  const minRegex = /(\d+(?:\.\d+)?)\s*(?:minutes?|mins?|min|m)\b/g;
  for (const m of text.matchAll(minRegex)) {
    total += Number(m[1]);
    matchedUnit = true;
  }

  if (matchedUnit) return Math.round(total);

  const fallback = text.match(/(\d+(?:\.\d+)?)/);
  return fallback ? Math.round(Number(fallback[1])) : 0;
}

export function totalRecipeMinutes(recipe) {
  return parseMinutes(recipe.preparation_time) + parseMinutes(recipe.cooking_time);
}

export function slugId(recipeName, index) {
  const base = String(recipeName || 'recipe')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
  return `${base || 'recipe'}-${String(index + 1).padStart(3, '0')}`;
}

export function buildEmbeddingText({
  recipe_name,
  category,
  region,
  spiceLevel,
  tags,
  diet,
  ingredients,
  instructions,
}) {
  const names = (ingredients || [])
    .map((i) => (typeof i === 'string' ? i : i?.name || i?.item || ''))
    .filter(Boolean);
  const mainIngredients = names.slice(0, 16).join(', ');
  const tagStr = Array.isArray(tags) ? tags.slice(0, 8).join(', ') : '';
  const summarySteps = (Array.isArray(instructions) ? instructions : [])
    .slice(0, 2)
    .map((s) => String(s || '').trim())
    .filter(Boolean)
    .join(' ');

  const text = [
    `Recipe: ${recipe_name}`,
    category ? `Category: ${category}` : '',
    region ? `Region: ${region}` : '',
    spiceLevel ? `Spice level: ${spiceLevel}` : '',
    `Diet: ${diet}`,
    tagStr ? `Tags: ${tagStr}` : '',
    `Main ingredients: ${mainIngredients}`,
    summarySteps ? `Method: ${summarySteps}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  return truncateForEmbedding(text);
}

export function deriveTags(recipe) {
  const tags = [];
  if (recipe.category) tags.push(recipe.category);
  if (recipe.cuisine) tags.push(recipe.cuisine);
  for (const s of recipe.serving_suggestions || []) {
    if (typeof s === 'string' && s.trim()) tags.push(s.trim());
  }
  return [...new Set(tags)].slice(0, 8);
}

function loadRecipesById() {
  if (recipesById) return recipesById;
  const arr = JSON.parse(fs.readFileSync(RECIPES_PATH, 'utf8'));
  const map = new Map();
  arr.forEach((recipe, index) => {
    const id = slugId(recipe.recipe_name, index);
    map.set(id, { ...recipe, id });
  });
  recipesById = map;
  return map;
}

export function validateLoadedIndex(
  loaded,
  { expectedModel = getEmbedModelName(), currentHash = computeDatasetHash() } = {}
) {
  const indexModel = loaded?.model;
  if (!indexModel || indexModel !== expectedModel) {
    const err = new Error(
      `Recipe index was built with model "${indexModel || 'unknown'}" but GEMINI_EMBED_MODEL is "${expectedModel}". Rebuild with: npm run build:index`
    );
    err.status = 503;
    err.code = 'index_model_mismatch';
    throw err;
  }

  if (!loaded?.datasetHash || loaded.datasetHash !== currentHash) {
    const err = new Error(
      'Recipe index is stale (dataset changed since index was built). Rebuild with: npm run build:index'
    );
    err.status = 503;
    err.code = 'index_stale';
    throw err;
  }

  return loaded;
}

export function loadRecipeIndex() {
  if (indexCache) return indexCache;
  if (!fs.existsSync(INDEX_PATH)) {
    const err = new Error(
      'Recipe index missing. Run: node server/scripts/build-index.js'
    );
    err.status = 503;
    err.code = 'index_missing';
    throw err;
  }
  const loaded = JSON.parse(fs.readFileSync(INDEX_PATH, 'utf8'));
  validateLoadedIndex(loaded);
  indexCache = loaded;
  return indexCache;
}

export function clearQueryEmbeddingCache() {
  queryEmbeddingCache.clear();
}

export function resetRecipeCaches() {
  indexCache = null;
  recipesById = null;
  queryEmbeddingCache.clear();
}

export function getFullRecipe(id) {
  return loadRecipesById().get(id) || null;
}

export function maxMinutesFromPreference(cookingTime) {
  const text = String(cookingTime || '').toLowerCase();
  if (!text) return Infinity;
  if (text.includes('under 15') || text.includes('quick')) return 15;
  if (text.includes('20') || text.includes('30')) return 30;
  if (text.includes('40') || text.includes('50')) return 50;
  if (text.includes('1 hour') || text.includes('slow')) return Infinity;
  const n = parseMinutes(text);
  return n > 0 ? n : Infinity;
}

export function isCuisineOutOfDataset(cuisine) {
  const c = String(cuisine || '').trim().toLowerCase();
  if (!c || c === 'any' || c.includes('pakistani') || c.includes('south asian')) {
    return false;
  }
  if (REGIONAL_CUISINES.has(c)) {
    return false;
  }
  return true;
}

export function getRegionalPreference(cuisine) {
  const c = String(cuisine || '').trim().toLowerCase();
  return REGIONAL_CUISINES.has(c) ? c : null;
}

export function softDietFocus(dietPref) {
  const d = String(dietPref || '').toLowerCase();
  if (d.includes('keto')) return 'keto';
  if (d.includes('paleo')) return 'paleo';
  if (d.includes('high-protein') || d.includes('high protein')) return 'high-protein';
  return null;
}

export function buildQueryText({
  preferences = {},
  freeText = '',
  feedback = {},
  includeSoftPrefs = true,
}) {
  const { expandedText } = expandRomanUrduQuery(freeText);
  const lines = [];

  // Put free text first so semantic embedding anchors on pantry/dish intent.
  if (expandedText) {
    lines.push(`Request: ${expandedText}`);
  }

  lines.push(`Diet: ${preferences.diet || 'Any'}`);
  if (preferences.allergies && preferences.allergies !== 'None') {
    lines.push(`Allergies: ${preferences.allergies}`);
  }

  if (includeSoftPrefs) {
    const softFocus = softDietFocus(preferences.diet);
    if (softFocus === 'keto') {
      lines.push('Focus: low-carb protein dishes with meat, fish, eggs, or paneer');
    } else if (softFocus === 'paleo') {
      lines.push('Focus: whole meat, fish, eggs, and vegetable dishes');
    } else if (softFocus === 'high-protein') {
      lines.push('Focus: high-protein dishes with chicken, meat, fish, eggs, paneer, or lentils');
    }

    if (preferences.cuisine) lines.push(`Cuisine: ${preferences.cuisine}`);
    if (preferences.cookingTime) lines.push(`Cooking time: ${preferences.cookingTime}`);
    if (preferences.budget) lines.push(`Budget: ${preferences.budget}`);

    const likedTags = (feedback.liked || [])
      .flatMap((item) => (Array.isArray(item?.tags) ? item.tags : []))
      .filter(Boolean)
      .slice(0, 12);
    if (likedTags.length > 0) {
      lines.push(`Liked tags: ${likedTags.join(', ')}`);
    }
  }

  return lines.join('\n');
}

function ingredientOverlapBonus(item, englishTerms) {
  if (!englishTerms.length) return 0;
  const full = getFullRecipe(item.id);
  const ingList = Array.isArray(item.ingredientNames)
    ? item.ingredientNames
    : (full?.ingredients || []).map((i) => String(i?.name || i?.item || '').toLowerCase());

  const haystack = `${String(item.recipe_name || '').toLowerCase()} ${ingList.join(' ')}`;
  let matches = 0;
  for (const term of englishTerms) {
    if (term.length >= 3 && haystack.includes(term)) {
      matches += 1;
    }
  }
  return Math.min(0.15, matches * 0.04);
}

function softBoostForItem(item, { regionalPref, softFocus, dislikedTitles, budgetPref, prices }) {
  let boost = 0;
  if (regionalPref && String(item.region || '').toLowerCase() === regionalPref) {
    boost += 0.06;
  }

  const protein = String(item.mainProtein || '').toLowerCase();
  if (softFocus === 'high-protein') {
    if (
      protein.includes('chicken') ||
      protein.includes('beef') ||
      protein.includes('mutton') ||
      protein.includes('fish') ||
      protein.includes('egg') ||
      protein.includes('paneer') ||
      protein.includes('lentils')
    ) {
      boost += 0.05;
    }
  } else if (softFocus === 'keto' || softFocus === 'paleo') {
    if (
      protein.includes('chicken') ||
      protein.includes('beef') ||
      protein.includes('mutton') ||
      protein.includes('fish') ||
      protein.includes('egg') ||
      (softFocus === 'keto' && protein.includes('paneer'))
    ) {
      boost += 0.05;
    }
  }

  if (budgetPref) {
    const ingList = Array.isArray(item.ingredients) ? item.ingredients : getFullRecipe(item.id)?.ingredients;
    if (Array.isArray(ingList) && ingList.length > 0) {
      const cost = computeRecipeCost(ingList, {
        servings: item.servings || 4,
        ...(prices ? { prices } : {}),
      });
      if (cost.pricedCount > 0 && cost.perServingRs != null) {
        boost += scoreBudgetPreference(cost.perServingRs, budgetPref);
      }
    }
  }

  const titleLower = String(item.recipe_name || '').toLowerCase();
  if (dislikedTitles.has(titleLower)) {
    boost -= 0.12;
  }
  return boost;
}

function rankItems(
  pool,
  queryEmbedding,
  { englishTerms, hybrid, regionalPref, softFocus, dislikedTitles, budgetPref, prices, applySoftBoosts, topK }
) {
  const scored = pool.map((item) => {
    const cosine = cosineSimilarity(queryEmbedding, item.embedding);
    const overlap = hybrid ? ingredientOverlapBonus(item, englishTerms) : 0;
    const soft = hybrid && applySoftBoosts
      ? softBoostForItem(item, { regionalPref, softFocus, dislikedTitles, budgetPref, prices })
      : 0;
    return {
      item,
      cosine,
      overlap,
      score: cosine + overlap + soft,
    };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, topK);
}

async function getCachedQueryEmbedding(queryText, embedFn, { useCache = true } = {}) {
  const truncated = truncateForEmbedding(queryText);
  const cacheKey = `${getEmbedModelName()}::${truncated}`;
  const now = Date.now();

  if (useCache) {
    const hit = queryEmbeddingCache.get(cacheKey);
    if (hit && hit.expiresAt > now) {
      return { vector: hit.vector, cacheHit: true };
    }
  }

  const vector = await embedFn(truncated, 'RETRIEVAL_QUERY');
  if (!Array.isArray(vector) || vector.length === 0) {
    const err = new Error('Embedding API returned an empty vector.');
    err.status = 502;
    err.code = 'embed_failed';
    err.retryable = true;
    throw err;
  }

  if (useCache) {
    queryEmbeddingCache.set(cacheKey, {
      vector,
      expiresAt: now + QUERY_EMBED_TTL_MS,
    });
  }
  return { vector, cacheHit: false };
}

function hydrateHits(relevant) {
  return relevant.map(({ item, score, cosine }) => {
    const full = getFullRecipe(item.id);
    return {
      id: item.id,
      score,
      cosine,
      recipe_name: item.recipe_name,
      diet: item.diet,
      allergens: item.allergens || [],
      region: item.region || 'Pan-Pakistani',
      spiceLevel: item.spiceLevel || 'Medium',
      difficulty: item.difficulty || 'Medium',
      mainProtein: item.mainProtein || '',
      isNoCook: Boolean(item.isNoCook),
      source: item.source || full?.source || null,
      tags: item.tags,
      totalMinutes: item.totalMinutes,
      category: item.category,
      servings: full?.servings ?? item.servings,
      ingredients: full?.ingredients || [],
      instructions: full?.instructions || [],
      serving_suggestions: full?.serving_suggestions || [],
      preparation_time: full?.preparation_time,
      cooking_time: full?.cooking_time,
    };
  });
}

/**
 * Fallback ladder retrieval:
 *   0) Cuisine out of dataset -> instant plain LLM fallback
 *   a) Strict diet/allergy + time limit + soft prefs
 *   b) Relax time limit (never relax diet/allergy)
 *   c) Relax soft prefs & minimal query
 *   d) Plain LLM fallback
 */
export async function retrieveRecipes({ preferences = {}, freeText = '', feedback = {} }, deps = {}) {
  if (isCuisineOutOfDataset(preferences?.cuisine)) {
    return {
      hits: [],
      retrievalFallback: true,
      reason: 'cuisine_out_of_dataset',
      tier: 'cuisine_skip',
    };
  }

  const loadIndex = deps.loadRecipeIndex || loadRecipeIndex;
  const embed = deps.embedText || embedText;
  const useCache = deps.useCache !== undefined ? Boolean(deps.useCache) : !deps.embedText;
  const cfg = { ...getRetrievalConfig(), ...(deps.config || {}) };

  const index = loadIndex();
  const items = Array.isArray(index.items) ? index.items : [];
  if (items.length === 0) {
    return { hits: [], retrievalFallback: true, reason: 'no_hits', tier: 'empty_index' };
  }

  const dietPref = preferences?.diet;
  const allergyPref = preferences?.allergies;
  const maxMinutes = maxMinutesFromPreference(preferences?.cookingTime);

  // If freeText explicitly requests an ingredient banned by strict diet/allergies (and not negated),
  // no corpus recipe can satisfy both -> trigger hard_filter_empty fallback banner cleanly.
  const { expandedText, englishTerms } = expandRomanUrduQuery(freeText);
  if (expandedText && !/\b(no|without|avoid|free|substitute|instead)\b/i.test(expandedText)) {
    const requestedTokens = expandedText.split(/\s+/).map((w) => ({ name: w }));
    const reqDiet = deriveDiet(requestedTokens);
    const reqAllergens = deriveAllergens(requestedTokens);
    if (
      (reqDiet !== 'Vegan' && !recipeMatchesDietPreference(reqDiet, dietPref)) ||
      !recipeMatchesAllergies(reqAllergens, allergyPref)
    ) {
      return {
        hits: [],
        retrievalFallback: true,
        reason: 'hard_filter_empty',
        tier: 'conflicting_freetext',
      };
    }
  }

  // Strict non-relaxable diet & allergy filters.
  const strictPool = items.filter((item) => {
    if (!recipeMatchesDietPreference(item.diet, dietPref)) return false;
    if (!recipeMatchesAllergies(item.allergens, allergyPref)) return false;
    return true;
  });

  if (strictPool.length === 0) {
    return {
      hits: [],
      retrievalFallback: true,
      reason: 'hard_filter_empty',
      tier: 'strict_empty',
    };
  }

  const regionalPref = getRegionalPreference(preferences?.cuisine);
  const softFocus = softDietFocus(dietPref);
  const dislikedTitles = new Set(
    (feedback?.disliked || [])
      .map((d) => String(typeof d === 'string' ? d : d?.title || '').trim().toLowerCase())
      .filter(Boolean)
  );

  const timePool = Number.isFinite(maxMinutes) && maxMinutes < Infinity
    ? strictPool.filter((item) => (Number(item.totalMinutes) || 0) <= maxMinutes)
    : strictPool;

  const fullQueryText = buildQueryText({ preferences, freeText, feedback, includeSoftPrefs: true });
  const { vector: fullVector } = await getCachedQueryEmbedding(fullQueryText, embed, { useCache });

  const kFor = (pool) => Math.min(cfg.topK, Math.max(cfg.minK, Math.min(pool.length, cfg.topK)));

  // (a) All filters + soft prefs
  if (timePool.length > 0) {
    const rankedA = rankItems(timePool, fullVector, {
      englishTerms,
      hybrid: cfg.hybrid,
      regionalPref,
      softFocus,
      dislikedTitles,
      budgetPref: preferences?.budget,
      prices: deps.prices,
      applySoftBoosts: true,
      topK: kFor(timePool),
    });
    const relevantA = rankedA.filter((r) => r.score >= cfg.minScore);
    if (relevantA.length > 0) {
      return {
        hits: hydrateHits(relevantA),
        retrievalFallback: false,
        reason: null,
        tier: 'a_all_filters',
      };
    }
  }

  // (b) Relax time limit (keep strict diet/allergy + soft prefs)
  if (timePool.length < strictPool.length) {
    const rankedB = rankItems(strictPool, fullVector, {
      englishTerms,
      hybrid: cfg.hybrid,
      regionalPref,
      softFocus,
      dislikedTitles,
      budgetPref: preferences?.budget,
      prices: deps.prices,
      applySoftBoosts: true,
      topK: kFor(strictPool),
    });
    const relevantB = rankedB.filter((r) => r.score >= cfg.minScore);
    if (relevantB.length > 0) {
      return {
        hits: hydrateHits(relevantB),
        retrievalFallback: false,
        reason: null,
        tier: 'b_relaxed_time',
      };
    }
  }

  // (c) Relax soft prefs (minimal query without soft prefs, no soft boosts/penalties)
  const minimalQueryText = buildQueryText({
    preferences,
    freeText,
    feedback,
    includeSoftPrefs: false,
  });
  const minimalVector =
    minimalQueryText === fullQueryText
      ? fullVector
      : (await getCachedQueryEmbedding(minimalQueryText, embed, { useCache })).vector;

  const rankedC = rankItems(strictPool, minimalVector, {
    englishTerms,
    hybrid: cfg.hybrid,
    regionalPref: null,
    softFocus: null,
    dislikedTitles: new Set(),
    applySoftBoosts: false,
    topK: kFor(strictPool),
  });
  const relevantC = rankedC.filter((r) => r.score >= cfg.minScore);
  if (relevantC.length > 0) {
    return {
      hits: hydrateHits(relevantC),
      retrievalFallback: false,
      reason: null,
      tier: 'c_relaxed_soft_prefs',
    };
  }

  // (d) Plain LLM fallback
  return {
    hits: [],
    retrievalFallback: true,
    reason: timePool.length === 0 ? 'hard_filter_empty' : 'low_similarity',
    tier: 'd_plain_llm',
  };
}
