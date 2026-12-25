'use client';
import { useState, useRef, useEffect, useCallback } from 'react';
import Image from 'next/image';
import {
  Send, Plus, Sparkles, ShoppingCart, Volume2, VolumeX,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { ChatMessage, ChatCard } from '../../types';
import { useAuthStore } from '../../store/authStore';
import { useCartStore } from '../../store/cartStore';
import { orderApi } from '../../lib/api';
import RestaurantCardComp from './cards/RestaurantCard';
import FoodCard from './cards/FoodCard';
import CartPreviewCard from './cards/CartPreviewCard';
import OrderConfirmationCard from './cards/OrderConfirmationCard';
import OrderTrackingCard from './cards/OrderTrackingCard';
import VoiceButton, { useTtsForMessage } from './VoiceButton';
import { DetectedLanguage, stopSpeaking } from '../../lib/voice';

// ── Sentinel protocol ─────────────────────────────────────────────────────────
const CARD_SENTINEL = '§CARDS§';
const CARD_END      = '§END§';

// Resolve auth at send time — never depends on a stale closure value captured
// before the persisted store hydrated, so a logged-in user is never treated
// as anonymous by the chat.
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
  if (endIdx === -1) return { text, cards: [] };
  try {
    const cards = JSON.parse(tail.slice(0, endIdx)) as ChatCard[];
    return { text, cards };
  } catch { return { text, cards: [] }; }
}

// ── Quick suggestions ─────────────────────────────────────────────────────────
const SUGGESTIONS = [
  { text: 'Show me veg restaurants', emoji: '🥗' },
  { text: 'Chicken biryani under ₹300', emoji: '🍛' },
  { text: 'Pizza delivery near me', emoji: '🍕' },
  { text: 'Quick food within 20 min', emoji: '⚡' },
  { text: 'Show my cart', emoji: '🛒' },
  { text: 'Healthy options', emoji: '🌱' },
];

// ── Conversation persistence ──────────────────────────────────────────────────
const HISTORY_KEY = 'tg_chat_history';
type Conversation = { id: string; title: string; messages: ChatMessage[]; created_at: string };

function loadHistory(): Conversation[] {
  try { return JSON.parse(localStorage.getItem(HISTORY_KEY) ?? '[]'); } catch { return []; }
}
function saveHistory(h: Conversation[]) {
  try { localStorage.setItem(HISTORY_KEY, JSON.stringify(h.slice(0, 20))); } catch {}
}

// ── Typing indicator ──────────────────────────────────────────────────────────
function TypingIndicator() {
  return (
    <div className="flex gap-3 items-start px-4 py-3">
      <Image src="/logo.svg" alt="Genie" width={32} height={32} style={{borderRadius:8,flexShrink:0}} />
      <div className="glass rounded-tl-sm px-4 py-3 shadow-sm">
        <div className="flex gap-1 items-center">
          {[0, 1, 2].map(i => (
            <div key={i} className="w-2 h-2 rounded-full"
              style={{ background:'var(--text-muted)', animation: 'tgBounce 1.2s ease-in-out infinite', animationDelay: `${i * 0.2}s` }} />
          ))}
        </div>
      </div>
      <style>{`@keyframes tgBounce{0%,100%{transform:translateY(0)}50%{transform:translateY(-6px)}}`}</style>
    </div>
  );
}

