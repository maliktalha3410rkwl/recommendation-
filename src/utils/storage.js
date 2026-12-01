/**
 * Storage utility for managing:
 * 1. Saved recommendations
 * 2. User feedback history (liked and disliked per category)
 * 3. Taste profile cache (hash-keyed)
 */

import {
  capTitle,
  extractTagsFromItem,
  hashString,
  listIncludesTitle,
  normalizeFeedbackEntry,
  toCompactFeedbackList,
  titlesMatch,
  REACTION_WEIGHTS,
  MIN_REACTIONS_FOR_PROFILE,
} from './feedback.js';

const STORAGE_KEYS = {
  SAVED_RECS: 'ai_recs_saved',
  FEEDBACK: 'ai_recs_feedback',
  API_KEY: 'ai_recs_groq_key',
  TASTE_PROFILE: 'ai_recs_taste_profile',
};

const PLACEHOLDER_KEYS = new Set([
  'your_groq_api_key_here',
  'your_grok_api_key_here',
]);

function isUsableKey(key) {
  if (typeof key !== 'string') return false;
  const trimmed = key.trim();
  return trimmed !== '' && !PLACEHOLDER_KEYS.has(trimmed);
}

function notifyKeyChanged() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event('ai-recs-key-changed'));
}

function isStorageAvailable() {
  return typeof localStorage !== 'undefined';
}

// --- API Key Management (legacy; keys live on server now) ---
export function getStoredApiKey() {
  try {
    if (isStorageAvailable()) {
      const localKey = localStorage.getItem(STORAGE_KEYS.API_KEY) || '';
      if (isUsableKey(localKey)) return localKey.trim();
    }
  } catch (e) {
    console.error('Failed reading api key from localStorage', e);
  }

  const envKey = typeof import.meta !== 'undefined' ? import.meta.env?.VITE_GROQ_KEY : undefined;
  if (isUsableKey(envKey)) return envKey.trim();
  return '';
}

export function saveStoredApiKey(key) {
  try {
    if (!isStorageAvailable()) return;
    if (!key || key.trim() === '') {
      localStorage.removeItem(STORAGE_KEYS.API_KEY);
    } else {
      localStorage.setItem(STORAGE_KEYS.API_KEY, key.trim());
    }
    notifyKeyChanged();
  } catch (e) {
    console.error('Failed saving api key to localStorage', e);
  }
}

function readAllFeedback() {
  const raw = localStorage.getItem(STORAGE_KEYS.FEEDBACK);
  return raw ? JSON.parse(raw) : {};
}

function normalizeList(list) {
  return (Array.isArray(list) ? list : [])
    .map(normalizeFeedbackEntry)
    .filter((entry) => entry.title);
}

// --- Feedback History (Personalization) ---
export function getFeedbackHistory(category) {
  try {
    if (!isStorageAvailable()) return { liked: [], disliked: [] };
    const all = readAllFeedback();
    const catData = all[category] || { liked: [], disliked: [] };
    return {
      liked: normalizeList(catData.liked),
      disliked: normalizeList(catData.disliked),
    };
  } catch (e) {
    console.error('Failed reading feedback history', e);
    return { liked: [], disliked: [] };
  }
}

/**
 * Toggle like/dislike. Accepts a title string or a recommendation item
 * (item yields tags). Old string-only entries remain supported.
 */
export function toggleFeedback(category, titleOrItem, type) {
  try {
    if (!isStorageAvailable()) return { liked: [], disliked: [] };
    const all = readAllFeedback();
    const catData = all[category] || { liked: [], disliked: [] };

    let liked = normalizeList(catData.liked);
    let disliked = normalizeList(catData.disliked);

    const isObject = titleOrItem && typeof titleOrItem === 'object';
    const title = capTitle(
      isObject ? titleOrItem.title : titleOrItem
    );
    if (!title) {
      return { liked, disliked };
    }

    const tags = isObject
      ? extractTagsFromItem(titleOrItem, category)
      : [];
    const entry = { title, tags };

    const removeByTitle = (list) =>
      list.filter((item) => !titlesMatch(item, title));
    const hasTitle = (list) => listIncludesTitle(list, title);

    if (type === 'like') {
      if (hasTitle(liked)) {
        liked = removeByTitle(liked);
      } else {
        liked = [...removeByTitle(liked), entry];
        disliked = removeByTitle(disliked);
      }
    } else if (type === 'dislike') {
      if (hasTitle(disliked)) {
        disliked = removeByTitle(disliked);
      } else {
        disliked = [...removeByTitle(disliked), entry];
        liked = removeByTitle(liked);
      }
    }

    all[category] = { liked, disliked };
    localStorage.setItem(STORAGE_KEYS.FEEDBACK, JSON.stringify(all));
    return all[category];
  } catch (e) {
    console.error('Failed updating feedback', e);
    return { liked: [], disliked: [] };
  }
}

/**
 * Compact feedback for /api/recommend (per category, last 10 each).
 */
export function getCompactFeedback(category) {
  const history = getFeedbackHistory(category);
  return {
    liked: toCompactFeedbackList(history.liked),
    disliked: toCompactFeedbackList(history.disliked),
  };
}

export function getAllFeedbackForTasteProfile() {
  const categories = ['recipes', 'fashion', 'travel'];
  const liked = [];
  const disliked = [];

  for (const category of categories) {
    const history = getFeedbackHistory(category);
    for (const entry of toCompactFeedbackList(history.liked)) {
      liked.push({ ...entry, category });
    }
    for (const entry of toCompactFeedbackList(history.disliked)) {
      disliked.push({ ...entry, category });
    }
  }

  const saved = getSavedRecommendations().map((item) => ({
    title: capTitle(item.title),
    tags: extractTagsFromItem(item, item.category),
    category: item.category,
  })).filter((item) => item.title);

  return { liked, disliked, saved };
}

