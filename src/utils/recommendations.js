/**
 * Normalize LLM recommendation payloads into card-safe items.
 * Keeps structured category fields for the expanded card view.
 */

function toLine(value) {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (value && typeof value === 'object') {
    const preferred = value.text || value.name || value.item || value.tip || value.detail || value.title || value.plan;
    if (typeof preferred === 'string' && preferred.trim()) return preferred.trim();
    const parts = Object.values(value)
      .filter((part) => typeof part === 'string' && part.trim())
      .map((part) => part.trim());
    return parts.join(' — ');
  }
  return '';
}

export function toLines(value) {
  if (Array.isArray(value)) {
    return value.map(toLine).filter(Boolean);
  }
  const single = toLine(value);
  return single ? [single] : [];
}

function formatCostRs(value) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return `Rs ${Math.round(value).toLocaleString('en-PK')}`;
  }
  if (typeof value === 'string' && value.trim()) return value.trim();
  return 'Variable';
}

function ingredientLine(ing) {
  if (!ing || typeof ing !== 'object') return toLine(ing);
  const qty = ing.qty != null ? String(ing.qty).trim() : '';
  const unit = typeof ing.unit === 'string' ? ing.unit.trim() : '';
  const item = typeof ing.item === 'string' ? ing.item.trim() : '';
  return [qty, unit, item].filter(Boolean).join(' ').trim();
}

function pieceLine(piece) {
  if (!piece || typeof piece !== 'object') return toLine(piece);
  const item = typeof piece.item === 'string' ? piece.item.trim() : '';
  const notes = typeof piece.notes === 'string' ? piece.notes.trim() : '';
  if (item && notes) return `${item} — ${notes}`;
  return item || notes;
}

function dayLine(day) {
  if (!day || typeof day !== 'object') return toLine(day);
  const label = day.day != null ? `Day ${day.day}` : 'Day';
  const plan = typeof day.plan === 'string' ? day.plan.trim() : '';
  return plan ? `${label}: ${plan}` : label;
}

export function fallbackBannerMessage(reason) {
  switch (reason) {
    case 'cuisine_out_of_dataset':
      return 'Cuisine not in our Pakistani recipe dataset yet — AI generated these fresh ideas for you.';
    case 'hard_filter_empty':
      return 'No matching recipe in our dataset fits these diet/allergy filters, so AI generated these.';
    case 'embed_failed':
      return 'Search service busy right now — AI generated these directly for you.';
    case 'index_missing':
    case 'index_model_mismatch':
    case 'index_stale':
      return 'Local recipe search index is updating — AI generated these directly for you.';
    case 'low_similarity':
    case 'no_hits':
    default:
      return 'No matching recipe in our dataset, so AI generated these.';
  }
}

/**
 * Map a single category recommendation into the card shape while
 * preserving the original structured fields.
 */
export function normalizeRecommendation(rec, idx = 0, category = 'recipes') {
  const source = rec && typeof rec === 'object' ? rec : {};
  const title = toLine(source.title) || `Recommendation #${idx + 1}`;
  const why = toLine(source.whyRecommended) || toLine(source.description);
  const costLabel =
    typeof source.costLabel === 'string' && source.costLabel.trim()
      ? source.costLabel.trim()
      : null;
  const estimatedCost =
    costLabel ||
    (source.estimatedCostRs == null && !source.estimatedCost
      ? 'estimate unavailable'
      : formatCostRs(source.estimatedCostRs ?? source.estimatedCost));

  let details = [];
  let tips = [];

  if (category === 'recipes' || source.ingredients || source.steps) {
    details = Array.isArray(source.ingredients)
      ? source.ingredients.map(ingredientLine).filter(Boolean)
      : toLines(source.details);
    tips = Array.isArray(source.steps) ? source.steps.map(toLine).filter(Boolean) : toLines(source.tips);
    if (typeof source.timeMinutes === 'number') {
      tips = [`Ready in about ${source.timeMinutes} minutes.`, ...tips];
    }
    if (typeof source.calories === 'number') {
      tips = [...tips.slice(0, 1), `~${Math.round(source.calories)} calories.`, ...tips.slice(1)];
    }
  } else if (category === 'fashion' || source.pieces) {
    details = Array.isArray(source.pieces)
      ? source.pieces.map(pieceLine).filter(Boolean)
      : toLines(source.details);
    tips = Array.isArray(source.whereToShop)
      ? source.whereToShop.map(toLine).filter(Boolean)
      : toLines(source.tips);
    if (Array.isArray(source.colorPalette) && source.colorPalette.length) {
      tips = [`Palette: ${source.colorPalette.map(toLine).filter(Boolean).join(', ')}`, ...tips];
    }
  } else if (category === 'travel' || source.destination || source.days) {
    details = Array.isArray(source.highlights)
      ? source.highlights.map(toLine).filter(Boolean)
      : toLines(source.details);
    tips = Array.isArray(source.days)
      ? source.days.map(dayLine).filter(Boolean)
      : toLines(source.tips);
    if (toLine(source.destination)) {
      details = [toLine(source.destination), ...details];
    }
    if (toLine(source.bestSeason)) {
      tips = [`Best season: ${toLine(source.bestSeason)}`, ...tips];
    }
  } else {
    details = toLines(source.details);
    tips = toLines(source.tips);
  }

  return {
    ...source,
    title,
    description: why || 'Personalized recommendation tailored to your preferences.',
    details: details.length > 0 ? details : ['Details tailored for you'],
    estimatedCost,
    costLabel: costLabel || estimatedCost,
    perServingRs:
      typeof source.perServingRs === 'number' && Number.isFinite(source.perServingRs)
        ? Math.round(source.perServingRs)
        : null,
    pricedCount: typeof source.pricedCount === 'number' ? source.pricedCount : null,
    missingCount: typeof source.missingCount === 'number' ? source.missingCount : null,
    basedOn: toLine(source.basedOn) || null,
    sourceRecipeId: toLine(source.sourceRecipeId) || null,
    source: toLine(source.source) || null,
    tips: tips.length > 0 ? tips : ['Enjoy your personalized recommendation!'],
    whyRecommended: why,
  };
}

export function normalizeRecommendations(list, category = 'recipes') {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const unique = [];

  for (let idx = 0; idx < list.length; idx += 1) {
    const item = list[idx];
    if (!item || typeof item !== 'object') continue;
    const normalized = normalizeRecommendation(item, idx, category);
    const key = normalized.title.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(normalized);
  }

  return unique;
}
