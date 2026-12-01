function hydrateRecipeRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    recipe_name: row.recipe_name,
    category: row.category,
    cuisine: row.cuisine,
    region: row.region,
    servings: row.servings,
    preparation_time: row.preparation_time,
    cooking_time: row.cooking_time,
    totalMinutes: row.total_minutes,
    diet: row.diet,
    spiceLevel: row.spice_level,
    difficulty: row.difficulty,
    mainProtein: row.main_protein,
    isNoCook: Boolean(row.is_no_cook),
    allergens: JSON.parse(row.allergens_json || '[]'),
    ingredients: JSON.parse(row.ingredients_json || '[]'),
    instructions: JSON.parse(row.instructions_json || '[]'),
    serving_suggestions: JSON.parse(row.serving_suggestions_json || '[]'),
    tags: JSON.parse(row.tags_json || '[]'),
    source: row.source || null,
  };
}

export function listAllRecipesFromDb(db) {
  const rows = db.prepare('SELECT * FROM recipes ORDER BY rowid ASC').all();
  return rows.map(hydrateRecipeRow);
}

export function getRecipeByIdFromDb(db, id) {
  const row = db.prepare('SELECT * FROM recipes WHERE id = ?').get(String(id || ''));
  return hydrateRecipeRow(row);
}
