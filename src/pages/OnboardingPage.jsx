import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  UtensilsCrossed,
  Sparkles,
  Compass,
  ArrowRight,
  ArrowLeft,
  Check,
  Loader2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { authService } from '../services/authService';

const ALLERGIES_LIST = [
  'Nuts',
  'Dairy',
  'Gluten',
  'Egg',
  'Shellfish',
  'Soy',
  'Fish',
];

export default function OnboardingPage() {
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);

  // Step 1: Food
  const [foodDiet, setFoodDiet] = useState('Halal / All Meat');
  const [foodSpice, setFoodSpice] = useState('Medium');
  const [foodTime, setFoodTime] = useState('30-60 min');
  const [allergies, setAllergies] = useState([]);

  // Step 2: Fashion
  const [fashionStyle, setFashionStyle] = useState('Traditional / Fusion');
  const [fashionColors, setFashionColors] = useState(['Emerald Green', 'Navy Blue']);
  const [fashionSize, setFashionSize] = useState('M');
  const [fashionBudget, setFashionBudget] = useState('Mid-range');

  // Step 3: Travel
  const [travelBudget, setTravelBudget] = useState('Moderate');
  const [travelTripLength, setTravelTripLength] = useState('4-7 days');
  const [travelInterests, setTravelInterests] = useState(['Mountains & Nature', 'Historic Heritage']);

  const { reloadUser } = useAuth();
  const { success, error } = useToast();
  const navigate = useNavigate();

  const toggleAllergy = (item) => {
    setAllergies((prev) =>
      prev.includes(item) ? prev.filter((i) => i !== item) : [...prev, item]
    );
  };

  const toggleInterest = (item) => {
    setTravelInterests((prev) =>
      prev.includes(item) ? prev.filter((i) => i !== item) : [...prev, item]
    );
  };

  const toggleColor = (color) => {
    setFashionColors((prev) =>
      prev.includes(color) ? prev.filter((c) => c !== color) : [...prev, color]
    );
  };

  const handleComplete = async () => {
    setLoading(true);
    try {
      await authService.updateAllPreferences({
        food: {
          diet: foodDiet,
          spiceLevel: foodSpice,
          preferredCookingTime: foodTime,
          allergies,
        },
        fashion: {
          style: fashionStyle,
          colors: fashionColors,
          size: fashionSize,
          budget: fashionBudget,
        },
        travel: {
          budget: travelBudget,
          tripLength: travelTripLength,
          interests: travelInterests,
        },
      });

      await reloadUser();
      success('Welcome! Your personalized preferences are saved.');
      navigate('/dashboard');
    } catch (err) {
      error(err.message || 'Could not save preferences. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col justify-center py-10 px-4 sm:px-6 lg:px-8">
      <div className="max-w-2xl w-full mx-auto">
        {/* Step Progress Bar */}
        <div className="mb-8">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">
            <span>Step {step} of 3</span>
            <span>
              {step === 1 && 'Food & Dining'}
              {step === 2 && 'Fashion & Wardrobe'}
              {step === 3 && 'Travel & Adventure'}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2 h-2">
            {[1, 2, 3].map((s) => (
              <div
                key={s}
                className={`h-full rounded-full transition-all duration-300 ${
                  s <= step ? 'bg-emerald-500' : 'bg-slate-200 dark:bg-slate-800'
                }`}
              />
            ))}
          </div>
        </div>

        {/* Wizard Card */}
        <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 sm:p-10 shadow-xl border border-slate-200/80 dark:border-slate-800 transition-all">
          {/* STEP 1: FOOD */}
          {step === 1 && (
            <div className="space-y-6">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-amber-100 dark:bg-amber-950 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                  <UtensilsCrossed className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                    What are your food preferences?
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    We tailor authentic Pakistani recipes and meals to your tastes and dietary needs.
                  </p>
                </div>
              </div>

              {/* Diet selection */}
              <div>
                <label className="block text-xs font-semibold uppercase text-slate-600 dark:text-slate-300 mb-2">
                  Dietary Lifestyle
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {['Halal / All Meat', 'Vegetarian', 'Pescatarian', 'Vegan'].map((diet) => (
                    <button
                      key={diet}
                      type="button"
                      onClick={() => setFoodDiet(diet)}
                      className={`p-3 rounded-xl border text-xs font-medium text-center transition-all ${
                        foodDiet === diet
                          ? 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200 font-semibold shadow-xs'
                          : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-slate-300'
                      }`}
                    >
                      {diet}
                    </button>
                  ))}
                </div>
              </div>

              {/* Spice Level */}
              <div>
                <label className="block text-xs font-semibold uppercase text-slate-600 dark:text-slate-300 mb-2">
                  Spice Tolerance
                </label>
                <div className="grid grid-cols-3 gap-2.5">
                  {['Mild', 'Medium', 'Hot'].map((spice) => (
                    <button
                      key={spice}
                      type="button"
                      onClick={() => setFoodSpice(spice)}
                      className={`p-3 rounded-xl border text-xs font-medium text-center transition-all ${
                        foodSpice === spice
                          ? 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200 font-semibold shadow-xs'
                          : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-slate-300'
                      }`}
                    >
                      {spice === 'Mild' && '🌶️ Mild'}
                      {spice === 'Medium' && '🌶️🌶️ Medium'}
                      {spice === 'Hot' && '🌶️🌶️🌶️ Hot / Spicy'}
                    </button>
                  ))}
                </div>
              </div>

              {/* Cooking time */}
              <div>
                <label className="block text-xs font-semibold uppercase text-slate-600 dark:text-slate-300 mb-2">
                  Cooking Time Preference
                </label>
                <div className="grid grid-cols-3 gap-2.5">
                  {['Under 30 min', '30-60 min', 'No limit'].map((time) => (
                    <button
                      key={time}
                      type="button"
                      onClick={() => setFoodTime(time)}
                      className={`p-3 rounded-xl border text-xs font-medium text-center transition-all ${
                        foodTime === time
                          ? 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200 font-semibold shadow-xs'
                          : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-slate-300'
                      }`}
                    >
                      {time}
                    </button>
                  ))}
                </div>
              </div>

              {/* Allergies */}
              <div>
                <label className="block text-xs font-semibold uppercase text-slate-600 dark:text-slate-300 mb-2">
                  Allergies & Intolerances (Hard Safety Filters)
                </label>
                <div className="flex flex-wrap gap-2">
                  {ALLERGIES_LIST.map((item) => {
                    const selected = allergies.includes(item);
                    return (
                      <button
                        key={item}
                        type="button"
                        onClick={() => toggleAllergy(item)}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-all ${
                          selected
                            ? 'border-rose-500 bg-rose-50 text-rose-800 dark:bg-rose-950/60 dark:text-rose-200 font-semibold'
                            : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-slate-300'
                        }`}
                      >
                        {selected ? '✓ ' : '+ '}
                        {item} Free
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* STEP 2: FASHION */}
          {step === 2 && (
            <div className="space-y-6">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-indigo-100 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                  <Sparkles className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                    What is your personal style?
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Curate Pakistani streetwear, formal desi wear, and smart daily looks.
                  </p>
                </div>
              </div>

              {/* Style choice */}
              <div>
                <label className="block text-xs font-semibold uppercase text-slate-600 dark:text-slate-300 mb-2">
                  Favorite Style Aesthetic
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {[
                    'Casual Smart',
                    'Traditional / Fusion',
                    'Streetwear',
                    'Formal / Wedding',
                    'Minimalist & Modest',
                  ].map((style) => (
                    <button
                      key={style}
                      type="button"
                      onClick={() => setFashionStyle(style)}
                      className={`p-3 rounded-xl border text-xs font-medium text-center transition-all ${
                        fashionStyle === style
                          ? 'border-indigo-500 bg-indigo-50 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-200 font-semibold shadow-xs'
                          : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-slate-300'
                      }`}
                    >
                      {style}
                    </button>
                  ))}
                </div>
              </div>

              {/* Color choices */}
              <div>
                <label className="block text-xs font-semibold uppercase text-slate-600 dark:text-slate-300 mb-2">
                  Favorite Color Palette (Select any)
                </label>
                <div className="flex flex-wrap gap-2">
                  {[
                    'Emerald Green',
                    'Navy Blue',
                    'Maroon / Burgundy',
                    'Jet Black',
                    'Ivory / Off-White',
                    'Pastel Pink',
                    'Earth Tones',
                  ].map((col) => {
                    const sel = fashionColors.includes(col);
                    return (
                      <button
                        key={col}
                        type="button"
                        onClick={() => toggleColor(col)}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-all ${
                          sel
                            ? 'border-indigo-500 bg-indigo-50 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-200 font-semibold'
                            : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-slate-300'
                        }`}
                      >
                        {sel ? '✓ ' : '+ '}
                        {col}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Size & Budget */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600 dark:text-slate-300 mb-2">
                    Size
                  </label>
                  <div className="grid grid-cols-5 gap-1.5">
                    {['XS', 'S', 'M', 'L', 'XL'].map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setFashionSize(s)}
                        className={`p-2 rounded-lg border text-xs font-medium text-center transition-all ${
                          fashionSize === s
                            ? 'border-indigo-500 bg-indigo-50 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-200 font-semibold'
                            : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600 dark:text-slate-300 mb-2">
                    Budget Preference
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {['Budget', 'Mid-range', 'Premium'].map((b) => (
                      <button
                        key={b}
                        type="button"
                        onClick={() => setFashionBudget(b)}
                        className={`p-2 rounded-lg border text-xs font-medium text-center transition-all ${
                          fashionBudget === b
                            ? 'border-indigo-500 bg-indigo-50 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-200 font-semibold'
                            : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {b}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* STEP 3: TRAVEL */}
          {step === 3 && (
            <div className="space-y-6">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-teal-100 dark:bg-teal-950 text-teal-600 dark:text-teal-400 flex items-center justify-center">
                  <Compass className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                    Where do you want to travel?
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Discover Pakistan’s hidden valleys, cultural hubs, and historic wonders.
                  </p>
                </div>
              </div>

              {/* Travel budget */}
              <div>
                <label className="block text-xs font-semibold uppercase text-slate-600 dark:text-slate-300 mb-2">
                  Travel Budget Tier
                </label>
                <div className="grid grid-cols-3 gap-2.5">
                  {['Backpacker / Economy', 'Moderate', 'Luxury Resorts'].map((b) => (
                    <button
                      key={b}
                      type="button"
                      onClick={() => setTravelBudget(b)}
                      className={`p-3 rounded-xl border text-xs font-medium text-center transition-all ${
                        travelBudget === b
                          ? 'border-teal-500 bg-teal-50 text-teal-800 dark:bg-teal-950/60 dark:text-teal-200 font-semibold shadow-xs'
                          : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-slate-300'
                      }`}
                    >
                      {b}
                    </button>
                  ))}
                </div>
              </div>

              {/* Trip length */}
              <div>
                <label className="block text-xs font-semibold uppercase text-slate-600 dark:text-slate-300 mb-2">
                  Preferred Trip Length
                </label>
                <div className="grid grid-cols-3 gap-2.5">
                  {['Weekend (2-3 days)', '4-7 days', 'Extended (8+ days)'].map((tl) => (
                    <button
                      key={tl}
                      type="button"
                      onClick={() => setTravelTripLength(tl)}
                      className={`p-3 rounded-xl border text-xs font-medium text-center transition-all ${
                        travelTripLength === tl
                          ? 'border-teal-500 bg-teal-50 text-teal-800 dark:bg-teal-950/60 dark:text-teal-200 font-semibold shadow-xs'
                          : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-slate-300'
                      }`}
                    >
                      {tl}
                    </button>
                  ))}
                </div>
              </div>

              {/* Interests */}
              <div>
                <label className="block text-xs font-semibold uppercase text-slate-600 dark:text-slate-300 mb-2">
                  Interests & Activities (Select any)
                </label>
                <div className="flex flex-wrap gap-2">
                  {[
                    'Mountains & Nature',
                    'Historic Heritage',
                    'Beaches & Coastal',
                    'Local Food & Street Bazaars',
                    'Adventure & Trekking',
                    'Peace & Wellness',
                  ].map((act) => {
                    const sel = travelInterests.includes(act);
                    return (
                      <button
                        key={act}
                        type="button"
                        onClick={() => toggleInterest(act)}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-all ${
                          sel
                            ? 'border-teal-500 bg-teal-50 text-teal-800 dark:bg-teal-950/60 dark:text-teal-200 font-semibold'
                            : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-slate-300'
                        }`}
                      >
                        {sel ? '✓ ' : '+ '}
                        {act}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Navigation Buttons */}
          <div className="mt-8 pt-6 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
            {step > 1 ? (
              <button
                type="button"
                onClick={() => setStep((s) => s - 1)}
                className="py-2.5 px-4 rounded-xl text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-medium transition-colors flex items-center gap-1.5"
              >
                <ArrowLeft className="w-4 h-4" />
                Back
              </button>
            ) : (
              <div />
            )}

            {step < 3 ? (
              <button
                type="button"
                onClick={() => setStep((s) => s + 1)}
                className="py-2.5 px-5 rounded-xl text-white font-medium bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 shadow-md shadow-emerald-600/20 text-sm transition-all flex items-center gap-1.5"
              >
                Continue
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                disabled={loading}
                onClick={handleComplete}
                className="py-2.5 px-6 rounded-xl text-white font-medium bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 shadow-md shadow-emerald-600/20 text-sm transition-all flex items-center gap-2 disabled:opacity-50"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4" />
                    <span>Finish & Go to Dashboard</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
