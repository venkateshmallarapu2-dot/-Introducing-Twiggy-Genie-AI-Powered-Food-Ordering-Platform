'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { restaurantApi } from '../../lib/api';
import RestaurantCard from '../restaurant/RestaurantCard';
import { Restaurant } from '../../types';
import { Search, X, Send, MapPin, ChevronLeft, ChevronRight, UtensilsCrossed, Sparkles } from 'lucide-react';

const CITIES   = ['Bengaluru','Mumbai','Delhi','Hyderabad','Chennai','Pune'];
const CUISINES = ['South Indian','North Indian','Chinese','Biryani','Street Food','Desserts','Seafood','Healthy'];
const CRAVINGS = [
  { label:'Biryani', emoji:'🍛' },{ label:'Dosa', emoji:'🫓' },
  { label:'Pizza',   emoji:'🍕' },{ label:'Under ₹200', emoji:'💰' },
  { label:'Healthy', emoji:'🥗' },{ label:'Spicy', emoji:'🌶️' },
];
const SUGGESTIONS = [
  'Show me veg restaurants',
  'Chicken biryani under ₹300',
  'Pizza delivery near me',
  'Quick food within 20 min',
  'Show my cart',
  'Healthy options',
];

export default function HomeClient() {
  const router = useRouter();
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [city, setCity] = useState('');
  const [cuisine, setCuisine] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [openOnly, setOpenOnly] = useState(false);
  const [aiPrompt, setAiPrompt] = useState('');
  const LIMIT = 120;

  // Delivery location shared with the Navbar selector
  useEffect(() => {
    try { setCity(localStorage.getItem('tg_city') ?? ''); } catch {}
    const fn = (e: Event) => { try { setCity((e as CustomEvent).detail ?? ''); } catch {} };
    window.addEventListener('tg-city-change', fn as EventListener);
    return () => window.removeEventListener('tg-city-change', fn as EventListener);
  }, []);

  const changeCity = (c: string) => {
    setCity(c);
    try { localStorage.setItem('tg_city', c); } catch {}
    window.dispatchEvent(new CustomEvent('tg-city-change', { detail: c }));
    setPage(1);
  };

  const fetchData = async () => {
    setLoading(true);
    try {
      const params: Record<string,any> = { page, limit:LIMIT };
      if (city)     params.city    = city;
      if (cuisine)  params.cuisine = cuisine;
      if (q)        params.q       = q;
      if (openOnly) params.is_open = true;
      const data = await restaurantApi.list(params);
      setRestaurants(data.restaurants);
      setTotal(data.total);
    } catch {}
    setLoading(false);
  };

  useEffect(() => { fetchData(); }, [city, cuisine, page, openOnly]);

  const search = () => { setPage(1); fetchData(); };

  // Hand the prompt to the full Genie chat, which auto-sends it on mount
  const sendToGenie = (prompt: string) => {
    const text = prompt.trim();
    if (!text) return;
    try { localStorage.setItem('tg_seed_prompt', text); } catch {}
    router.push('/chat');
  };

  const popular = [...restaurants].sort((a, b) => Number(b.rating) - Number(a.rating)).slice(0, 4);
  const recommended = restaurants;

  return (
    <>
      {/* ══ 1. GENIE. header + delivery location ══ */}
      <section className="border-b" style={{ background:'var(--bg-page)', borderColor:'var(--border-light)' }}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight"
                style={{ color:'var(--text-primary)' }}>GENIE.</h1>
              <p className="text-xs font-semibold tracking-[0.3em] mt-1"
                style={{ color:'var(--text-muted)' }}>FOOD, YOUR WAY.</p>
            </div>
            <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[var(--card-bg)] border"
              style={{ borderColor:'var(--border-light)' }}>
              <MapPin size={15} style={{ color:'var(--ink)' }} />
              <select
                value={city}
                onChange={e => changeCity(e.target.value)}
                aria-label="Delivery location"
                className="bg-transparent text-sm font-semibold focus:outline-none"
                style={{ color:'var(--text-secondary)' }}>
                <option value="">All cities</option>
                {CITIES.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
          </div>
        </div>
      </section>

      {/* ══ 2. Search dishes or restaurants ══ */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6">
        <div className="flex items-center gap-2 bg-[var(--card-bg)] border rounded-xl px-3 py-2"
          style={{ borderColor:'var(--border-light)' }}>
          <Search size={17} style={{ color:'var(--ink)', flexShrink:0 }} />
          <input
            value={q}
            onChange={e => setQ(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') search(); }}
            placeholder="Search dishes or restaurants"
            className="flex-1 bg-transparent text-sm focus:outline-none"
            style={{ color:'var(--text-primary)' }}
          />
          {q && (
            <button onClick={() => { setQ(''); setPage(1); setTimeout(fetchData, 0); }}
              aria-label="Clear search"
              className="p-1 rounded-lg transition-colors hover:bg-[var(--bg-subtle)]"
              style={{ color:'var(--text-muted)' }}>
              <X size={15} />
            </button>
          )}
          <button onClick={search}
            className="px-4 py-1.5 rounded-lg text-xs font-bold text-white transition-colors"
            style={{ background:'var(--ink)' }}>
            Search
          </button>
        </div>
      </section>

      {/* ══ 3–6. AI FOOD ASSISTANT card (heading, copy, prompt input, quick suggestions) ══ */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6">
        <div className="rounded-2xl p-6 md:p-8" style={{ background:'var(--ink)' }}>
          <div className="flex items-center gap-2 mb-2">
            <Sparkles size={16} style={{ color:'#C6A76A' }} />
            <h2 className="text-lg md:text-xl font-extrabold tracking-wide" style={{ color:'#C6A76A' }}>
              AI FOOD ASSISTANT
            </h2>
          </div>
          <p className="text-sm max-w-xl mb-5" style={{ color:'rgba(255,255,255,.72)' }}>
            Tell Genie what you feel like eating. It searches real restaurants, respects your diet and
            allergens, builds your cart and places the order — in English, Telugu, Hindi or Tamil.
          </p>

          <div className="flex items-center gap-2 bg-[var(--card-bg)] rounded-xl px-3 py-2">
            <input
              value={aiPrompt}
              onChange={e => setAiPrompt(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') sendToGenie(aiPrompt); }}
              placeholder="Ask Genie — e.g. spicy veg dinner under ₹400"
              className="flex-1 bg-transparent text-sm focus:outline-none"
              style={{ color:'var(--text-primary)' }}
            />
            <button onClick={() => sendToGenie(aiPrompt)}
              aria-label="Send prompt to Genie"
              className="w-9 h-9 rounded-lg flex items-center justify-center transition-transform hover:scale-105 active:scale-95"
              style={{ background:'#C6A76A', border:'1.5px solid #14243A', color:'#14243A' }}>
              <Send size={15} />
            </button>
          </div>
        </div>

        {/* 4. What are you craving today? */}
        <div className="mt-8">
          <h3 className="text-xl md:text-2xl font-extrabold mb-4" style={{ color:'var(--text-primary)' }}>
            What are you craving today?
          </h3>
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
            {CRAVINGS.map(s => (
              <button key={s.label}
                onClick={() => sendToGenie(`Show me ${s.label.toLowerCase()}`)}
                className="flex items-center justify-center gap-1.5 px-3 py-3 rounded-xl text-xs font-semibold transition-all hover:-translate-y-0.5"
                style={{ background:'var(--bg-subtle)', color:'var(--ink)', border:'1px solid var(--border-light)' }}>
                <span className="text-base leading-none">{s.emoji}</span> {s.label}
              </button>
            ))}
          </div>
        </div>

        {/* 6. Quick suggestions */}
        <div className="mt-6">
          <p className="text-xs font-bold tracking-[0.2em] uppercase mb-3" style={{ color:'var(--text-muted)' }}>
            Quick suggestions
          </p>
          <div className="flex flex-wrap gap-2">
            {SUGGESTIONS.map(s => (
              <button key={s} onClick={() => sendToGenie(s)}
                className="px-4 py-2 rounded-full text-xs font-medium bg-[var(--card-bg)] transition-all hover:-translate-y-0.5"
                style={{ border:'1px solid var(--border-light)', color:'var(--text-secondary)' }}>
                {s}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* ══ 7. Explore Categories ══ */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xl md:text-2xl font-extrabold" style={{ color:'var(--text-primary)' }}>
            Explore Categories
          </h2>
          <button onClick={() => { setOpenOnly(o => !o); setPage(1); }}
            className="px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors"
            style={openOnly
              ? { background:'var(--ink)', color:'var(--text-inverse)', borderColor:'var(--ink)' }
              : { background:'var(--card-bg)', color:'var(--text-secondary)', borderColor:'var(--border-light)' }}>
            Open Now
          </button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <button onClick={() => { setCuisine(''); setPage(1); }}
            className="rounded-xl px-4 py-5 text-sm font-bold transition-all"
            style={!cuisine
              ? { background:'var(--ink)', color:'var(--text-inverse)' }
              : { background:'var(--bg-subtle)', color:'var(--ink)', border:'1px solid var(--border-light)' }}>
            All Cuisines
          </button>
          {CUISINES.map(c => {
            const active = cuisine === c;
            return (
              <button key={c} onClick={() => { setCuisine(active ? '' : c); setPage(1); }}
                className="rounded-xl px-4 py-5 text-sm font-bold transition-all"
                style={active
                  ? { background:'var(--ink)', color:'var(--text-inverse)' }
                  : { background:'var(--bg-subtle)', color:'var(--ink)', border:'1px solid var(--border-light)' }}>
                {c}
              </button>
            );
          })}
        </div>
      </section>

      {/* ══ 8. Popular Restaurants ══ */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10">
        <h2 className="text-xl md:text-2xl font-extrabold mb-4" style={{ color:'var(--text-primary)' }}>
          Popular Restaurants
        </h2>
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {Array(4).fill(0).map((_,i) => <div key={i} className="h-64 skeleton" />)}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {popular.map(r => <RestaurantCard key={r.id} r={r} />)}
          </div>
        )}
      </section>

      {/* ══ 9. Recommended for you ══ */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 pb-28 md:pb-12">
        <div className="flex items-center justify-between mb-4 pb-3 border-b"
          style={{ borderColor:'var(--border-light)' }}>
          <div>
            <h2 className="text-xl md:text-2xl font-extrabold" style={{ color:'var(--text-primary)' }}>
              Recommended for you
            </h2>
            <p className="text-xs mt-0.5" style={{ color:'var(--text-muted)' }}>
              {total} restaurant{total !== 1 ? 's' : ''} found
              {city ? ` · ${city}` : ''}
              {cuisine ? ` · ${cuisine}` : ''}
              {openOnly ? ' · Open now' : ''}
            </p>
          </div>
          <div className="flex items-center gap-3 text-xs" style={{ color:'var(--text-muted)' }}>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-full inline-block" style={{ background:'var(--brand-green)' }} /> Open
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-full inline-block opacity-40" style={{ background:'var(--text-muted)' }} /> Closed
            </span>
          </div>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {Array(8).fill(0).map((_,i) => <div key={i} className="h-64 skeleton" />)}
          </div>
        ) : recommended.length === 0 ? (
          <div className="text-center py-16 tg-card max-w-md mx-auto">
            <div className="w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-4"
              style={{ background:'var(--bg-subtle)' }}>
              <UtensilsCrossed size={26} style={{ color:'var(--text-muted)' }} />
            </div>
            <h3 className="font-semibold mb-1" style={{ color:'var(--text-primary)' }}>No restaurants found</h3>
            <p className="text-sm" style={{ color:'var(--text-muted)' }}>
              Try another search or category, or <Link href="/chat" className="underline">ask Genie</Link>.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {recommended.map(r => <RestaurantCard key={r.id} r={r} />)}
          </div>
        )}

        {total > LIMIT && (
          <div className="flex justify-center items-center gap-3 mt-10">
            <button onClick={() => setPage(p => Math.max(1,p-1))} disabled={page===1}
              className="tg-btn px-4 py-2 text-sm disabled:opacity-40 flex items-center gap-1">
              <ChevronLeft size={15} /> Previous
            </button>
            <span className="px-4 py-2 rounded-lg text-sm font-medium bg-[var(--card-bg)]"
              style={{ border:'1px solid var(--border-light)', color:'var(--text-secondary)' }}>
              Page {page} of {Math.ceil(total/LIMIT)}
            </span>
            <button onClick={() => setPage(p=>p+1)} disabled={page>=Math.ceil(total/LIMIT)}
              className="tg-btn px-4 py-2 text-sm disabled:opacity-40 flex items-center gap-1">
              Next <ChevronRight size={15} />
            </button>
          </div>
        )}
      </section>
    </>
  );
}
