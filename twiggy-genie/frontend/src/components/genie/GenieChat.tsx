'use client';
/**
 * GenieChat — EXCLUSIVE BLACK + WHITE theme via [data-chat] scope.
 * Zero orange/green colours here. All styling uses --chat-* CSS variables.
 */
import { useState, useRef, useEffect, useCallback } from 'react';
import { Send, ChevronDown } from 'lucide-react';
import Image from 'next/image';
import { ChatMessage, ChatCard } from '../../types';
import { useAuthStore } from '../../store/authStore';
import { useCartStore } from '../../store/cartStore';
import RestaurantCardComp from './cards/RestaurantCard';
import FoodCard from './cards/FoodCard';
import CartPreviewCard from './cards/CartPreviewCard';
import OrderConfirmationCard from './cards/OrderConfirmationCard';
import OrderTrackingCard from './cards/OrderTrackingCard';
import VoiceButton from './VoiceButton';
import { DetectedLanguage } from '../../lib/voice';

const CARD_SENTINEL = '§CARDS§';
const CARD_END      = '§END§';

// Fresh auth snapshot at send time — avoids the hydrate race that made the
// chat ask logged-in users to log in.
function authToken(): string | null {
  if (typeof window === 'undefined') return useAuthStore.getState().token;
  return useAuthStore.getState().token ?? localStorage.getItem('tg_token');
}
function authUser() {
  return useAuthStore.getState().user;
}

function parseStream(raw: string): { text: string; cards: ChatCard[] } {
  const idx = raw.indexOf(CARD_SENTINEL);
  if (idx === -1) return { text: raw, cards: [] };
  const text = raw.slice(0, idx).trim();
  const tail = raw.slice(idx + CARD_SENTINEL.length);
  const endIdx = tail.indexOf(CARD_END);
  try { return { text, cards: endIdx >= 0 ? JSON.parse(tail.slice(0, endIdx)) : [] }; }
  catch { return { text, cards: [] }; }
}

const SUGGESTIONS = [
  { label: 'Veg food under ₹300', emoji: '🥗' },
  { label: 'Show me biryani',      emoji: '🍛' },
  { label: 'Pizza near me',        emoji: '🍕' },
  { label: 'Show my cart',         emoji: '🛒' },
  { label: 'Quick 20 min',         emoji: '⚡' },
  { label: 'Healthy options',      emoji: '🌱' },
];

/* Waveform bars — B&W only */
function WaveBars({ active = false, size = 20 }: { active?: boolean; size?: number }) {
  const h = [0.4, 0.7, 1, 0.8, 0.5, 0.9, 0.6, 1, 0.7, 0.4];
  return (
    <div className="flex items-center gap-[2px]">
      {h.map((s, i) => (
        <div key={i} className="rounded-full" style={{
          width: 2.5,
          height: `${Math.round(size * s)}px`,
          background: active ? 'var(--chat-accent)' : 'var(--chat-text-3)',
          animation: active ? `cg-wave ${0.6 + i * .07}s ease-in-out infinite alternate` : undefined,
          animationDelay: active ? `${i * .05}s` : undefined,
        }} />
      ))}
    </div>
  );
}

/* Typing indicator */
function TypingDots() {
  return (
    <div className="cg-ai-bubble w-fit">
      <div className="flex gap-1.5 items-center py-0.5">
        {[0, 1, 2].map(i => (
          <div key={i} className="cg-typing-dot" style={{ animationDelay: `${i * .2}s` }} />
        ))}
      </div>
    </div>
  );
}

