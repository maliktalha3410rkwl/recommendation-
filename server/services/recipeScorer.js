import { recipeMatchesAllergies, recipeMatchesDietPreference } from '../rag/diet.js';
import { expandRomanUrduQuery } from '../rag/synonyms.js';
import { maxMinutesFromPreference } from '../rag/recipes.js';
import { computeRecipeCost } from '../rag/cost.js';

/**
 * Deterministic scoring function for grounded Pakistani recipe ranking.
 * Considers diet, spice level, cooking time, category, region, free-text keywords,
 * and past user feedback (liked/disliked titles and tags).
 */
export function scoreRecipeForUser(recipe, preferences = {}, feedback = {}, freeText = '') {
  if (!recipe) return -Infinity;

  // Strict non-relaxable checks
  if (!recipeMatchesDietPreference(recipe.diet, preferences?.diet)) return -Infinity;
  if (!recipeMatchesAllergies(recipe.allergens, preferences?.allergies)) return -Infinity;

  let score = 1.0;

  // 1. Cooking time match
  const maxMin = maxMinutesFromPreference(preferences?.cookingTime);
  const mins = Number(recipe.totalMinutes) || 0;
  if (Number.isFinite(maxMin) && maxMin < Infinity) {
    if (mins <= maxMin) score += 2.0;
    else if (mins <= maxMin + 15) score += 0.3;
    else score -= 1.2;
  }

  // 2. Spice level match
  const prefSpice = String(preferences?.spiceLevel || preferences?.spice || '').toLowerCase();
  const recSpice = String(recipe.spiceLevel || 'medium').toLowerCase();
  if (prefSpice) {
    if (prefSpice === recSpice) score += 1.5;
    else if (
      (prefSpice === 'mild' && recSpice === 'hot') ||
      (prefSpice === 'hot' && recSpice === 'mild')
    ) {
      score -= 0.8;
    }
  }

  // 3. Meal category match (optional preference.mealCategory or freeText hint)
  const prefCat = String(preferences?.category || preferences?.mealType || '').toLowerCase();
  const recCat = String(recipe.category || '').toLowerCase();
  if (prefCat && prefCat !== 'any' && recCat.includes(prefCat)) {
    score += 1.5;
  }

  // 4. Regional cuisine preference
  const prefCuisine = String(preferences?.cuisine || '').toLowerCase();
  const recRegion = String(recipe.region || '').toLowerCase();
  if (prefCuisine && recRegion && prefCuisine === recRegion) {
    score += 1.4;
  }

  // 5. Soft dietary focus (Keto / Paleo / High-Protein)
  const prefDiet = String(preferences?.diet || '').toLowerCase();
  const protein = String(recipe.mainProtein || '').toLowerCase();
  if (prefDiet.includes('high-protein') || prefDiet.includes('keto') || prefDiet.includes('paleo')) {
    if (/(chicken|beef|mutton|fish|egg|paneer|lentils)/.test(protein)) {
      score += 1.2;
    }
  }

  // 6. Free-text + Roman Urdu pantry keyword overlap
  const { englishTerms } = expandRomanUrduQuery(freeText);
  if (englishTerms.length > 0) {
    const ingNames = (recipe.ingredients || [])
      .map((i) => String(i?.name || i?.item || '').toLowerCase())
      .join(' ');
    const haystack = `${String(recipe.recipe_name || '').toLowerCase()} ${recCat} ${recRegion} ${ingNames}`;
    let matched = 0;
    for (const term of englishTerms) {
      if (term.length >= 3 && haystack.includes(term)) {
        matched += 1;
      }
    }
    score += Math.min(4.0, matched * 1.1);
  }

  // 7. User feedback signals (liked boost / disliked penalty)
  const titleLower = String(recipe.recipe_name || '').toLowerCase();
  const likedItems = Array.isArray(feedback?.liked) ? feedback.liked : [];
  const dislikedItems = Array.isArray(feedback?.disliked) ? feedback.disliked : [];

  const recTokens = new Set(
    [
      ...titleLower.split(/\s+/),
      ...(recipe.tags || []).map((t) => String(t).toLowerCase()),
      protein,
    ].filter((w) => w && w.length >= 3)
  );

  for (const l of likedItems) {
    const lTitle = String(typeof l === 'string' ? l : l?.title || '').toLowerCase();
    if (lTitle && (lTitle === titleLower || titleLower.includes(lTitle))) {
      score += 1.0;
    }
    const lTags = Array.isArray(l?.tags) ? l.tags : [];
    for (const tag of lTags) {
      const tLow = String(tag).toLowerCase();
      if (recTokens.has(tLow) || (recipe.ingredients || []).some((i) => String(i.name || '').toLowerCase().includes(tLow))) {
        score += 0.6;
      }
    }
  }

  for (const d of dislikedItems) {
    const dTitle = String(typeof d === 'string' ? d : d?.title || '').toLowerCase();
    if (dTitle && (dTitle === titleLower || titleLower.includes(dTitle) || dTitle.includes(titleLower))) {
      score -= 5.0;
    }
    const dTags = Array.isArray(d?.tags) ? d.tags : [];
    for (const tag of dTags) {
      if (recTokens.has(String(tag).toLowerCase())) {
        score -= 0.4;
      }
    }
  }

  return score;
}

