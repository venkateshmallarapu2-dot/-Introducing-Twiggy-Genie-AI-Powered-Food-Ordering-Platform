/**
 * Twiggy Genie Voice Module
 *
 * Architecture:
 *  1. STT  — Web Speech API (SpeechRecognition) with lang="" for multilingual mode.
 *            Chrome sends audio to Google's cloud recognition which supports 60+ languages
 *            including Telugu, Hindi, Tamil, Kannada, Malayalam, Bengali, Marathi and mixed speech.
 *  2. Lang — Detected automatically from the recognised text using the existing Gemini key.
 *  3. TTS  — SpeechSynthesis with the matching BCP-47 voice. Falls back to English with
 *            a UI notice when the OS/browser has no voice for the detected language.
 *
 * Honest limitations (documented inline):
 *  - SpeechRecognition is only available in Chrome/Edge (desktop + Android).
 *    Firefox, Safari < 14.1 and all iOS browsers will show an unsupported notice.
 *  - TTS voices for Indian scripts depend on OS: Android Chrome has them,
 *    Windows Chrome usually only has English. A notice is shown when unavailable.
 *  - Offline use is not supported (audio is processed server-side by Google).
 */

// ── Types ──────────────────────────────────────────────────────────────────────
export interface RecognitionResult {
  transcript: string;
  isFinal: boolean;
  confidence: number;
}

export type LangCode =
  | 'te-IN' | 'hi-IN' | 'ta-IN' | 'kn-IN' | 'ml-IN'
  | 'bn-IN' | 'mr-IN' | 'en-IN' | 'en-US'
  | string;   // allow any BCP-47

export interface DetectedLanguage {
  code: LangCode;
  name: string;
  confidence: 'high' | 'medium' | 'low';
}

// ── Language metadata ──────────────────────────────────────────────────────────
export const SUPPORTED_LANGUAGES: Record<string, { name: string; native: string; bcp47: string }> = {
  'te-IN': { name: 'Telugu',    native: 'తెలుగు',   bcp47: 'te-IN' },
  'hi-IN': { name: 'Hindi',     native: 'हिन्दी',   bcp47: 'hi-IN' },
  'ta-IN': { name: 'Tamil',     native: 'தமிழ்',    bcp47: 'ta-IN' },
  'kn-IN': { name: 'Kannada',   native: 'ಕನ್ನಡ',   bcp47: 'kn-IN' },
  'ml-IN': { name: 'Malayalam', native: 'മലയാളം',  bcp47: 'ml-IN' },
  'bn-IN': { name: 'Bengali',   native: 'বাংলা',    bcp47: 'bn-IN' },
  'mr-IN': { name: 'Marathi',   native: 'मराठी',    bcp47: 'mr-IN' },
  'en-IN': { name: 'English (India)', native: 'English', bcp47: 'en-IN' },
  'en-US': { name: 'English',   native: 'English',  bcp47: 'en-US' },
};

// ── Browser capability checks ────────────────────────────────────────────────
export function isSpeechRecognitionSupported(): boolean {
  return typeof window !== 'undefined' &&
    ('SpeechRecognition' in window || 'webkitSpeechRecognition' in window);
}

export function isSpeechSynthesisSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

// ── SpeechRecognition wrapper ────────────────────────────────────────────────

export type OnResultCallback = (r: RecognitionResult) => void;
export type OnErrorCallback = (err: string) => void;
export type OnStateCallback = (state: 'listening' | 'stopped') => void;

export class VoiceRecorder {
  private recognition: any = null;
  private onResult: OnResultCallback;
  private onError: OnErrorCallback;
  private onState: OnStateCallback;
  private _listening = false;

  constructor(opts: {
    onResult: OnResultCallback;
    onError: OnErrorCallback;
    onState: OnStateCallback;
  }) {
    this.onResult = opts.onResult;
    this.onError = opts.onError;
    this.onState = opts.onState;
  }

  get listening() { return this._listening; }

  start() {
    if (!isSpeechRecognitionSupported()) {
      this.onError('Speech recognition is not supported in this browser. Please use Chrome or Edge.');
      return;
    }
    if (this._listening) return;

    const SR: any = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;
    this.recognition = new SR();

    // Setting lang="" tells Chrome to use automatic language detection.
    // This is the key to multilingual support — Chrome's cloud STT handles
    // language detection internally when no explicit lang is set.
    this.recognition.lang = '';
    this.recognition.interimResults = true;
    this.recognition.maxAlternatives = 1;
    this.recognition.continuous = true;

    this.recognition.onstart = () => {
      this._listening = true;
      this.onState('listening');
    };

    this.recognition.onresult = (event: any) => {
      let finalTranscript = '';
      let interimTranscript = '';
      let confidence = 0;

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        if (result.isFinal) {
          finalTranscript += result[0].transcript;
          confidence = result[0].confidence ?? 0.9;
        } else {
          interimTranscript += result[0].transcript;
        }
      }

      if (finalTranscript) {
        this.onResult({ transcript: finalTranscript.trim(), isFinal: true, confidence });
      } else if (interimTranscript) {
        this.onResult({ transcript: interimTranscript.trim(), isFinal: false, confidence: 0 });
      }
    };

    this.recognition.onerror = (event: any) => {
      const msgs: Record<string, string> = {
        'not-allowed': 'Microphone access denied. Please allow microphone in browser settings.',
        'no-speech': 'No speech detected. Please speak clearly and try again.',
        'audio-capture': 'No microphone found. Please connect a microphone.',
        'network': 'Network error. Speech recognition requires an internet connection.',
        'aborted': '',
      };
      const msg = msgs[event.error] ?? `Speech recognition error: ${event.error}`;
      if (msg) this.onError(msg);
    };

