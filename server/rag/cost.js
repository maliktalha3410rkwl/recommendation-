import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PRICES_PATH = path.resolve(__dirname, '../../data/ingredient_prices.json');
const CONVERSIONS_PATH = path.resolve(__dirname, '../../data/unit_conversions.json');

let pricesCache = null;
let conversionsCache = null;

function loadPrices() {
  if (pricesCache) return pricesCache;
  try {
    pricesCache = JSON.parse(fs.readFileSync(PRICES_PATH, 'utf8'));
  } catch {
    pricesCache = [];
  }
  return pricesCache;
}

function loadConversions() {
  if (conversionsCache) return conversionsCache;
  try {
    conversionsCache = JSON.parse(fs.readFileSync(CONVERSIONS_PATH, 'utf8'));
  } catch {
    conversionsCache = {
      unitToBase: {},
      pantryZeroKeywords: ['to taste', 'pinch'],
      pieceWeightsGrams: { default: { default: 100 } },
      bunchWeightsGrams: { default: 100 },
      classDensitiesGPerMl: { liquid: 1.0 },
    };
  }
  return conversionsCache;
}

export function resetPricesCache() {
  pricesCache = null;
  conversionsCache = null;
}

const CULINARY_ADJECTIVES = new Set([
  'fresh',
  'boiled',
  'chopped',
  'sliced',
  'diced',
  'minced',
  'grated',
  'crushed',
  'roasted',
  'peeled',
  'boneless',
  'skinless',
  'whole',
  'cold',
  'warm',
  'hot',
  'ripe',
  'large',
  'medium',
  'small',
  'raw',
  'dried',
  'melted',
  'softened',
  'full',
  'fat',
  'unsalted',
  'salted',
  'fine',
  'finely',
  'lightly',
  'approximately',
  'deveined',
  'cleaned',
  'julienned',
  'cubed',
  'halved',
  'quartered',
  'mashed',
  'whisked',
  'soaked',
  'thinly',
  'thick',
  'sour',
  'plain',
  'for',
  'frying',
  'garnish',
]);

export function normalizeIngredientName(name) {
  let s = String(name || '').toLowerCase().trim();
  if (!s) return '';
  s = s.replace(/\([^)]*\)|\[[^\]]*\]/g, ' ');
  s = s.split(',')[0];
  s = s.replace(/[^a-z0-9\s-]/g, ' ');
  const tokens = s
    .split(/\s+/)
    .filter((t) => t && !CULINARY_ADJECTIVES.has(t));
  return tokens.join(' ').trim();
}

function singularize(word) {
  if (word.endsWith('ies') && word.length > 4) return `${word.slice(0, -3)}y`;
  if (word.endsWith('oes') && word.length > 4) return word.slice(0, -2);
  if (word.endsWith('s') && !word.endsWith('ss') && word.length > 3) return word.slice(0, -1);
  return word;
}

function tokenJaccard(a, b) {
  const tokA = new Set(a.split(/\s+/).filter(Boolean).map(singularize));
  const tokB = new Set(b.split(/\s+/).filter(Boolean).map(singularize));
  if (tokA.size === 0 || tokB.size === 0) return 0;
  let inter = 0;
  for (const t of tokA) {
    if (tokB.has(t)) inter += 1;
  }
  const union = tokA.size + tokB.size - inter;
  return union > 0 ? inter / union : 0;
}

function normalizePriceList(prices) {
  if (Array.isArray(prices)) return prices;
  if (prices && typeof prices === 'object') {
    return Object.entries(prices).map(([key, val]) => ({
      canonicalName: val?.canonicalName || key,
      aliases: Array.isArray(val?.aliases) ? val.aliases : [],
      baseUnit: val?.baseUnit || val?.unit || 'kg',
      pricePerUnit: val?.pricePerUnit ?? val?.priceRs ?? null,
      asOf: val?.asOf || null,
      source: val?.source || '',
    }));
  }
  return [];
}