/**
 * Weighted reaction count for empty-state gate.
 * likes/dislikes weigh 2, saves weigh 1. Threshold uses raw distinct events
 * but empty state checks weighted score >= MIN * like-weight equivalent,
 * OR distinct reaction events (like+dislike+save counts) >= 3 with weighting
 * applied to the score used for "enough feedback".
 *
 * Spec: fewer than 3 reactions empty state; weight likes/dislikes higher.
 * We require weightedScore >= 3 where like/dislike=2 and save=1, OR
 * (likes+dislikes+saves) >= 3 with weightedScore used for display.
 * Clearest: empty if weightedScore < MIN_REACTIONS_FOR_PROFILE * REACTION_WEIGHTS.like / 2
 * Simpler interpretation: count distinct reactions as
 *   likes*2 + dislikes*2 + saves*1, need >= 3.
 * So 1 like alone (score 2) is not enough; 1 like + 1 save (3) is enough;
 * 2 likes (4) is enough; 3 saves (3) is enough.
 */
export function getReactionScore() {
  const categories = ['recipes', 'fashion', 'travel'];
  let likes = 0;
  let dislikes = 0;
  for (const category of categories) {
    const history = getFeedbackHistory(category);
    likes += history.liked.length;
    dislikes += history.disliked.length;
  }
  const saves = getSavedRecommendations().length;
  return {
    likes,
    dislikes,
    saves,
    score:
      likes * REACTION_WEIGHTS.like +
      dislikes * REACTION_WEIGHTS.dislike +
      saves * REACTION_WEIGHTS.save,
    rawCount: likes + dislikes + saves,
  };
}

export function hasEnoughReactionsForProfile() {
  // likes/dislikes weigh 2, saves weigh 1 — need weighted score >= 3.
  return getReactionScore().score >= MIN_REACTIONS_FOR_PROFILE;
}

export function buildTasteProfileHash(payload) {
  return hashString(payload);
}

export function getCachedTasteProfile() {
  try {
    if (!isStorageAvailable()) return null;
    const raw = localStorage.getItem(STORAGE_KEYS.TASTE_PROFILE);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  } catch (e) {
    console.error('Failed reading taste profile cache', e);
    return null;
  }
}

export function setCachedTasteProfile(hash, profile) {
  try {
    if (!isStorageAvailable()) return;
    localStorage.setItem(
      STORAGE_KEYS.TASTE_PROFILE,
      JSON.stringify({
        hash,
        profile,
        updatedAt: new Date().toISOString(),
      })
    );
  } catch (e) {
    console.error('Failed saving taste profile cache', e);
  }
}

export function clearCachedTasteProfile() {
  try {
    if (!isStorageAvailable()) return;
    localStorage.removeItem(STORAGE_KEYS.TASTE_PROFILE);
  } catch (e) {
    console.error('Failed clearing taste profile cache', e);
  }
}

// --- Saved Recommendations ---
export function getSavedRecommendations() {
  try {
    if (!isStorageAvailable()) return [];
    const raw = localStorage.getItem(STORAGE_KEYS.SAVED_RECS);
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    console.error('Failed reading saved recommendations', e);
    return [];
  }
}

export function saveRecommendation(recommendation, category) {
  try {
    if (!isStorageAvailable()) return [];
    const list = getSavedRecommendations();
    const exists = list.some(
      (item) => item.title.toLowerCase() === recommendation.title.toLowerCase() && item.category === category
    );

    if (!exists) {
      const newItem = {
        ...recommendation,
        id: `${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
        category,
        savedAt: new Date().toISOString(),
      };
      const updated = [newItem, ...list];
      localStorage.setItem(STORAGE_KEYS.SAVED_RECS, JSON.stringify(updated));
      return updated;
    }
    return list;
  } catch (e) {
    console.error('Failed saving recommendation', e);
    return getSavedRecommendations();
  }
}

export function removeSavedRecommendation(id) {
  try {
    if (!isStorageAvailable()) return [];
    const list = getSavedRecommendations();
    const updated = list.filter((item) => item.id !== id);
    localStorage.setItem(STORAGE_KEYS.SAVED_RECS, JSON.stringify(updated));
    return updated;
  } catch (e) {
    console.error('Failed removing saved recommendation', e);
    return getSavedRecommendations();
  }
}

export function removeSavedRecommendationByMatch(title, category) {
  try {
    const list = getSavedRecommendations();
    const match = list.find(
      (item) => item.title?.toLowerCase() === title.toLowerCase() && item.category === category
    );
    if (!match) return list;
    return removeSavedRecommendation(match.id);
  } catch (e) {
    console.error('Failed removing saved recommendation by title', e);
    return getSavedRecommendations();
  }
}

export function clearSavedRecommendations() {
  try {
    if (!isStorageAvailable()) return [];
    localStorage.setItem(STORAGE_KEYS.SAVED_RECS, JSON.stringify([]));
    return [];
  } catch (e) {
    console.error('Failed clearing saved recommendations', e);
    return getSavedRecommendations();
  }
}

export function isRecommendationSaved(title, category) {
  try {
    if (!isStorageAvailable()) return false;
    const list = getSavedRecommendations();
    return list.some(
      (item) => item.title.toLowerCase() === title.toLowerCase() && (!category || item.category === category)
    );
  } catch {
    return false;
  }
}

export { listIncludesTitle };
