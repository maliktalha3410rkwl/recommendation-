/**
 * Compact feedback helpers: tags, title caps, string-compat normalization.
 */

export const FEEDBACK_TITLE_MAX = 80;
export const FEEDBACK_RECENT_LIMIT = 10;
export const MIN_REACTIONS_FOR_PROFILE = 3;

/** Weighted reaction score: likes/dislikes count more than saves. */
export const REACTION_WEIGHTS = {
  like: 2,
  dislike: 2,
  save: 1,
};

export function capTitle(title) {
  const text = typeof title === 'string' ? title.trim() : '';
  if (!text) return '';
  return text.length <= FEEDBACK_TITLE_MAX
    ? text
    : `${text.slice(0, FEEDBACK_TITLE_MAX - 1)}…`;
}

/**
 * Normalize a liked/disliked entry. Old string titles stay valid.
 * @returns {{ title: string, tags: string[] }}
 */
export function normalizeFeedbackEntry(entry) {
  if (typeof entry === 'string') {
    return { title: capTitle(entry), tags: [] };
  }
  if (entry && typeof entry === 'object') {
    const title = capTitle(entry.title || '');
    const tags = Array.isArray(entry.tags)
      ? entry.tags
          .map((t) => (typeof t === 'string' ? t.trim() : ''))
          .filter(Boolean)
          .slice(0, 3)
      : [];
    return { title, tags };
  }
  return { title: '', tags: [] };
}

export function entryTitle(entry) {
  return normalizeFeedbackEntry(entry).title;
}

export function titlesMatch(a, b) {
  return entryTitle(a).toLowerCase() === entryTitle(b).toLowerCase();
}

export function listIncludesTitle(list, title) {
  const target = capTitle(title).toLowerCase();
  if (!target) return false;
  return (Array.isArray(list) ? list : []).some(
    (entry) => entryTitle(entry).toLowerCase() === target
  );
}

/**
 * Pull 2–3 short tags from a recommendation card.
 */
export function extractTagsFromItem(item, category = 'recipes') {
  if (!item || typeof item !== 'object') return [];
  const tags = [];

  if (category === 'recipes' || item.ingredients) {
    if (Array.isArray(item.ingredients)) {
      for (const ing of item.ingredients) {
        const name = typeof ing?.item === 'string' ? ing.item.trim() : '';
        if (name) tags.push(name);
        if (tags.length >= 3) break;
      }
    }
  }

  if (tags.length < 3 && (category === 'fashion' || item.pieces)) {
    if (Array.isArray(item.pieces)) {
      for (const piece of item.pieces) {
        const name = typeof piece?.item === 'string' ? piece.item.trim() : '';
        if (name) tags.push(name);
        if (tags.length >= 3) break;
      }
    }
    if (tags.length < 3 && Array.isArray(item.colorPalette)) {
      for (const color of item.colorPalette) {
        if (typeof color === 'string' && color.trim()) tags.push(color.trim());
        if (tags.length >= 3) break;
      }
    }
  }

  if (tags.length < 3 && (category === 'travel' || item.destination || item.highlights)) {
    if (typeof item.destination === 'string' && item.destination.trim()) {
      tags.push(item.destination.trim());
    }
    if (Array.isArray(item.highlights)) {
      for (const h of item.highlights) {
        if (typeof h === 'string' && h.trim()) tags.push(h.trim());
        if (tags.length >= 3) break;
      }
    }
  }

  if (tags.length < 3 && Array.isArray(item.details)) {
    for (const d of item.details) {
      if (typeof d === 'string' && d.trim()) tags.push(d.trim().slice(0, 40));
      if (tags.length >= 3) break;
    }
  }

  // Dedupe case-insensitively
  const seen = new Set();
  const unique = [];
  for (const tag of tags) {
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(tag);
    if (unique.length >= 3) break;
  }
  return unique;
}

export function toCompactEntry(entry) {
  const normalized = normalizeFeedbackEntry(entry);
  if (!normalized.title) return null;
  return {
    title: normalized.title,
    tags: normalized.tags.slice(0, 3),
  };
}

/**
 * Last N liked/disliked as compact { title, tags } for the API.
 */
export function toCompactFeedbackList(list, limit = FEEDBACK_RECENT_LIMIT) {
  const items = (Array.isArray(list) ? list : [])
    .map(toCompactEntry)
    .filter(Boolean);
  return items.slice(-limit);
}

/**
 * Simple stable hash for cache keys (djb2).
 */
export function hashString(input) {
  const str = typeof input === 'string' ? input : JSON.stringify(input);
  let hash = 5381;
  for (let i = 0; i < str.length; i += 1) {
    hash = (hash * 33) ^ str.charCodeAt(i);
  }
  return (hash >>> 0).toString(16);
}
