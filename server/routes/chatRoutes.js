import express from 'express';
import {
  generateText,
  isGeminiConfigured,
  isGroqConfigured,
  scrubKey,
  transcribeAudioWithGroq,
} from '../llm.js';
import { getPreferencesByUserId } from '../models/preferencesModel.js';
import {
  addChatMessage,
  clearConversation,
  getOrCreateConversation,
  getRecentContextMessages,
  listMessages,
} from '../models/chatModel.js';
import {
  buildChatSystemPrompt,
  buildChatUserPrompt,
  detectLanguage,
  getFallbackChatReply,
  isRecipeOrAllergyQuery,
  retrieveMatchedRecipesForChat,
} from '../services/chatService.js';

const MAX_CHAT_MESSAGE_LENGTH = 1000;

export function resolveChatProvider() {
  const configured = String(process.env.CHAT_LLM_PROVIDER || 'auto').trim().toLowerCase();
  if (configured === 'groq' || configured === 'gemini') {
    return configured;
  }
  if (isGroqConfigured()) {
    return 'groq';
  }
  return String(process.env.LLM_PROVIDER || 'gemini').trim().toLowerCase();
}

function getModelForProvider(provider) {
  if (provider === 'groq') {
    return process.env.GROQ_MODEL || 'openai/gpt-oss-120b';
  }
  return process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
}

export function createChatRouter({
  getDb,
  requireAuth,
  chatRateLimiter,
  generateChatReply,
  transcribeAudio,
}) {
  const router = express.Router();
  router.use(requireAuth);

  router.get('/config', (_req, res) => {
    const provider = resolveChatProvider();
    return res.json({
      provider,
      model: getModelForProvider(provider),
      groqConfigured: isGroqConfigured(),
      whisperAvailable: isGroqConfigured() || Boolean(transcribeAudio),
    });
  });

  router.get('/', (req, res) => {
    const db = getDb();
    const messages = listMessages(db, req.user.id, 50);
    return res.json({ messages });
  });

  router.delete('/', (req, res) => {
    const db = getDb();
    clearConversation(db, req.user.id);
    return res.json({ ok: true });
  });

  router.post(
    '/transcribe',
    chatRateLimiter,
    express.raw({ type: ['audio/*', 'application/octet-stream'], limit: '5mb' }),
    async (req, res) => {
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        return res.status(400).json({ error: 'Please record some audio before sending.' });
      }

      const rawLang = String(req.query?.language || '').trim().toLowerCase();
      const hintLang = ['en', 'ur'].includes(rawLang) ? rawLang : undefined;
      const mimeType = String(req.headers['content-type'] || 'audio/webm').split(';')[0].trim();

      try {
        const transcribeFn = transcribeAudio || transcribeAudioWithGroq;
        const text = await transcribeFn({
          buffer: req.body,
          mimeType,
          language: hintLang,
        });

        const cleanText = String(text || '').trim();
        if (!cleanText) {
          return res.status(422).json({ error: 'Could not hear any speech. Please try speaking again.' });
        }

        return res.json({
          text: cleanText,
          language: detectLanguage(cleanText),
        });
      } catch (err) {
        const status = err?.status && Number.isInteger(err.status) ? err.status : 502;
        return res.status(status).json({
          error: scrubKey(err?.message || 'Voice transcription failed. Please try typing instead.'),
        });
      }
    }
  );

  router.post('/', chatRateLimiter, async (req, res) => {
    const rawMessage = req.body?.message;
    if (typeof rawMessage !== 'string') {
      return res.status(400).json({ error: 'message must be a string.' });
    }

    const cleanMessage = rawMessage.trim();
    if (!cleanMessage) {
      return res.status(400).json({ error: 'Please enter a message.' });
    }
    if (cleanMessage.length > MAX_CHAT_MESSAGE_LENGTH) {
      return res.status(400).json({
        error: `Message is too long. Maximum ${MAX_CHAT_MESSAGE_LENGTH} characters allowed.`,
      });
    }

    const db = getDb();
    const language = detectLanguage(cleanMessage);
    const conversation = getOrCreateConversation(db, req.user.id);
    const recentHistory = getRecentContextMessages(db, conversation.id, 6);
    const preferences = getPreferencesByUserId(db, req.user.id);

    const isFoodQuery = isRecipeOrAllergyQuery(cleanMessage);
    const matchedRecipes = isFoodQuery
      ? retrieveMatchedRecipesForChat(db, cleanMessage, preferences, 5)
      : [];

    // Save user message
    addChatMessage(db, {
      conversationId: conversation.id,
      userId: req.user.id,
      role: 'user',
      content: cleanMessage,
      language,
    });

    const system = buildChatSystemPrompt({
      language,
      preferences,
      matchedRecipes,
      isFoodQuery,
    });
    const userPrompt = buildChatUserPrompt({
      history: recentHistory,
      currentMessage: cleanMessage,
    });

    let replyText = '';
    let fallback = false;
    let activeProvider = resolveChatProvider();

    try {
      const llmFn =
        generateChatReply ||
        ((params) =>
          generateText({
            ...params,
            provider: activeProvider,
            responseMimeType: 'text/plain',
          }));

      const rawReply = await llmFn({
        system,
        user: userPrompt,
        language,
        matchedRecipes,
        preferences,
        cleanMessage,
      });

      replyText = String(rawReply || '').trim();
      if (!replyText) {
        throw new Error('Empty chat reply');
      }
    } catch (err) {
      const configuredMode = String(process.env.CHAT_LLM_PROVIDER || 'auto').trim().toLowerCase();
      if (!generateChatReply && configuredMode === 'auto' && activeProvider === 'groq' && isGeminiConfigured()) {
        try {
          const geminiReply = await generateText({
            system,
            user: userPrompt,
            provider: 'gemini',
            responseMimeType: 'text/plain',
          });
          replyText = String(geminiReply || '').trim();
          if (replyText) {
            activeProvider = 'gemini';
          }
        } catch {
          // Fall through to static localized fallback below.
        }
      }

      if (!replyText) {
        fallback = true;
        console.warn(
          JSON.stringify({
            event: 'chat_fallback',
            userId: req.user.id,
            provider: activeProvider,
            language,
            message: scrubKey(err?.message || 'Chat LLM failed'),
          })
        );
        replyText = getFallbackChatReply(language, { matchedRecipes });
      }
    }

    const assistantMsg = addChatMessage(db, {
      conversationId: conversation.id,
      userId: req.user.id,
      role: 'assistant',
      content: replyText,
      language,
    });

    return res.json({
      reply: replyText,
      language,
      provider: activeProvider,
      fallback,
      matchedRecipesCount: matchedRecipes.length,
      message: assistantMsg,
    });
  });

  return router;
}
