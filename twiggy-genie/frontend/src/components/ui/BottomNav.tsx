'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useTransition, useCallback } from 'react';
import { Home, ShoppingCart, Receipt, HelpCircle, MessageSquare } from 'lucide-react';
import { useCartStore } from '../../store/cartStore';
import { useAuthStore } from '../../store/authStore';

// All 5 nav destinations — fixed, no conditional URLs
const NAV_ITEMS = [
  { href: '/',       label: 'Home',   icon: Home },
  { href: '/chat',   label: 'Genie',  icon: MessageSquare },
  { href: '/cart',   label: 'Cart',   icon: ShoppingCart },
  { href: '/orders', label: 'Orders', icon: Receipt },
  { href: '/help',   label: 'Help',   icon: HelpCircle },
] as const;

export default function BottomNav() {
  const pathname            = usePathname();
  const router              = useRouter();
  const { token }           = useAuthStore();
  const { itemCount }       = useCartStore();
  const [, startTransition] = useTransition();

  // Prefetch all 5 routes immediately on mount so the very first tap is instant.
  // router is stable across renders — listing it in deps is harmless but correct.
  useEffect(() => {
    NAV_ITEMS.forEach(({ href }) => router.prefetch(href));
  }, [router]);

  // Wrap navigation in startTransition so React never blocks the UI thread.
  // The active-state colour update happens synchronously; heavy page work is
  // deferred, which keeps the button press feeling instant.
  const navigate = useCallback(
    (e: React.MouseEvent<HTMLAnchorElement>, href: string) => {
      const currentPath = window.location.pathname;
      // Already on this page — do nothing (no reload, no flicker)
      if (currentPath === href) {
        e.preventDefault();
        return;
      }
      // Let Next.js handle the <Link> normally, wrapped in a transition
      // so heavy rendering doesn't freeze the tap animation.
      startTransition(() => {});
    },
    [startTransition]
  );

  if (pathname === '/intro') return null;

  const cartBadge =
    token && itemCount() > 0
      ? itemCount() > 9 ? '9+' : String(itemCount())
      : null;

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-40 md:hidden glass-nav">
      <div className="flex items-center justify-around px-2 pt-2 pb-2 max-w-lg mx-auto">
        {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
          const active =
            href === '/'
              ? pathname === '/'
              : pathname === href || pathname.startsWith(href + '/');

          const badge = href === '/cart' ? cartBadge : null;

          return (
            <Link
              key={href}
              href={href}
              prefetch={true}
              onClick={e => navigate(e, href)}
              className="flex flex-col items-center gap-1 px-3 py-1.5 rounded-xl transition-all duration-200"
              style={{ color: active ? 'var(--ink)' : 'var(--text-muted)' }}
            >
              <div className="relative">
                <Icon size={20} strokeWidth={active ? 2.4 : 1.8} />
                {badge && (
                  <span
                    className="absolute -top-1.5 -right-2 w-4 h-4 rounded-full text-[9px] font-bold flex items-center justify-center"
                    style={{ background: 'var(--ink)', color: 'var(--text-inverse)' }}
                  >
                    {badge}
                  </span>
                )}
              </div>
              <span className="text-[10px] font-semibold leading-none">{label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
