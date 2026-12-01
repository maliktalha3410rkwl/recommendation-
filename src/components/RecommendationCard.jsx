import React, { useState } from 'react';
import { ChevronDown, Trash2 } from 'lucide-react';
import { toLines } from '../utils/recommendations';

function ExpandedContent({ item, category }) {
  const hasIngredients = Array.isArray(item?.ingredients) && item.ingredients.length > 0;
  const hasSteps = Array.isArray(item?.steps) && item.steps.length > 0;
  const hasPieces = Array.isArray(item?.pieces) && item.pieces.length > 0;
  const hasShop = Array.isArray(item?.whereToShop) && item.whereToShop.length > 0;
  const hasHighlights = Array.isArray(item?.highlights) && item.highlights.length > 0;
  const hasDays = Array.isArray(item?.days) && item.days.length > 0;
  const hasStructured =
    hasIngredients || hasSteps || hasPieces || hasShop || hasHighlights || hasDays;

  if (!hasStructured) {
    const details = toLines(item?.details);
    const tips = toLines(item?.tips);
    return (
      <>
        {details.length > 0 && (
          <ul className="space-y-1.5">
            {details.map((detail, idx) => (
              <li key={idx} className="text-sm text-ink leading-snug">
                {detail}
              </li>
            ))}
          </ul>
        )}
        {tips.length > 0 && (
          <div className="mt-4">
            <p className="text-xs tracking-[0.14em] uppercase text-mute mb-2">Notes</p>
            <ul className="space-y-1.5">
              {tips.map((tip, idx) => (
                <li key={idx} className="text-sm text-mute leading-relaxed">
                  {tip}
                </li>
              ))}
            </ul>
          </div>
        )}
      </>
    );
  }

  if (category === 'recipes' || hasIngredients || hasSteps) {
    return (
      <>
        {typeof item.timeMinutes === 'number' && (
          <p className="text-sm text-mute mb-3">About {item.timeMinutes} minutes</p>
        )}
        {typeof item.calories === 'number' && (
          <p className="text-sm text-mute mb-3">~{Math.round(item.calories)} calories</p>
        )}
        {hasIngredients && (
          <div>
            <p className="text-xs tracking-[0.14em] uppercase text-mute mb-2">Ingredients</p>
            <ul className="space-y-1.5">
              {item.ingredients.map((ing, idx) => (
                <li key={idx} className="text-sm text-ink leading-snug">
                  {[ing.qty, ing.unit, ing.item].filter(Boolean).join(' ')}
                </li>
              ))}
            </ul>
          </div>
        )}
        {hasSteps && (
          <div className="mt-4">
            <p className="text-xs tracking-[0.14em] uppercase text-mute mb-2">Steps</p>
            <ol className="space-y-1.5 list-decimal list-inside">
              {item.steps.map((step, idx) => (
                <li key={idx} className="text-sm text-mute leading-relaxed">
                  {step}
                </li>
              ))}
            </ol>
          </div>
        )}
      </>
    );
  }

  if (category === 'fashion' || hasPieces) {
    return (
      <>
        {hasPieces && (
          <div>
            <p className="text-xs tracking-[0.14em] uppercase text-mute mb-2">Pieces</p>
            <ul className="space-y-1.5">
              {item.pieces.map((piece, idx) => (
                <li key={idx} className="text-sm text-ink leading-snug">
                  <span className="font-semibold">{piece.item}</span>
                  {piece.notes ? ` — ${piece.notes}` : ''}
                </li>
              ))}
            </ul>
          </div>
        )}
        {Array.isArray(item.colorPalette) && item.colorPalette.length > 0 && (
          <p className="text-sm text-mute mt-3">
            Palette: {item.colorPalette.join(', ')}
          </p>
        )}
        {hasShop && (
          <div className="mt-4">
            <p className="text-xs tracking-[0.14em] uppercase text-mute mb-2">Where to shop</p>
            <ul className="space-y-1.5">
              {item.whereToShop.map((place, idx) => (
                <li key={idx} className="text-sm text-mute leading-relaxed">
                  {place}
                </li>
              ))}
            </ul>
          </div>
        )}
      </>
    );
  }

  return (
    <>
      {item.destination && (
        <p className="text-sm text-ink font-semibold mb-2">{item.destination}</p>
      )}
      {item.bestSeason && (
        <p className="text-sm text-mute mb-3">Best season: {item.bestSeason}</p>
      )}
      {hasHighlights && (
        <div>
          <p className="text-xs tracking-[0.14em] uppercase text-mute mb-2">Highlights</p>
          <ul className="space-y-1.5">
            {item.highlights.map((h, idx) => (
              <li key={idx} className="text-sm text-ink leading-snug">
                {h}
              </li>
            ))}
          </ul>
        </div>
      )}
      {hasDays && (
        <div className="mt-4">
          <p className="text-xs tracking-[0.14em] uppercase text-mute mb-2">Itinerary</p>
          <ul className="space-y-1.5">
            {item.days.map((d, idx) => (
              <li key={idx} className="text-sm text-mute leading-relaxed">
                <span className="font-semibold text-ink">Day {d.day}:</span> {d.plan}
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

export default function RecommendationCard({
  item,
  category,
  isLiked = false,
  isDisliked = false,
  isSaved = false,
  onToggleLike,
  onToggleDislike,
  onToggleSave,
  onDelete,
  isSavedView = false,
}) {
  const [isExpanded, setIsExpanded] = useState(false);
  const tone = category === 'recipes'
    ? 'bg-lime'
    : category === 'fashion'
      ? 'bg-accent'
      : 'bg-cyan';
  const label = category === 'recipes' ? 'Recipe' : category === 'fashion' ? 'Outfit' : 'Trip';
  const estimatedCost = typeof item?.estimatedCost === 'string'
    ? item.estimatedCost.trim()
    : item?.estimatedCost != null
      ? String(item.estimatedCost)
      : typeof item?.estimatedCostRs === 'number'
        ? `Rs ${Math.round(item.estimatedCostRs).toLocaleString('en-PK')}`
        : '';

  const isRecipe = category === 'recipes';
  const isPartialCost = isRecipe && estimatedCost.toLowerCase().includes('(partial)');
  const isUnavailableCost = isRecipe && estimatedCost.toLowerCase() === 'estimate unavailable';
  const isAiDrafted = isRecipe && item?.source === 'ai_drafted_needs_review';
  const perServingText =
    isRecipe && typeof item?.perServingRs === 'number' && Number.isFinite(item.perServingRs)
      ? `~Rs ${Math.round(item.perServingRs).toLocaleString('en-PK')} / serving`
      : null;

  return (
    <article
      className={`bg-white rounded-3xl p-5 sm:p-6 flex flex-col shadow-[0_12px_30px_rgba(42,24,72,0.08)] ${
        isLiked
          ? 'ring-2 ring-lime'
          : isDisliked
          ? 'opacity-60'
          : ''
      }`}
    >
      <div>
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={`rounded-full px-3 py-1 text-xs font-bold ${tone} ${category === 'fashion' ? 'text-white' : 'text-ink'}`}>
              {label}
            </span>
            {isAiDrafted && (
              <span className="rounded-full bg-amber-100 text-amber-900 px-2.5 py-0.5 text-[11px] font-semibold">
                AI-drafted, unverified
              </span>
            )}
          </div>
          {estimatedCost && (
            <div className="text-right">
              <span
                className={`text-xs font-semibold block ${
                  isUnavailableCost
                    ? 'text-mute italic'
                    : isPartialCost
                      ? 'text-amber-800'
                      : 'text-mute'
                }`}
              >
                {estimatedCost}
              </span>
              {perServingText && (
                <span className="text-[11px] text-mute block">{perServingText}</span>
              )}
              {isPartialCost && item?.pricedCount != null && item?.missingCount != null && (
                <span className="text-[10px] text-amber-700 block">
                  {item.pricedCount} priced · {item.missingCount} missing
                </span>
              )}
            </div>
          )}
        </div>

        <h3 className="font-serif text-[1.65rem] leading-[1.15] text-ink mt-3">
          {typeof item.title === 'string' ? item.title : 'Recommendation'}
        </h3>

        {typeof item.basedOn === 'string' && item.basedOn.trim() && (
          <p className="mt-2 text-xs font-semibold text-violet">
            Based on: {item.basedOn.trim()}
          </p>
        )}

        {(() => {
          const why =
            typeof item.whyRecommended === 'string' && item.whyRecommended.trim()
              ? item.whyRecommended.trim()
              : typeof item.description === 'string'
                ? item.description.trim()
                : toLines(item.description).join(' ');
          if (!why) return null;
          return (
            <div className="mt-3 rounded-2xl bg-paper/80 px-3.5 py-3">
              <p className="text-xs tracking-[0.14em] uppercase text-mute mb-1.5">
                Why this was recommended
              </p>
              <p className={`text-sm text-ink leading-relaxed ${isExpanded ? '' : 'line-clamp-3'}`}>
                {why}
              </p>
            </div>
          );
        })()}

        <button
          type="button"
          onClick={() => setIsExpanded((expanded) => !expanded)}
          aria-expanded={isExpanded}
          className="mt-3 inline-flex items-center gap-1 self-start text-xs font-bold text-violet hover:text-ink"
        >
          {isExpanded ? 'Read less' : 'Read more'}
          <ChevronDown className={`w-4 h-4 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
        </button>

        {isExpanded && (
          <div className="mt-4 border-t border-line pt-4">
            <ExpandedContent item={item} category={category} />
          </div>
        )}
      </div>

      <div className="pt-5 mt-auto border-t border-line flex items-center justify-between gap-3 text-sm">
        {isSavedView ? (
          <div className="flex items-center justify-between w-full">
            <span className="text-mute text-xs">
              {item.savedAt ? new Date(item.savedAt).toLocaleDateString() : 'Saved'}
            </span>
            <button
              type="button"
              onClick={() => onDelete && onDelete(item.id)}
              className="inline-flex items-center gap-1.5 text-accent hover:text-accent-dark"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Remove
            </button>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => onToggleLike && onToggleLike(item)}
                className={`rounded-full px-3 py-1 text-xs font-bold ${isLiked ? 'bg-lime text-ink' : 'bg-violet/10 text-ink hover:bg-lime'}`}
              >
                {isLiked ? 'Liked' : 'Like'}
              </button>
              <button
                type="button"
                onClick={() => onToggleDislike && onToggleDislike(item)}
                className={`rounded-full px-3 py-1 text-xs font-bold ${isDisliked ? 'bg-accent text-white' : 'bg-violet/10 text-ink hover:bg-accent/20'}`}
              >
                {isDisliked ? 'Disliked' : 'Dislike'}
              </button>
            </div>
            <button
              type="button"
              onClick={() => onToggleSave && onToggleSave(item)}
              className={`rounded-full px-3 py-1 text-xs font-bold ${isSaved ? 'bg-cyan text-ink' : 'bg-violet/10 text-ink hover:bg-cyan/50'}`}
            >
              {isSaved ? 'Saved' : 'Save'}
            </button>
          </>
        )}
      </div>
    </article>
  );
}
