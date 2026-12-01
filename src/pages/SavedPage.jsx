import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bookmark,
  Trash2,
  Search,
  Utensils,
  Shirt,
  MapPin,
  ArrowRight,
} from 'lucide-react';
import RecommendationCard from '../components/RecommendationCard';
import TasteProfileCard from '../components/TasteProfileCard';
import Toast from '../components/Toast';
import {
  getSavedRecommendations,
  removeSavedRecommendation,
  clearSavedRecommendations,
  getAllFeedbackForTasteProfile,
  buildTasteProfileHash,
  getCachedTasteProfile,
  setCachedTasteProfile,
  hasEnoughReactionsForProfile,
  getReactionScore,
} from '../utils/storage';
import { generateTasteProfile } from '../services/aiService';
import { toLines } from '../utils/recommendations';

export default function SavedPage({ onSavedUpdated }) {
  const [savedItems, setSavedItems] = useState(() => getSavedRecommendations());
  const [selectedFilter, setSelectedFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [toast, setToast] = useState(null);

  const [tasteProfile, setTasteProfile] = useState(null);
  const [tasteLoading, setTasteLoading] = useState(false);
  const [tasteError, setTasteError] = useState(null);
  const [enoughReactions, setEnoughReactions] = useState(() => hasEnoughReactionsForProfile());
  const tasteAbortRef = useRef(null);
  const tasteRequestRef = useRef(0);

  const showToast = (message, type = 'success') => {
    setToast({ message, type });
  };

  const loadTasteProfile = useCallback(async ({ force = false } = {}) => {
    const enough = hasEnoughReactionsForProfile();
    setEnoughReactions(enough);
    if (!enough) {
      setTasteProfile(null);
      setTasteError(null);
      setTasteLoading(false);
      return;
    }

    const payload = getAllFeedbackForTasteProfile();
    const hash = buildTasteProfileHash(payload);
    const cached = getCachedTasteProfile();

    if (!force && cached?.hash === hash && cached?.profile) {
      setTasteProfile(cached.profile);
      setTasteError(null);
      setTasteLoading(false);
      return;
    }

    const requestId = ++tasteRequestRef.current;
    tasteAbortRef.current?.abort();
    const controller = new AbortController();
    tasteAbortRef.current = controller;

    setTasteLoading(true);
    setTasteError(null);

    try {
      const profile = await generateTasteProfile({
        ...payload,
        signal: controller.signal,
      });
      if (requestId !== tasteRequestRef.current) return;
      setCachedTasteProfile(hash, profile);
      setTasteProfile(profile);
    } catch (err) {
      if (requestId !== tasteRequestRef.current || err?.name === 'AbortError') return;
      console.error(err);
      setTasteError(err.message || 'Could not build your taste profile.');
      if (cached?.profile) setTasteProfile(cached.profile);
    } finally {
      if (requestId === tasteRequestRef.current) {
        setTasteLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    loadTasteProfile({ force: false });
    return () => {
      tasteAbortRef.current?.abort();
    };
  }, [loadTasteProfile, savedItems.length]);

  const handleDelete = (id) => {
    const itemToDelete = savedItems.find((i) => i.id === id);
    const updated = removeSavedRecommendation(id);
    setSavedItems(updated);
    if (onSavedUpdated) onSavedUpdated();
    showToast(`Removed "${itemToDelete?.title || 'item'}" from your collection`, 'info');
  };

  const handleClearAll = () => {
    if (window.confirm('Are you sure you want to clear all saved recommendations?')) {
      clearSavedRecommendations();
      setSavedItems([]);
      if (onSavedUpdated) onSavedUpdated();
      showToast('Cleared all saved items', 'info');
    }
  };

  const filteredItems = savedItems.filter((item) => {
    const matchesCategory =
      selectedFilter === 'all' || item.category === selectedFilter;
    const query = searchQuery.toLowerCase();
    const matchesSearch =
      !query ||
      [item.title, item.description, item.whyRecommended, ...toLines(item.details), ...toLines(item.tips)]
        .join(' ')
        .toLowerCase()
        .includes(query);

    return matchesCategory && matchesSearch;
  });

  const counts = {
    all: savedItems.length,
    recipes: savedItems.filter((i) => i.category === 'recipes').length,
    fashion: savedItems.filter((i) => i.category === 'fashion').length,
    travel: savedItems.filter((i) => i.category === 'travel').length,
  };

  const reactionScore = getReactionScore();

  return (
    <div className="space-y-8 pb-16">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 max-w-3xl">
        <div>
          <h1 className="font-serif text-4xl sm:text-5xl font-bold text-ink leading-none">Saved recommendations</h1>
          <p className="text-mute mt-3 max-w-md">
            The recipes, outfits, and trips you decided to hold onto.
          </p>
        </div>

        {savedItems.length > 0 && (
          <button
            onClick={handleClearAll}
            className="inline-flex items-center gap-1.5 text-sm text-accent hover:text-accent-dark"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear {savedItems.length}
          </button>
        )}
      </div>

      <TasteProfileCard
        profile={tasteProfile}
        isLoading={tasteLoading}
        error={tasteError}
        onRefresh={() => loadTasteProfile({ force: true })}
        empty={!enoughReactions}
        emptyMessage={`Like, dislike, or save a few items first (weighted score ${reactionScore.score}/3). Likes and dislikes count more than saves.`}
      />

      {savedItems.length > 0 && (
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 border-b border-line pb-4">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'all', label: 'All Saved', count: counts.all, icon: Bookmark },
              { id: 'recipes', label: 'Recipes', count: counts.recipes, icon: Utensils },
              { id: 'fashion', label: 'Fashion', count: counts.fashion, icon: Shirt },
              { id: 'travel', label: 'Travel', count: counts.travel, icon: MapPin },
            ].map((tab) => {
              const Icon = tab.icon;
              const isActive = selectedFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setSelectedFilter(tab.id)}
                  className={`flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-semibold transition ${
                    isActive
                      ? 'bg-ink text-white'
                      : 'bg-white text-ink hover:bg-lime'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                  <span className="text-xs tabular-nums text-mute">
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="relative max-w-xs w-full">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search saved items..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-4 py-2 bg-transparent border-b border-line text-sm outline-none focus:border-ink"
            />
          </div>
        </div>
      )}

      {filteredItems.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 animate-in fade-in">
          {filteredItems.map((item) => (
            <RecommendationCard
              key={item.id}
              item={item}
              category={item.category}
              isSavedView={true}
              onDelete={handleDelete}
            />
          ))}
        </div>
      ) : (
        <div className="max-w-md py-10">
          <h2 className="font-serif text-3xl text-ink mb-2">
            {savedItems.length === 0 ? 'Nothing saved yet' : 'Nothing matches'}
          </h2>
          <p className="text-mute leading-relaxed mb-6">
            {savedItems.length === 0
              ? 'When a recommendation is worth keeping, save it and it will wait here.'
              : 'Try a different word, or show every category.'}
          </p>
          <Link to="/" className="text-sm text-ink border-b border-ink pb-0.5 inline-flex items-center gap-2">
            <span>Back to the list</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      )}

      <Toast
        message={toast?.message}
        type={toast?.type}
        onClose={() => setToast(null)}
      />
    </div>
  );
}
