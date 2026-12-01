import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  MessageCircle,
  X,
  Send,
  Trash2,
  Sparkles,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Square,
  Loader2,
} from 'lucide-react';
import { apiRequest } from '../../services/apiClient';
import { useToast } from '../../context/ToastContext';

const QUICK_REPLIES = [
  'Quick chicken dinner',
  'Eid outfit ideas',
  '3-day Hunza trip',
  'کوئی آسان سبزی کی ترکیب بتائیں',
  'Mujhe spicy biryani ki recipe batao',
];

const VOICE_LANGUAGES = [
  { id: 'en', label: 'EN', bcp47: 'en-US', whisperLang: 'en' },
  { id: 'ur', label: 'اردو', bcp47: 'ur-PK', whisperLang: 'ur' },
  { id: 'hinglish', label: 'Hinglish', bcp47: 'en-IN', whisperLang: '' },
];

const URDU_SCRIPT_REGEX = /[\u0600-\u06FF]/;

function isUrduMessage(msg) {
  return msg?.language === 'ur' || URDU_SCRIPT_REGEX.test(msg?.content || '');
}

function stripMarkdownForSpeech(text) {
  return String(text || '')
    .replace(/[*_`#>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function pickSpeechVoice(voices, langCode) {
  if (!Array.isArray(voices) || voices.length === 0) return null;
  const target = langCode.toLowerCase();
  const exact = voices.find((v) => v.lang?.toLowerCase() === target);
  if (exact) return exact;
  const prefix = target.split('-')[0];
  return voices.find((v) => v.lang?.toLowerCase().startsWith(prefix)) || null;
}

export default function ChatbotWidget() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [chatConfig, setChatConfig] = useState({ provider: 'groq', whisperAvailable: false });

  // Voice states
  const [voiceLangId, setVoiceLangId] = useState('en');
  const [listening, setListening] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [speakingId, setSpeakingId] = useState(null);

  const messagesEndRef = useRef(null);
  const recognitionRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const mediaStreamRef = useRef(null);
  const audioChunksRef = useRef([]);
  const transcriptRef = useRef('');
  const cancelledVoiceRef = useRef(false);
  const { error, info } = useToast();

  const ttsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;
  const sttSupported =
    typeof window !== 'undefined' &&
    Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
  const recorderSupported =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== 'undefined';

  const stopSpeaking = useCallback(() => {
    if (ttsSupported) {
      window.speechSynthesis.cancel();
    }
    setSpeakingId(null);
  }, [ttsSupported]);

  const speakMessage = useCallback(
    (msg) => {
      if (!ttsSupported || !msg?.content) return;
      const cleanText = stripMarkdownForSpeech(msg.content);
      if (!cleanText) return;

      if (speakingId === msg.id) {
        stopSpeaking();
        return;
      }

      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(cleanText);
      const isUr = isUrduMessage(msg);
      const bcp47 = isUr
        ? 'ur-PK'
        : msg.language === 'hinglish'
        ? 'en-IN'
        : 'en-US';
      utterance.lang = bcp47;

      const voices = window.speechSynthesis.getVoices();
      const matchedVoice = pickSpeechVoice(voices, bcp47);
      if (matchedVoice) {
        utterance.voice = matchedVoice;
      }

      utterance.onend = () => {
        setSpeakingId((curr) => (curr === msg.id ? null : curr));
      };
      utterance.onerror = () => {
        setSpeakingId((curr) => (curr === msg.id ? null : curr));
      };

      setSpeakingId(msg.id);
      window.speechSynthesis.speak(utterance);
    },
    [speakingId, stopSpeaking, ttsSupported]
  );

  const stopVoiceCapture = useCallback((cancel = false) => {
    cancelledVoiceRef.current = cancel;
    if (recognitionRef.current) {
      try {
        if (cancel) {
          recognitionRef.current.abort();
        } else {
          recognitionRef.current.stop();
        }
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    if (cancel && mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    setListening(false);
  }, []);

  useEffect(() => {
    if (!open || loaded) return undefined;
    let active = true;
    Promise.allSettled([apiRequest('/api/chat'), apiRequest('/api/chat/config')]).then(
      ([histRes, cfgRes]) => {
        if (!active) return;
        if (histRes.status === 'fulfilled') {
          setMessages(Array.isArray(histRes.value?.messages) ? histRes.value.messages : []);
        }
        if (cfgRes.status === 'fulfilled' && cfgRes.value) {
          setChatConfig(cfgRes.value);
        }
        setLoaded(true);
      }
    );
    return () => {
      active = false;
    };
  }, [open, loaded]);

  useEffect(() => {
    if (open && messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, sending, open]);

  useEffect(() => {
    return () => {
      stopVoiceCapture(true);
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [stopVoiceCapture]);

  const sendMessage = useCallback(
    async (textToSend, { fromVoice = false } = {}) => {
      const trimmed = String(textToSend ?? input).trim();
      if (!trimmed || sending) return;

      const optimisticId = `temp-${Date.now()}`;
      const optimisticMsg = {
        id: optimisticId,
        role: 'user',
        content: trimmed,
        language: URDU_SCRIPT_REGEX.test(trimmed) ? 'ur' : 'en',
      };

      setMessages((prev) => [...prev, optimisticMsg]);
      setInput('');
      setSending(true);

      try {
        const res = await apiRequest('/api/chat', {
          method: 'POST',
          body: JSON.stringify({ message: trimmed }),
        });

        if (res.provider) {
          setChatConfig((prev) => ({ ...prev, provider: res.provider }));
        }

        const assistantMsg = res.message || {
          id: `bot-${Date.now()}`,
          role: 'assistant',
          content: res.reply,
          language: res.language || 'en',
        };

        setMessages((prev) => [...prev, assistantMsg]);

        if ((autoSpeak || fromVoice) && ttsSupported) {
          speakMessage(assistantMsg);
        }
      } catch (err) {
        error(err.message || 'Could not send message. Please try again.');
        setMessages((prev) => prev.filter((m) => m.id !== optimisticId));
      } finally {
        setSending(false);
      }
    },
    [autoSpeak, error, input, sending, speakMessage, ttsSupported]
  );

  const startMediaRecorderVoice = async (selectedLang) => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      audioChunksRef.current = [];

      const mimeType = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '';
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        if (mediaStreamRef.current) {
          mediaStreamRef.current.getTracks().forEach((t) => t.stop());
          mediaStreamRef.current = null;
        }
        mediaRecorderRef.current = null;
        setListening(false);

        if (cancelledVoiceRef.current) return;
        const blob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        if (blob.size === 0) return;

        setTranscribing(true);
        try {
          const query = selectedLang.whisperLang
            ? `?language=${encodeURIComponent(selectedLang.whisperLang)}`
            : '';
          const res = await apiRequest(`/api/chat/transcribe${query}`, {
            method: 'POST',
            headers: { 'Content-Type': blob.type || 'audio/webm' },
            body: blob,
          });
          if (res?.text) {
            await sendMessage(res.text, { fromVoice: true });
          }
        } catch (err) {
          error(err.message || 'Could not transcribe voice recording.');
        } finally {
          setTranscribing(false);
        }
      };

      cancelledVoiceRef.current = false;
      recorder.start();
      setListening(true);
    } catch {
      setListening(false);
      error('Microphone access was denied or unavailable.');
    }
  };

  const handleToggleVoiceInput = () => {
    if (sending || transcribing) return;

    if (listening) {
      stopVoiceCapture(false);
      return;
    }

    stopSpeaking();
    const selectedLang =
      VOICE_LANGUAGES.find((l) => l.id === voiceLangId) || VOICE_LANGUAGES[0];

    if (sttSupported) {
      const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
      const recognition = new SpeechRecognition();
      recognition.lang = selectedLang.bcp47;
      recognition.interimResults = true;
      recognition.continuous = false;

      transcriptRef.current = '';
      cancelledVoiceRef.current = false;
      recognitionRef.current = recognition;

      recognition.onresult = (event) => {
        let combined = '';
        for (let i = 0; i < event.results.length; i += 1) {
          combined += event.results[i][0]?.transcript || '';
        }
        transcriptRef.current = combined.trim();
        setInput(combined);
      };

      recognition.onerror = (event) => {
        const errCode = event?.error;
        if (errCode === 'aborted' || cancelledVoiceRef.current) return;
        if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
          error('Microphone permission denied. Please allow mic access in your browser.');
        } else if (errCode === 'no-speech') {
          info('No speech detected. Try speaking closer to the mic.');
        } else if (errCode === 'network' && recorderSupported && chatConfig?.whisperAvailable) {
          cancelledVoiceRef.current = true;
          startMediaRecorderVoice(selectedLang);
          return;
        } else {
          error('Voice recognition failed. Please try again or type your message.');
        }
        setListening(false);
      };

      recognition.onend = () => {
        recognitionRef.current = null;
        setListening(false);
        const spoken = transcriptRef.current.trim();
        transcriptRef.current = '';
        if (!cancelledVoiceRef.current && spoken) {
          sendMessage(spoken, { fromVoice: true });
        }
      };

      try {
        recognition.start();
        setListening(true);
      } catch {
        setListening(false);
        error('Could not start voice recognition.');
      }
      return;
    }

    if (recorderSupported && chatConfig?.whisperAvailable) {
      startMediaRecorderVoice(selectedLang);
      return;
    }

    error('Voice input is not supported in this browser. Try Chrome or Edge.');
  };

  const handleClearChat = async () => {
    try {
      stopSpeaking();
      await apiRequest('/api/chat', { method: 'DELETE' });
      setMessages([]);
      info('Chat history cleared.');
    } catch (err) {
      error(err.message || 'Could not clear chat.');
    }
  };

  const handleCloseWidget = () => {
    stopVoiceCapture(true);
    stopSpeaking();
    setOpen(false);
  };

  const providerLabel = chatConfig?.provider === 'groq' ? 'Groq AI' : 'Gemini AI';

  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col items-end">
      {/* Chat Window */}
      {open && (
        <div className="mb-3 w-[calc(100vw-2.5rem)] sm:w-96 h-[540px] max-h-[78vh] rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden animate-fade-in">
          {/* Header */}
          <div className="px-4 py-3.5 bg-gradient-to-r from-emerald-600 to-teal-600 text-white flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-white/20 flex items-center justify-center">
                <Sparkles className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-bold text-sm leading-tight">PakRecommend AI</h3>
                <p className="text-[11px] text-emerald-100">
                  {providerLabel} • EN • اردو • Hinglish
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1">
              {ttsSupported && (
                <button
                  type="button"
                  onClick={() => {
                    if (autoSpeak) stopSpeaking();
                    setAutoSpeak((prev) => !prev);
                  }}
                  title={autoSpeak ? 'Voice replies ON' : 'Voice replies OFF'}
                  aria-label={autoSpeak ? 'Disable voice replies' : 'Enable voice replies'}
                  className={`p-1.5 rounded-lg transition-colors ${
                    autoSpeak ? 'bg-white/25 text-white' : 'hover:bg-white/20 text-emerald-100'
                  }`}
                >
                  {autoSpeak ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                </button>
              )}
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearChat}
                  title="Clear chat"
                  aria-label="Clear chat"
                  className="p-1.5 rounded-lg hover:bg-white/20 transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={handleCloseWidget}
                title="Close chat"
                aria-label="Close chat"
                className="p-1.5 rounded-lg hover:bg-white/20 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Messages Area */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/70 dark:bg-slate-950/60">
            {messages.length === 0 && !sending && (
              <div className="text-center py-6 px-3 space-y-2">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Ask me about Pakistani Recipes, Fashion, or Travel!
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Type or tap the mic in English, اردو, or Hinglish — I will reply in the same language.
                </p>
              </div>
            )}

            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              const isUrdu = isUrduMessage(msg);
              const isSpeaking = speakingId === msg.id;

              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                >
                  <div
                    dir="auto"
                    className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-[13px] whitespace-pre-wrap break-words shadow-2xs ${
                      isUrdu ? 'font-urdu text-right' : 'leading-relaxed text-left'
                    } ${
                      isUser
                        ? 'bg-emerald-600 text-white rounded-br-sm'
                        : 'bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200/80 dark:border-slate-700 rounded-bl-sm'
                    }`}
                  >
                    {msg.content}
                  </div>
                  {!isUser && ttsSupported && (
                    <button
                      type="button"
                      onClick={() => speakMessage(msg)}
                      aria-label={isSpeaking ? 'Stop reading aloud' : 'Read reply aloud'}
                      className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium text-slate-500 dark:text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors"
                    >
                      {isSpeaking ? (
                        <>
                          <Square className="w-2.5 h-2.5 fill-current" />
                          Stop
                        </>
                      ) : (
                        <>
                          <Volume2 className="w-3 h-3" />
                          Listen
                        </>
                      )}
                    </button>
                  )}
                </div>
              );
            })}

            {/* Typing indicator */}
            {sending && (
              <div className="flex justify-start">
                <div className="bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 rounded-2xl rounded-bl-sm px-4 py-3 flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-bounce" />
                  <span
                    className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-bounce"
                    style={{ animationDelay: '150ms' }}
                  />
                  <span
                    className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-bounce"
                    style={{ animationDelay: '300ms' }}
                  />
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Quick-reply Chips */}
          <div className="px-3 py-2 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex gap-1.5 overflow-x-auto shrink-0">
            {QUICK_REPLIES.map((chip) => (
              <button
                key={chip}
                type="button"
                disabled={sending}
                dir="auto"
                onClick={() => sendMessage(chip)}
                className={`shrink-0 px-2.5 py-1 rounded-full text-[11px] font-medium border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-emerald-500 hover:text-emerald-700 dark:hover:text-emerald-300 transition-colors disabled:opacity-50 ${
                  URDU_SCRIPT_REGEX.test(chip) ? 'font-urdu' : ''
                }`}
              >
                {chip}
              </button>
            ))}
          </div>

          {/* Voice Language & Live Status Bar */}
          {(sttSupported || (recorderSupported && chatConfig?.whisperAvailable)) && (
            <div className="px-3 py-1.5 border-t border-slate-100 dark:border-slate-800/80 bg-slate-50/80 dark:bg-slate-900/90 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-1">
                <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400 mr-1">
                  Voice:
                </span>
                {VOICE_LANGUAGES.map((lang) => (
                  <button
                    key={lang.id}
                    type="button"
                    disabled={listening || transcribing}
                    onClick={() => setVoiceLangId(lang.id)}
                    className={`px-2 py-0.5 rounded-md text-[10px] font-semibold transition-colors ${
                      voiceLangId === lang.id
                        ? 'bg-emerald-600 text-white'
                        : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:border-emerald-400'
                    }`}
                  >
                    {lang.label}
                  </button>
                ))}
              </div>
              {listening && (
                <span className="text-[10px] font-semibold text-rose-600 dark:text-rose-400 flex items-center gap-1 animate-pulse">
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                  Listening...
                </span>
              )}
              {transcribing && (
                <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  Transcribing...
                </span>
              )}
            </div>
          )}

          {/* Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
            className="p-3 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center gap-2 shrink-0"
          >
            <input
              type="text"
              dir="auto"
              maxLength={1000}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                listening
                  ? 'Speak now...'
                  : 'Ask or speak in English, اردو, or Hinglish...'
              }
              className="flex-1 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
            />
            <button
              type="button"
              onClick={handleToggleVoiceInput}
              disabled={sending || transcribing}
              title={listening ? 'Stop voice input' : 'Speak your question'}
              aria-label={listening ? 'Stop voice input' : 'Start voice input'}
              className={`p-2.5 rounded-xl transition-colors shrink-0 disabled:opacity-50 ${
                listening
                  ? 'bg-rose-600 hover:bg-rose-700 text-white animate-pulse'
                  : 'bg-slate-100 dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700'
              }`}
            >
              {transcribing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : listening ? (
                <MicOff className="w-4 h-4" />
              ) : (
                <Mic className="w-4 h-4" />
              )}
            </button>
            <button
              type="submit"
              disabled={!input.trim() || sending || transcribing}
              aria-label="Send message"
              className="p-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50 transition-colors shrink-0"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}

      {/* Floating Toggle Button */}
      <button
        type="button"
        onClick={() => (open ? handleCloseWidget() : setOpen(true))}
        aria-label={open ? 'Close AI Chat' : 'Open AI Chat'}
        className="w-14 h-14 rounded-full bg-gradient-to-tr from-emerald-600 to-teal-500 hover:from-emerald-700 hover:to-teal-600 text-white shadow-xl shadow-emerald-600/30 flex items-center justify-center transition-transform hover:scale-105 active:scale-95"
      >
        {open ? <X className="w-6 h-6" /> : <MessageCircle className="w-6 h-6" />}
      </button>
    </div>
  );
}
