'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { ShoppingCart, LogOut, ChevronDown, MapPin, User } from 'lucide-react';
import { useAuthStore } from '../../store/authStore';
import { useCartStore } from '../../store/cartStore';
import NotificationBell from './NotificationBell';
import { ThemeToggle } from './ThemeToggle';
import TwiggyLogo from './TwiggyLogo';

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];

export default function Navbar() {
  const { token, user, logout, hydrate, refreshUser } = useAuthStore();
  const { itemCount, fetchCart } = useCartStore();
  const router = useRouter();
  const pathname = usePathname();
  const [userMenu, setUserMenu] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [city, setCity] = useState('');
  const userRef = useRef<HTMLDivElement>(null);

  useEffect(() => { hydrate(); if (token) { fetchCart(); refreshUser(); } }, [token]);
  useEffect(() => {
    try { setCity(localStorage.getItem('tg_city') ?? ''); } catch {}
    const fn = (e: Event) => { try { setCity((e as CustomEvent).detail ?? ''); } catch {} };
    window.addEventListener('tg-city-change', fn as EventListener);
    return () => window.removeEventListener('tg-city-change', fn as EventListener);
  }, []);
  useEffect(() => {
    const fn = () => setScrolled(window.scrollY > 4);
    window.addEventListener('scroll', fn, { passive:true });
    return () => window.removeEventListener('scroll', fn);
  }, []);
  useEffect(() => { setUserMenu(false); }, [pathname]);
  useEffect(() => {
    const fn = (e: MouseEvent) => { if (userRef.current && !userRef.current.contains(e.target as Node)) setUserMenu(false); };
    document.addEventListener('mousedown', fn);
    return () => document.removeEventListener('mousedown', fn);
  }, []);

  const handleLogout = () => { logout(); router.push('/'); };
  const changeCity = (c: string) => {
    setCity(c);
    try { localStorage.setItem('tg_city', c); } catch {}
    window.dispatchEvent(new CustomEvent('tg-city-change', { detail: c }));
  };

  const NAV_LINKS = [
    { href:'/',      label:'Home' },
    { href:'/chat',  label:'Genie' },
    { href:'/cart',  label:'Cart' },
    { href:'/orders',label:'Orders' },
    { href:'/help',  label:'Help' },
  ];

  return (
    <header
      className="sticky top-0 z-50 transition-shadow duration-200"
      style={{
        background: 'var(--nav-bg)',
        borderBottom: '1px solid var(--nav-border)',
        boxShadow: scrolled ? 'var(--shadow-sm)' : 'none',
      }}>
      <nav className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16 gap-4">

          {/* GENIE. logo + tagline */}
          <TwiggyLogo href="/" size={30} variant="horizontal" textSize="text-lg" showTagline />

          {/* Desktop nav links */}
          <div className="hidden md:flex items-center gap-1">
            {NAV_LINKS.map(({ href, label }) => {
              const active = pathname===href || (href!=='/' && pathname.startsWith(href));
              return (
                <Link key={href} href={href}
                  className={`px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                    active
                      ? 'font-semibold'
                        : 'hover:bg-[var(--bg-subtle)]'
                  }`}
                  style={active ? {
                    color: 'var(--ink)',
                    background: 'var(--bg-subtle)',
                  } : { color: 'var(--text-muted)' }}>
                  {label}
                </Link>
              );
            })}
          </div>

          {/* Right */}
          <div className="flex items-center gap-1.5 ml-auto">

            {/* Location selector */}
            <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border"
              style={{ borderColor: 'var(--border-light)' }}>
              <MapPin size={14} style={{ color: 'var(--ink)' }} />
              <select
                value={city}
                onChange={e => changeCity(e.target.value)}
                aria-label="Delivery location"
                className="bg-transparent text-xs font-semibold focus:outline-none"
                style={{ color: 'var(--text-secondary)' }}>
                <option value="">All cities</option>
                {CITIES.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>

            <ThemeToggle />
            <NotificationBell />

            {/* Cart */}
            <Link href="/cart" className="relative p-2 rounded-lg transition-colors hover:bg-[var(--bg-subtle)]">
              <ShoppingCart size={19} style={{ color:'var(--text-secondary)' }} />
              {token && itemCount() > 0 && (
                <span className="absolute -top-0.5 -right-0.5 w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold"
                  style={{ background:'var(--ink)', color:'var(--text-inverse)' }}>
                  {itemCount() > 9 ? '9+' : itemCount()}
                </span>
              )}
            </Link>

            {/* User menu (desktop + mobile) */}
            {token && (
              <div className="relative" ref={userRef}>
                <button onClick={() => setUserMenu(o => !o)}
                  className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg transition-colors hover:bg-[var(--bg-subtle)]">
                  <div className="w-7 h-7 rounded-lg flex items-center justify-center font-bold text-xs"
                    style={{ background:'var(--ink)', color:'var(--text-inverse)' }}>
                    {user?.name?.[0]?.toUpperCase() ?? 'U'}
                  </div>
                  <span className="hidden lg:inline text-sm font-medium max-w-[80px] truncate" style={{ color:'var(--text-secondary)' }}>
                    {user?.name?.split(' ')[0]}
                  </span>
                  <ChevronDown size={13} style={{ color:'var(--text-muted)', transform: userMenu ? 'rotate(180deg)' : 'none', transition:'transform .2s' }} />
                </button>

                {userMenu && (
                  <div className="absolute right-0 top-full mt-1 w-52 tg-card py-1.5 z-50 overflow-hidden animate-[pageIn_.15s_ease-out]">
                    <div className="px-4 py-2.5 border-b" style={{ borderColor:'var(--border-light)' }}>
                      <p className="text-sm font-semibold truncate" style={{ color:'var(--text-primary)' }}>{user?.name}</p>
                      <p className="text-xs truncate" style={{ color:'var(--text-muted)' }}>{user?.email}</p>
                    </div>
                    {[
                      { href:'/orders',       label:'My Orders',    icon:'📦' },
                      { href:'/notifications',label:'Notifications',icon:'🔔' },
                      { href:'/settings',     label:'Settings',     icon:'⚙️' },
                      ...(user?.role==='restaurant' ? [{ href:'/restaurant', label:'Restaurant Dashboard', icon:'🏪' }] : []),
                      ...(user?.role==='rider'      ? [{ href:'/rider',      label:'Rider Dashboard',      icon:'🛵' }] : []),
                    ].map(m => (
                      <Link key={m.href} href={m.href}
                        className="flex items-center gap-2.5 px-4 py-2 text-sm transition-colors hover:bg-[var(--bg-subtle)]"
                        style={{ color:'var(--text-secondary)' }}>
                        <span>{m.icon}</span> {m.label}
                      </Link>
                    ))}
                    <div className="border-t mt-1" style={{ borderColor:'var(--border-light)' }}>
                      <button onClick={handleLogout}
                        className="w-full flex items-center gap-2.5 px-4 py-2 text-sm transition-colors"
                        style={{ color:'var(--error)' }}>
                        <LogOut size={14} /> Logout
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {!token && (
              <div className="flex items-center gap-2">
                <Link href="/login" className="tg-btn py-1.5 px-3 text-xs">Login</Link>
                <Link href="/register" className="tg-btn-primary py-1.5 px-3 text-xs">Sign Up</Link>
              </div>
            )}

          </div>
        </div>
      </nav>
    </header>
  );
}
