'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';

/* ─────────────────────────────────────────────────────────────────────
   Cinematic food intro — Royal Minimal navy/ivory/gold branding
   - 5 food slides (local themed SVG art, no CDN dependency)
   - CSS animated canvas backdrop when images are loading / fallback
   - Logo reveal with golden shimmer
   - Auto-advances after 6 s, can be skipped immediately
   - Sets sessionStorage flag so it shows only once per session
   ───────────────────────────────────────────────────────────────────── */

const FOOD_SLIDES = [
  {
    id: 'biryani',
    img: '/photos/intro-biryani.jpg',
    label: 'Aromatic Biryani',
    sub: 'Slow-cooked perfection in every grain',
    color: '#FAF8F2',
  },
  {
    id: 'pizza',
    img: '/photos/intro-pizza.jpg',
    label: 'Sizzling Pizza',
    sub: 'Fresh dough, premium toppings, wood-fired soul',
    color: '#FAF8F2',
  },
  {
    id: 'burger',
    img: '/photos/intro-burger.jpg',
    label: 'Juicy Burgers',
    sub: 'Stacked, smashed, and impossible to resist',
    color: '#FAF8F2',
  },
  {
    id: 'dosa',
    img: '/photos/intro-dosa.jpg',
    label: 'Crispy Dosa',
    sub: 'South Indian tradition on your doorstep',
    color: '#FAF8F2',
  },
  {
    id: 'dessert',
    img: '/photos/intro-dessert.jpg',
    label: 'Sweet Endings',
    sub: 'Because every meal deserves a perfect finish',
    color: '#FAF8F2',
  },
];

const TOTAL_DURATION_MS = 6200; // auto-skip after this

