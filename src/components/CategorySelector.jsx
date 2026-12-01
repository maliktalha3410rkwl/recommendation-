import React from 'react';

const CATEGORIES = [
  {
    id: 'recipes',
    name: 'Recipes',
    description: 'Meals that match your time, diet, and budget.',
    active: 'bg-lime text-ink',
    idle: 'bg-white text-ink hover:bg-lime/40',
  },
  {
    id: 'fashion',
    name: 'Fashion',
    description: 'Outfits for the occasion, season, and budget.',
    active: 'bg-accent text-white',
    idle: 'bg-white text-ink hover:bg-accent/15',
  },
  {
    id: 'travel',
    name: 'Travel',
    description: 'Trips planned around your pace, interests, and budget.',
    active: 'bg-cyan text-ink',
    idle: 'bg-white text-ink hover:bg-cyan/40',
  },
];

export default function CategorySelector({ activeCategory, onSelectCategory, feedbackStats = {} }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      {CATEGORIES.map((cat) => {
        const isActive = activeCategory === cat.id;
        const stats = feedbackStats[cat.id] || { liked: 0, disliked: 0 };
        const hasHistory = stats.liked > 0 || stats.disliked > 0;

        return (
          <button
            key={cat.id}
            type="button"
            onClick={() => onSelectCategory(cat.id)}
            className={`text-left rounded-3xl p-5 sm:p-6 transition shadow-[0_10px_24px_rgba(42,24,72,0.06)] ${
              isActive ? cat.active : cat.idle
            }`}
          >
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-serif text-3xl font-bold leading-none">{cat.name}</h3>
              {hasHistory && (
                <span className={`text-xs font-semibold rounded-full px-2.5 py-1 ${isActive ? 'bg-white/35' : 'bg-violet/10 text-violet'}`}>
                  {stats.liked} liked
                </span>
              )}
            </div>
            <p className={`text-sm mt-3 leading-relaxed ${isActive ? 'opacity-80' : 'text-mute'}`}>
              {cat.description}
            </p>
          </button>
        );
      })}
    </div>
  );
}
