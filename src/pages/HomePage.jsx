import React, { useRef, useState } from 'react';
import {
  RefreshCw,
  AlertTriangle,
  Sparkles,
} from 'lucide-react';
import CategorySelector from '../components/CategorySelector';
import PreferenceForm from '../components/PreferenceForm';
import RecommendationCard from '../components/RecommendationCard';
import RefinementBox from '../components/RefinementBox';
import LoadingSkeleton from '../components/LoadingSkeleton';
import Toast from '../components/Toast';
import { DEFAULT_PREFERENCES } from '../utils/constants';
import {
  getFeedbackHistory,
  getCompactFeedback,
  toggleFeedback,
  saveRecommendation,
  isRecommendationSaved,
  removeSavedRecommendationByMatch,
  listIncludesTitle,
} from '../utils/storage';
import { generateRecommendations } from '../services/aiService';
import { fallbackBannerMessage, normalizeRecommendations } from '../utils/recommendations';

export default function HomePage({ onSavedUpdated }) {
  const [activeCategory, setActiveCategory] = useState('recipes');
  const [preferences, setPreferences] = useState(DEFAULT_PREFERENCES.recipes);
  const [freeText, setFreeText] = useState('');
  const [recommendations, setRecommendations] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isRefining, setIsRefining] = useState(false);
  const [error, setError] = useState(null);
  const [toast, setToast] = useState(null);
  const [lastRequest, setLastRequest] = useState(null);
  const [retrievalFallback, setRetrievalFallback] = useState(false);
  const [retrievalFallbackReason, setRetrievalFallbackReason] = useState(null);
  const requestRef = useRef(0);
  const abortRef = useRef(null);

  const [feedback, setFeedback] = useState(() => getFeedbackHistory('recipes'));

  const [feedbackStats, setFeedbackStats] = useState(() => ({
    recipes: {
      liked: getFeedbackHistory('recipes').liked.length,
      disliked: getFeedbackHistory('recipes').disliked.length,
    },
    fashion: {
      liked: getFeedbackHistory('fashion').liked.length,
      disliked: getFeedbackHistory('fashion').disliked.length,
    },
    travel: {
      liked: getFeedbackHistory('travel').liked.length,
      disliked: getFeedbackHistory('travel').disliked.length,
    },
  }));

  const refreshFeedbackStats = () => {
    setFeedbackStats({
      recipes: {
        liked: getFeedbackHistory('recipes').liked.length,
        disliked: getFeedbackHistory('recipes').disliked.length,
      },
      fashion: {
        liked: getFeedbackHistory('fashion').liked.length,
        disliked: getFeedbackHistory('fashion').disliked.length,
      },
      travel: {
        liked: getFeedbackHistory('travel').liked.length,
        disliked: getFeedbackHistory('travel').disliked.length,
      },
    });
  };

  const handleSelectCategory = (cat) => {
    if (cat === activeCategory) return;
    requestRef.current += 1;
    abortRef.current?.abort();
    setIsLoading(false);
    setIsRefining(false);
    setActiveCategory(cat);
    setPreferences(DEFAULT_PREFERENCES[cat]);
    setFreeText('');
    setFeedback(getFeedbackHistory(cat));
    setRecommendations(null);
    setError(null);
    setLastRequest(null);
    setRetrievalFallback(false);
    setRetrievalFallbackReason(null);
  };

  const handleResetPreferences = () => {
    setPreferences(DEFAULT_PREFERENCES[activeCategory]);
    setFreeText('');
    showToast(`Reset ${activeCategory} preferences to default`, 'info');
  };

  const showToast = (message, type = 'success') => {
    setToast({ message, type });
  };

  const handleGenerate = async (e, options = {}) => {
    if (e && e.preventDefault) e.preventDefault();

    const {
      freeTextOverride,
      refining = false,
      category: categoryOverride,
      preferences: preferencesOverride,
      feedback: feedbackOverride,
    } = options;

    const requestId = ++requestRef.current;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const requestCategory = categoryOverride || activeCategory;
    const requestPreferences = preferencesOverride || preferences;
    const requestFreeText =
      freeTextOverride !== undefined ? String(freeTextOverride) : freeText;
    const requestFeedback =
      feedbackOverride || getCompactFeedback(requestCategory);

    const payload = {
      category: requestCategory,
      preferences: requestPreferences,
      freeText: requestFreeText,
      feedback: requestFeedback,
    };

    setLastRequest(payload);
    setError(null);
    if (refining) {
      setIsRefining(true);
    } else {
      setIsLoading(true);
    }

    try {
      const data = await generateRecommendations({
        ...payload,
        signal: controller.signal,
      });

      if (requestId !== requestRef.current) return;

      const results = normalizeRecommendations(data.recommendations, requestCategory);
      if (results.length === 0) {
        throw new Error('No usable recommendations were returned.');
      }

      setRecommendations(results);
      setRetrievalFallback(Boolean(data.retrievalFallback));
      setRetrievalFallbackReason(data.retrievalFallbackReason || null);
      setError(null);
      if (data.retrievalFallback && requestCategory === 'recipes') {
        showToast(fallbackBannerMessage(data.retrievalFallbackReason), 'info');
      } else if (refining) {
        showToast('Recommendations refined based on your feedback!', 'success');
      } else {
        showToast(`Generated ${results.length} tailored ${requestCategory} recommendations!`, 'success');
      }
    } catch (err) {
      if (requestId !== requestRef.current || err?.name === 'AbortError') return;
      console.error(err);
      setError(err.message || 'An error occurred while generating recommendations.');
    } finally {
      if (requestId === requestRef.current) {
        setIsLoading(false);
        setIsRefining(false);
      }
    }
  };

  const handleRetry = () => {
    if (!lastRequest) {
      handleGenerate(null);
      return;
    }
    handleGenerate(null, {
      category: lastRequest.category,
      preferences: lastRequest.preferences,
      freeTextOverride: lastRequest.freeText || '',
      feedback: lastRequest.feedback,
    });
  };

  const handleRegenerate = () => {
    handleGenerate(null);
  };

  const handleToggleLike = (item) => {
    const updated = toggleFeedback(activeCategory, item, 'like');
    setFeedback(updated);
    refreshFeedbackStats();
    const title = typeof item === 'string' ? item : item?.title;
    const isNowLiked = listIncludesTitle(updated.liked, title);
    if (isNowLiked) {
      showToast(`Liked "${title}". Future results will lean this way.`, 'success');
    } else {
      showToast(`Removed like for "${title}"`, 'info');
    }
  };

  const handleToggleDislike = (item) => {
    const updated = toggleFeedback(activeCategory, item, 'dislike');
    setFeedback(updated);
    refreshFeedbackStats();
    const title = typeof item === 'string' ? item : item?.title;
    const isNowDisliked = listIncludesTitle(updated.disliked, title);
    if (isNowDisliked) {
      showToast(`Disliked "${title}". Similar ideas will be avoided.`, 'info');
    } else {
      showToast(`Removed dislike for "${title}"`, 'info');
    }
  };

  const handleToggleSave = (item) => {
    const saved = isRecommendationSaved(item.title, activeCategory);
    if (saved) {
      removeSavedRecommendationByMatch(item.title, activeCategory);
      if (onSavedUpdated) onSavedUpdated();
      showToast(`Removed "${item.title}" from your collection`, 'info');
      return;
    }
    saveRecommendation(item, activeCategory);
    if (onSavedUpdated) onSavedUpdated();
    showToast(`Saved "${item.title}" to your collection!`, 'success');
  };

  const handleRefine = (instruction) => {
    handleGenerate(null, {
      freeTextOverride: instruction.trim(),
      refining: true,
    });
  };

  const showEmpty = !isLoading && !error && !recommendations;
  const softNutritionDiet =
    activeCategory === 'recipes' &&
    ['Keto / Low-Carb', 'Paleo', 'High-Protein'].includes(lastRequest?.preferences?.diet)
      ? lastRequest.preferences.diet
      : null;

  return (
    <div className="space-y-12 pb-16">
      <section className="max-w-3xl">
        <h1 className="font-serif text-4xl sm:text-6xl font-bold text-ink leading-[0.95]">
          Personalized recommendations
        </h1>
        <p className="mt-5 text-base sm:text-lg text-mute leading-relaxed max-w-xl">
          Explore tailored ideas for recipes, fashion, and travel based on your preferences.
        </p>
      </section>

      <section className="space-y-4">
        <div className="flex items-end justify-between gap-4">
          <h2 className="font-serif text-2xl font-bold text-ink">Choose a category</h2>
          {(feedback.liked.length > 0 || feedback.disliked.length > 0) && (
            <span className="text-sm text-mute">
              {feedback.liked.length} liked · {feedback.disliked.length} disliked
            </span>
          )}
        </div>

        <CategorySelector
          activeCategory={activeCategory}
          onSelectCategory={handleSelectCategory}
          feedbackStats={feedbackStats}
        />
      </section>

      <section className="space-y-4">
        <h2 className="font-serif text-2xl font-bold text-ink">Set your preferences</h2>

        <PreferenceForm
          category={activeCategory}
          preferences={preferences}
          freeText={freeText}
          onFreeTextChange={setFreeText}
          onChange={setPreferences}
          onSubmit={handleGenerate}
          onReset={handleResetPreferences}
          isLoading={isLoading || isRefining}
        />
      </section>

      {error && (
        <section className="p-5 rounded-3xl border-2 border-accent/30 bg-white text-ink">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-4 h-4 text-accent mt-0.5 shrink-0" />
            <div className="flex-1">
              <h3 className="font-serif text-xl mb-1">Couldn’t generate recommendations</h3>
              <p className="text-sm text-mute leading-relaxed mb-4">{error}</p>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleRetry}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-violet text-white text-sm font-semibold hover:bg-ink transition"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Retry
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {isLoading && (
        <section className="space-y-4 pt-4">
          <LoadingSkeleton _category={activeCategory} />
        </section>
      )}

      {showEmpty && (
        <section className="rounded-3xl bg-white/80 border border-line px-6 py-10 text-center">
          <Sparkles className="w-8 h-8 text-violet mx-auto mb-3" />
          <h3 className="font-serif text-2xl font-bold text-ink">No recommendations yet</h3>
          <p className="text-sm text-mute mt-2 max-w-md mx-auto leading-relaxed">
            Set your preferences, add optional free-text details, then generate three tailored suggestions.
          </p>
        </section>
      )}

      {recommendations && !isLoading && (
        <section className="space-y-6 pt-2">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <h2 className="font-serif text-3xl font-bold text-ink">Recommendations</h2>
              <p className="text-sm text-mute mt-1">
                {recommendations.length} personalized suggestions.
              </p>
              {retrievalFallback && activeCategory === 'recipes' && (
                <p
                  role="status"
                  data-testid="fallback-banner"
                  className="text-sm text-ink mt-2 rounded-2xl bg-white/90 border border-violet/30 px-4 py-3 max-w-xl"
                >
                  {fallbackBannerMessage(retrievalFallbackReason)}
                </p>
              )}
              {softNutritionDiet && (
                <p className="text-xs text-mute mt-2">
                  Note: {softNutritionDiet} is used as a soft culinary preference — nutrition macros are not verified.
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={handleRegenerate}
              disabled={isRefining}
              className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-semibold text-ink shadow-sm hover:bg-lime disabled:opacity-40"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Generate again</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {recommendations.map((item, idx) => (
              <RecommendationCard
                key={`${item.title}-${idx}`}
                item={item}
                category={activeCategory}
                isLiked={listIncludesTitle(feedback.liked, item.title)}
                isDisliked={listIncludesTitle(feedback.disliked, item.title)}
                isSaved={isRecommendationSaved(item.title, activeCategory)}
                onToggleLike={handleToggleLike}
                onToggleDislike={handleToggleDislike}
                onToggleSave={handleToggleSave}
              />
            ))}
          </div>

          <div className="pt-2 space-y-3">
            {isRefining && (
              <div className="text-sm text-mute flex items-center gap-2">
                <RefreshCw className="w-4 h-4 text-amber-600 animate-spin" />
                <span>Refining recommendations…</span>
              </div>
            )}
            <RefinementBox
              category={activeCategory}
              onRefine={handleRefine}
              isRefining={isRefining}
            />
          </div>
        </section>
      )}

      <Toast
        message={toast?.message}
        type={toast?.type}
        onClose={() => setToast(null)}
      />
    </div>
  );
}
