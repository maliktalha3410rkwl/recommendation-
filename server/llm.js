/**
 * Single place to switch LLM providers.
 * Supports "gemini" (default for structured recommendations) and "groq" (chatbot & fast chat/transcription).
 */

import { GoogleGenerativeAI } from '@google/generative-ai';

const RETRY_STATUSES = new Set([429, 503]);
const BACKOFF_MS = [800, 1600];
const DEFAULT_LLM_TIMEOUT_MS = Number(process.env.LLM_TIMEOUT_MS) || 35000;
const GROQ_CHAT_URL = 'https://api.groq.com/openai/v1/chat/completions';
const GROQ_TRANSCRIBE_URL = 'https://api.groq.com/openai/v1/audio/transcriptions';
const DEFAULT_GROQ_MODEL = 'openai/gpt-oss-120b';
const GROQ_FALLBACK_MODELS = ['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'qwen/qwen3.8-27b'];
const DEFAULT_GROQ_WHISPER_MODEL = 'whisper-large-v3-turbo';

export function isGroqConfigured() {
  const key = String(process.env.GROQ_API_KEY || '').trim();
  return Boolean(key && key !== 'your_groq_api_key_here');
}

export function isGeminiConfigured() {
  const key = String(process.env.GEMINI_API_KEY || '').trim();
  return Boolean(key && key !== 'your_gemini_api_key_here');
}

export function scrubKey(message, key = process.env.GEMINI_API_KEY) {
  let text = String(message || 'LLM request failed.');
  for (const secret of [key, process.env.GEMINI_API_KEY, process.env.GROQ_API_KEY]) {
    if (secret) {
      text = text.split(secret).join('***');
    }
  }
  return text
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '***')
    .replace(/gsk_[0-9A-Za-z_-]{16,}/g, '***');
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function withTimeout(promise, ms, label = 'LLM') {
  let timer = null;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const err = new Error(`${label} request timed out. Please try again.`);
      err.status = 504;
      err.code = 'llm_timeout';
      err.retryable = true;
      reject(err);
    }, ms);
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

function buildClassifiedError({ status, message, code, raw }) {
  const err = new Error(message);
  err.status = status >= 400 ? status : 502;
  err.code = code || 'llm_error';
  err.retryable = true;
  err.detail = raw;
  return err;
}

function classifyProviderError(error, apiKey, { label, envKeyName, envModelName }) {
  const raw = scrubKey(error?.message || `${label} request failed.`, apiKey);
  const statusMatch = raw.match(/\[(\d{3})\s/);
  const status = Number(statusMatch?.[1]) || error?.status || 502;
  let message = `${label} request failed. Please try again.`;

  if (error?.code === 'llm_timeout' || error?.name === 'AbortError' || status === 504) {
    message = `${label} request timed out. Please try again.`;
  } else if (status === 429 || /high demand|rate|quota/i.test(raw)) {
    message = 'The LLM is busy or rate-limited. Please retry shortly.';
  } else if (status === 404 || /no longer available|not found|does not exist/i.test(raw)) {
    message = `The configured ${label} model is unavailable. Update ${envModelName} in server/.env.`;
  } else if (status === 401 || status === 403 || /api key|permission|unauthorized|invalid_api_key/i.test(raw)) {
    message = `${label} rejected the API key. Check ${envKeyName} in server/.env.`;
  } else if (status >= 500) {
    message = `${label} is temporarily unavailable. Please try again.`;
  }

  return buildClassifiedError({
    status: error?.name === 'AbortError' ? 504 : status,
    message,
    code: error?.name === 'AbortError' ? 'llm_timeout' : error?.code,
    raw,
  });
}

async function runWithRetry(fn, classifyError) {
  let lastError = null;
  for (let attempt = 0; attempt <= BACKOFF_MS.length; attempt += 1) {
    try {
      return await fn();
    } catch (error) {
      if (error.code === 'missing_key') throw error;
      const classified =
        error.retryable && error.status && error.detail ? error : classifyError(error);
      lastError = classified;

      const shouldBackoff =
        RETRY_STATUSES.has(classified.status) && attempt < BACKOFF_MS.length;
      if (!shouldBackoff) throw classified;

      await sleep(BACKOFF_MS[attempt]);
    }
  }
  throw lastError;
}

async function callGeminiOnce({
  system,
  user,
  responseSchema,
  responseMimeType = 'application/json',
  apiKey,
  modelName,
}) {
  const genAI = new GoogleGenerativeAI(apiKey);
  const generationConfig = {
    temperature: 0.7,
    maxOutputTokens: 4096,
    responseMimeType,
  };
  if (responseSchema) {
    generationConfig.responseSchema = responseSchema;
  }

  const model = genAI.getGenerativeModel({
    model: modelName,
    systemInstruction: system,
    generationConfig,
  });

  const result = await withTimeout(model.generateContent(user), DEFAULT_LLM_TIMEOUT_MS, 'Gemini');
  const text = result?.response?.text?.() ?? '';
  if (!text.trim()) {
    const err = new Error('The LLM returned an empty response.');
    err.status = 502;
    err.retryable = true;
    throw err;
  }
  return text;
}

async function generateWithGemini({ system, user, responseSchema, responseMimeType, model }) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'your_gemini_api_key_here') {
    const err = new Error('GEMINI_API_KEY is missing. Set it in server/.env');
    err.status = 500;
    err.code = 'missing_key';
    throw err;
  }

  const modelName = model || process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  return runWithRetry(
    () =>
      callGeminiOnce({
        system,
        user,
        responseSchema,
        responseMimeType,
        apiKey,
        modelName,
      }),
    (error) =>
      classifyProviderError(error, apiKey, {
        label: 'Gemini',
        envKeyName: 'GEMINI_API_KEY',
        envModelName: 'GEMINI_MODEL',
      })
  );
}

