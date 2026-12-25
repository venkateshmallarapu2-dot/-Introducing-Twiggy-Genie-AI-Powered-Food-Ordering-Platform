'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import toast from 'react-hot-toast';
import {
  Store, Inbox, ChefHat, ShoppingBag, CheckCircle2, XCircle, UtensilsCrossed, Clock,
} from 'lucide-react';
import { staffApi } from '../../lib/api';
import { DeliveryCard } from '../../types';
import { useAuthStore } from '../../store/authStore';

type Grouped = { new_orders: DeliveryCard[]; preparing: DeliveryCard[]; ready_for_pickup: DeliveryCard[]; completed: DeliveryCard[] };

const TABS = [
  { key: 'new_orders', label: 'New', icon: Inbox },
  { key: 'preparing', label: 'Preparing', icon: ChefHat },
  { key: 'ready_for_pickup', label: 'Ready', icon: ShoppingBag },
  { key: 'completed', label: 'Completed', icon: CheckCircle2 },
] as const;

function OrderCard({ o, actions }: { o: DeliveryCard; actions?: React.ReactNode }) {
  const items = (o.items ?? []) as any[];
  return (
    <div className="bg-surface border border-border rounded-2xl p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold text-heading text-sm">{o.customer_name ?? 'Customer'}</p>
          <p className="text-xs text-muted font-mono">#{String(o.order_id).slice(0, 8)}</p>
          <p className="text-xs text-muted mt-1 flex items-center gap-1"><Clock size={11} /> {new Date(o.placed_at).toLocaleTimeString()}</p>
        </div>
        <div className="text-right">
          <p className="font-bold text-primary">₹{o.total}</p>
          <p className="text-[10px] text-muted">{items.length} item(s)</p>
        </div>
      </div>
      <div className="mt-2 text-xs text-body">
        {items.slice(0, 4).map((it, i) => (
          <span key={i} className="inline-block bg-bg-secondary border border-border rounded-full px-2 py-0.5 mr-1 mb-1">
            {it.name} × {it.quantity}
          </span>
        ))}
      </div>
      <p className="text-xs text-muted mt-2 truncate">📍 {o.delivery_address || 'No address'}</p>
      {o.customer_phone && <p className="text-xs text-muted mt-0.5">📞 {o.customer_phone}</p>}
      {o.delivery_instructions && <p className="text-xs text-muted mt-0.5 truncate">📝 {o.delivery_instructions}</p>}
      {o.payment_method && (
        <p className="text-xs text-muted mt-0.5">
          💳 {String(o.payment_method).replace(/_/g, ' ')} • {o.payment_method === 'COD' ? 'collect cash on delivery' : 'paid online'}
          {Number(o.discount_amount) > 0 ? ` • offer −₹${o.discount_amount}` : ''}
        </p>
      )}
      {actions && <div className="flex flex-wrap gap-2 mt-3 pt-3 border-t border-border">{actions}</div>}
    </div>
  );
}

