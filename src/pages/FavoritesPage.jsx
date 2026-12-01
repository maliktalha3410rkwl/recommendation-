import React, { useState, useEffect } from 'react';
import { Bookmark, Search, Trash2, UtensilsCrossed, Shirt, Compass, Loader2 } from 'lucide-react';
import { apiRequest } from '../services/apiClient';
import { useToast } from '../context/ToastContext';

export default function FavoritesPage() {
  const [favorites, setFavorites] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const { success, error } = useToast();

  const loadFavorites = async () => {
    try {
      const data = await apiRequest('/api/favorites');
      setFavorites(Array.isArray(data) ? data : data?.favorites || []);
    } catch (err) {
      error(err.message || 'Could not load favorites.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadFavorites();
  }, []);

  const handleDelete = async (id, title) => {
    try {
      await apiRequest(`/api/favorites/${id}`, { method: 'DELETE' });
      setFavorites((prev) => prev.filter((f) => f.id !== id));
      success(`Removed "${title}" from favorites.`);
    } catch (err) {
      error(err.message || 'Failed to remove favorite.');
    }
  };

  const filtered = favorites.filter((fav) => {
    const matchCat = selectedCategory === 'all' || fav.category === selectedCategory;
    const matchSearch =
      !searchQuery ||
      fav.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      JSON.stringify(fav).toLowerCase().includes(searchQuery.toLowerCase());
    return matchCat && matchSearch;
  });

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div>
        <h2 className="text-2xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2.5">
          <Bookmark className="w-6 h-6 text-amber-500 fill-amber-500" />
          Saved Favorites
        </h2>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
          Your bookmarked recipes, outfits, and journeys across Pakistan.
        </p>
      </div>

      {/* Filter and Search Bar */}
      <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 w-full sm:w-auto">
          {['all', 'recipes', 'fashion', 'travel'].map((cat) => (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className={`flex-1 sm:flex-none px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition-all ${
                selectedCategory === cat
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search saved favorites..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/20"
          />
        </div>
      </div>

      {/* Favorites List */}
      {loading ? (
        <div className="py-16 flex flex-col items-center justify-center">
          <Loader2 className="w-8 h-8 text-amber-500 animate-spin mb-3" />
          <p className="text-sm font-medium text-slate-500">Loading your saved collection...</p>
        </div>
      ) : filtered.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((fav) => {
            const data = fav.data || fav;
            const desc = data.whyRecommended || data.description || data.overview || '';
            const savedDate = fav.savedAt || fav.created_at;

            return (
              <div
                key={fav.id}
                className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col justify-between gap-4 animate-fade-in"
              >
                <div>
                  <div className="flex items-start justify-between gap-3 mb-2">
                    <div className="flex items-center gap-2">
                      {fav.category === 'recipes' && (
                        <div className="p-2 rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400">
                          <UtensilsCrossed className="w-4 h-4" />
                        </div>
                      )}
                      {fav.category === 'fashion' && (
                        <div className="p-2 rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-400">
                          <Shirt className="w-4 h-4" />
                        </div>
                      )}
                      {fav.category === 'travel' && (
                        <div className="p-2 rounded-xl bg-teal-50 text-teal-600 dark:bg-teal-950 dark:text-teal-400">
                          <Compass className="w-4 h-4" />
                        </div>
                      )}
                      <div>
                        <h3 className="font-bold text-sm text-slate-900 dark:text-white leading-tight">
                          {fav.title}
                        </h3>
                        <span className="text-[10px] uppercase font-semibold text-slate-500">
                          {fav.category} • Saved on {savedDate ? new Date(savedDate).toLocaleDateString() : 'Recently'}
                        </span>
                      </div>
                    </div>

                    <button
                      onClick={() => handleDelete(fav.id, fav.title)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                      title="Remove favorite"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  {desc && (
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-3">
                      {desc}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800/80 text-[11px]">
                  {data.diet && (
                    <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                      {data.diet}
                    </span>
                  )}
                  {data.cooking_time && (
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      ⏱️ {data.cooking_time}
                    </span>
                  )}
                  {data.occasion && (
                    <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                      {data.occasion}
                    </span>
                  )}
                  {data.estimated_budget && (
                    <span className="px-2 py-0.5 rounded-md bg-teal-50 text-teal-700 dark:bg-teal-950 dark:text-teal-300">
                      {data.estimated_budget}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="p-12 text-center rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
          <Bookmark className="w-10 h-10 text-slate-400 mx-auto mb-3" />
          <h3 className="font-bold text-sm text-slate-900 dark:text-white">No favorites yet</h3>
          <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
            Click the bookmark icon on any recipe, outfit, or travel itinerary to save it here.
          </p>
        </div>
      )}
    </div>
  );
}
