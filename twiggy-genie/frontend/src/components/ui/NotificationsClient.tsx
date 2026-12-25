'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import toast from 'react-hot-toast';
import { Bell, CheckCheck, Trash2, ChevronDown, MapPin, Clock } from 'lucide-react';
import { notificationApi } from '../../lib/api';
import { Notification } from '../../types';
import { useAuthStore } from '../../store/authStore';
import { getDishImage, getDishEmoji } from '../../lib/images';

const iconFor: Record<string, string> = {
  order_placed:     '✅',
  order_accepted:   '🍳',
  preparing:        '👨‍🍳',
  out_for_delivery: '🛵',
  delivered:        '🎉',
  cancelled:        '❌',
};

const statusLabel: Record<string, string> = {
  PLACED: 'Order placed',
  CONFIRMED: 'Accepted by restaurant',
  ACCEPTED: 'Accepted by restaurant',
  PREPARING: 'Preparing food',
  FOOD_READY: 'Food ready',
  RIDER_ASSIGNED: 'Rider assigned',
  PICKED_UP: 'Rider picked up',
  ON_THE_WAY: 'On the way',
  OUT_FOR_DELIVERY: 'Out for delivery',
  ARRIVING_SOON: 'Arriving soon',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
};

const statusPill: Record<string, string> = {
  PLACED: 'status-placed',
  CONFIRMED: 'status-confirmed',
  ACCEPTED: 'status-confirmed',
  PREPARING: 'status-preparing',
  FOOD_READY: 'status-food-ready',
  RIDER_ASSIGNED: 'status-rider',
  PICKED_UP: 'status-rider',
  ON_THE_WAY: 'status-on-way',
  OUT_FOR_DELIVERY: 'status-on-way',
  ARRIVING_SOON: 'status-arriving',
  DELIVERED: 'status-delivered',
  CANCELLED: 'status-cancelled',
  REJECTED: 'status-rejected',
};

