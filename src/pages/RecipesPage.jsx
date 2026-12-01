import React, { useState, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import {
  UtensilsCrossed,
  Sparkles,
  Search,
  Filter,
  Bookmark,
  ThumbsUp,
  ThumbsDown,
  Plus,
  Check,
  Clock,
  Flame,
  AlertTriangle,
  Minus,
  Loader2,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { apiRequest } from '../services/apiClient';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { scaleQuantityString } from '../utils/quantityScaler';

export default function RecipesPage() {
  const { preferences } = useAuth();
  const { success, error, info } = useToast();
  const location = useLocation();

  const [activeTab, setActiveTab] = useState('generate'); // 'generate' | 'catalog'
  const [promptInput, setPromptInput] = useState(location.state?.reRunPrompt || '');
  const [generating, setGenerating] = useState(false);
  const [recommendations, setRecommendations] = useState(
    () => location.state?.initialResults || []
  );
  const [retrievalMeta, setRetrievalMeta] = useState(null);

  // Catalog state
  const [catalogRecipes, setCatalogRecipes] = useState([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDiet, setSelectedDiet] = useState('');
  const [selectedSpice, setSelectedSpice] = useState('');

  // Favorites & Feedback state
  const [favoritedTitles, setFavoritedTitles] = useState(new Set());
  const [feedbackMap, setFeedbackMap] = useState({}); // title -> 'like' | 'dislike'
  const [addedIngredients, setAddedIngredients] = useState(new Set());

  // Serving counts state (recipeTitle -> count, default 4)
  const [servingsMap, setServingsMap] = useState({});
  const [expandedCards, setExpandedCards] = useState({});

  // Load existing favorites to highlight saved recipes
  useEffect(() => {
    apiRequest('/api/favorites?category=recipes')
      .then((res) => {
        const list = Array.isArray(res) ? res : res?.favorites || [];
        setFavoritedTitles(new Set(list.map((f) => f.title)));
      })
      .catch(() => {});
  }, []);

  const loadCatalog = async () => {
    setCatalogLoading(true);
    try {
      const params = new URLSearchParams();
      if (searchQuery) params.set('search', searchQuery);
      if (selectedDiet) params.set('diet', selectedDiet);
      if (selectedSpice) params.set('spice', selectedSpice);

      const res = await apiRequest(`/api/recipes?${params.toString()}`);
      setCatalogRecipes(res.recipes || []);
    } catch (err) {
      error(err.message || 'Could not load recipes.');
    } finally {
      setCatalogLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'catalog') {
      loadCatalog();
    }
  }, [activeTab, selectedDiet, selectedSpice]);

  const handleGenerate = async (e) => {
    e?.preventDefault();
    setGenerating(true);
    try {
      const res = await apiRequest('/api/recommend', {
        method: 'POST',
        body: JSON.stringify({
          category: 'recipes',
          freeText: promptInput || '',
          preferences: {
            diet: preferences?.food?.diet,
            spiceLevel: preferences?.food?.spiceLevel,
            cookingTime: preferences?.food?.preferredCookingTime || preferences?.food?.cookingTime,
            allergies: preferences?.food?.allergies,
          },
        }),
      });

      const list = Array.isArray(res.recommendations)
        ? res.recommendations.filter(Boolean)
        : res.recommendation
        ? [res.recommendation]
        : [];
      setRecommendations(list);
      setRetrievalMeta({
        retrievalHits: res.retrievalHits,
        retrievalFallback: res.retrievalFallback,
        cached: res.cached,
      });

      if (res.retrievalFallback) {
        info('Generated with local recipe engine fallback.');
      } else if (list.length > 0) {
        success(`Curated ${list.length} grounded recipe(s) based on your tastes!`);
      } else {
        info('No recipes matched. Try a broader search.');
      }
    } catch (err) {
      error(err.message || 'Failed to generate recipe recommendation.');
    } finally {
      setGenerating(false);
    }
  };

  const toggleFavorite = async (rec) => {
    const title = rec.title || rec.recipe_name;
    const isFav = favoritedTitles.has(title);

    try {
      if (isFav) {
        const res = await apiRequest('/api/favorites?category=recipes');
        const favs = Array.isArray(res) ? res : res?.favorites || [];
        const match = favs.find((f) => f.title === title);
        if (match) {
          await apiRequest(`/api/favorites/${match.id}`, { method: 'DELETE' });
        }
        setFavoritedTitles((prev) => {
          const next = new Set(prev);
          next.delete(title);
          return next;
        });
        info(`Removed "${title}" from favorites.`);
      } else {
        await apiRequest('/api/favorites', {
          method: 'POST',
          body: JSON.stringify({
            category: 'recipes',
            title,
            item: rec,
          }),
        });
        setFavoritedTitles((prev) => new Set(prev).add(title));
        success(`Saved "${title}" to your favorites!`);
      }
    } catch (err) {
      error(err.message || 'Could not update favorites.');
    }
  };

  const handleFeedback = async (rec, sentiment) => {
    const title = rec.title || rec.recipe_name;
    try {
      await apiRequest('/api/feedback', {
        method: 'POST',
        body: JSON.stringify({
          category: 'recipes',
          title,
          sentiment,
          tags: [rec.diet, rec.spiceLevel].filter(Boolean),
        }),
      });
      setFeedbackMap((prev) => ({ ...prev, [title]: sentiment }));
      success(`Thanks! We'll use your ${sentiment} to refine future dishes.`);
    } catch (err) {
      error(err.message || 'Feedback could not be recorded.');
    }
  };

  const handleAddToShoppingList = async (item, recipeTitle) => {
    try {
      await apiRequest('/api/shopping-list', {
        method: 'POST',
        body: JSON.stringify({
          recipeTitle,
          items: [
            {
              name: item.name || String(item),
              quantity: item.quantity || '',
            },
          ],
        }),
      });
      setAddedIngredients((prev) => new Set(prev).add(`${recipeTitle}-${item.name || item}`));
      success(`Added to shopping list!`);
    } catch (err) {
      error(err.message || 'Failed to add item to shopping list.');
    }
  };

  const changeServings = (title, delta) => {
    setServingsMap((prev) => {
      const current = prev[title] || 4;
      const next = Math.max(1, Math.min(16, current + delta));
      return { ...prev, [title]: next };
    });
  };

  const toggleExpand = (title) => {
    setExpandedCards((prev) => ({ ...prev, [title]: !prev[title] }));
  };

  const renderRecipeCard = (recipe, idx) => {
    if (!recipe) return null;
    const title = recipe.title || recipe.recipe_name || `Recipe ${idx + 1}`;
    const baseServings = recipe.servings ? parseInt(recipe.servings, 10) || 4 : 4;
    const currentServings = servingsMap[title] || baseServings;
    const isFav = favoritedTitles.has(title);
    const feedback = feedbackMap[title];
    const isExpanded = expandedCards[title] ?? true;
    const whyText = recipe.whyRecommended || recipe.why_recommended;
    const stepsList = recipe.steps || recipe.instructions || [];
    const timeLabel =
      recipe.cooking_time ||
      recipe.preparation_time ||
      (recipe.timeMinutes ? `${recipe.timeMinutes} min` : '');

    return (
      <div
        key={idx}
        className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-md p-6 sm:p-7 space-y-5 animate-fade-in transition-all"
      >
        {/* Header with Title and Badges */}
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-xl font-bold text-slate-900 dark:text-white">{title}</h3>
              {recipe.cuisine && (
                <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                  {recipe.cuisine}
                </span>
              )}
            </div>
            {recipe.description && (
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
                {recipe.description}
              </p>
            )}
            {whyText && (
              <div className="mt-2 text-xs font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50/70 dark:bg-emerald-950/40 p-2.5 rounded-xl border border-emerald-200/60 dark:border-emerald-800/40">
                ✨ <strong>Why recommended:</strong> {whyText}
              </div>
            )}
          </div>

          {/* Action buttons: Favorite, Like, Dislike */}
          <div className="flex items-center gap-1.5 self-end sm:self-start shrink-0">
            <button
              onClick={() => handleFeedback(recipe, 'like')}
              className={`p-2 rounded-xl border transition-colors ${
                feedback === 'like'
                  ? 'bg-emerald-100 border-emerald-300 text-emerald-700 dark:bg-emerald-950 dark:border-emerald-700 dark:text-emerald-300'
                  : 'border-slate-200 dark:border-slate-800 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
              title="Like this dish"
            >
              <ThumbsUp className="w-4 h-4" />
            </button>
            <button
              onClick={() => handleFeedback(recipe, 'dislike')}
              className={`p-2 rounded-xl border transition-colors ${
                feedback === 'dislike'
                  ? 'bg-rose-100 border-rose-300 text-rose-700 dark:bg-rose-950 dark:border-rose-700 dark:text-rose-300'
                  : 'border-slate-200 dark:border-slate-800 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
              title="Dislike this dish"
            >
              <ThumbsDown className="w-4 h-4" />
            </button>
            <button
              onClick={() => toggleFavorite(recipe)}
              className={`p-2 rounded-xl border transition-colors ${
                isFav
                  ? 'bg-amber-100 border-amber-300 text-amber-700 dark:bg-amber-950 dark:border-amber-700 dark:text-amber-300'
                  : 'border-slate-200 dark:border-slate-800 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
              title={isFav ? 'Remove favorite' : 'Save to favorites'}
            >
              <Bookmark className={`w-4 h-4 ${isFav ? 'fill-amber-500 text-amber-500' : ''}`} />
            </button>
          </div>
        </div>

        {/* Quick Meta Pills */}
        <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-100 dark:border-slate-800/80 text-xs text-slate-600 dark:text-slate-400">
          {timeLabel && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800">
              <Clock className="w-3.5 h-3.5 text-amber-500" />
              {timeLabel}
            </span>
          )}
          {recipe.calories > 0 && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800">
              🔥 {recipe.calories} kcal
            </span>
          )}
          {recipe.diet && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300">
              {recipe.diet}
            </span>
          )}
          {recipe.spiceLevel && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300">
              <Flame className="w-3.5 h-3.5 text-rose-500" />
              {recipe.spiceLevel} Spice
            </span>
          )}
          {recipe.region && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800">
              📍 {recipe.region}
            </span>
          )}
          {recipe.costLabel && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300">
              {recipe.costLabel}
            </span>
          )}
        </div>

        {/* Serving Scaler */}
        <div className="flex items-center justify-between p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-700/60">
          <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Servings Scaler: <span className="text-emerald-600 font-bold">{currentServings} people</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => changeServings(title, -1)}
              disabled={currentServings <= 1}
              className="p-1 rounded-lg border border-slate-300 dark:border-slate-600 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-30"
              aria-label="Decrease servings"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <span className="text-xs font-mono font-bold w-6 text-center">{currentServings}</span>
            <button
              onClick={() => changeServings(title, 1)}
              disabled={currentServings >= 16}
              className="p-1 rounded-lg border border-slate-300 dark:border-slate-600 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-30"
              aria-label="Increase servings"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Toggle Details */}
        <button
          onClick={() => toggleExpand(title)}
          className="w-full flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white pt-1"
        >
          <span>{isExpanded ? 'Hide Ingredients & Steps' : 'View Ingredients & Steps'}</span>
          {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>

        {isExpanded && (
          <div className="space-y-4 pt-2">
            {/* Ingredients */}
            {recipe.ingredients && (
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                  Ingredients ({currentServings} servings)
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {recipe.ingredients.map((ing, iIdx) => {
                    const ingName = typeof ing === 'string' ? ing : ing.item || ing.name || '';
                    const rawQty = typeof ing === 'string' ? '' : ing.qty ?? ing.quantity ?? '';
                    const unit = typeof ing === 'string' ? '' : ing.unit || '';
                    const baseQty = [rawQty, unit].filter(Boolean).join(' ');
                    const scaledQty = scaleQuantityString(rawQty, baseServings, currentServings);
                    const displayQty = [scaledQty, unit].filter(Boolean).join(' ') || baseQty;
                    const isAdded = addedIngredients.has(`${title}-${ingName}`);

                    return (
                      <div
                        key={iIdx}
                        className="flex items-center justify-between p-2 rounded-xl bg-slate-50/70 dark:bg-slate-800/40 text-xs"
                      >
                        <span className="text-slate-800 dark:text-slate-200">
                          {displayQty && <strong className="font-semibold">{displayQty} </strong>}
                          {ingName}
                        </span>
                        <button
                          onClick={() => handleAddToShoppingList({ name: ingName, quantity: displayQty }, title)}
                          disabled={isAdded}
                          title="Add to shopping list"
                          className={`p-1 rounded-lg transition-colors ${
                            isAdded
                              ? 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950'
                              : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                          }`}
                        >
                          {isAdded ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Instructions */}
            {stepsList.length > 0 && (
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                  Step-by-Step Instructions
                </h4>
                <ol className="space-y-2 text-xs text-slate-700 dark:text-slate-300">
                  {stepsList.map((step, sIdx) => (
                    <li key={sIdx} className="flex gap-2.5">
                      <span className="font-bold text-emerald-600 shrink-0">{sIdx + 1}.</span>
                      <span className="leading-relaxed">{step}</span>
                    </li>
                  ))}
                </ol>
              </div>
            )}

            {/* Serving Suggestions */}
            {recipe.serving_suggestions && recipe.serving_suggestions.length > 0 && (
              <div className="p-3 rounded-xl bg-amber-50/60 dark:bg-amber-950/30 border border-amber-200/50 dark:border-amber-900/30 text-xs">
                <span className="font-bold text-amber-900 dark:text-amber-200">Serving Suggestion: </span>
                <span className="text-amber-800 dark:text-amber-300">
                  {recipe.serving_suggestions.join(' • ')}
                </span>
              </div>
            )}

            {/* Allergy Disclaimer */}
            <div className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-[11px] text-slate-600 dark:text-slate-400">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              <span>
                <strong>Allergy Disclaimer:</strong> Always inspect raw ingredients carefully for your specific allergens.
              </span>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2.5">
            <UtensilsCrossed className="w-6 h-6 text-emerald-600" />
            Pakistani Recipes & Dining
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Grounded in authentic Pakistani heritage dishes, calibrated to your dietary preferences.
          </p>
        </div>

        {/* Tab switch */}
        <div className="flex rounded-xl bg-slate-200/80 dark:bg-slate-800 p-1 self-start sm:self-auto">
          <button
            onClick={() => setActiveTab('generate')}
            className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              activeTab === 'generate'
                ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
            }`}
          >
            AI Personalized
          </button>
          <button
            onClick={() => setActiveTab('catalog')}
            className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              activeTab === 'catalog'
                ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
            }`}
          >
            Recipe Library
          </button>
        </div>
      </div>

      {/* GENERATE TAB */}
      {activeTab === 'generate' && (
        <div className="space-y-6">
          {/* Generation Prompt Box */}
          <div className="p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-4">
            <div>
              <h3 className="font-bold text-sm text-slate-900 dark:text-white mb-1">
                Generate Grounded Recommendations
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Type what you crave (or leave empty to let AI match your profile). Gemini reranks authentic Pakistani recipes without hallucinating fake dishes.
              </p>
            </div>

            <form onSubmit={handleGenerate} className="flex flex-col sm:flex-row gap-3">
              <input
                type="text"
                value={promptInput}
                onChange={(e) => setPromptInput(e.target.value)}
                placeholder="E.g., high protein weekend dinner, quick vegetarian dal, or spicy chicken karahi"
                className="flex-1 px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all"
              />
              <button
                type="submit"
                disabled={generating}
                className="py-2.5 px-6 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white font-medium text-sm shadow-md shadow-emerald-600/20 disabled:opacity-50 transition-all flex items-center justify-center gap-2"
              >
                {generating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Searching & Scoring...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>Curate Recipes</span>
                  </>
                )}
              </button>
            </form>
          </div>

          {/* Results list */}
          {generating ? (
            <div className="py-16 flex flex-col items-center justify-center">
              <Loader2 className="w-8 h-8 text-emerald-600 animate-spin mb-3" />
              <p className="text-sm font-medium text-slate-500">
                Screening 115 Pakistani recipes against your dietary rules...
              </p>
            </div>
          ) : recommendations.length > 0 ? (
            <div className="space-y-6">
              {retrievalMeta && (
                <div className="flex items-center justify-between text-xs text-slate-500 px-1">
                  <span>
                    Matched {retrievalMeta.retrievalHits || recommendations.length} candidate recipes from grounded database
                  </span>
                  {retrievalMeta.cached && <span className="font-medium text-emerald-600">⚡ Cached response</span>}
                </div>
              )}
              {recommendations.map((rec, i) => renderRecipeCard(rec, i))}
            </div>
          ) : (
            <div className="p-12 text-center rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
              <UtensilsCrossed className="w-10 h-10 text-slate-400 mx-auto mb-3" />
              <h3 className="font-bold text-sm text-slate-900 dark:text-white">Ready to recommend</h3>
              <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                Click &ldquo;Curate Recipes&rdquo; above to get dishes tailored to your saved dietary preferences.
              </p>
            </div>
          )}
        </div>
      )}

      {/* CATALOG TAB */}
      {activeTab === 'catalog' && (
        <div className="space-y-6">
          {/* Filter Bar */}
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && loadCatalog()}
                placeholder="Search recipe by name or ingredient..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              />
            </div>

            <select
              value={selectedDiet}
              onChange={(e) => setSelectedDiet(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            >
              <option value="">All Diets</option>
              <option value="Halal">Halal</option>
              <option value="Vegetarian">Vegetarian</option>
              <option value="Pescatarian">Pescatarian</option>
              <option value="Vegan">Vegan</option>
            </select>

            <select
              value={selectedSpice}
              onChange={(e) => setSelectedSpice(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            >
              <option value="">All Spice Levels</option>
              <option value="Mild">Mild</option>
              <option value="Medium">Medium</option>
              <option value="Hot">Hot</option>
            </select>

            <button
              onClick={loadCatalog}
              className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-700 text-white font-medium text-xs transition-colors flex items-center gap-1.5"
            >
              <Filter className="w-3.5 h-3.5" /> Filter
            </button>
          </div>

          {catalogLoading ? (
            <div className="py-16 flex flex-col items-center justify-center">
              <Loader2 className="w-8 h-8 text-emerald-600 animate-spin mb-3" />
              <p className="text-sm font-medium text-slate-500">Loading recipe library...</p>
            </div>
          ) : catalogRecipes.length > 0 ? (
            <div className="space-y-6">
              {catalogRecipes.map((rec, i) => renderRecipeCard(rec, i))}
            </div>
          ) : (
            <div className="p-12 text-center rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
              <p className="text-xs text-slate-500">No recipes matched your search criteria.</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