export function findPriceEntry(ingredientName, prices = loadPrices()) {
  const rawTarget = String(ingredientName || '').trim().toLowerCase();
  if (!rawTarget) return null;

  const list = normalizePriceList(prices);

  // 1. Exact lowercase match on canonicalName or aliases
  for (const entry of list) {
    const canon = String(entry.canonicalName || '').trim().toLowerCase();
    if (canon === rawTarget) return entry;
    for (const alias of entry.aliases || []) {
      if (String(alias).trim().toLowerCase() === rawTarget) return entry;
    }
  }

  // 2. Normalized (bracket & adjective stripped) match
  const normTarget = normalizeIngredientName(rawTarget);
  if (!normTarget) return null;

  for (const entry of list) {
    const normCanon = normalizeIngredientName(entry.canonicalName);
    if (normCanon && normCanon === normTarget) return entry;
    for (const alias of entry.aliases || []) {
      const normAlias = normalizeIngredientName(alias);
      if (normAlias && normAlias === normTarget) return entry;
    }
  }

  // 3. Conservative fuzzy match (Jaccard >= 0.78 on singularized tokens)
  let best = null;
  let bestScore = 0;
  for (const entry of list) {
    const candidates = [entry.canonicalName, ...(entry.aliases || [])]
      .map(normalizeIngredientName)
      .filter(Boolean);
    for (const cand of candidates) {
      const score = tokenJaccard(normTarget, cand);
      if (score >= 0.78 && score > bestScore) {
        bestScore = score;
        best = entry;
      }
    }
  }

  return best;
}

function parseLeadingNumber(text) {
  const s = String(text || '').trim();
  // Mixed fraction e.g. "1 1/2"
  const mixed = s.match(/^(\d+)\s+(\d+)\s*\/\s*(\d+)\b/);
  if (mixed && Number(mixed[3]) > 0) {
    return {
      value: Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3]),
      rest: s.slice(mixed[0].length).trim(),
    };
  }
  // Simple fraction e.g. "1/2"
  const frac = s.match(/^(\d+)\s*\/\s*(\d+)\b/);
  if (frac && Number(frac[2]) > 0) {
    return {
      value: Number(frac[1]) / Number(frac[2]),
      rest: s.slice(frac[0].length).trim(),
    };
  }
  // Decimal or integer e.g. "1.5" or "500"
  const num = s.match(/^(\d+(?:\.\d+)?)/);
  if (num) {
    return {
      value: Number(num[1]),
      rest: s.slice(num[0].length).trim(),
    };
  }
  return null;
}

/**
 * Parse ingredient quantity string (and optional separate unit) into canonical raw amount & unit.
 * Examples:
 *  - "500 grams" -> { amount: 500, unit: "g", isPantryStaple: false }
 *  - "1/2 cup" -> { amount: 120, unit: "ml", isPantryStaple: false }
 *  - "2 tablespoons, sliced" -> { amount: 30, unit: "ml", isPantryStaple: false }
 *  - "3 medium" -> { amount: 3, unit: "piece", sizeModifier: "medium", isPantryStaple: false }
 *  - "To taste" / "A pinch" -> { amount: 0, unit: "pantry", isPantryStaple: true }
 */
export function parseQuantity(rawQuantity, rawUnit = '') {
  const conv = loadConversions();
  const combined = [rawQuantity, rawUnit]
    .map((v) => String(v ?? '').trim())
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  if (!combined) {
    return { amount: 0, unit: 'pantry', sizeModifier: 'default', isPantryStaple: true };
  }

  for (const kw of conv.pantryZeroKeywords || []) {
    if (combined.includes(kw)) {
      return { amount: 0, unit: 'pantry', sizeModifier: 'default', isPantryStaple: true };
    }
  }

  const parsedNum = parseLeadingNumber(combined);
  if (!parsedNum) {
    return { amount: 0, unit: 'pantry', sizeModifier: 'default', isPantryStaple: true };
  }

  const { value, rest } = parsedNum;
  const sizeModifier = /\bsmall\b/.test(rest)
    ? 'small'
    : /\blarge\b/.test(rest)
      ? 'large'
      : /\bmedium\b/.test(rest)
        ? 'medium'
        : 'default';

  const unitMatch = rest.match(
    /\b(kilograms?|kg|grams?|gms?|gm|g|mg|oz|lb|litres?|liters?|l|ml|cups?|tbsp|tablespoons?|tsp|teaspoons?|inch|inches|cloves?|pods?|bunche?s?|slices?|pieces?|pcs?|scoops?)\b/i
  );

  if (unitMatch) {
    const rawU = unitMatch[1].toLowerCase();
    const mapped = conv.unitToBase?.[rawU];
    if (mapped) {
      return {
        amount: value * mapped.factor,
        unit: mapped.base,
        sizeModifier,
        isPantryStaple: false,
      };
    }
    if (rawU.startsWith('bunch')) {
      return { amount: value, unit: 'bunch', sizeModifier, isPantryStaple: false };
    }
    if (rawU.startsWith('inch')) {
      return { amount: value, unit: 'inch', sizeModifier, isPantryStaple: false };
    }
    if (rawU.startsWith('clove')) {
      return { amount: value, unit: 'clove', sizeModifier, isPantryStaple: false };
    }
    if (rawU.startsWith('pod')) {
      return { amount: value, unit: 'pod', sizeModifier, isPantryStaple: false };
    }
  }

  return {
    amount: value,
    unit: 'piece',
    sizeModifier,
    isPantryStaple: false,
  };
}

