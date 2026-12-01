import React, { useState } from 'react';
import { Send } from 'lucide-react';

const SUGGESTIONS = {
  recipes: [
    'Make it cheaper & use budget pantry staples',
    'Ready in under 15 minutes',
    'Make it vegetarian / plant-based',
    'Add extra spice & bold aromatics',
    'One-pot / easy cleanup',
  ],
  fashion: [
    'Keep it strictly under Rs 10,000',
    'Make it more casual / everyday',
    'Add layers suitable for cooler weather',
    'Incorporate brighter accent colors',
    'Make it suitable for walking / commuting',
  ],
  travel: [
    'More budget-friendly & backpacker focus',
    'Include hidden non-touristy gems',
    'Relaxed itinerary with fewer stops',
    'More foodie & night-market highlights',
    'Add romantic sunset viewpoints',
  ],
};

export default function RefinementBox({
  category,
  onRefine,
  isRefining,
}) {
  const [input, setInput] = useState('');

  const quickPills = SUGGESTIONS[category] || SUGGESTIONS.recipes;

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!input.trim() || isRefining) return;
    onRefine(input.trim());
    setInput('');
  };

  const handlePillClick = (suggestion) => {
    if (isRefining) return;
    onRefine(suggestion);
  };

  return (
    <div className="rounded-3xl bg-white p-5 sm:p-6 shadow-[0_12px_30px_rgba(42,24,72,0.08)]">
      <h3 className="font-serif text-2xl font-bold text-ink">Refine recommendations</h3>
      <p className="text-sm text-mute mt-1 mb-4 max-w-xl">
        Describe how you would like the results changed.
      </p>

      <div className="flex flex-wrap gap-2 mb-4">
        {quickPills.map((pill, idx) => (
          <button
            key={idx}
            type="button"
            disabled={isRefining}
            onClick={() => handlePillClick(pill)}
            className="text-sm font-semibold px-3 py-1.5 rounded-full bg-violet/10 text-ink hover:bg-lime disabled:opacity-40"
          >
            {pill}
          </button>
        ))}
      </div>

      <form onSubmit={handleSubmit} className="flex items-center gap-3 rounded-full bg-paper px-4 py-2">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={isRefining}
          placeholder={`What should change about these ${category}?`}
          className="flex-1 bg-transparent text-sm text-ink placeholder:text-mute outline-none disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={!input.trim() || isRefining}
          className="rounded-full bg-ink text-white text-sm font-bold px-4 py-2 disabled:opacity-30 inline-flex items-center gap-1.5"
        >
          {isRefining ? 'Working…' : 'Rewrite'}
          {!isRefining && <Send className="w-3.5 h-3.5" />}
        </button>
      </form>
    </div>
  );
}
