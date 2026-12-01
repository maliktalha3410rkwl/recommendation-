import express from 'express';
import { listAllRecipesFromDb } from '../models/recipeModel.js';
import { recipeMatchesAllergies, recipeMatchesDietPreference } from '../rag/diet.js';
import { computeRecipeCost } from '../rag/cost.js';

export function createRecipesRouter({ getDb, requireAuth }) {
  const router = express.Router();
  router.use(requireAuth);

  router.get('/', (req, res) => {
    const db = getDb();
    const { search = '', diet = '', spice = '', category = '', maxMinutes = '' } = req.query || {};
    const q = String(search).trim().toLowerCase();
    const maxMin = Number(maxMinutes);

    let rows = listAllRecipesFromDb(db);
    if (diet && diet !== 'All' && diet !== 'Any Diet') {
      rows = rows.filter((r) => recipeMatchesDietPreference(r.diet, diet));
    }
    if (req.query?.allergies && req.query.allergies !== 'None') {
      rows = rows.filter((r) => recipeMatchesAllergies(r.allergens, String(req.query.allergies)));
    }
    if (spice && spice !== 'All') {
      rows = rows.filter((r) => r.spiceLevel.toLowerCase() === String(spice).toLowerCase());
    }
    if (category && category !== 'All') {
      rows = rows.filter((r) => r.category.toLowerCase() === String(category).toLowerCase());
    }
    if (Number.isFinite(maxMin) && maxMin > 0) {
      rows = rows.filter((r) => r.totalMinutes <= maxMin);
    }
    if (q) {
      rows = rows.filter(
        (r) =>
          r.recipe_name.toLowerCase().includes(q) ||
          r.region.toLowerCase().includes(q) ||
          (r.ingredients || []).some((i) => String(i.name || '').toLowerCase().includes(q))
      );
    }

    const enriched = rows.map((r) => {
      const cost = computeRecipeCost(r.ingredients, { servings: r.servings || 4 });
      return {
        ...r,
        costLabel: cost.costLabel,
        perServingRs: cost.perServingRs,
      };
    });

    return res.json({ recipes: enriched, total: enriched.length });
  });

  return router;
}