// ── Card renderer ─────────────────────────────────────────────────────────────
function ChatCards({ cards, onSend, onConfirmOrder }: {
  cards: ChatCard[];
  onSend: (msg: string) => void;
  onConfirmOrder: (confirmId: string) => void;
}) {
  return (
    <div className="mt-3 space-y-3">
      {cards.map((card, i) => {
        if (card.type === 'restaurant_grid') {
          const restaurants = card.data?.restaurants ?? [];
          return (
            <div key={i}>
              <p className="text-xs text-muted mb-2 font-medium">{restaurants.length} restaurant{restaurants.length !== 1 ? 's' : ''} found</p>
              <div className="flex gap-3 overflow-x-auto pb-2 -mx-1 px-1">
                {restaurants.map((r: any) => (
                  <RestaurantCardComp key={r.id} r={r}
                    onViewMenu={(id, name) => onSend(`Show me the menu for ${name} (${id})`)} />
                ))}
              </div>
            </div>
          );
        }

        if (card.type === 'food_grid') {
          const dishes = card.data?.dishes ?? [];
          const isOpen = card.data?.is_open !== false;
          if (!isOpen) {
            return <p key={i} className="text-xs text-red-500 bg-red-50 border border-red-100 rounded-xl px-3 py-2">⚠ This restaurant is currently closed. Orders cannot be placed.</p>;
          }
          return (
            <div key={i}>
              <p className="text-xs text-muted mb-2 font-medium">{dishes.length} item{dishes.length !== 1 ? 's' : ''}</p>
              <div className="grid grid-cols-2 gap-2">
                {dishes.map((d: any) => (
                  <FoodCard key={d.id} dish={d} onAddMessage={onSend} />
                ))}
              </div>
            </div>
          );
        }

        if (card.type === 'cart_preview') {
          const confirmId = card.data?.confirmation_id;
          return (
            <CartPreviewCard key={i} data={card.data}
              onConfirm={confirmId ? () => onConfirmOrder(confirmId) : undefined}
              onCancel={() => onSend('Cancel the order')} />
          );
        }

        if (card.type === 'order_confirmation') {
          return <OrderConfirmationCard key={i} data={card.data} />;
        }

        if (card.type === 'order_tracking') {
          return <OrderTrackingCard key={i} data={card.data} />;
        }

        return null;
      })}
    </div>
  );
}