function getDensityForIngredient(name, conv) {
  const n = String(name || '').toLowerCase();
  const d = conv.classDensitiesGPerMl || {};
  if (/\b(oil|ghee)\b/.test(n)) return d.oil ?? 0.92;
  if (/\b(flour|besan|maida|suji|semolina|atta|cornflour|cornmeal|milk powder|sattu)\b/.test(n)) {
    return d.flour ?? 0.55;
  }
  if (/\b(rice|dal|lentil|chickpea|chana|chanay|rajma|lobia|peas|daliya|barley|haleem)\b/.test(n)) {
    return d.grains_pulses ?? 0.85;
  }
  if (/\b(sugar|jaggery|gur)\b/.test(n)) return d.sugar ?? 0.85;
  if (/\b(masala|powder|seeds|chili|chilies|turmeric|salt|pepper|ajwain|cumin|coriander powder)\b/.test(n)) {
    return d.spices ?? 0.55;
  }
  if (/\b(yogurt|dahi|cream|butter|paste|chutney|pulp|syrup)\b/.test(n)) {
    return d.dairy_paste ?? 0.95;
  }
  if (/\b(spinach|coriander|mint|onion|tomato|potato|carrot|almond|pistachio|raisin|dates|boondi)\b/.test(n)) {
    return d.chopped_produce ?? 0.50;
  }
  return d.liquid ?? 1.0;
}

function getPieceWeightGrams(name, parsedQty, conv) {
  const weights = conv.pieceWeightsGrams || {};
  const n = String(name || '').toLowerCase();
  const mod = parsedQty.sizeModifier || 'default';

  if (parsedQty.unit === 'inch') return weights.inch_ginger?.default ?? 15;
  if (parsedQty.unit === 'clove' && n.includes('garlic')) return weights.garlic_clove?.default ?? 5;
  if (parsedQty.unit === 'pod') return weights.cardamom_pod?.default ?? 0.5;
  if (n.includes('garlic')) return weights.garlic_bulb?.default ?? 50;
  if (n.includes('green chil')) return weights.green_chili?.default ?? 5;
  if (n.includes('dried red chil')) return weights.dried_chili?.default ?? 2;
  if (n.includes('clove')) return weights.clove?.default ?? 0.3;

  for (const key of [
    'onion',
    'tomato',
    'potato',
    'carrot',
    'cucumber',
    'eggplant',
    'cauliflower',
    'bell pepper',
    'apple',
    'banana',
    'guava',
    'orange',
    'mango',
    'lemon',
    'plum',
    'date',
  ]) {
    if (n.includes(key)) {
      const table = weights[key] || {};
      return table[mod] ?? table.default ?? 100;
    }
  }

  return weights.default?.[mod] ?? weights.default?.default ?? 100;
}

function getBunchWeightGrams(name, conv) {
  const bunches = conv.bunchWeightsGrams || {};
  const n = String(name || '').toLowerCase();
  if (n.includes('coriander')) return bunches.coriander ?? 60;
  if (n.includes('mint')) return bunches.mint ?? 50;
  if (n.includes('spinach')) return bunches.spinach ?? 250;
  if (n.includes('sarson')) return bunches.sarson ?? 500;
  return bunches.default ?? 100;
}

/**
 * Convert a parsed quantity into the ingredient's pricing baseUnit ("kg"|"litre"|"piece"|"dozen"|"bunch").
 */
