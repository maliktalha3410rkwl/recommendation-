/**
 * Derive diet labels and conservative allergen flags from ingredient names.
 *
 * Halal: this corpus is treated as Halal-compatible end-to-end, so the Halal
 * preference is a pass-all filter for this dataset (see recipeMatchesDietPreference).
 */

export const ALLERGEN_KEYS = [
  'gluten',
  'dairy',
  'nuts',
  'egg',
  'soy',
  'shellfish',
  'fish',
];

const LAND_OR_POULTRY_MEAT =
  /\b(chicken|beef|mutton|lamb|goat|keema|qeema|gosht|liver|kaleji|meat|turkey|duck|quail|bater|anchov|bacon|ham|pork|paya|trotter|trotters|bone|bones|yakhni|shank|sausage|pepperoni|salami|veal|venison|rabbit|gelatin|gelatine|rennet|lard|tallow|suet)\b/i;

const FISH_OR_SEAFOOD =
  /\b(fish|rahu|rohu|singhara|pomfret|surmai|palla|hilsa|machli|salmon|tuna|cod|tilapia|mackerel|sardine|trout|prawn|prawns|shrimp|shrimps|jhinga|jheenga|crab|crabs|lobster|lobsters|crayfish|clam|clams|mussel|mussels|oyster|oysters|scallop|scallops|squid|calamari|octopus|seafood|anchovy|anchovies|worcestershire|fish sauce)\b/i;

const EGG_OR_MAYO = /\b(egg|eggs|anda|anday|mayonnaise|mayo|meringue|egg wash)\b/i;

const PLANT_DAIRY_SUBSTITUTES =
  /\b(coconut milk|coconut cream|almond milk|oat milk|soy milk|soya milk|rice milk|peanut butter|almond butter|cashew butter|cocoa butter|shea butter|dairy-free|vegan butter|vegan cheese)\b/gi;

const DAIRY_ONLY_TERMS =
  /\b(dairy|milk|yogurt|yoghurt|dahi|ghee|butter|cream|malai|paneer|cheese|khoya|mawa|rabri|lassi|buttermilk|condensed milk|evaporated milk|whey|casein|lactose|curd|kulfi|ice cream|raita|ricotta|mozzarella|cheddar|custard|margarine)\b/i;

const DAIRY_OR_ANIMAL_BYPRODUCT =
  /\b(dairy|honey|milk|yogurt|yoghurt|dahi|ghee|butter|cream|malai|paneer|cheese|khoya|mawa|rabri|lassi|buttermilk|condensed milk|evaporated milk|whey|casein|lactose|curd|kulfi|ice cream|raita|ricotta|mozzarella|cheddar|custard|margarine)\b/i;

const GLUTEN_FREE_FLOUR_TERMS =
  /\b(rice flour|gram flour|besan|cornflour|corn flour|cornstarch|corn starch|cornmeal|makai ka atta|almond flour|coconut flour|tapioca|potato starch|arrowroot|gluten-free|gluten free|water chestnut flour|singhara atta)\b/gi;

const GLUTEN_TERMS =
  /\b(wheat|atta|maida|suji|semolina|daliya|broken wheat|barley|rye|malt|bread|breadcrumbs|bread crumbs|naan|roti|chapati|paratha|puri|puris|kulcha|sheermal|bun|buns|rusk|biscuit|biscuits|vermicelli|seviyan|sev|golgappay|papri|pasta|noodles|spaghetti|macaroni|couscous|soy sauce|soya sauce|teriyaki|haleem mix|flour)\b/i;

const NUT_TERMS =
  /\b(almond|almonds|badam|pistachio|pistachios|pista|cashew|cashews|kaju|walnut|walnuts|akhrot|peanut|peanuts|moongphali|hazelnut|hazelnuts|pecan|pecans|macadamia|chestnut|chestnuts|pine nut|pine nuts|chilgoza|nutella|praline|marzipan|mixed nuts|dry fruits|nuts|kulfi)\b/i;

const SOY_TERMS =
  /\b(soy|soya|soybean|soybeans|soy sauce|soya sauce|tofu|edamame|tempeh|miso|tamari|hoisin|teriyaki)\b/i;

const SHELLFISH_TERMS =
  /\b(prawn|prawns|shrimp|shrimps|jhinga|jheenga|crab|crabs|lobster|lobsters|crayfish|clam|clams|mussel|mussels|oyster|oysters|scallop|scallops|squid|calamari|octopus|shellfish)\b/i;

const FISH_TERMS =
  /\b(fish|rahu|rohu|singhara|pomfret|surmai|palla|hilsa|machli|salmon|tuna|cod|tilapia|mackerel|sardine|trout|anchovy|anchovies|worcestershire|fish sauce)\b/i;

function extractIngredientNames(ingredients = []) {
  return (Array.isArray(ingredients) ? ingredients : [])
    .map((item) => {
      if (typeof item === 'string') return item;
      if (item && typeof item === 'object') return item.name || item.item || '';
      return '';
    })
    .filter(Boolean);
}

function stripPlantSubstitutes(name) {
  return String(name || '').replace(PLANT_DAIRY_SUBSTITUTES, ' ');
}

function stripGlutenFreeFlours(name) {
  return String(name || '').replace(GLUTEN_FREE_FLOUR_TERMS, ' ');
}

