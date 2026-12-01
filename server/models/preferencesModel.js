function safeJsonParse(raw, fallback) {
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function formatPreferencesRow(row) {
  if (!row) return null;
  return {
    food: {
      diet: row.food_diet,
      spiceLevel: row.food_spice,
      allergies: row.food_allergies,
      cookingTime: row.food_cooking_time,
    },
    fashion: {
      style: row.fashion_style,
      colors: row.fashion_colors,
      size: row.fashion_size,
      budget: row.fashion_budget,
    },
    travel: {
      budget: row.travel_budget,
      days: row.travel_days,
      interests: safeJsonParse(row.travel_interests, ['mountains', 'heritage', 'food']),
    },
    updatedAt: row.updated_at,
  };
}

export function getPreferencesByUserId(db, userId) {
  let row = db.prepare('SELECT * FROM preferences WHERE user_id = ?').get(Number(userId));
  if (!row) {
    db.prepare('INSERT OR IGNORE INTO preferences (user_id) VALUES (?)').run(Number(userId));
    row = db.prepare('SELECT * FROM preferences WHERE user_id = ?').get(Number(userId));
  }
  return formatPreferencesRow(row);
}

export function updatePreferencesByUserId(db, userId, payload = {}) {
  const current = getPreferencesByUserId(db, userId);
  const food = { ...current.food, ...(payload.food || {}) };
  const fashion = { ...current.fashion, ...(payload.fashion || {}) };
  const travel = { ...current.travel, ...(payload.travel || {}) };

  const interests = Array.isArray(travel.interests)
    ? travel.interests.map((i) => String(i).trim()).filter(Boolean).slice(0, 10)
    : current.travel.interests;

  db.prepare(`
    UPDATE preferences SET
      food_diet = ?,
      food_spice = ?,
      food_allergies = ?,
      food_cooking_time = ?,
      fashion_style = ?,
      fashion_colors = ?,
      fashion_size = ?,
      fashion_budget = ?,
      travel_budget = ?,
      travel_days = ?,
      travel_interests = ?,
      updated_at = datetime('now')
    WHERE user_id = ?
  `).run(
    String(food.diet || 'Any Diet'),
    String(food.spiceLevel || 'Medium'),
    String(food.allergies || 'None'),
    String(food.cookingTime || '20 - 30 minutes'),
    String(fashion.style || 'Modern Eastern & Smart Casual'),
    String(fashion.colors || 'Neutral & Earth Tones'),
    String(fashion.size || 'M'),
    String(fashion.budget || 'Mid-range (Rs)'),
    String(travel.budget || 'Mid-range (Rs)'),
    String(travel.days || '5 - 7 Days (1 Week)'),
    JSON.stringify(interests),
    Number(userId)
  );

  return getPreferencesByUserId(db, userId);
}
