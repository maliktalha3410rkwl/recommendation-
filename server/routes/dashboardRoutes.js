import express from 'express';
import { getDashboardAnalytics } from '../models/historyModel.js';
import { getPreferencesByUserId } from '../models/preferencesModel.js';
import { listAllRecipesFromDb } from '../models/recipeModel.js';
import { listFeedbackByCategory } from '../models/feedbackModel.js';
import { selectTopScoredRecipes } from '../services/recipeScorer.js';
import { computeRecipeCost } from '../rag/cost.js';

export function createDashboardRouter({ getDb, requireAuth }) {
  const router = express.Router();
  router.use(requireAuth);

  router.get('/', (req, res) => {
    const db = getDb();
    const analytics = getDashboardAnalytics(db, req.user.id);
    const preferences = getPreferencesByUserId(db, req.user.id);
    const recipes = listAllRecipesFromDb(db);
    const recipeFeedback = listFeedbackByCategory(db, req.user.id, 'recipes');

    const topToday = selectTopScoredRecipes(recipes, {
      preferences: {
        diet: preferences.food.diet,
        spiceLevel: preferences.food.spiceLevel,
        allergies: preferences.food.allergies,
        cookingTime: preferences.food.cookingTime,
      },
      feedback: recipeFeedback,
      limit: 3,
    }).map((r) => {
      const cost = computeRecipeCost(r.ingredients, { servings: r.servings || 4 });
      return {
        id: r.id,
        title: r.recipe_name,
        category: r.category,
        region: r.region,
        diet: r.diet,
        spiceLevel: r.spiceLevel,
        totalMinutes: r.totalMinutes,
        servings: r.servings,
        costLabel: cost.costLabel,
        source: r.source,
      };
    });

    return res.json({
      stats: {
        totalRecommendations: analytics.totalRecommendations,
        savedFavorites: analytics.savedFavorites,
        mostUsedCategory: analytics.mostUsedCategory,
        lastActivity: analytics.lastActivity,
      },
      charts: {
        byCategory: analytics.byCategory,
        last7Days: analytics.last7Days,
      },
      recent: analytics.recent,
      recommendedToday: topToday,
    });
  });

  return router;
}
