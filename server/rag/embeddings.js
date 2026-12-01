import { GoogleGenerativeAI } from '@google/generative-ai';
import { scrubKey } from '../llm.js';

/** gemini-embedding-001 input limit. Leave headroom vs exact tokenizer. */
export const EMBED_MAX_TOKENS = 2048;
const CHARS_PER_TOKEN_EST = 3;
export const EMBED_MAX_CHARS = EMBED_MAX_TOKENS * CHARS_PER_TOKEN_EST;

const RETRY_STATUSES = new Set([429, 503]);
const BACKOFF_MS = [800, 1600, 3200];

export function getEmbedModelName() {
  return process.env.GEMINI_EMBED_MODEL || 'gemini-embedding-001';
}

/**
 * Keep embed text under the model input limit (~2048 tokens).
 */
export function truncateForEmbedding(text) {
  const raw = String(text || '').trim();
  if (raw.length <= EMBED_MAX_CHARS) return raw;
  return `${raw.slice(0, EMBED_MAX_CHARS - 1).trimEnd()}…`;
}

function classifyEmbedError(error, apiKey) {
  const raw = scrubKey(error?.message || 'Embedding failed.', apiKey);
  const statusMatch = raw.match(/\[(\d{3})\s/);
  const status = Number(statusMatch?.[1]) || error?.status || 502;
  const err = new Error(raw);
  err.status = status >= 400 ? status : 502;
  err.code = 'embed_failed';
  err.retryable = RETRY_STATUSES.has(err.status) || status >= 500;
  err.detail = raw;
  return err;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'your_gemini_api_key_here') {
    const err = new Error('GEMINI_API_KEY is missing. Set it in server/.env');
    err.status = 500;
    err.code = 'missing_key';
    throw err;
  }
  return { apiKey, genAI: new GoogleGenerativeAI(apiKey), modelName: getEmbedModelName() };
}

async function embedOnce(model, text, taskType) {
  const result = await model.embedContent({
    content: { parts: [{ text: truncateForEmbedding(text) }] },
    taskType,
  });
  const values = result?.embedding?.values;
  if (!Array.isArray(values) || values.length === 0) {
    const err = new Error('Embedding API returned an empty vector.');
    err.status = 502;
    err.code = 'embed_failed';
    err.retryable = true;
    throw err;
  }
  return values;
}

/**
 * Embed text with Gemini. Model from GEMINI_EMBED_MODEL (default gemini-embedding-001).
 * Retries on 429/503 with short backoff.
 */
export async function embedText(text, taskType = 'RETRIEVAL_QUERY') {
  const { apiKey, genAI, modelName } = getClient();
  const model = genAI.getGenerativeModel({ model: modelName });

  let lastError = null;
  for (let attempt = 0; attempt <= BACKOFF_MS.length; attempt += 1) {
    try {
      return await embedOnce(model, text, taskType);
    } catch (error) {
      if (error.code === 'missing_key') throw error;
      const classified = error.retryable && error.status ? error : classifyEmbedError(error, apiKey);
      lastError = classified;
      if (!RETRY_STATUSES.has(classified.status) || attempt >= BACKOFF_MS.length) {
        throw classified;
      }
      await sleep(BACKOFF_MS[attempt]);
    }
  }
  throw lastError;
}

/**
 * Embed a small batch of texts (sequential within batch, with 429/503 retries per item).
 * @param {string[]} texts
 * @param {'RETRIEVAL_DOCUMENT'|'RETRIEVAL_QUERY'} taskType
 * @returns {Promise<number[][]>}
 */
export async function embedTexts(texts, taskType = 'RETRIEVAL_DOCUMENT') {
  const list = Array.isArray(texts) ? texts : [];
  const out = [];
  for (const text of list) {
    out.push(await embedText(text, taskType));
  }
  return out;
}
