'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Bell } from 'lucide-react';
import { notificationApi } from '../../lib/api';
import { useAuthStore } from '../../store/authStore';

export default function NotificationBell() {
  const { token } = useAuthStore();
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    if (!token) return;
    let active = true;
    const poll = async () => {
      try {
        const data = await notificationApi.list();
        if (active) setUnread(data.unread ?? 0);
      } catch {}
    };
    poll();
    const iv = setInterval(poll, 15000);
    return () => { active = false; clearInterval(iv); };
  }, [token]);

  if (!token) return null;

  return (
    <Link href="/notifications" className="relative p-2 rounded-xl transition-colors"
      style={{ color: 'var(--app-text-2)' }}
      onMouseEnter={e => (e.currentTarget as HTMLElement).style.background = 'var(--app-orange-muted)'}
      onMouseLeave={e => (e.currentTarget as HTMLElement).style.background = 'transparent'}
      aria-label="Notifications">
      <Bell size={19} />
      {unread > 0 && (
        <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] rounded-full flex items-center justify-center text-[10px] font-bold text-white px-1"
          style={{ background: 'var(--app-orange)', boxShadow: 'var(--shadow-xs)' }}>
          {unread > 9 ? '9+' : unread}
        </span>
      )}
    </Link>
  );
}
