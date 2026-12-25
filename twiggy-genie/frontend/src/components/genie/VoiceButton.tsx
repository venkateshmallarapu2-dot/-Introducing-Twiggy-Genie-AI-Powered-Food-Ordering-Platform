'use client';
/**
 * VoiceButton – microphone + language-indicator for the Genie chat.
 *
 * Shows:
 *  - Mic button (pulses when active)
 *  - Interim transcript badge
 *  - Detected language pill
 *  - Capability notice when STT is unsupported
 */
import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Volume2, VolumeX } from 'lucide-react';
import {
  VoiceRecorder, detectLanguage, speak, stopSpeaking, isSpeaking,
  isSpeechRecognitionSupported, isSpeechSynthesisSupported,
  isTtsAvailableForLang, SUPPORTED_LANGUAGES,
  DetectedLanguage, LangCode,
} from '../../lib/voice';

export interface VoiceButtonProps {
  onTranscript: (text: string, lang: DetectedLanguage) => void;
  onInterim?: (text: string) => void;
  disabled?: boolean;
  geminiKey: string;   // passed from env at build time
}

export default function VoiceButton({
  onTranscript, onInterim, disabled = false, geminiKey,
}: VoiceButtonProps) {
  const [state, setState] = useState<'idle' | 'listening' | 'processing'>('idle');
  const [interim, setInterim] = useState('');
  const [detectedLang, setDetectedLang] = useState<DetectedLanguage | null>(null);
  const [ttsOn, setTtsOn] = useState(true);
  const [supported, setSupported] = useState(true);
  const recorderRef = useRef<VoiceRecorder | null>(null);
  const holdTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setSupported(isSpeechRecognitionSupported());
    return () => { recorderRef.current?.destroy(); };
  }, []);

  const startListening = () => {
    if (state !== 'idle' || disabled) return;
    stopSpeaking();

    recorderRef.current = new VoiceRecorder({
      onState: s => {
        if (s === 'listening') setState('listening');
        else { setState('idle'); setInterim(''); }
      },
      onResult: async result => {
        if (result.isFinal) {
          setState('processing');
          setInterim('');

          // Detect language via Gemini (fast, 1 turn)
          const lang = await detectLanguage(result.transcript, geminiKey);
          setDetectedLang(lang);
          onTranscript(result.transcript, lang);
          setState('idle');
        } else {
          setInterim(result.transcript);
          onInterim?.(result.transcript);
        }
      },
      onError: msg => {
        setState('idle');
        setInterim('');
        if (msg) onTranscript(`[Voice error: ${msg}]`, { code: 'en-IN', name: 'English', confidence: 'low' });
      },
    });
    recorderRef.current.start();
  };

  const stopListening = () => {
    recorderRef.current?.stop();
    setInterim('');
  };

  const toggleMic = () => {
    if (state === 'idle') startListening();
    else stopListening();
  };

  if (!supported) {
    return (
      <div className="flex items-center gap-1.5 text-xs text-muted bg-bg-secondary rounded-full px-3 py-1.5">
        <MicOff size={12} /> Voice not supported (use Chrome/Edge)
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2">
      {/* Interim transcript */}
      {interim && (
        <div className="flex-1 min-w-0">
          <p className="text-xs text-muted italic truncate">
            🎤 {interim}
          </p>
        </div>
      )}

      {/* Detected language pill */}
      {detectedLang && state === 'idle' && (
        <span className="text-[10px] bg-[var(--bg-subtle)] border border-border px-2 py-0.5 rounded-full font-medium flex-shrink-0">
          {detectedLang.name}
        </span>
      )}

      {/* TTS toggle */}
      {isSpeechSynthesisSupported() && (
        <button
          onClick={() => { setTtsOn(t => !t); if (ttsOn) stopSpeaking(); }}
          className="p-1.5 rounded-full hover:bg-bg-secondary transition-colors text-muted"
          title={ttsOn ? 'Mute voice response' : 'Enable voice response'}
        >
          {ttsOn ? <Volume2 size={15} /> : <VolumeX size={15} />}
        </button>
      )}

      {/* Mic button */}
      <button
        onClick={toggleMic}
        disabled={disabled}
        title={state === 'idle' ? 'Click to speak (multilingual)' : 'Click to stop'}
        className={`relative w-9 h-9 rounded-full flex items-center justify-center transition-all disabled:opacity-40 ${
          state === 'listening'
            ? 'text-white shadow-lg'
            : state === 'processing'
            ? 'text-white shadow-md animate-pulse'
            : 'text-body'
        }`}
        style={state === 'listening'
          ? { background:'var(--error)' }
          : state === 'processing'
          ? { background:'var(--ink)' }
          : { background:'var(--bg-subtle)' }}
      >
        {state === 'listening' ? <MicOff size={16} /> : <Mic size={16} />}
        {state === 'listening' && (
          <>
            <span className="absolute inset-0 rounded-full bg-red-400 animate-ping opacity-40" />
            <span className="absolute -inset-1 rounded-full border-2 border-red-400 opacity-60 animate-pulse" />
          </>
        )}
      </button>
    </div>
  );
}

// ── Hook to wire VoiceButton → TTS back (exported for FullChat/GenieChat) ─────
export function useTtsForMessage() {
  const [speaking, setSpeaking] = useState(false);
  const [ttsLangSupported, setTtsLangSupported] = useState(true);

  const speakMessage = (text: string, lang: LangCode) => {
    setSpeaking(true);
    const result = speak(text, { lang, rate: 0.95 }, () => setSpeaking(false));
    if (result === 'no-voice') {
      setTtsLangSupported(false);
    }
  };

  const stopMessage = () => { stopSpeaking(); setSpeaking(false); };

  return { speaking, ttsLangSupported, speakMessage, stopMessage };
}

