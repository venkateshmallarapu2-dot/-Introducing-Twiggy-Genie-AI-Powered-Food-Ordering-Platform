'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import toast from 'react-hot-toast';
import { Clock, ChevronRight, Package, RefreshCw, XCircle, MapPin, Download } from 'lucide-react';
import { orderApi } from '../../lib/api';
import { Order } from '../../types';
import { useAuthStore } from '../../store/authStore';
import { useCartStore } from '../../store/cartStore';
import { getRestaurantImage } from '../../lib/images';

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

const ACTIVE = ['PLACED', 'CONFIRMED', 'ACCEPTED', 'PREPARING', 'FOOD_READY',
  'RIDER_ASSIGNED', 'PICKED_UP', 'ON_THE_WAY', 'OUT_FOR_DELIVERY', 'ARRIVING_SOON'];

export default function OrdersClient() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'active' | 'past'>('active');
  const [busyId, setBusyId] = useState<string | null>(null);
  const { token } = useAuthStore();
  const { fetchCart } = useCartStore();

  const load = () => orderApi.list().then(setOrders).catch(() => {}).finally(() => setLoading(false));
  useEffect(() => { load(); }, []);

  const activeOrders = (orders as any[]).filter(o => ACTIVE.includes(o.status));
  const pastOrders   = (orders as any[]).filter(o => !ACTIVE.includes(o.status));
  const shown = tab === 'active' ? activeOrders : pastOrders;

  const reorder = async (order: any) => {
    if (!token) { toast.error('Please log in to reorder'); return; }
    setBusyId(order.id);
    try {
      // The backend rebuilds the cart from the order (diet/allergen safe)
      const r = await orderApi.reorder(order.id);
      await fetchCart();
      const skipped = r?.skipped?.length ? ` (${r.skipped.length} item(s) skipped)` : '';
      toast.success(`Items added to your cart${skipped}`);
      window.location.href = '/cart';
    } catch (err: any) {
      toast.error(err?.response?.data?.error ?? 'Reorder failed');
      setBusyId(null);
    }
  };

  const downloadInvoice = async (order: any) => {
    try {
      const inv = await orderApi.invoice(order.id);
      const lines = [
        'TWIGGY GENIE — TAX INVOICE',
        '==========================',
        `Invoice no : ${inv.invoice_no}`,
        `Order ID   : ${inv.order_id}`,
        `Issued     : ${new Date(inv.issued_at).toLocaleString()}`,
        '',
        `Seller     : ${inv.seller?.name ?? ''} (${inv.seller?.city ?? ''})`,
        `Billed to  : ${inv.billed_to?.address ?? ''}`,
        '',
        'Items',
        '-----',
        ...inv.items.map((i: any) => `${i.name} × ${i.quantity}  @ ₹${i.unit_price}  = ₹${i.line_total}`),
        '',
        `Subtotal     : ₹${inv.subtotal}`,
        `Delivery fee : ₹${inv.delivery_fee}`,
        `Discount     : −₹${inv.discount_amount}`,
        `Total paid   : ₹${inv.total}`,
        `Payment      : ${inv.payment?.method ?? '—'} (${inv.payment?.status ?? '—'})`,
      ].join('\n');
      const blob = new Blob([lines], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `invoice-${inv.invoice_no}.txt`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      toast.error(err?.response?.data?.error ?? 'Invoice not available yet');
    }
  };

  const cancel = async (id: string) => {
    setBusyId(id);
    try {
      await orderApi.cancel(id);
      toast.success('Order cancelled');
      load();
    } catch (err: any) {
      toast.error(err?.response?.data?.error ?? 'Could not cancel this order');
    }
    setBusyId(null);
  };

  if (loading) return (
    <div className="max-w-2xl mx-auto px-4 py-8">
      {[1,2,3].map(i => <div key={i} className="h-24 skeleton mb-3" />)}
    </div>
  );

  return (
    <div className="max-w-2xl mx-auto px-4 py-8">
      <h1 className="text-2xl font-bold text-heading mb-6">My Orders</h1>

      {/* Tabs */}
      <div className="flex gap-2 mb-6">
        <button onClick={() => setTab('active')}
          className={`px-4 py-2 rounded-full text-sm font-medium border transition-colors ${
            tab === 'active' ? 'bg-primary/80 text-white border-primary' : 'border-border text-body'
          }`}>
          Active {activeOrders.length > 0 && <span className="ml-1 opacity-80">({activeOrders.length})</span>}
        </button>
        <button onClick={() => setTab('past')}
          className={`px-4 py-2 rounded-full text-sm font-medium border transition-colors ${
            tab === 'past' ? 'bg-primary/80 text-white border-primary' : 'border-border text-body'
          }`}>
          Past {pastOrders.length > 0 && <span className="ml-1 opacity-80">({pastOrders.length})</span>}
        </button>
      </div>

      {shown.length === 0 ? (
        <div className="text-center py-16 text-muted">
          <Package size={40} className="mx-auto mb-3 opacity-30" />
          <p>{tab === 'active' ? 'No active orders right now.' : 'No past orders yet.'}</p>
          <Link href="/" className="text-primary hover:underline">Browse restaurants →</Link>
        </div>
      ) : (
        <div className="space-y-3">
          {shown.map(o => {
            const isActive = ACTIVE.includes(o.status);
            const canCancel = ['PLACED', 'CONFIRMED', 'ACCEPTED'].includes(o.status);
            return (
              <div key={o.id} className="glass border border-border p-4">
                <Link href={`/orders/${o.id}`} className="flex items-center gap-4 hover:opacity-90 transition-opacity">
                  <div className="relative w-14 h-14 rounded-xl overflow-hidden flex-shrink-0 bg-brand-50">
                    <Image
                      src={getRestaurantImage(o.cuisine ?? 'North Indian', o.restaurant_id ?? 'R001', 112, 112)}
                      alt={o.restaurant_name ?? 'Restaurant'}
                      fill sizes="56px"
                      className="object-cover"
                      onError={(e) => { (e.target as HTMLImageElement).style.display='none'; }}
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-heading truncate">{o.restaurant_name}</p>
                    <p className="text-xs text-muted flex items-center gap-1 mt-0.5">
                      <Clock size={12} /> {new Date(o.placed_at).toLocaleString()}
                    </p>
                  </div>
                  <div className="text-right">
                    <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${statusPill[o.status] ?? 'status-placed'}`}>
                      {String(o.status).replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, c => c.toUpperCase())}
                    </span>
                    <p className="text-sm font-semibold text-heading mt-1">₹{o.total}</p>
                  </div>
                  <ChevronRight size={16} className="text-muted" />
                </Link>

                {/* Action row */}
                <div className="flex flex-wrap gap-2 mt-3 pt-3 border-t border-border">
                  {isActive && (
                    <Link href={`/orders/${o.id}/track`}
                      className="flex items-center gap-1.5 text-xs font-semibold text-white bg-primary/80 px-3 py-1.5 rounded-full hover:bg-primary/90 transition-colors">
                      <MapPin size={13} /> Track live
                    </Link>
                  )}
                  {canCancel && (
                    <button onClick={() => cancel(o.id)} disabled={busyId === o.id}
                      className="flex items-center gap-1.5 text-xs font-semibold text-red-600 border border-red-200 px-3 py-1.5 rounded-full hover:bg-red-50 transition-colors disabled:opacity-50">
                      <XCircle size={13} /> {busyId === o.id ? 'Cancelling...' : 'Cancel'}
                    </button>
                  )}
                  {!isActive && o.status !== 'CANCELLED' && (
                    <button onClick={() => reorder(o)} disabled={busyId === o.id}
                      className="flex items-center gap-1.5 text-xs font-semibold text-primary border border-primary/50 px-3 py-1.5 rounded-full hover:bg-brand-50 transition-colors disabled:opacity-50">
                      <RefreshCw size={13} /> {busyId === o.id ? 'Reordering...' : 'Reorder'}
                    </button>
                  )}
                  {o.status === 'DELIVERED' && (
                    <button onClick={() => downloadInvoice(o)}
                      className="flex items-center gap-1.5 text-xs font-semibold text-body border border-border px-3 py-1.5 rounded-full hover:bg-bg-secondary/50 transition-colors">
                      <Download size={13} /> Invoice
                    </button>
                  )}
                  {o.status === 'DELIVERED' && !o.rating && (
                    <Link href={`/orders/${o.id}`}
                      className="flex items-center gap-1.5 text-xs font-semibold text-heading border border-[var(--border-medium)] px-3 py-1.5 rounded-full hover:bg-[var(--bg-subtle)] transition-colors">
                      ⭐ Rate order
                    </Link>
                  )}
                  <Link href={`/orders/${o.id}`}
                    className="flex items-center gap-1.5 text-xs font-semibold text-body border border-border px-3 py-1.5 rounded-full hover:bg-bg-secondary/50 transition-colors">
                    View details
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

