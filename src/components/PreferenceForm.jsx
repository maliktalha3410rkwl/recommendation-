import React from 'react';
import {
  RotateCcw,
  Clock,
  Banknote,
  ShieldAlert,
  Globe,
  Salad,
  Shirt,
  Calendar,
  Palette,
  Briefcase,
  MapPin,
  Users,
} from 'lucide-react';
import { PREFERENCE_OPTIONS } from '../utils/constants';

const FREE_TEXT_PLACEHOLDERS = {
  recipes: 'e.g. ghar mein chicken, chawal, dahi hai, 4 log, spicy kuch banao',
  fashion: 'e.g. Eid pe jaana hai, pastel lawn, Rs 8,000 tak, Karachi heat',
  travel: 'e.g. family trip Hunza, 5 din, mid-range hotels, kids ke saath',
};

export default function PreferenceForm({
  category,
  preferences,
  freeText = '',
  onFreeTextChange,
  onChange,
  onSubmit,
  onReset,
  isLoading,
}) {
  const currentCategoryOptions = PREFERENCE_OPTIONS[category] || PREFERENCE_OPTIONS.recipes;

  const handleChange = (field, value) => {
    onChange({
      ...preferences,
      [field]: value,
    });
  };

  return (
    <form
      onSubmit={onSubmit}
      className="bg-white border border-white rounded-3xl p-5 sm:p-7 shadow-[0_16px_40px_rgba(123,92,255,0.1)]"
    >
      <div className="flex items-center justify-between pb-5 mb-5 border-b border-line">
        <div>
          <h2 className="font-serif text-2xl text-ink capitalize">
            {category}
          </h2>
          <p className="text-sm text-mute mt-0.5">
            Narrow it down. The list follows these.
          </p>
        </div>
        <button
          type="button"
          onClick={onReset}
          className="inline-flex items-center gap-1.5 text-sm text-mute hover:text-ink"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Reset</span>
        </button>
      </div>

      {/* Dynamic Fields for Recipes */}
      {category === 'recipes' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          <div>
            <label className="flex items-center gap-1.5 text-xs tracking-[0.14em] uppercase text-mute mb-2">
              <Salad className="w-4 h-4 text-mute" />
              Dietary Preference
            </label>
            <select
              value={preferences.diet || ''}
              onChange={(e) => handleChange('diet', e.target.value)}
              className="field cursor-pointer"
            >
              {currentCategoryOptions.diet.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="flex items-center gap-1.5 text-xs tracking-[0.14em] uppercase text-mute mb-2">
              <Globe className="w-4 h-4 text-mute" />
              Cuisine Style
            </label>
            <select
              value={preferences.cuisine || ''}
              onChange={(e) => handleChange('cuisine', e.target.value)}
              className="field cursor-pointer"
            >
              {currentCategoryOptions.cuisine.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="flex items-center gap-1.5 text-xs tracking-[0.14em] uppercase text-mute mb-2">
              <Clock className="w-4 h-4 text-mute" />
              Cooking Time
            </label>
            <select
              value={preferences.cookingTime || ''}
              onChange={(e) => handleChange('cookingTime', e.target.value)}
              className="field cursor-pointer"
            >
              {currentCategoryOptions.cookingTime.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="flex items-center gap-1.5 text-xs tracking-[0.14em] uppercase text-mute mb-2">
              <ShieldAlert className="w-4 h-4 text-mute" />
              Allergies / Restrictions
            </label>
            <select
              value={preferences.allergies || ''}
              onChange={(e) => handleChange('allergies', e.target.value)}
              className="field cursor-pointer"
            >
              {currentCategoryOptions.allergies.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2 lg:col-span-2">
            <label className="flex items-center gap-1.5 text-xs tracking-[0.14em] uppercase text-mute mb-2">
              <Banknote className="w-4 h-4 text-mute" />
              Ingredients Budget
            </label>
            <div className="grid grid-cols-3 gap-2">
              {currentCategoryOptions.budget.map((item) => (
                <button
                  type="button"
                  key={item}
                  onClick={() => handleChange('budget', item)}
                  className={preferences.budget === item ? 'choice-on' : 'choice'}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Dynamic Fields for Fashion */}
      {category === 'fashion' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          <div className="sm:col-span-2 lg:col-span-3">
            <label className="flex items-center gap-1.5 text-xs tracking-[0.14em] uppercase text-mute mb-2">
              <Users className="w-4 h-4 text-mute" />
              Fashion For
            </label>
            <div className="grid grid-cols-2 max-w-xs gap-2">
              {currentCategoryOptions.audience.map((item) => (
                <button
                  type="button"
                  key={item}
                  onClick={() => handleChange('audience', item)}
                  className={preferences.audience === item ? 'choice-on' : 'choice'}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="flex items-center gap-1.5 text-xs tracking-[0.14em] uppercase text-mute mb-2">
              <Shirt className="w-4 h-4 text-mute" />
              Style & Aesthetic
            </label>
            <select
              value={preferences.style || ''}
              onChange={(e) => handleChange('style', e.target.value)}
              className="field cursor-pointer"
            >
              {currentCategoryOptions.style.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="flex items-center gap-1.5 text-xs tracking-[0.14em] uppercase text-mute mb-2">
              <Briefcase className="w-4 h-4 text-mute" />
              Occasion
            </label>
            <select
              value={preferences.occasion || ''}
              onChange={(e) => handleChange('occasion', e.target.value)}
              className="field cursor-pointer"
            >
              {currentCategoryOptions.occasion.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="flex items-center gap-1.5 text-xs tracking-[0.14em] uppercase text-mute mb-2">
              <Calendar className="w-4 h-4 text-mute" />
              Season
            </label>
            <select
              value={preferences.season || ''}
              onChange={(e) => handleChange('season', e.target.value)}
              className="field cursor-pointer"
            >
              {currentCategoryOptions.season.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="flex items-center gap-1.5 text-xs tracking-[0.14em] uppercase text-mute mb-2">
              <Palette className="w-4 h-4 text-mute" />
              Color Palette
            </label>
            <select
              value={preferences.colors || ''}
              onChange={(e) => handleChange('colors', e.target.value)}
              className="field cursor-pointer"
            >
              {currentCategoryOptions.colors.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2 lg:col-span-2">
            <label className="flex items-center gap-1.5 text-xs tracking-[0.14em] uppercase text-mute mb-2">
              <Banknote className="w-4 h-4 text-mute" />
              Wardrobe Budget
            </label>
            <div className="grid grid-cols-3 gap-2">
              {currentCategoryOptions.budget.map((item) => (
                <button
                  type="button"
                  key={item}
                  onClick={() => handleChange('budget', item)}
                  className={preferences.budget === item ? 'choice-on' : 'choice'}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Dynamic Fields for Travel */}
      {category === 'travel' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-2 gap-5">
          <div>
            <label className="flex items-center gap-1.5 text-xs tracking-[0.14em] uppercase text-mute mb-2">
              <Globe className="w-4 h-4 text-mute" />
              Trip Scope
            </label>
            <div className="grid grid-cols-2 gap-2">
              {currentCategoryOptions.tripScope.map((item) => (
                <button
                  type="button"
                  key={item}
                  onClick={() => {
                    const destinationType = item === 'International'
                      ? 'Europe City Break'
                      : 'Historic Pakistani City';
                    onChange({
                      ...preferences,
                      tripScope: item,
                      destinationType,
                    });
                  }}
                  className={preferences.tripScope === item ? 'choice-on' : 'choice'}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="flex items-center gap-1.5 text-xs tracking-[0.14em] uppercase text-mute mb-2">
              <MapPin className="w-4 h-4 text-mute" />
              Destination Type
            </label>
            <select
              value={preferences.destinationType || ''}
              onChange={(e) => handleChange('destinationType', e.target.value)}
              className="field cursor-pointer"
            >
              {(preferences.tripScope === 'International'
                ? currentCategoryOptions.internationalDestinations
                : currentCategoryOptions.domesticDestinations
              ).map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="flex items-center gap-1.5 text-xs tracking-[0.14em] uppercase text-mute mb-2">
              <Clock className="w-4 h-4 text-mute" />
              Trip Duration
            </label>
            <select
              value={preferences.days || ''}
              onChange={(e) => handleChange('days', e.target.value)}
              className="field cursor-pointer"
            >
              {currentCategoryOptions.days.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="flex items-center gap-1.5 text-xs tracking-[0.14em] uppercase text-mute mb-2">
              <Users className="w-4 h-4 text-mute" />
              Travel Style & Companions
            </label>
            <select
              value={preferences.travelStyle || ''}
              onChange={(e) => handleChange('travelStyle', e.target.value)}
              className="field cursor-pointer"
            >
              {currentCategoryOptions.travelStyle.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="flex items-center gap-1.5 text-xs tracking-[0.14em] uppercase text-mute mb-2">
              <Banknote className="w-4 h-4 text-mute" />
              Travel Budget Level
            </label>
            <div className="grid grid-cols-3 gap-2">
              {currentCategoryOptions.budget.map((item) => (
                <button
                  type="button"
                  key={item}
                  onClick={() => handleChange('budget', item)}
                  className={preferences.budget === item ? 'choice-on' : 'choice'}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Free-text request next to dropdowns */}
      <div className="mt-6">
        <label className="flex items-center gap-1.5 text-xs tracking-[0.14em] uppercase text-mute mb-2">
          Extra details (optional)
        </label>
        <textarea
          value={freeText}
          onChange={(e) => onFreeTextChange?.(e.target.value)}
          rows={3}
          placeholder={FREE_TEXT_PLACEHOLDERS[category] || FREE_TEXT_PLACEHOLDERS.recipes}
          className="field w-full min-h-[5.5rem] resize-y"
          disabled={isLoading}
        />
      </div>

      {/* Submit CTA */}
      <div className="mt-7 pt-5 border-t border-line flex flex-col sm:flex-row items-center justify-between gap-4">
        <p className="text-sm text-mute text-center sm:text-left">
          Three suggestions tailored to your preferences.
        </p>
        <button
          type="submit"
          disabled={isLoading}
          className="w-full sm:w-auto px-6 py-3 rounded-full bg-violet hover:bg-ink text-white text-sm font-bold transition inline-flex items-center justify-center gap-2 disabled:opacity-50 shadow-[0_8px_20px_rgba(123,92,255,0.35)]"
        >
          {isLoading ? (
            <>
              <div className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
              <span>Working…</span>
            </>
          ) : (
              <span>Generate recommendations</span>
          )}
        </button>
      </div>
    </form>
  );
}