export default function RestaurantDashboard() {
  const { token, user, refreshUser } = useAuthStore();
  const [data, setData] = useState<Grouped | null>(null);
  const [tab, setTab] = useState<typeof TABS[number]['key']>('new_orders');
  const [loading, setLoading] = useState(true);
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => { if (token) refreshUser(); }, [token]);

  const load = useCallback(() => staffApi.listOrders()
    .then(setData)
    .catch(() => toast.error('Could not load orders'))
    .finally(() => setLoading(false)), []);

  useEffect(() => { if (token && user?.role === 'restaurant') load(); else setLoading(false); }, [token, user?.role]);

  // Live refresh
  useEffect(() => {
    if (user?.role !== 'restaurant') return;
    const iv = setInterval(load, 8000);
    return () => clearInterval(iv);
  }, [user?.role, load]);

  const act = async (label: string, fn: () => Promise<any>) => {
    setBusy(label);
    try {
      await fn();
      toast.success(`${label} ✓`);
      await load();
    } catch (err: any) {
      toast.error(err?.response?.data?.error ?? `${label} failed`);
    }
    setBusy(null);
  };

  if (!token) return (
    <div className="max-w-lg mx-auto text-center py-24 px-4">
      <Store size={44} className="mx-auto text-muted mb-4" />
      <h2 className="text-xl font-semibold text-body mb-2">Restaurant staff login required</h2>
      <Link href="/login" className="text-primary font-medium hover:underline">Login →</Link>
    </div>
  );

  if (loading) return (
    <div className="max-w-3xl mx-auto px-4 py-8 space-y-3">
      {[1,2,3].map(i => <div key={i} className="h-28 bg-bg-secondary rounded-2xl animate-pulse" />)}
    </div>
  );

  if (user?.role !== 'restaurant') return (
    <div className="max-w-lg mx-auto text-center py-24 px-4">
      <UtensilsCrossed size={44} className="mx-auto text-muted mb-4" />
      <h2 className="text-xl font-semibold text-body mb-2">This dashboard is for restaurant staff accounts</h2>
      <p className="text-sm text-muted">
        Demo staff login: <span className="font-mono text-body">staff_r001@twiggy.test</span> / <span className="font-mono text-body">StaffPass1234!</span>
      </p>
      <Link href="/login" className="inline-block mt-4 text-primary font-medium hover:underline">Switch account →</Link>
    </div>
  );

  const lists = data ?? { new_orders: [], preparing: [], ready_for_pickup: [], completed: [] };
  const shown = lists[tab];

  return (
    <div className="max-w-3xl mx-auto px-4 py-8">
      <h1 className="text-2xl font-bold text-heading mb-1">Restaurant Dashboard</h1>
      <p className="text-sm text-muted mb-6">
        {user?.restaurant_id ? `Managing ${user.restaurant_id.toUpperCase()} orders` : 'Your outlet'} • auto-refreshes every 8s
      </p>

      {/* Tabs */}
      <div className="flex gap-2 mb-6 overflow-x-auto pb-1">
        {TABS.map(t => {
          const Icon = t.icon;
          const count = lists[t.key].length;
          return (
            <button key={t.key} onClick={() => setTab(t.key)}
              className={`flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-medium border flex-shrink-0 transition-colors ${
                tab === t.key ? 'ag-btn-primary text-white border-primary' : 'border-border text-body hover:border-brand-300'
              }`}>
              <Icon size={14} /> {t.label}
              {count > 0 && <span className={`text-[10px] rounded-full px-1.5 ${tab === t.key ? 'bg-[#C6A76A]/30' : 'bg-bg-secondary'}`}>{count}</span>}
            </button>
          );
        })}
      </div>

      {/* Reject modal */}
      {rejecting && (
        <div className="fixed inset-0 z-50 bg-[#0A1322]/50 flex items-center justify-center px-4">
          <div className="bg-surface rounded-2xl p-6 w-full max-w-md">
            <h3 className="font-semibold text-heading mb-2">Reject order</h3>
            <p className="text-xs text-muted mb-3">Reason is stored in the order history and shown to the customer.</p>
            <textarea value={reason} onChange={e => setReason(e.target.value)} rows={3}
              placeholder="e.g. Item out of stock"
              className="w-full px-3 py-2 rounded-xl border border-border text-sm focus:outline-none focus:ring-2 focus:ring-brand-300" />
            <div className="flex justify-end gap-2 mt-4">
              <button onClick={() => { setRejecting(null); setReason(''); }} className="text-sm text-muted px-3 py-2">Cancel</button>
              <button onClick={async () => {
                const id = rejecting; setRejecting(null); setReason('');
                await act('Order rejected', () => staffApi.reject(id, reason || 'Item unavailable'));
              }} className="text-sm bg-[var(--error)] text-white px-4 py-2 rounded-xl font-semibold hover:bg-[#B3261E]">
                Reject order
              </button>
            </div>
          </div>
        </div>
      )}

      {shown.length === 0 ? (
        <div className="text-center py-16 text-muted">
          <Inbox size={40} className="mx-auto mb-3 opacity-30" />
          <p>No orders in “{TABS.find(t => t.key === tab)?.label}” right now.</p>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {shown.map(o => (
            <OrderCard key={o.order_id} o={o} actions={
              tab === 'new_orders' ? (<>
                <button onClick={() => act('Accepted', () => staffApi.accept(o.order_id))} disabled={busy !== null}
                  className="text-xs font-semibold text-white ag-btn-primary px-3 py-1.5 rounded-full hover:opacity-90 disabled:opacity-50">
                  {busy === 'Accepted' ? '…' : 'Accept Order'}
                </button>
                <button onClick={() => setRejecting(o.order_id)}
                  className="text-xs font-semibold text-red-600 border border-red-200 px-3 py-1.5 rounded-full hover:bg-red-50">
                  Reject…
                </button>
              </>) :
              tab === 'preparing' ? (<>
                <button onClick={() => act('Preparing started', () => staffApi.prepare(o.order_id))} disabled={busy !== null}
                  className="text-xs font-semibold text-white ag-btn-primary px-3 py-1.5 rounded-full hover:opacity-90 disabled:opacity-50">
                  {busy === 'Preparing started' ? '…' : 'Start Preparing'}
                </button>
              </>) :
              tab === 'ready_for_pickup' ? (<>
                <button onClick={() => act('Marked ready', () => staffApi.ready(o.order_id))} disabled={busy !== null}
                  className="text-xs font-semibold text-primary border border-brand-300 px-3 py-1.5 rounded-full hover:bg-brand-50 disabled:opacity-50">
                  Mark Ready
                </button>
                <button onClick={() => act('Handed over', () => staffApi.handover(o.order_id))} disabled={busy !== null}
                  className="text-xs font-semibold text-white ag-btn-primary px-3 py-1.5 rounded-full hover:opacity-90 disabled:opacity-50">
                  {busy === 'Handed over' ? '…' : 'Hand Over to Rider'}
                </button>
              </>) : (
                <span className="text-xs text-muted flex items-center gap-1">
                  {o.order_status === 'REJECTED' ? <><XCircle size={13} className="text-red-400" /> Rejected</> :
                   <><CheckCircle2 size={13} className="text-[var(--brand-green)]" /> {String(o.order_status).replace(/_/g, ' ')}</>}
                </span>
              )
            } />
          ))}
        </div>
      )}
    </div>
  );
}


