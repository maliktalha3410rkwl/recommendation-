/**
 * Frontend recommendation client.
 * Calls the Express backend (API key stays on the server).
 */

const REQUEST_TIMEOUT_MS = 60000;

export class RecommendError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = 'RecommendError';
    this.status = options.status || 0;
    this.retryable = options.retryable !== false;
  }
}

async function fetchWithTimeout(url, options, signal) {
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  signal?.addEventListener('abort', onAbort, { once: true });
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (error) {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    if (error?.name === 'AbortError') {
      throw new RecommendError('The request took too long. Please try again.', {
        retryable: true,
      });
    }
    throw new RecommendError('Could not reach the recommendation server. Is it running?', {
      retryable: true,
    });
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

async function parseJsonResponse(response) {
  try {
    return await response.json();
  } catch {
    return {};
  }
}

/**
 * @param {{ category: string, preferences: object, freeText?: string, feedback?: object, signal?: AbortSignal }} params
 */
export async function generateRecommendations({
  category,
  preferences,
  freeText = '',
  feedback = { liked: [], disliked: [] },
  signal,
}) {
  const response = await fetchWithTimeout(
    '/api/recommend',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        category,
        preferences: preferences || {},
        freeText: freeText || '',
        feedback: feedback || { liked: [], disliked: [] },
      }),
    },
    signal
  );

  const data = await parseJsonResponse(response);

  if (!response.ok) {
    throw new RecommendError(
      data?.error || `Recommendation request failed (${response.status}).`,
      { status: response.status, retryable: response.status >= 500 || response.status === 429 }
    );
  }

  if (!data?.recommendations || !Array.isArray(data.recommendations)) {
    throw new RecommendError('Server returned an unexpected response.', { retryable: true });
  }

  return {
    ...data,
    retrievalFallback: Boolean(data.retrievalFallback),
  };
}

/**
 * @param {{ liked: object[], disliked: object[], saved: object[], signal?: AbortSignal }} params
 */
export async function generateTasteProfile({ liked = [], disliked = [], saved = [], signal } = {}) {
  const response = await fetchWithTimeout(
    '/api/taste-profile',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ liked, disliked, saved }),
    },
    signal
  );

  const data = await parseJsonResponse(response);

  if (!response.ok) {
    throw new RecommendError(
      data?.error || `Taste profile request failed (${response.status}).`,
      { status: response.status, retryable: response.status >= 500 || response.status === 429 }
    );
  }

  if (!data?.summary || !Array.isArray(data?.likes)) {
    throw new RecommendError('Server returned an unexpected taste profile.', { retryable: true });
  }

  return data;
}
