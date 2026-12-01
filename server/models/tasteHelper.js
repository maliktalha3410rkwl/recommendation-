import { listFavorites } from './favoritesModel.js';

export function getSavedRecommendationsForTaste(db, userId) {
  return listFavorites(db, userId).map((item) => ({
    title: item.title,
    tags: Array.isArray(item.tags) ? item.tags.slice(0, 3) : [],
    category: item.category,
  }));
}