// ── Message bubble ────────────────────────────────────────────────────────────
function MessageBubble({ msg, onSend, onConfirmOrder }: {
  msg: ChatMessage;
  onSend: (text: string) => void;
  onConfirmOrder: (confirmId: string) => void;
}) {
  const isUser = msg.role === 'user';
  const { text, cards } = parseStream(msg.content ?? '');
  const { user } = useAuthStore();

  if (isUser) {
    return (
      <div className="flex justify-end gap-2.5 items-start px-4 py-2">
        <div className="px-4 py-2.5 max-w-[75%] text-sm leading-relaxed whitespace-pre-wrap" style={{ background:"var(--chat-user-bubble)", borderRadius:"20px 20px 4px 20px", color:'var(--chat-user-text)', boxShadow:"var(--sv-glow-blue)" }}>
          <p className="text-sm leading-relaxed whitespace-pre-wrap" style={{ color:'var(--chat-user-text)' }}>{text}</p>
        </div>
        <div className="w-8 h-8 rounded-full bg-brand-500 text-white flex items-center justify-center flex-shrink-0 font-bold text-sm">
          {user?.name?.[0]?.toUpperCase() ?? 'U'}
        </div>
      </div>
    );
  }

  return (
    <div className="flex gap-2.5 items-start px-4 py-2">
      <Image src="/logo.svg" alt="Genie" width={32} height={32} style={{borderRadius:8,flexShrink:0}} />
      <div className="max-w-[90%] min-w-0">
        {text && (
          <div className="glass rounded-tl-sm px-4 py-2.5 shadow-sm">
            <p className="text-sm text-heading leading-relaxed whitespace-pre-wrap">{text}</p>
          </div>
        )}
        {cards.length > 0 && (
          <ChatCards cards={cards} onSend={onSend} onConfirmOrder={onConfirmOrder} />
        )}
      </div>
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────
export default function FullChat() {
  const { token, user, hydrate, refreshUser } = useAuthStore();
  const { fetchCart, itemCount } = useCartStore();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [input, setInput] = useState('');
  const [interimVoice, setInterimVoice] = useState('');
  const [lastLang, setLastLang] = useState<DetectedLanguage | null>(null);
  const [ttsEnabled, setTtsEnabled] = useState(true);
  const { speaking, ttsLangSupported, speakMessage, stopMessage } = useTtsForMessage();
  const [showSidebar, setShowSidebar] = useState(false);
  const [history, setHistory] = useState<Conversation[]>([]);
  const [currentConvId, setCurrentConvId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const GEMINI_KEY = process.env.NEXT_PUBLIC_GEMINI_KEY_FOR_VOICE ?? '';

  const greeting = (() => {
    const h = new Date().getHours();
    if (h < 12) return 'Good morning';
    if (h < 17) return 'Good afternoon';
    if (h < 21) return 'Good evening';
    return 'Good night';
  })();

  useEffect(() => {
    // Self-hydrate auth so the chat never races the navbar on direct loads
    hydrate();
    refreshUser();
    setHistory(loadHistory());
    const t = authToken();
    if (t) fetchCart();
    // Prompt seeded from the homepage AI assistant card — auto-send once the
    // persisted token is available (retry briefly, then send regardless)
    try {
      const seed = localStorage.getItem('tg_seed_prompt');
      if (seed) {
        localStorage.removeItem('tg_seed_prompt');
        const trySend = (n: number) => {
          if (authToken() || n >= 10) sendRef.current?.(seed);
          else setTimeout(() => trySend(n + 1), 250);
        };
        setTimeout(() => trySend(0), 300);
      }
    } catch {}
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const saveConversation = useCallback((msgs: ChatMessage[], convId: string | null) => {
    if (msgs.length < 2) return;
    const h = loadHistory();
    const title = msgs[0]?.content?.slice(0, 48) ?? 'Conversation';
    const existing = convId ? h.findIndex(c => c.id === convId) : -1;
    const conv: Conversation = {
      id: convId ?? `conv_${Date.now()}`,
      title,
      messages: msgs,
      created_at: new Date().toISOString(),
    };
    if (existing >= 0) h[existing] = conv;
    else h.unshift(conv);
    saveHistory(h);
    setHistory(h);
    if (!convId) setCurrentConvId(conv.id);
  }, []);

  const sendRef = useRef<(text?: string) => Promise<void>>();

  const handleConfirmOrder = useCallback((confirmId: string) => {
    sendRef.current?.(`Yes, please place my order. Confirmation ID: ${confirmId}`);
  }, []);

  const handleVoiceTranscript = useCallback((text: string, lang: DetectedLanguage) => {
    setLastLang(lang);
    setInterimVoice('');
    sendRef.current?.(text);
  }, []);

  const send = useCallback(async (text?: string) => {
    const msg = (text ?? input).trim();
    if (!msg || loading) return;
    setInput('');
    stopSpeaking(); // stop any ongoing TTS before new response

    const userMsg: ChatMessage = { id: Date.now().toString(), role: 'user', content: msg };
    const updatedMsgs = [...messages, userMsg];
    setMessages(updatedMsgs);
    setLoading(true);

    // Fresh auth snapshot at request time (fixes login misdetection)
    const tokenNow = authToken();
    const userNow = authUser();

    try {
      const res = await fetch('/api/genie', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(tokenNow ? { Authorization: `Bearer ${tokenNow}` } : {}),
        },
        body: JSON.stringify({
          messages: updatedMsgs.map(m => ({
            role: m.role,
            content: parseStream(m.content).text || m.content,
          })),
          token: tokenNow ?? undefined,
          userContext: userNow ? { diet: userNow.diet, allergens: userNow.allergens, city: userNow.city } : null,
        }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error ?? 'Genie failed');
      }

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

      const finalMsgs = [...updatedMsgs, { id: aId, role: 'assistant' as const, content: full }];
      setMessages(finalMsgs);
      saveConversation(finalMsgs, currentConvId);
      if (tokenNow) fetchCart();

      // Auto-speak the assistant reply if TTS is enabled
      if (ttsEnabled) {
        const { text: textOnly } = parseStream(full);
        if (textOnly) speakMessage(textOnly, lastLang?.code ?? 'en-IN');
      }
    } catch (err: any) {
      const isOverload = err.message?.toLowerCase().includes('unavailable') ||
                         err.message?.toLowerCase().includes('demand');
      setMessages(prev => [...prev, {
        id: Date.now().toString(),
        role: 'assistant',
        content: isOverload
          ? "I'm receiving a lot of requests right now 🙏 Please try again in a moment!"
          : `❌ ${err.message ?? 'Something went wrong.'}`,
      }]);
    } finally {
      setLoading(false);
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  }, [input, loading, messages, fetchCart, saveConversation, currentConvId, ttsEnabled, speakMessage, stopSpeaking, lastLang]);

  // Keep sendRef current so handleVoiceTranscript/handleConfirmOrder can call it
  useEffect(() => { sendRef.current = send as any; });

  const newChat = () => {
    setMessages([]);
    setCurrentConvId(null);
  };

  const loadConversation = (conv: Conversation) => {
    setMessages(conv.messages);
    setCurrentConvId(conv.id);
    setShowSidebar(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
  };

  return (
    <div className="flex flex-1 overflow-hidden" style={{ height: 'calc(100vh - 64px)' }}>
      {/* ── Sidebar ──────────────────────────────────────────────────────── */}
      <div className={`${showSidebar ? 'translate-x-0' : '-translate-x-full'} md:translate-x-0 fixed md:static inset-y-0 left-0 z-30 w-72 flex flex-col transition-transform duration-300`}
        style={{ background:'var(--bg-subtle)', borderRight:'1px solid var(--border-light)' }}>
        <div className="p-4 flex items-center justify-between" style={{ borderBottom:"1px solid var(--border-light)" }}>
          <div className="flex items-center gap-2">
            <Image src="/logo.svg" alt="GENIE" width={28} height={28} style={{borderRadius:7,flexShrink:0}} /><span className="font-bold text-sm" style={{color:"var(--text-primary)"}}>GENIE</span>
          </div>
          <button onClick={newChat}
            className="flex items-center gap-1 text-xs bg-[var(--card-bg)] border border-[var(--border-medium)] hover:bg-[var(--bg-muted)] px-3 py-1.5 rounded-lg transition-colors"
            style={{ color:'var(--text-secondary)' }}>
            <Plus size={13} /> New
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
          {history.length === 0 ? (
            <p className="text-muted text-xs text-center pt-4">No chat history yet</p>
          ) : (
            history.map(conv => (
              <button key={conv.id}
                onClick={() => loadConversation(conv)}
                className={`w-full text-left px-3 py-2.5 rounded-xl text-xs hover:bg-[var(--card-bg)] transition-colors flex items-center gap-2 ${currentConvId === conv.id ? 'bg-[var(--card-bg)]' : ''}`}>
                <span className="text-muted">💬</span>
                <span className="truncate text-body">{conv.title}</span>
              </button>
            ))
          )}
        </div>

        {user && (
          <div className="p-4 border-t border-border">
            <p className="text-xs text-muted">Logged in as</p>
            <p className="text-sm font-medium text-heading truncate">{user.name}</p>
            <p className="text-xs text-muted truncate">{user.email}</p>
          </div>
        )}
      </div>

      {/* Sidebar overlay for mobile */}
      {showSidebar && (
        <div className="fixed inset-0 z-20 bg-[#0A1322]/60 md:hidden" onClick={() => setShowSidebar(false)} />
      )}

      {/* ── Main chat area ───────────────────────────────────────────────── */}
      <div className="flex-1 flex flex-col min-w-0" style={{ background:"var(--sv-bg)" }}>
        {/* Top bar */}
        <div className="bg-surface border-b border-border px-4 py-3 flex items-center justify-between flex-shrink-0">
          <div className="flex items-center gap-3">
            <button onClick={() => setShowSidebar(s => !s)} className="md:hidden p-1 hover:bg-bg-secondary rounded-lg">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <line x1="3" y1="6" x2="21" y2="6" /><line x1="3" y1="12" x2="21" y2="12" /><line x1="3" y1="18" x2="21" y2="18" />
              </svg>
            </button>
            <div className="flex items-center gap-2">
              <Image src="/logo.svg" alt="GENIE" width={28} height={28} style={{borderRadius:7,flexShrink:0}} />
              <div>
                <p className="font-semibold text-sm text-heading">Genie AI Food Assistant</p>
                <p className="text-xs text-muted flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full inline-block" style={{ background:'var(--ink)' }} /> FOOD, YOUR WAY.
                </p>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {token && (
              <div className="relative">
                <button onClick={() => send('Show my cart')}
                  className="flex items-center gap-1.5 text-xs text-body border border-border px-3 py-1.5 rounded-full transition-colors hover:bg-[var(--bg-subtle)]">
                  <ShoppingCart size={13} />
                  {itemCount() > 0 && <span className="font-bold text-heading">{itemCount()}</span>}
                </button>
              </div>
            )}
            <button onClick={newChat}
              className="hidden sm:flex items-center gap-1.5 text-xs text-body border border-border px-3 py-1.5 rounded-full transition-colors hover:bg-[var(--bg-subtle)]">
              <Plus size={13} /> New chat
            </button>
          </div>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto">
          {messages.length === 0 ? (
            /* Welcome screen */
            <div className="max-w-2xl mx-auto px-4 py-10 flex flex-col items-center text-center">
              <Image src="/logo.svg" alt="GENIE" width={72} height={72} style={{borderRadius:18,marginBottom:16,boxShadow:"var(--shadow-md)"}} />
              <p className="text-sm text-muted font-medium mb-1">{greeting}!</p>
              <h1 className="text-2xl font-bold text-heading mb-2">What are you craving today?</h1>
              <p className="text-sm text-muted mb-8 max-w-md">
                Tell Genie what you're craving — it searches real restaurants, shows you food with images, adds to your cart, and places your order.
                {!token && <span className="text-heading"> <a href="/login" className="underline">Login</a> to place orders.</span>}
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 w-full max-w-lg">
                {SUGGESTIONS.map(s => (
                  <button key={s.text} onClick={() => send(s.text)}
                    className="flex items-center gap-2 px-3 py-2.5 bg-surface border border-border rounded-xl text-xs text-body hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] transition-all text-left">
                    <span className="text-lg">{s.emoji}</span>
                    <span className="leading-tight">{s.text}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="max-w-3xl mx-auto py-4 space-y-1">
              {messages.map(msg => (
                <MessageBubble key={msg.id} msg={msg} onSend={send} onConfirmOrder={handleConfirmOrder} />
              ))}
              {loading && <TypingIndicator />}
              <div ref={bottomRef} className="h-4" />
            </div>
          )}
        </div>

        {/* Input */}
        <div className="border-t border-border bg-surface px-4 py-3 flex-shrink-0">
          <div className="max-w-3xl mx-auto">
            {/* Language / TTS info bar */}
            <div className="flex items-center gap-2 mb-2 min-h-[20px]">
              {lastLang && (
                <span className="text-[10px] bg-[var(--bg-subtle)] border border-border px-2 py-0.5 rounded-full font-medium text-body">
                  🌐 {lastLang.name}
                </span>
              )}
              {!ttsLangSupported && lastLang && (
                <span className="text-[10px] text-muted">
                  (Voice output not available for {lastLang.name} on this device — showing text)
                </span>
              )}
              {speaking && (
                <span className="text-[10px] text-muted flex items-center gap-1">
                  <Volume2 size={10} /> Speaking...
                  <button onClick={stopMessage} className="underline">Stop</button>
                </span>
              )}
              {interimVoice && (
                <span className="text-[10px] text-muted italic truncate max-w-xs">🎤 {interimVoice}</span>
              )}
            </div>

            <div className="flex items-end gap-2 bg-[var(--card-bg)] border border-border focus-within:border-[var(--border-strong)] rounded-2xl px-4 py-2.5 shadow-sm transition-colors">
              <textarea
                ref={inputRef}
                value={input}
                onChange={e => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={loading ? 'Genie is thinking...' : 'Type or speak in any language...'}
                rows={1}
                disabled={loading}
                className="flex-1 bg-transparent text-sm placeholder:text-[var(--text-muted)] focus:outline-none resize-none max-h-32 leading-relaxed"
                style={{ minHeight: '24px', color: 'var(--text-primary)' }}
                onInput={e => {
                  const el = e.target as HTMLTextAreaElement;
                  el.style.height = 'auto';
                  el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
                }}
              />
              <div className="flex items-center gap-1 flex-shrink-0">
                <VoiceButton
                  onTranscript={handleVoiceTranscript}
                  onInterim={t => setInterimVoice(t)}
                  disabled={loading}
                  geminiKey={GEMINI_KEY}
                />
                <button
                  onClick={() => send()}
                  disabled={loading || !input.trim()}
                  className="w-9 h-9 rounded-xl flex items-center justify-center text-white transition-all disabled:opacity-40"
                  style={{ background:'var(--ink)' }}
                >
                  <Send size={16} />
                </button>
              </div>
            </div>
            <p className="text-center text-[11px] text-muted mt-1.5">
              🌐 Supports Telugu, Hindi, Tamil, Kannada, English + mixed speech • 120 restaurants • 3,000 dishes
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}