function timeAgo(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} hr ago`;
  return `${Math.floor(h / 24)} days ago`;
}

function ItemThumb({ name }: { name: string }) {
  const [err, setErr] = useState(false);
  if (err) {
    return (
      <div className="w-9 h-9 rounded-lg bg-brand-50 flex items-center justify-center text-base flex-shrink-0">
        {getDishEmoji(name)}
      </div>
    );
  }
  return (
    <div className="relative w-9 h-9 rounded-lg overflow-hidden flex-shrink-0 bg-brand-50">
      <Image src={getDishImage(name, 72, 72)} alt={name} fill sizes="36px"
        className="object-cover" onError={() => setErr(true)} />
    </div>
  );
}

export default function NotificationsClient() {
  const { token } = useAuthStore();
  const [items, setItems] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState<string | null>(null);

  const load = () => notificationApi.list()
    .then(d => setItems(d.notifications ?? []))
    .catch(() => {})
    .finally(() => setLoading(false));

  useEffect(() => {
    if (token) load(); else setLoading(false);
    const iv = token ? setInterval(load, 15000) : undefined;
    return () => { if (iv) clearInterval(iv); };
  }, [token]);

  const markAllRead = async () => {
    try {
      await notificationApi.markRead();
      setItems(prev => prev.map(n => ({ ...n, read: true })));
    } catch { toast.error('Could not mark notifications read'); }
  };

  const remove = async (id: string) => {
    try {
      await notificationApi.remove(id);
      setItems(prev => prev.filter(n => n.id !== id));
    } catch { toast.error('Could not delete notification'); }
  };

  if (!token) return (
    <div className="max-w-lg mx-auto text-center py-24 px-4">
      <Bell size={44} className="mx-auto text-muted mb-4" />
      <h2 className="text-xl font-semibold text-body mb-2">Login to see notifications</h2>
      <Link href="/login" className="text-primary font-medium hover:underline">Login now →</Link>
    </div>
  );

  return (
    <div className="max-w-2xl mx-auto px-4 py-8 pb-24 md:pb-8 animate-fade-in">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-heading">Notifications</h1>
        {items.some(n => !n.read) && (
          <button onClick={markAllRead}
            className="flex items-center gap-1.5 text-sm text-primary hover:text-brand-700 font-medium">
            <CheckCheck size={15} /> Mark all read
          </button>
        )}
      </div>

      {loading ? (
        <div className="space-y-3">
          {[1,2,3].map(i => <div key={i} className="h-20 bg-bg-secondary rounded-2xl animate-pulse" />)}
        </div>
      ) : items.length === 0 ? (
        <div className="text-center py-16 text-muted">
          <Bell size={40} className="mx-auto mb-3 opacity-30" />
          <p>No notifications yet. Place an order (from the app or via the 🧞 Genie chat) to receive live updates.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map(n => {
            const d = n.data;
            const hasDetails = !!(d && Array.isArray(d.items) && d.items.length > 0);
            const isOpen = expanded === n.id;
            return (
              <div key={n.id}
                className={`bg-surface rounded-2xl border p-4 transition-shadow hover:shadow-sm ${
                  n.read ? 'border-border' : 'border-brand-200 bg-brand-50'
                }`}>
                {/* Header row */}
                <div className="flex items-start gap-3">
                  <span className="text-2xl flex-shrink-0">{iconFor[n.type] ?? '🔔'}</span>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-heading text-sm">{n.title}</p>
                    {d?.restaurant_name && (
                      <p className="text-xs text-primary font-medium mt-0.5">{d.restaurant_name}</p>
                    )}
                    <p className="text-sm text-muted mt-0.5">{n.body}</p>
                    <p className="text-xs text-muted mt-1">
                      {timeAgo(n.created_at)}
                      {hasDetails && d?.total != null && <> • ₹{d.total}</>}
                      {d?.eta_minutes != null && <> • <Clock size={10} className="inline" /> ETA ~{d.eta_minutes} min</>}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-2 flex-shrink-0">
                    {!n.read && <span className="w-2 h-2 rounded-full ag-btn-primary" />}
                    {d?.status && (
                      <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${statusPill[d.status] ?? 'status-placed'}`}>
                        {statusLabel[d.status] ?? d.status}
                      </span>
                    )}
                    <button onClick={() => remove(n.id)}
                      className="text-muted hover:text-red-500 transition-colors" title="Remove">
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>

                {/* Expand toggle */}
                {hasDetails && (
                  <button onClick={() => setExpanded(isOpen ? null : n.id)}
                    className="mt-3 w-full flex items-center justify-center gap-1 text-xs font-semibold text-primary hover:text-brand-700 pt-2 border-t border-border">
                    {isOpen ? 'Hide order details' : 'View full order details'}
                    <ChevronDown size={14} className={`transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                  </button>
                )}

                {/* Full details panel */}
                {hasDetails && isOpen && (
                  <div className="mt-3 bg-bg-secondary rounded-xl p-4 text-sm">
                    <div className="flex items-center justify-between mb-3">
                      <span className="font-semibold text-heading">
                        Order details {n.order_id && <span className="font-mono text-xs text-muted">#{String(n.order_id).slice(0, 8)}</span>}
                      </span>
                      {d?.status && (
                        <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${statusPill[d.status] ?? 'status-placed'}`}>
                          {statusLabel[d.status] ?? d.status}
                        </span>
                      )}
                    </div>

                    {d?.delivery_address && (
                      <p className="text-xs text-muted mb-3 flex items-start gap-1">
                        <MapPin size={12} className="text-primary mt-0.5 flex-shrink-0" />
                        <span className="line-clamp-2">{d.delivery_address}</span>
                      </p>
                    )}

                    <div className="space-y-2 mb-3">
                      {d!.items!.map((it, i) => (
                        <div key={i} className="flex items-center gap-2.5">
                          <ItemThumb name={it.name} />
                          <span className="flex-1 text-xs text-body truncate">{it.name}</span>
                          <span className="text-xs text-muted">× {it.quantity} @ ₹{it.unit_price}</span>
                          <span className="text-xs font-medium text-heading">₹{it.line_total}</span>
                        </div>
                      ))}
                    </div>

                    <div className="border-t border-border pt-2 space-y-1 text-xs text-body">
                      <div className="flex justify-between"><span>Subtotal</span><span>₹{d!.subtotal}</span></div>
                      <div className="flex justify-between"><span>Delivery fee</span><span>₹{d!.delivery_fee}</span></div>
                      <div className="flex justify-between font-bold text-sm pt-1">
                        <span>Total</span><span className="text-primary">₹{d!.total}</span>
                      </div>
                      {d!.eta_minutes != null && (
                        <p className="text-[11px] text-muted pt-1">⏱ Estimated delivery ~{d!.eta_minutes} minutes</p>
                      )}
                    </div>

                    {n.order_id && (
                      <div className="flex flex-wrap gap-2 mt-3">
                        <Link href={`/orders/${n.order_id}/track`}
                          className="text-xs font-semibold text-white ag-btn-primary px-3 py-1.5 rounded-full hover:opacity-90 transition-colors">
                          Track live
                        </Link>
                        <Link href={`/orders/${n.order_id}`}
                          className="text-xs font-semibold text-body border border-border px-3 py-1.5 rounded-full hover:bg-bg-secondary transition-colors">
                          View order
                        </Link>
                        <Link href="/help"
                          className="text-xs font-semibold text-primary border border-brand-200 px-3 py-1.5 rounded-full hover:bg-brand-50 transition-colors">
                          Need help?
                        </Link>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}