async function callGroqOnce({
  system,
  user,
  messages,
  responseMimeType,
  apiKey,
  modelName,
  fetchImpl = fetch,
}) {
  const chatMessages = Array.isArray(messages) && messages.length > 0
    ? messages
    : [
        ...(system ? [{ role: 'system', content: String(system) }] : []),
        { role: 'user', content: String(user || '') },
      ];

  const payload = {
    model: modelName,
    messages: chatMessages,
    temperature: 0.7,
    max_tokens: 2048,
  };

  if (responseMimeType === 'application/json') {
    payload.response_format = { type: 'json_object' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DEFAULT_LLM_TIMEOUT_MS);

  try {
    const response = await fetchImpl(GROQ_CHAT_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const apiMsg = data?.error?.message || response.statusText || 'Groq request failed';
      const err = new Error(`[${response.status} ${response.statusText}] ${apiMsg}`);
      err.status = response.status;
      throw err;
    }

    const text = data?.choices?.[0]?.message?.content ?? '';
    if (!String(text).trim()) {
      const err = new Error('Groq returned an empty response.');
      err.status = 502;
      err.retryable = true;
      throw err;
    }

    return String(text);
  } finally {
    clearTimeout(timer);
  }
}

export async function generateWithGroq({
  system,
  user,
  messages,
  responseMimeType = 'text/plain',
  model,
  fetchImpl,
} = {}) {
  const apiKey = process.env.GROQ_API_KEY;
  if (!isGroqConfigured()) {
    const err = new Error('GROQ_API_KEY is missing. Set it in server/.env');
    err.status = 500;
    err.code = 'missing_key';
    throw err;
  }

  const primaryModel = model || process.env.GROQ_MODEL || DEFAULT_GROQ_MODEL;
  const candidateModels = model
    ? [primaryModel]
    : [primaryModel, ...GROQ_FALLBACK_MODELS.filter((m) => m !== primaryModel)];

  let lastError = null;
  for (const candidate of candidateModels) {
    try {
      return await runWithRetry(
        () =>
          callGroqOnce({
            system,
            user,
            messages,
            responseMimeType,
            apiKey,
            modelName: candidate,
            fetchImpl,
          }),
        (error) =>
          classifyProviderError(error, apiKey, {
            label: 'Groq',
            envKeyName: 'GROQ_API_KEY',
            envModelName: 'GROQ_MODEL',
          })
      );
    } catch (error) {
      lastError = error;
      if (error.status !== 404) {
        throw error;
      }
    }
  }

  throw lastError;
}

export async function transcribeAudioWithGroq({
  buffer,
  mimeType = 'audio/webm',
  language,
  model,
  fetchImpl = fetch,
} = {}) {
  if (!isGroqConfigured()) {
    const err = new Error('GROQ_API_KEY is missing. Set it in server/.env');
    err.status = 500;
    err.code = 'missing_key';
    throw err;
  }

  if (!buffer || !buffer.length) {
    const err = new Error('Audio payload is empty.');
    err.status = 400;
    throw err;
  }

  const apiKey = process.env.GROQ_API_KEY;
  const modelName = model || process.env.GROQ_WHISPER_MODEL || DEFAULT_GROQ_WHISPER_MODEL;
  const ext = mimeType.includes('mp4')
    ? 'm4a'
    : mimeType.includes('ogg')
    ? 'ogg'
    : mimeType.includes('wav')
    ? 'wav'
    : mimeType.includes('mpeg') || mimeType.includes('mp3')
    ? 'mp3'
    : 'webm';

  const form = new FormData();
  form.append('file', new Blob([buffer], { type: mimeType }), `voice.${ext}`);
  form.append('model', modelName);
  form.append('response_format', 'json');
  if (language === 'ur') {
    form.append('language', 'ur');
  } else if (language === 'en') {
    form.append('language', 'en');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DEFAULT_LLM_TIMEOUT_MS);

  try {
    const response = await fetchImpl(GROQ_TRANSCRIBE_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      body: form,
      signal: controller.signal,
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const apiMsg = data?.error?.message || response.statusText || 'Groq transcription failed';
      const err = new Error(`[${response.status} ${response.statusText}] ${apiMsg}`);
      err.status = response.status;
      throw classifyProviderError(err, apiKey, {
        label: 'Groq',
        envKeyName: 'GROQ_API_KEY',
        envModelName: 'GROQ_WHISPER_MODEL',
      });
    }

    return String(data?.text || '').trim();
  } catch (error) {
    if (error.detail) throw error;
    throw classifyProviderError(error, apiKey, {
      label: 'Groq',
      envKeyName: 'GROQ_API_KEY',
      envModelName: 'GROQ_WHISPER_MODEL',
    });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Generate text from the configured provider ("gemini" or "groq").
 * @param {{ system?: string, user?: string, messages?: Array, responseSchema?: object, responseMimeType?: string, provider?: string, model?: string, fetchImpl?: Function }} params
 * @returns {Promise<string>}
 */
export async function generateText({
  system,
  user,
  messages,
  responseSchema,
  responseMimeType,
  provider,
  model,
  fetchImpl,
} = {}) {
  const activeProvider = String(provider || process.env.LLM_PROVIDER || 'gemini').toLowerCase();

  if (activeProvider === 'gemini') {
    return generateWithGemini({ system, user, responseSchema, responseMimeType, model });
  }

  if (activeProvider === 'groq') {
    return generateWithGroq({ system, user, messages, responseMimeType, model, fetchImpl });
  }

  const err = new Error(`Unsupported LLM_PROVIDER: ${activeProvider}. Use "gemini" or "groq".`);
  err.status = 500;
  throw err;
}