export default function GenieChat({ onClose }: { onClose: () => void }) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [showWelcome, setShowWelcome] = useState(true);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [interimVoice, setInterimVoice] = useState('');
  const [lastLang, setLastLang] = useState<DetectedLanguage | null>(null);
  const GEMINI_KEY = process.env.NEXT_PUBLIC_GEMINI_KEY_FOR_VOICE ?? '';

  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const { token, user, hydrate, refreshUser } = useAuthStore();
  const { fetchCart } = useCartStore();

  useEffect(() => { hydrate(); refreshUser(); if (authToken()) fetchCart(); },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []);

  const greeting = (() => {
    const h = new Date().getHours();
    return h < 12 ? 'Good Morning' : h < 17 ? 'Good Afternoon' : h < 21 ? 'Good Evening' : 'Good Night';
  })();

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages, loading]);

  const send = useCallback(async (text?: string) => {
    const msg = (text ?? input).trim();
    if (!msg || loading) return;
    setInput(''); setShowWelcome(false);

    const userMsg: ChatMessage = { id: Date.now().toString(), role: 'user', content: msg };
    setMessages(prev => [...prev, userMsg]);
    setLoading(true);

    const tokenNow = authToken();
    const userNow = authUser();

    try {
      const res = await fetch('/api/genie', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(tokenNow ? { Authorization: `Bearer ${tokenNow}` } : {}) },
        body: JSON.stringify({
          messages: [...messages, userMsg].map(m => ({ role: m.role, content: parseStream(m.content).text || m.content })),
          token: tokenNow ?? undefined,
          userContext: userNow ? { diet: userNow.diet, allergens: userNow.allergens, city: userNow.city } : null,
        }),
      });

      if (!res.ok) throw new Error((await res.json()).error ?? 'Error');

      const reader = res.body?.getReader();
      const decoder = new TextDecoder();
      let full = '';
      const aId = (Date.now() + 1).toString();
      setMessages(prev => [...prev, { id: aId, role: 'assistant', content: '' }]);

      if (reader) {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          full += decoder.decode(value, { stream: true });
          setMessages(prev => prev.map(m => m.id === aId ? { ...m, content: full } : m));
        }
      }
      if (tokenNow) fetchCart();
    } catch (err: any) {
      const isOverload = err.message?.toLowerCase().includes('unavailable') || err.message?.toLowerCase().includes('demand');
      setMessages(prev => [...prev, {
        id: Date.now().toString(), role: 'assistant',
        content: isOverload ? "Busy right now 🙏 Please try again in a moment!" : `❌ ${err.message ?? 'Something went wrong.'}`,
      }]);
    } finally {
      setLoading(false);
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  }, [input, loading, messages, fetchCart]);

  return (
    // ── data-chat wrapper forces B&W CSS scope ──
    <div data-chat="" className="flex flex-col" style={{ background: 'var(--chat-bg)', maxHeight: 'calc(min(640px, 90vh) - 44px)' }}>
      {/* Header */}
      <div className="cg-header flex items-center justify-between px-4 py-3 flex-shrink-0">
        <div className="flex items-center gap-2.5">
          <Image src="/logo.svg" alt="GENIE" width={32} height={32}
            style={{ borderRadius:8, flexShrink:0 }} />          <div>
            <p className="font-bold text-sm" style={{ color: 'var(--chat-text-1)' }}>GENIE</p>
            <p className="text-[10px] flex items-center gap-1" style={{ color: 'var(--chat-text-3)' }}>
              <span className="w-1.5 h-1.5 rounded-full inline-block" style={{ background:'var(--chat-accent)' }} />
              FOOD, YOUR WAY.
            </p>
          </div>
        </div>
        <button onClick={onClose} className="p-1.5 rounded-lg transition-colors"
          style={{ color: 'var(--chat-text-3)' }}
          onMouseEnter={e => (e.currentTarget as HTMLElement).style.background = 'var(--chat-bg-2)'}
          onMouseLeave={e => (e.currentTarget as HTMLElement).style.background = 'transparent'}>
          <ChevronDown size={17} />
        </button>
      </div>

      {/* Welcome */}
      {showWelcome && (
        <div className="flex-1 overflow-y-auto px-4 py-5 flex flex-col items-center text-center"
          style={{ background: 'var(--chat-bg)' }}>
          <p className="text-xs font-semibold mb-1" style={{ color: 'var(--chat-text-3)' }}>{greeting}!</p>
          <h2 className="text-xl font-extrabold leading-tight mb-1" style={{ color: 'var(--chat-text-1)' }}>
            What are you craving<br />today?
          </h2>
          <p className="text-xs mb-6" style={{ color: 'var(--chat-text-3)' }}>
            Tell Genie your craving — it handles the rest.
          </p>

          {/* Logo mark */}
          <div className="w-20 h-20 mx-auto mb-6">
            <Image src="/logo.svg" alt="GENIE" width={80} height={80}
              style={{ borderRadius:18, display:'block' }} />
          </div>

          <p className="text-xs font-bold mb-3" style={{ color: 'var(--chat-text-2)' }}>Quick Suggestions</p>
          <div className="flex flex-wrap gap-2 justify-center">
            {SUGGESTIONS.map(s => (
              <button key={s.label} onClick={() => send(s.label)} className="cg-chip flex items-center gap-1.5">
                <span>{s.emoji}</span> {s.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Messages */}
      {!showWelcome && (
        <div className="flex-1 overflow-y-auto px-3 py-3 space-y-4 min-h-0"
          style={{ background: 'var(--chat-bg)' }}>
          {messages.map(msg => {
            const { text: clean, cards } = parseStream(msg.content ?? '');
            const isUser = msg.role === 'user';
            return (
              <div key={msg.id} className={`flex gap-2 chat-bubble ${isUser ? 'flex-row-reverse' : 'flex-row'}`}>
                {/* Avatar */}
                {!isUser ? (
                  <div className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0"
                    style={{ background: 'var(--chat-bg-3)', border:'1px solid var(--chat-border)' }}>
                    <WaveBars active={loading && msg === messages[messages.length - 1]} size={14} />
                  </div>
                ) : (
                  <div className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 text-xs font-bold"
                    style={{ background: 'var(--chat-bg-3)', color: 'var(--chat-text-2)', border: '1px solid var(--chat-border)' }}>
                    {user?.name?.[0]?.toUpperCase() ?? 'U'}
                  </div>
                )}

                <div className="max-w-[86%] flex flex-col gap-1.5 min-w-0">
                  {clean && (
                    <div className={isUser ? 'cg-user-bubble' : 'cg-ai-bubble'}>
                      {clean}
                    </div>
                  )}
                  {/* Cards inside chat — still B&W via data-chat scope */}
                  {cards.map((card, ci) => {
                    if (card.type === 'restaurant_grid') {
                      return (
                        <div key={ci} className="flex gap-2 overflow-x-auto pb-1">
                          {(card.data?.restaurants ?? []).slice(0, 3).map((r: any) => (
                            <RestaurantCardComp key={r.id} r={r}
                              onViewMenu={(id, name) => send(`Show menu for ${name} (${id})`)} />
                          ))}
                        </div>
                      );
                    }
                    if (card.type === 'food_grid') return (
                      <div key={ci} className="grid grid-cols-2 gap-2">
                        {(card.data?.dishes ?? []).slice(0, 4).map((d: any) => <FoodCard key={d.id} dish={d} />)}
                      </div>
                    );
                    if (card.type === 'cart_preview') return (
                      <CartPreviewCard key={ci} data={card.data}
                        onConfirm={card.data?.confirmation_id ? () => send(card.data.needs_extra_confirm
                          ? `Yes, I confirm this order above ₹2,000. Place it. Confirmation: ${card.data.confirmation_id}`
                          : `Yes, place order. Confirmation: ${card.data.confirmation_id}`) : undefined} />
                    );
                    if (card.type === 'order_confirmation') return <OrderConfirmationCard key={ci} data={card.data} />;
                    if (card.type === 'order_tracking') return <OrderTrackingCard key={ci} data={card.data} />;
                    return null;
                  })}
                  <p className={`text-[10px] px-1 ${isUser ? 'text-right' : 'text-left'}`}
                    style={{ color: 'var(--chat-text-3)' }}>
                    {new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </p>
                </div>
              </div>
            );
          })}

          {/* Typing indicator */}
          {loading && (!messages.length || messages[messages.length - 1].role === 'user') && (
            <div className="flex gap-2 chat-bubble">
              <div className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0"
                style={{ background: 'var(--chat-bg-3)', border:'1px solid var(--chat-border)' }}>
                <WaveBars active size={14} />
              </div>
              <TypingDots />
            </div>
          )}
          <div ref={bottomRef} />
        </div>
      )}

      {/* Input bar */}
      <div className="flex-shrink-0 px-3 pb-3 pt-2"
        style={{ borderTop: '1px solid var(--chat-border)', background: 'var(--chat-bg)' }}>
        {interimVoice && (
          <p className="text-[10px] italic mb-1.5 px-1 truncate" style={{ color: 'var(--chat-text-3)' }}>🎤 {interimVoice}</p>
        )}
        {lastLang && (
          <span className="inline-block text-[10px] font-semibold mb-1.5 px-2 py-0.5 rounded-full border"
            style={{ color: 'var(--chat-text-2)', borderColor: 'var(--chat-border-2)', background: 'var(--chat-bg-2)' }}>
            🌐 {lastLang.name}
          </span>
        )}
        <div className="flex items-center gap-2 rounded-full px-4 py-2.5"
          style={{
            background: 'var(--chat-input-bg)',
            border: '1.5px solid var(--chat-border)',
            transition: 'border-color .15s',
          }}
          onFocusCapture={e => (e.currentTarget.style.borderColor = 'var(--chat-border-2)')}
          onBlurCapture={e => (e.currentTarget.style.borderColor = 'var(--chat-border)')}>
          <input
            ref={inputRef}
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) send(); }}
            placeholder={loading ? 'Thinking…' : 'Type or speak your craving…'}
            disabled={loading}
            className="flex-1 bg-transparent text-sm focus:outline-none"
            style={{ color: 'var(--chat-text-1)' }}
          />
          <VoiceButton
            onTranscript={(text, lang) => { setLastLang(lang); setInterimVoice(''); send(text); }}
            onInterim={t => setInterimVoice(t)}
            disabled={loading}
            geminiKey={GEMINI_KEY}
          />
          <button onClick={() => send()} disabled={loading || !input.trim()} className="cg-send-btn">
            <Send size={14} />
          </button>
        </div>
        {!token && (
          <p className="text-[10px] text-center mt-1.5" style={{ color: 'var(--chat-text-3)' }}>
            Login to place orders with Genie
          </p>
        )}
      </div>
    </div>
  );
}