export function ingredientMatchesAnimalProtein(name) {
  const s = String(name || '');
  if (/\b(vegetable|veg)\s+(stock|broth)\b/i.test(s)) return false;
  return LAND_OR_POULTRY_MEAT.test(s) || FISH_OR_SEAFOOD.test(s) || EGG_OR_MAYO.test(s);
}

export function ingredientMatchesDairyOrByproduct(name) {
  const cleaned = stripPlantSubstitutes(name);
  return DAIRY_OR_ANIMAL_BYPRODUCT.test(cleaned);
}

/**
 * Derive diet label from ingredients.
 * - Land meat/poultry/egg -> 'Non-Vegetarian'
 * - Fish/seafood only (no land meat) -> 'Pescatarian'
 * - Dairy/honey only -> 'Vegetarian'
 * - Otherwise -> 'Vegan'
 *
 * @param {{ name?: string, item?: string }[]|string[]} ingredients
 * @returns {'Vegan'|'Vegetarian'|'Pescatarian'|'Non-Vegetarian'}
 */
export function deriveDiet(ingredients = []) {
  const names = extractIngredientNames(ingredients);

  const hasLandMeat = names.some((n) => {
    if (/\b(vegetable|veg)\s+(stock|broth)\b/i.test(n)) return false;
    return LAND_OR_POULTRY_MEAT.test(n);
  });
  if (hasLandMeat) return 'Non-Vegetarian';

  const hasFishOrSeafood = names.some((n) => FISH_OR_SEAFOOD.test(n));
  if (hasFishOrSeafood) return 'Pescatarian';

  const hasEgg = names.some((n) => EGG_OR_MAYO.test(n));
  if (hasEgg) return 'Non-Vegetarian';

  const hasDairyOrByproduct = names.some(ingredientMatchesDairyOrByproduct);
  if (hasDairyOrByproduct) return 'Vegetarian';

  return 'Vegan';
}

/**
 * Conservative allergen derivation from ingredient names (unsure => assume present).
 * @param {{ name?: string, item?: string }[]|string[]} ingredients
 * @returns {string[]}
 */
export function deriveAllergens(ingredients = []) {
  const names = extractIngredientNames(ingredients);
  const found = new Set();

  for (const rawName of names) {
    const name = String(rawName || '');
    const forGluten = stripGlutenFreeFlours(name);
    if (GLUTEN_TERMS.test(forGluten)) found.add('gluten');

    const forDairy = stripPlantSubstitutes(name);
    if (DAIRY_ONLY_TERMS.test(forDairy)) {
      found.add('dairy');
    }

    if (NUT_TERMS.test(name)) found.add('nuts');
    if (EGG_OR_MAYO.test(name)) found.add('egg');
    if (SOY_TERMS.test(name)) found.add('soy');
    if (SHELLFISH_TERMS.test(name)) found.add('shellfish');
    if (FISH_TERMS.test(name)) found.add('fish');
  }

  return ALLERGEN_KEYS.filter((k) => found.has(k));
}

/**
 * Halal preference passes all recipes for this Pakistani dataset.
 * Vegetarian/Vegan/Pescatarian filter on derived diet; Keto/Paleo/High-Protein are soft prefs.
 */
export function recipeMatchesDietPreference(derivedDiet, preferenceDiet) {
  const pref = String(preferenceDiet || '').toLowerCase();
  if (!pref || pref.includes('any')) return true;
  if (pref.includes('halal')) return true;
  if (pref.includes('vegan')) return derivedDiet === 'Vegan';
  if (pref.includes('vegetarian')) {
    return derivedDiet === 'Vegetarian' || derivedDiet === 'Vegan';
  }
  if (pref.includes('pescatarian')) {
    return derivedDiet === 'Pescatarian';
  }
  // Keto / Paleo / High-Protein — handled as soft preference in retrieval.
  return true;
}

/**
 * Strict allergen hard filter.
 * @param {string[]} allergens
 * @param {string} allergyPref
 */
export function recipeMatchesAllergies(allergens = [], allergyPref = '') {
  const pref = String(allergyPref || '').toLowerCase().trim();
  if (!pref || pref === 'none') return true;
  const set = new Set(Array.isArray(allergens) ? allergens : []);

  if (pref.includes('gluten') && set.has('gluten')) return false;
  if (pref.includes('dairy') && set.has('dairy')) return false;
  if ((pref.includes('nut-free') || pref.includes('nuts') || pref === 'nut') && set.has('nuts')) {
    return false;
  }
  if (pref.includes('shellfish') && set.has('shellfish')) return false;
  if (pref.includes('egg') && set.has('egg')) return false;
  if (pref.includes('soy') && set.has('soy')) return false;
  if (pref.includes('fish') && !pref.includes('shellfish') && set.has('fish')) return false;

  return true;
}

/**
 * Post-generation verification: check adapted/generated ingredients against strict diet & allergy rules.
 */
export function recipeViolatesDietaryRules(ingredients = [], preferences = {}) {
  const recDiet = deriveDiet(ingredients);
  if (!recipeMatchesDietPreference(recDiet, preferences?.diet)) {
    return { violated: true, reason: `diet mismatch (${recDiet} vs ${preferences?.diet})` };
  }
  const recAllergens = deriveAllergens(ingredients);
  if (!recipeMatchesAllergies(recAllergens, preferences?.allergies)) {
    return {
      violated: true,
      reason: `allergen violation (${recAllergens.join(', ')} vs ${preferences?.allergies})`,
    };
  }
  return { violated: false, reason: null };
}