export default function IntroScreen() {
  const router = useRouter();
  const [slideIdx, setSlideIdx] = useState(0);
  const [phase, setPhase] = useState<'entering' | 'visible' | 'exiting'>('entering');
  const [logoPhase, setLogoPhase] = useState<'hidden' | 'reveal' | 'done'>('hidden');
  const [taglineVisible, setTaglineVisible] = useState(false);
  const [btnVisible, setBtnVisible] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [progress, setProgress] = useState(0);
  const [imgLoaded, setImgLoaded] = useState<Record<string, boolean>>({});
  const autoTimerRef = useRef<ReturnType<typeof setTimeout>>();
  const progressRef = useRef<ReturnType<typeof setInterval>>();
  const slideTimerRef = useRef<ReturnType<typeof setTimeout>>();

  // Check session flag — skip intro if already seen
  useEffect(() => {
    if (typeof window !== 'undefined' && sessionStorage.getItem('tg_intro_seen')) {
      router.replace('/');
      return;
    }
    // Start sequence
    setTimeout(() => setLogoPhase('reveal'), 300);
    setTimeout(() => setLogoPhase('done'), 1600);
    setTimeout(() => setTaglineVisible(true), 1900);
    setTimeout(() => setBtnVisible(true), 2500);

    // Slide rotation every 1.1s (after logo done)
    let idx = 0;
    const rotate = () => {
      slideTimerRef.current = setTimeout(() => {
        idx = (idx + 1) % FOOD_SLIDES.length;
        setSlideIdx(idx);
        setPhase('entering');
        setTimeout(() => setPhase('visible'), 50);
        setTimeout(() => setPhase('exiting'), 950);
        rotate();
      }, 1100);
    };
    setTimeout(rotate, 1800);

    // Progress bar
    const start = Date.now();
    progressRef.current = setInterval(() => {
      const pct = Math.min(100, ((Date.now() - start) / TOTAL_DURATION_MS) * 100);
      setProgress(pct);
      if (pct >= 100) clearInterval(progressRef.current);
    }, 50);

    // Auto-navigate
    autoTimerRef.current = setTimeout(() => navigate(), TOTAL_DURATION_MS);

    return () => {
      clearTimeout(autoTimerRef.current);
      clearTimeout(slideTimerRef.current);
      clearInterval(progressRef.current);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const navigate = () => {
    if (leaving) return;
    setLeaving(true);
    clearTimeout(autoTimerRef.current);
    clearTimeout(slideTimerRef.current);
    clearInterval(progressRef.current);
    if (typeof window !== 'undefined') sessionStorage.setItem('tg_intro_seen', '1');
    setTimeout(() => router.replace('/'), 600);
  };

  const slide = FOOD_SLIDES[slideIdx];
  const prevSlide = FOOD_SLIDES[(slideIdx - 1 + FOOD_SLIDES.length) % FOOD_SLIDES.length];

  return (
    <div
      className="fixed inset-0 z-[9999] overflow-hidden select-none"
      style={{
        background: '#0D1A2E',
        opacity: leaving ? 0 : 1,
        transition: leaving ? 'opacity .6s ease-in' : undefined,
      }}
    >
      {/* ── Background food image carousel ── */}
      {FOOD_SLIDES.map((s, i) => (
        <div
          key={s.id}
          className="absolute inset-0 transition-opacity duration-700"
          style={{ opacity: i === slideIdx ? 1 : 0, zIndex: 1 }}
        >
          <Image
            src={s.img}
            alt={s.label}
            fill
            priority={i === 0}
            sizes="100vw"
            className="object-cover"
            style={{ filter: 'brightness(.55) saturate(1.2)' }}
            onLoad={() => setImgLoaded(p => ({ ...p, [s.id]: true }))}
            onError={() => setImgLoaded(p => ({ ...p, [s.id]: true }))}
          />
        </div>
      ))}

      {/* Gradient overlays */}
      <div className="absolute inset-0 z-[2]"
        style={{ background: 'linear-gradient(to bottom, rgba(0,0,0,.35) 0%, rgba(0,0,0,.10) 40%, rgba(0,0,0,.60) 80%, rgba(0,0,0,.85) 100%)' }} />

      {/* Animated mesh overlay */}
      <div className="absolute inset-0 z-[3] pointer-events-none"
        style={{
          background: `radial-gradient(ellipse 60% 40% at 50% 100%, ${slide.color}22 0%, transparent 70%)`,
          transition: 'background 0.7s ease',
        }} />

      {/* ── Slide label (food name) — bottom-left ── */}
      <div className="absolute left-6 bottom-40 z-[10] sm:left-10 sm:bottom-44">
        <p
          className="text-xs font-semibold tracking-[0.3em] uppercase mb-1"
          style={{
            color: slide.color,
            opacity: taglineVisible ? 1 : 0,
            transform: taglineVisible ? 'translateY(0)' : 'translateY(8px)',
            transition: 'all .4s ease',
          }}>
          {String(slideIdx + 1).padStart(2, '0')} / {String(FOOD_SLIDES.length).padStart(2, '0')}
        </p>
        <h2
          className="text-3xl sm:text-4xl md:text-5xl font-black text-white leading-tight"
          style={{
            opacity: taglineVisible ? 1 : 0,
            transform: taglineVisible ? 'translateY(0)' : 'translateY(16px)',
            transition: 'all .5s ease .1s',
            textShadow: '0 2px 20px rgba(0,0,0,.60)',
          }}>
          {slide.label}
        </h2>
        <p
          className="text-sm sm:text-base text-white/70 mt-2 max-w-xs"
          style={{
            opacity: taglineVisible ? 1 : 0,
            transform: taglineVisible ? 'translateY(0)' : 'translateY(10px)',
            transition: 'all .5s ease .2s',
          }}>
          {slide.sub}
        </p>
      </div>

      {/* ── Slide dots ── */}
      <div className="absolute left-6 sm:left-10 bottom-28 z-[10] flex gap-1.5">
        {FOOD_SLIDES.map((_, i) => (
          <div key={i}
            className="rounded-full transition-all duration-500"
            style={{
              width: i === slideIdx ? '24px' : '6px',
              height: '6px',
              background: i === slideIdx ? slide.color : 'rgba(198,167,106,.6)',
            }} />
        ))}
      </div>

      {/* ── Centre branding ── */}
      <div className="absolute inset-0 z-[10] flex flex-col items-center justify-center pointer-events-none">
        {/* Logo */}
        <div style={{
          opacity: logoPhase === 'hidden' ? 0 : 1,
          transform: logoPhase === 'hidden' ? 'scale(.7)' : 'scale(1)',
          transition: 'opacity .8s ease, transform .9s cubic-bezier(.34,1.56,.64,1)',
        }}>
          {/* Real logo image with glow ring */}
          <div className="relative mx-auto mb-5" style={{ width:100, height:100 }}>
            <div style={{
              position:'absolute', inset:-8, borderRadius:36,
              background:'rgba(198,167,106,.35)',
              filter:'blur(12px)',
              animation: logoPhase !== 'hidden' ? 'glowPulseIntro 2s ease-in-out infinite' : undefined,
            }} />
            <img
              src="/logo.svg"
              alt="GENIE"
              width={100} height={100}
              style={{ borderRadius:28, display:'block', position:'relative', zIndex:1,
                boxShadow:'0 0 30px rgba(214,191,138,.35)' }}
            />
            {logoPhase === 'reveal' && (
              <div style={{
                position:'absolute', inset:0, borderRadius:28,
                background:'linear-gradient(90deg,transparent,rgba(250,248,242,.45),transparent)',
                animation:'shimmerRing 1.2s ease forwards', zIndex:2,
              }} />
            )}
          </div>

          {/* App name */}
          <div className="text-center">
            <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight"
              style={{
                color:'#FAF8F2',
                opacity: logoPhase === 'hidden' ? 0 : 1,
                transition: 'opacity .6s ease .3s',
              }}>
              GENIE.
            </h1>
            <div
              className="text-xs sm:text-sm font-semibold tracking-[0.4em] uppercase mt-1"
              style={{
                color: 'rgba(250,248,242,.75)',
                opacity: logoPhase === 'done' ? 1 : 0,
                transform: logoPhase === 'done' ? 'translateY(0)' : 'translateY(8px)',
                transition: 'all .5s ease .2s',
              }}>
              FOOD, YOUR WAY.
            </div>
          </div>
        </div>

        {/* Tagline */}
        <div className="mt-6 text-center px-6"
          style={{
            opacity: taglineVisible ? 1 : 0,
            transform: taglineVisible ? 'translateY(0)' : 'translateY(12px)',
            transition: 'all .6s ease',
          }}>
          <p className="text-xl sm:text-2xl md:text-3xl font-bold text-white leading-snug"
            style={{ textShadow: '0 2px 16px rgba(0,0,0,.70)' }}>
            Food, your way.
          </p>
          <p className="text-white/55 text-sm mt-2">
            120+ restaurants · 3,000+ dishes · AI-powered ordering
          </p>
        </div>
      </div>

      {/* ── Get Started button ── */}
      <div className="absolute bottom-10 left-0 right-0 z-[10] flex flex-col items-center gap-3 px-6"
        style={{
          opacity: btnVisible ? 1 : 0,
          transform: btnVisible ? 'translateY(0)' : 'translateY(20px)',
          transition: 'all .6s cubic-bezier(.34,1.56,.64,1)',
        }}>
        <button
          onClick={navigate}
          className="relative overflow-hidden group"
          style={{
            background: '#0D1A2E',
            border: '1px solid rgba(198,167,106,.6)',
            borderRadius: 999,
            padding: '14px 44px',
            color: '#FAF8F2',
            fontWeight: 800,
            fontSize: '1rem',
            letterSpacing: '.02em',
            boxShadow: '0 4px 24px rgba(0,0,0,.55)',
            cursor: 'pointer',
            transition: 'transform .2s, box-shadow .2s',
          }}>
          {/* Shimmer sweep */}
          <span
            className="absolute inset-0 rounded-full"
            style={{
              background: 'linear-gradient(90deg, transparent 0%, rgba(214,191,138,.35) 50%, transparent 100%)',
              backgroundSize: '200% 100%',
              animation: 'btnShimmer 2s linear infinite',
            }} />
          <span className="relative flex items-center gap-2">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
              <path d="M12 2C8.1 2 5 5.1 5 9c0 2.4 1.2 4.5 3 5.7V17c0 .6.4 1 1 1h1v3c0 .6.4 1 1 1s1-.4 1-1v-3h1c.6 0 1-.4 1-1v-2.3c1.8-1.2 3-3.3 3-5.7C19 5.1 15.9 2 12 2zm1 12.9V16h-2v-1.1C9.3 14.3 8 11.8 8 9c0-2.2 1.8-4 4-4s4 1.8 4 4c0 2.8-1.3 5.3-3 5.9z"/>
            </svg>
            Get Started
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
              <path d="M5 12h14M12 5l7 7-7 7"/>
            </svg>
          </span>
        </button>
        <p className="text-white/40 text-xs">Tap to continue or wait a moment</p>
      </div>

      {/* ── Progress bar ── */}
      <div className="absolute bottom-0 left-0 right-0 z-[10] h-0.5"
        style={{ background: 'rgba(198,167,106,.18)' }}>
        <div
          className="h-full"
          style={{
            width: `${progress}%`,
            background: '#FAF8F2',
            transition: 'width .05s linear',
          }} />
      </div>

      {/* ── Skip button — top right ── */}
      <button
        onClick={navigate}
        className="absolute top-5 right-5 z-[10] flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-all hover:bg-[#C6A76A]/25"
        style={{
          background: 'rgba(198,167,106,.18)',
          border: '1px solid rgba(198,167,106,.35)',
          color: 'rgba(250,248,242,.75)',
          backdropFilter: 'blur(8px)',
          opacity: btnVisible ? 1 : 0,
          transition: 'opacity .4s, background .2s',
        }}>
        Skip
        <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
          <path d="M5 12h14M12 5l7 7-7 7"/>
        </svg>
      </button>

      {/* ── Keyframes ── */}
      <style>{`
        @keyframes shimmerRing {
          from { transform:translateX(-100%); }
          to   { transform:translateX(200%); }
        }
        @keyframes btnShimmer {
          0%   { background-position: 200% 0; }
          100% { background-position: -200% 0; }
        }
        @keyframes btnPulse {
          0%,100% { box-shadow: 0 4px 24px rgba(0,0,0,.55); }
          50%      { box-shadow: 0 4px 32px rgba(0,0,0,.7); }
        }
      `}</style>
    </div>
  );
}