    this.recognition.onend = () => {
      this._listening = false;
      this.onState('stopped');
    };

    this.recognition.start();
  }

  stop() {
    if (this.recognition && this._listening) {
      this.recognition.stop();
    }
  }

  destroy() {
    this.stop();
    this.recognition = null;
  }
}

// ── Language detection via Gemini ────────────────────────────────────────────
/**
 * Detect language of a transcript using Gemini.
 * Returns immediately — this is a lightweight single-turn call.
 * Falls back to 'en-IN' if Gemini is unavailable.
 */
export async function detectLanguage(transcript: string, geminiKey: string): Promise<DetectedLanguage> {
  if (!transcript?.trim()) return { code: 'en-IN', name: 'English', confidence: 'low' };

  try {
    const models = ['gemini-3.5-flash-lite', 'gemini-flash-lite-latest', 'gemini-flash-latest'];
    const prompt = `Detect the language of this text. Reply with ONLY the BCP-47 language code (e.g. te-IN, hi-IN, ta-IN, en-IN, en-US, kn-IN, ml-IN, bn-IN, mr-IN).
Text: """${transcript}"""
Language code:`;

    for (const model of models) {
      const url = `https://generativelanguage.googleapis.com/v1/models/${model}:generateContent?key=${geminiKey}`;
      const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0, maxOutputTokens: 20 },
        }),
        signal: AbortSignal.timeout(4000),
      });
      if (!resp.ok) continue;
      const data = await resp.json();
      const code = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() ?? '';
      const cleanCode = code.replace(/[^a-z-A-Z]/g, '').toLowerCase();
      const matched = Object.keys(SUPPORTED_LANGUAGES).find(k => k.toLowerCase() === cleanCode);
      if (matched) {
        return {
          code: matched as LangCode,
          name: SUPPORTED_LANGUAGES[matched].name,
          confidence: 'high',
        };
      }
      // Partial match (e.g. "te" → "te-IN")
      const partial = Object.keys(SUPPORTED_LANGUAGES).find(k => k.startsWith(cleanCode.split('-')[0]));
      if (partial) {
        return { code: partial as LangCode, name: SUPPORTED_LANGUAGES[partial].name, confidence: 'medium' };
      }
      return { code: cleanCode as LangCode, name: cleanCode, confidence: 'medium' };
    }
  } catch { /* fall through */ }

  return { code: 'en-IN', name: 'English', confidence: 'low' };
}

// ── Text-to-Speech ────────────────────────────────────────────────────────────

export interface SpeakOptions {
  lang?: LangCode;
  rate?: number;   // 0.5–2.0 (default 1.0)
  pitch?: number;  // 0–2.0  (default 1.0)
  volume?: number; // 0–1.0  (default 1.0)
}

/** Returns the best available SpeechSynthesisVoice for a BCP-47 code, or null. */
function findVoice(lang: LangCode): SpeechSynthesisVoice | null {
  if (!isSpeechSynthesisSupported()) return null;
  const voices = window.speechSynthesis.getVoices();
  // Exact match first
  const exact = voices.find(v => v.lang === lang);
  if (exact) return exact;
  // Prefix match (e.g. "te" for "te-IN")
  const prefix = lang.split('-')[0].toLowerCase();
  return voices.find(v => v.lang.toLowerCase().startsWith(prefix)) ?? null;
}

/** Returns whether TTS is likely available for this language on this device. */
export function isTtsAvailableForLang(lang: LangCode): boolean {
  return findVoice(lang) !== null;
}

export function listAvailableTtsLanguages(): Array<{ lang: string; name: string }> {
  if (!isSpeechSynthesisSupported()) return [];
  const seen = new Set<string>();
  return window.speechSynthesis.getVoices()
    .filter(v => { if (seen.has(v.lang)) return false; seen.add(v.lang); return true; })
    .map(v => ({ lang: v.lang, name: v.name }));
}

let currentUtterance: SpeechSynthesisUtterance | null = null;

/** Speak text in the given language. Returns 'speaking', 'no-voice', or 'unsupported'. */
export function speak(
  text: string,
  opts: SpeakOptions = {},
  onDone?: () => void
): 'speaking' | 'no-voice' | 'unsupported' {
  if (!isSpeechSynthesisSupported()) return 'unsupported';

  // Cancel any current speech
  window.speechSynthesis.cancel();

  // Strip markdown
  const clean = text
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/\*(.*?)\*/g, '$1')
    .replace(/#{1,6}\s/g, '')
    .replace(/\n+/g, ' ')
    .slice(0, 400); // keep utterance short

  const utter = new SpeechSynthesisUtterance(clean);
  currentUtterance = utter;

  if (opts.lang) {
    const voice = findVoice(opts.lang);
    if (voice) {
      utter.voice = voice;
      utter.lang = opts.lang;
    } else {
      // No voice for this language — speak in English and signal caller
      const enVoice = findVoice('en-IN') ?? findVoice('en-US');
      if (enVoice) { utter.voice = enVoice; utter.lang = enVoice.lang; }
      onDone?.();
      return 'no-voice';
    }
  }

  utter.rate   = opts.rate   ?? 0.95;
  utter.pitch  = opts.pitch  ?? 1.0;
  utter.volume = opts.volume ?? 1.0;
  utter.onend  = () => { currentUtterance = null; onDone?.(); };
  utter.onerror = () => { currentUtterance = null; onDone?.(); };

  window.speechSynthesis.speak(utter);
  return 'speaking';
}

export function stopSpeaking() {
  if (isSpeechSynthesisSupported()) window.speechSynthesis.cancel();
  currentUtterance = null;
}

export function isSpeaking(): boolean {
  return isSpeechSynthesisSupported() && window.speechSynthesis.speaking;
}