/**
 * Filter & score recipes from the local dataset to return top N (default 10).
 */
export function selectTopScoredRecipes(
  recipes = [],
  { preferences = {}, feedback = {}, freeText = '', limit = 10 } = {}
) {
  const scored = [];
  for (const r of recipes) {
    const score = scoreRecipeForUser(r, preferences, feedback, freeText);
    if (Number.isFinite(score)) {
      scored.push({ recipe: r, score });
    }
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map(({ recipe, score }) => ({
    ...recipe,
    score,
  }));
}

/**
 * Parse a recipe ingredient object into { item, qty, unit } for UI cards & serving scaler.
 */
function toUiIngredient(ing) {
  const name = String(ing?.name || ing?.item || '').trim();
  const rawQty = String(ing?.quantity || ing?.qty || '').trim();
  if (!rawQty) return { item: name, qty: 'To taste', unit: 'pinch' };

  const match = rawQty.match(/^(\d+(?:\s+\d+\/\d+|\.\d+|\/\d+)?)\s*(.*)$/);
  if (match) {
    const qty = match[1].trim();
    const unit = match[2].trim() || 'pcs';
    return { item: name, qty, unit };
  }
  return { item: name, qty: rawQty, unit: 'as needed' };
}

/**
 * Local dataset fallback when Gemini LLM fails or times out.
 */
export function buildLocalRecipeFallback(
  recipes = [],
  { preferences = {}, feedback = {}, freeText = '', count = 3 } = {}
) {
  const top = selectTopScoredRecipes(recipes, {
    preferences,
    feedback,
    freeText,
    limit: count,
  });

  return top.map((r) => {
    const ingredients = (r.ingredients || []).map(toUiIngredient);
    const cost = computeRecipeCost(r.ingredients, { servings: r.servings || 4 });
    const reasons = [
      `Matched from our Pakistani recipe dataset (${r.diet}, ${r.spiceLevel} spice, ~${r.totalMinutes} min).`,
    ];
    if (preferences?.diet && preferences.diet !== 'Any Diet') {
      reasons.push(`Fits your ${preferences.diet} preference.`);
    }
    if (preferences?.allergies && preferences.allergies !== 'None') {
      reasons.push(`Screened for ${preferences.allergies}.`);
    }

    return {
      title: r.recipe_name,
      sourceRecipeId: r.id,
      basedOn: r.recipe_name,
      source: r.source || null,
      servings: r.servings || 4,
      ingredients,
      steps: r.instructions || [],
      timeMinutes: r.totalMinutes || 30,
      calories: 420,
      estimatedCostRs: cost.estimatedCostRs,
      perServingRs: cost.perServingRs,
      pricedCount: cost.pricedCount,
      missingCount: cost.missingCount,
      missingNames: cost.missingNames,
      costLabel: cost.costLabel,
      estimatedCost: cost.costLabel,
      whyRecommended: reasons.join(' '),
    };
  });
}