export function convertQuantityToBaseUnits(parsedQty, entry, ingredientName) {
  if (!parsedQty || parsedQty.isPantryStaple || parsedQty.amount <= 0) return 0;

  const conv = loadConversions();
  const baseUnit = String(entry?.baseUnit || 'kg').toLowerCase();
  const density = getDensityForIngredient(ingredientName, conv);

  if (baseUnit === 'kg') {
    if (parsedQty.unit === 'g') return parsedQty.amount / 1000;
    if (parsedQty.unit === 'ml') return (parsedQty.amount * density) / 1000;
    if (parsedQty.unit === 'bunch') {
      return (parsedQty.amount * getBunchWeightGrams(ingredientName, conv)) / 1000;
    }
    const pieceG = getPieceWeightGrams(ingredientName, parsedQty, conv);
    return (parsedQty.amount * pieceG) / 1000;
  }

  if (baseUnit === 'litre' || baseUnit === 'liter') {
    if (parsedQty.unit === 'ml') return parsedQty.amount / 1000;
    if (parsedQty.unit === 'g') return parsedQty.amount / density / 1000;
    const pieceG = getPieceWeightGrams(ingredientName, parsedQty, conv);
    return (parsedQty.amount * pieceG) / 1000;
  }

  if (baseUnit === 'dozen') {
    return parsedQty.amount / 12;
  }

  if (baseUnit === 'bunch') {
    if (parsedQty.unit === 'bunch') return parsedQty.amount;
    const bunchG = getBunchWeightGrams(ingredientName, conv);
    if (parsedQty.unit === 'g') return parsedQty.amount / bunchG;
    if (parsedQty.unit === 'ml') return (parsedQty.amount * density) / bunchG;
    return parsedQty.amount;
  }

  // 'piece' (or fallback)
  return parsedQty.amount;
}

/**
 * Compute recipe cost strictly from ingredient_prices.json — never invents prices.
 */
export function computeRecipeCost(ingredients = [], options = {}) {
  const prices = options.prices ?? loadPrices();
  const servings =
    Number.isFinite(Number(options.servings)) && Number(options.servings) > 0
      ? Number(options.servings)
      : 4;
  const list = Array.isArray(ingredients) ? ingredients : [];

  let knownTotal = 0;
  let pricedCount = 0;
  let missingCount = 0;
  let pantryStapleCount = 0;
  const missingNames = [];

  for (const ing of list) {
    const name = ing?.item || ing?.name || '';
    const rawQty = ing?.quantity ?? ing?.qty ?? '';
    const rawUnit = ing?.unit ?? '';
    const parsedQty = parseQuantity(rawQty, rawUnit);

    if (parsedQty.isPantryStaple) {
      pantryStapleCount += 1;
      continue;
    }

    const entry = findPriceEntry(name, prices);
    const unitPrice = entry?.pricePerUnit ?? entry?.priceRs;
    if (!entry || unitPrice == null || !Number.isFinite(Number(unitPrice))) {
      missingCount += 1;
      if (name) missingNames.push(String(name));
      continue;
    }

    const baseUnits = convertQuantityToBaseUnits(parsedQty, entry, name);
    knownTotal += baseUnits * Number(unitPrice);
    pricedCount += 1;
  }

  if (list.length === 0 || pricedCount === 0) {
    return {
      estimatedCostRs: null,
      perServingRs: null,
      costLabel: 'estimate unavailable',
      pricedCount: 0,
      missingCount: Math.max(0, list.length - pantryStapleCount),
      missingNames,
      pantryStapleCount,
    };
  }

  const rounded = Math.round(knownTotal);
  if (missingCount === 0) {
    const perServingRs = Math.round(rounded / servings);
    return {
      estimatedCostRs: rounded,
      perServingRs,
      costLabel: `Rs ${rounded.toLocaleString('en-PK')}`,
      pricedCount,
      missingCount: 0,
      missingNames: [],
      pantryStapleCount,
    };
  }

  const low = rounded;
  const high = Math.round(knownTotal * 1.4);
  const perServingRs = Math.round(low / servings);
  return {
    estimatedCostRs: null,
    perServingRs,
    totalLowRs: low,
    totalHighRs: high,
    costLabel: `Rs ${low.toLocaleString('en-PK')}-${high.toLocaleString('en-PK')} (partial)`,
    pricedCount,
    missingCount,
    missingNames,
    pantryStapleCount,
  };
}

/**
 * Soft budget re-rank signal ONLY when per-serving cost exists.
 */
export function scoreBudgetPreference(perServingRs, budgetPref = '') {
  if (perServingRs == null || !Number.isFinite(Number(perServingRs))) return 0;
  const pref = String(budgetPref || '').toLowerCase();
  if (!pref) return 0;
  const cost = Number(perServingRs);

  if (pref.includes('budget')) {
    if (cost <= 250) return 0.05;
    if (cost > 450) return -0.03;
    return 0;
  }
  if (pref.includes('moderate')) {
    if (cost >= 200 && cost <= 550) return 0.04;
    return 0;
  }
  if (pref.includes('premium')) {
    if (cost >= 450) return 0.05;
    return 0;
  }
  return 0;
}
