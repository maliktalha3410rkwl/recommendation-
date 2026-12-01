/**
 * Scale recipe ingredient quantities smoothly for a target number of servings.
 */

function parseQtyNumber(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return null;
  if (/(to taste|pinch|as needed|optional|garnish)/i.test(s)) return null;

  const mixed = s.match(/^(\d+)\s+(\d+)\s*\/\s*(\d+)(.*)$/);
  if (mixed && Number(mixed[3]) > 0) {
    return {
      value: Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3]),
      suffix: mixed[4].trim(),
    };
  }

  const frac = s.match(/^(\d+)\s*\/\s*(\d+)(.*)$/);
  if (frac && Number(frac[2]) > 0) {
    return {
      value: Number(frac[1]) / Number(frac[2]),
      suffix: frac[3].trim(),
    };
  }

  const num = s.match(/^(\d+(?:\.\d+)?)(.*)$/);
  if (num) {
    return {
      value: Number(num[1]),
      suffix: num[2].trim(),
    };
  }
  return null;
}

function formatScaledNumber(n) {
  if (!Number.isFinite(n) || n <= 0) return '0';
  const rounded = Math.round(n * 100) / 100;
  if (Math.abs(rounded - Math.round(rounded)) < 0.02) {
    return String(Math.round(rounded));
  }
  const whole = Math.floor(rounded);
  const frac = rounded - whole;
  const fractions = [
    [0.25, '1/4'],
    [0.33, '1/3'],
    [0.5, '1/2'],
    [0.67, '2/3'],
    [0.75, '3/4'],
  ];
  for (const [val, label] of fractions) {
    if (Math.abs(frac - val) < 0.04) {
      return whole > 0 ? `${whole} ${label}` : label;
    }
  }
  return String(Math.round(rounded * 10) / 10);
}

export function scaleIngredient(ing, baseServings = 4, targetServings = 4) {
  const factor = baseServings > 0 ? targetServings / baseServings : 1;
  if (typeof ing === 'string') return ing;
  if (!ing || typeof ing !== 'object') return '';

  const rawQty = ing.qty ?? ing.quantity ?? '';
  const unit = ing.unit || '';
  const item = ing.item || ing.name || '';

  const parsed = parseQtyNumber(rawQty);
  if (!parsed || Math.abs(factor - 1) < 0.001) {
    return {
      ...ing,
      item,
      qty: String(rawQty).trim(),
      unit,
      displayLine: [rawQty, unit, item].filter(Boolean).join(' ').trim(),
    };
  }

  const scaledQty = formatScaledNumber(parsed.value * factor);
  const finalQty = parsed.suffix ? `${scaledQty} ${parsed.suffix}` : scaledQty;
  return {
    ...ing,
    item,
    qty: finalQty,
    unit,
    displayLine: [finalQty, unit, item].filter(Boolean).join(' ').trim(),
  };
}


export function scaleQuantityString(rawQty, baseServings = 4, targetServings = 4) {
  const factor = baseServings > 0 ? targetServings / baseServings : 1;
  const parsed = parseQtyNumber(rawQty);
  if (!parsed || Math.abs(factor - 1) < 0.001) {
    return String(rawQty ?? '').trim();
  }
  const scaledQty = formatScaledNumber(parsed.value * factor);
  return parsed.suffix ? `${scaledQty} ${parsed.suffix}` : scaledQty;
}
