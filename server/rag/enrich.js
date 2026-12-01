import { deriveAllergens, deriveDiet } from './diet.js';
import { deriveTags, parseMinutes, slugId, totalRecipeMinutes } from './recipes.js';

export const VALID_REGIONS = [
  'Punjabi',
  'Sindhi',
  'Pashtun',
  'Balochi',
  'Kashmiri',
  'Pan-Pakistani',
];

const REGION_PATTERNS = [
  ['Punjabi', /\b(punjabi|lahori|sarson ka saag|makki ki roti|amritsari|multani|chargha|murgh channay)\b/i],
  ['Sindhi', /\b(sindhi|sai bhaji|palla|koki|bhugal)\b/i],
  ['Pashtun', /\b(pashtun|peshawari|chapli|kabuli|namkeen rosh|rosh|charsi|shinwari|kahwa|mantu)\b/i],
  ['Balochi', /\b(balochi|sajji|dampukht|khaddi|kaak)\b/i],
  ['Kashmiri', /\b(kashmiri|rogan josh|gushtaba|haak|noon chai)\b/i],
];

export function deriveRegion(recipe) {
  if (recipe?.region && VALID_REGIONS.includes(recipe.region)) {
    return recipe.region;
  }
  const haystack = `${recipe?.recipe_name || ''} ${recipe?.cuisine || ''}`;
  for (const [region, pattern] of REGION_PATTERNS) {
    if (pattern.test(haystack)) return region;
  }
  return 'Pan-Pakistani';
}

function parseSimpleQty(quantityStr) {
  const s = String(quantityStr || '').trim();
  const frac = s.match(/^(\d+)\s*\/\s*(\d+)/);
  if (frac && Number(frac[2]) > 0) return Number(frac[1]) / Number(frac[2]);
  const num = s.match(/(\d+(?:\.\d+)?)/);
  return num ? Number(num[1]) : 1;
}

export function deriveSpiceLevel(ingredients = []) {
  const list = Array.isArray(ingredients) ? ingredients : [];
  let score = 0;

  for (const ing of list) {
    const name = String(typeof ing === 'string' ? ing : ing?.name || ing?.item || '').toLowerCase();
    const qtyStr = String(typeof ing === 'object' && ing ? ing.quantity || ing.qty || '' : '').toLowerCase();
    const qty = parseSimpleQty(qtyStr);
    const isTbsp = /\btablespoons?|tbsp\b/i.test(qtyStr);
    const tspFactor = isTbsp ? 3 : 1;

    if (/\b(red chili powder|red chili flakes|cayenne|chilli powder|chili powder|paprika)\b/.test(name)) {
      score += qty * tspFactor * 2.0;
    } else if (/\b(dried red chil|whole red chil)\b/.test(name)) {
      score += qty * 0.7;
    } else if (/\bgreen chil/.test(name)) {
      score += qty * 0.6;
    } else if (/\b(nihari masala|biryani masala|tikka masala|karahi masala|haleem masala|achar gosht masala)\b/.test(name)) {
      score += (isTbsp ? qty * 1.5 : qty * 0.6);
    } else if (/\b(korma masala|chaat masala|black pepper|white pepper|jalapeno)\b/.test(name)) {
      score += qty * tspFactor * 0.5;
    }
  }

  if (score < 1.0) return 'Mild';
  if (score < 4.5) return 'Medium';
  return 'Hot';
}

export function deriveDifficulty(recipe, totalMinutes) {
  const steps = Array.isArray(recipe?.instructions) ? recipe.instructions.length : 0;
  const mins = Number.isFinite(totalMinutes) ? totalMinutes : totalRecipeMinutes(recipe);
  const noCook = parseMinutes(recipe?.cooking_time) === 0;
  if ((noCook && steps <= 7) || (mins <= 35 && steps <= 6)) return 'Easy';
  if (mins >= 90 || steps >= 10) return 'Hard';
  return 'Medium';
}

export function deriveMainProtein(ingredients = []) {
  const names = (Array.isArray(ingredients) ? ingredients : [])
    .map((i) => String(typeof i === 'string' ? i : i?.name || i?.item || '').toLowerCase())
    .join(' | ');

  if (/\b(fish|rahu|rohu|singhara|pomfret|surmai|palla|salmon|tuna|prawn|prawns|shrimp|machli|jhinga|seafood)\b/.test(names)) {
    return 'Fish / Seafood';
  }
  if (/\b(mutton|lamb|goat|trotters|paya)\b/.test(names)) {
    return 'Mutton / Goat';
  }
  if (/\bbeef\b/.test(names)) {
    return 'Beef';
  }
  if (/\bchicken\b/.test(names)) {
    return 'Chicken';
  }
  if (/\b(egg|eggs|anda|anday)\b/.test(names)) {
    return 'Egg';
  }
  if (/\bpaneer\b/.test(names)) {
    return 'Paneer';
  }
  if (/\b(dal|lentil|lentils|chickpea|chickpeas|chana|chanay|rajma|lobia|black-eyed peas|kidney beans|moong|masoor|mash|haleem mix|gram flour|besan|sattu)\b/.test(names)) {
    return 'Lentils / Legumes';
  }
  if (/\b(milk|yogurt|yoghurt|dahi|khoya|paneer)\b/.test(names)) {
    return 'Dairy';
  }
  return 'Plant / Vegetable';
}

export function enrichRecipe(recipe, index) {
  const id = slugId(recipe.recipe_name, index);
  const diet = deriveDiet(recipe.ingredients);
  const allergens = deriveAllergens(recipe.ingredients);
  const region = deriveRegion(recipe);
  const spiceLevel = deriveSpiceLevel(recipe.ingredients);
  const totalMinutes = totalRecipeMinutes(recipe);
  const isNoCook = parseMinutes(recipe.cooking_time) === 0;
  const difficulty = deriveDifficulty(recipe, totalMinutes);
  const mainProtein = deriveMainProtein(recipe.ingredients);
  const tags = deriveTags(recipe);

  return {
    ...recipe,
    id,
    diet,
    allergens,
    region,
    spiceLevel,
    difficulty,
    mainProtein,
    isNoCook,
    totalMinutes,
    tags,
  };
}

export function enrichRecipes(recipes = []) {
  return (Array.isArray(recipes) ? recipes : []).map((r, idx) => enrichRecipe(r, idx));
}

export function formatDerivedReviewMarkdown(enriched = []) {
  const lines = [
    '# Derived Recipe Labels Review',
    '',
    `Total recipes: ${enriched.length}`,
    '',
    '| # | id | Recipe | Diet | Allergens | Region | Spice | Difficulty | Main Protein | No-Cook | Total Min | Source |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|',
  ];

  enriched.forEach((r, idx) => {
    const allergens = r.allergens.length > 0 ? r.allergens.join(', ') : 'none';
    const src = r.source || 'curated';
    lines.push(
      `| ${idx + 1} | \`${r.id}\` | ${r.recipe_name} | ${r.diet} | ${allergens} | ${r.region} | ${r.spiceLevel} | ${r.difficulty} | ${r.mainProtein} | ${r.isNoCook ? 'Yes' : 'No'} | ${r.totalMinutes} | ${src} |`
    );
  });

  return `${lines.join('\n')}\n`;
}
