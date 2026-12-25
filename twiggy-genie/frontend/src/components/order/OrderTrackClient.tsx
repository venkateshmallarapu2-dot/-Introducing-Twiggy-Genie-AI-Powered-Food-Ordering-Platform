'use client';
import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { orderApi } from '../../lib/api';
import { Order } from '../../types';
import Link from 'next/link';
import toast from 'react-hot-toast';
import { Star, RefreshCw, Download, Camera, LifeBuoy, BadgeIndianRupee, Loader2 } from 'lucide-react';
import OrderTimeline, { TimelineEntry } from './OrderTimeline';
import { getDishImage } from '../../lib/images';
import { useCartStore } from '../../store/cartStore';

const PAY_LABEL: Record<string, string> = {
  UPI: 'UPI', GOOGLE_PAY: 'Google Pay', PHONEPE: 'PhonePe',
  CARD: 'Card', NET_BANKING: 'Net Banking', COD: 'Cash on Delivery',
};

const ISSUE_TYPES = [
  { id: 'missing_items', label: 'Missing items' },
  { id: 'wrong_items', label: 'Wrong / incorrect items' },
  { id: 'damaged', label: 'Damaged / spilled food' },
  { id: 'late_delivery', label: 'Late delivery' },
  { id: 'other', label: 'Something else' },
];

function StarPicker({ value, onChange, label }: { value: number; onChange: (v: number) => void; label: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-xs font-semibold text-heading w-28">{label}</span>
      <div className="flex gap-0.5">
        {[1, 2, 3, 4, 5].map(n => (
          <button key={n} onClick={() => onChange(n)} type="button" aria-label={`${label} ${n} star`}>
            <Star size={20}
              className={n <= value ? '' : 'text-muted'}
              style={n <= value ? { color:'var(--ink)', fill:'var(--ink)' } : undefined} />
          </button>
        ))}
      </div>
    </div>
  );
}

export default function OrderTrackClient({ orderId }: { orderId: string }) {
  const [order, setOrder] = useState<Order | null>(null);
  const [currentStatus, setCurrentStatus] = useState<string>('');
  const [history, setHistory] = useState<TimelineEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const esRef = useRef<EventSource | null>(null);

  // After-delivery form state
  const [restaurantStars, setRestaurantStars] = useState(0);
  const [riderStars, setRiderStars] = useState(0);
  const [review, setReview] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [ratingBusy, setRatingBusy] = useState(false);
  const [reorderBusy, setReorderBusy] = useState(false);
  const [issueType, setIssueType] = useState(ISSUE_TYPES[0].id);
  const [issueMsg, setIssueMsg] = useState('');
  const [issueBusy, setIssueBusy] = useState(false);
  const [refundReason, setRefundReason] = useState('');
  const [refundDetail, setRefundDetail] = useState('');
  const [refundBusy, setRefundBusy] = useState(false);

  const refreshOrder = () =>
    orderApi.get(orderId).then((o: Order) => {
      setOrder(o);
      setCurrentStatus(o.status);
      setHistory((o.history ?? []) as TimelineEntry[]);
      if (o.rating) {
        setRestaurantStars(o.rating.restaurant_rating ?? 0);
        setRiderStars(o.rating.rider_rating ?? 0);
        setReview(o.rating.review_text ?? '');
        setPhotos(o.rating.photos ?? []);
      }
    });

  const refreshCart = () => {
    // Reorder refills the server-side cart; pull the fresh copy into the store
    useCartStore.getState().fetchCart();
  };

  useEffect(() => {
    refreshOrder().catch(() => {}).finally(() => setLoading(false));

    // SSE tracking via proxy (works through tunnel)
    const token = typeof window !== 'undefined' ? localStorage.getItem('tg_token') : null;
    if (token) {
      const url = `/api/proxy/orders/${orderId}/track?token=${token}`;
      const es = new EventSource(url);
      esRef.current = es;

      es.onmessage = (e) => {
        const data = JSON.parse(e.data);
        if (data.type === 'status') {
          setCurrentStatus(data.status);
          if (data.status === 'DELIVERED') refreshOrder().catch(() => {});
        }
        if (data.type === 'history') setHistory(data.history ?? []);
      };
      es.onerror = () => es.close();
    }
    return () => esRef.current?.close();
  }, [orderId]);

  const submitRating = async () => {
    if (restaurantStars < 1) { toast('Rate the restaurant (1–5 stars)', { icon: '⭐' }); return; }
    setRatingBusy(true);
    try {
      await orderApi.rate(orderId, {
        restaurant_rating: restaurantStars,
        rider_rating: riderStars || undefined,
        review_text: review.trim() || undefined,
        photos: photos.length ? photos : undefined,
      });
      toast.success('Thanks for your feedback! 🌟');
      await refreshOrder();
    } catch (err: any) {
      toast.error(err?.response?.data?.error ?? 'Could not save your rating');
    }
    setRatingBusy(false);
  };

  const pickPhotos = (files: FileList | null) => {
    if (!files) return;
    const next: string[] = [];
    let rejected = 0;
    for (const f of Array.from(files).slice(0, 3)) {
      if (!f.type.startsWith('image/') || f.size > 1_400_000) { rejected++; continue; }
      const reader = new FileReader();
      reader.onload = () => { if (typeof reader.result === 'string') setPhotos(p => [...p, reader.result as string].slice(0, 3)); };
      reader.readAsDataURL(f);
      next.push(f.name);
    }
    if (rejected) toast('Up to 3 photos, each under 1.4 MB', { icon: '📷' });
  };

  const reorder = async () => {
    setReorderBusy(true);
    try {
      const r = await orderApi.reorder(orderId);
      refreshCart();
      const skipped = r?.skipped?.length ? ` (${r.skipped.length} item(s) skipped)` : '';
      toast.success(`Items added back to your cart${skipped}`);
      window.location.href = '/cart';
    } catch (err: any) {
      toast.error(err?.response?.data?.error ?? 'Reorder failed');
    }
    setReorderBusy(false);
  };

  const downloadInvoice = async () => {
    try {
      const inv = await orderApi.invoice(orderId);
      const lines = [
        'TWIGGY GENIE — TAX INVOICE',
        '==========================',
        `Invoice no : ${inv.invoice_no}`,
        `Order ID   : ${inv.order_id}`,
        `Issued     : ${new Date(inv.issued_at).toLocaleString()}`,
        `Status     : ${inv.status}`,
        '',
        `Seller     : ${inv.seller?.name ?? ''} (${inv.seller?.city ?? ''})`,
        `Billed to  : ${inv.billed_to?.address ?? ''}`,
        `Contact    : ${inv.billed_to?.phone ?? ''}`,
        '',
        'Items',
        '-----',
        ...inv.items.map((i: any) =>
          `${i.name} × ${i.quantity}  @ ₹${i.unit_price}  = ₹${i.line_total}`),
        '',
        `Subtotal        : ₹${inv.subtotal}`,
        `Delivery fee    : ₹${inv.delivery_fee}`,
        `Discount${inv.promo_code ? ` (${inv.promo_code})` : ''} : −₹${inv.discount_amount}`,
        `Total paid      : ₹${inv.total}`,
        `Payment         : ${PAY_LABEL[inv.payment?.method ?? ''] ?? inv.payment?.method ?? '—'} (${inv.payment?.status ?? '—'})`,
      ].join('\n');
      const blob = new Blob([lines], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `invoice-${inv.invoice_no}.txt`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success('Invoice downloaded 🧾');
      refreshOrder().catch(() => {});
    } catch (err: any) {
      toast.error(err?.response?.data?.error ?? 'Invoice not available yet');
    }
  };

  const reportIssue = async () => {
    if (!issueMsg.trim()) { toast('Describe the issue first', { icon: '✍️' }); return; }
    setIssueBusy(true);
    try {
      await orderApi.reportIssue(orderId, { type: issueType, message: issueMsg.trim() });
      toast.success('Issue reported — support will follow up 🛟');
      setIssueMsg('');
      await refreshOrder();
    } catch (err: any) {
      toast.error(err?.response?.data?.error ?? 'Could not report the issue');
    }
    setIssueBusy(false);
  };

  const requestRefund = async () => {
    if (!refundReason.trim()) { toast('Tell us why you need a refund', { icon: '💸' }); return; }
    setRefundBusy(true);
    try {
      await orderApi.requestRefund(orderId, {
        reason: refundReason.trim(),
        detail: refundDetail.trim() || undefined,
      });
      toast.success('Refund request submitted');
      setRefundReason(''); setRefundDetail('');
      await refreshOrder();
    } catch (err: any) {
      toast.error(err?.response?.data?.error ?? 'Refund not available for this order');
    }
    setRefundBusy(false);
  };

  if (loading) return (
    <div className="flex justify-center py-24">
      <div className="animate-spin w-8 h-8 border-4 border-primary border-t-transparent rounded-full" />
    </div>
  );

  if (!order) return (
    <div className="text-center py-20 text-muted">Order not found.</div>
  );

  const delivered = currentStatus === 'DELIVERED';

  return (
    <div className="max-w-lg mx-auto px-4 py-8">
      <Link href="/orders" className="text-sm text-primary hover:underline mb-4 block">← All Orders</Link>

      <h1 className="text-2xl font-bold text-heading mb-1">Order Tracking</h1>
      <p className="text-sm text-muted mb-6">Order ID: {order.id.slice(0, 8)}…</p>

      {/* Clean step-by-step progress flow */}
      <div className="mb-6">
        <OrderTimeline status={currentStatus} history={history} etaMinutes={order.estimated_delivery_minutes} />
      </div>

      {['PICKED_UP', 'ON_THE_WAY', 'OUT_FOR_DELIVERY', 'ARRIVING_SOON'].includes(currentStatus) && (
        <Link href={`/orders/${orderId}/track`}
          className="mb-6 flex items-center justify-center gap-2 w-full bg-primary/80 text-white text-sm font-semibold py-3 rounded-xl hover:bg-primary/90 transition-colors">
          🛵 Track live on map
        </Link>
      )}

      {/* Order details */}
      <div className="glass border border-border p-5">
        <h3 className="font-semibold text-heading mb-3">Order Details</h3>
        <p className="text-sm text-body mb-3">📍 {order.delivery_address}</p>
        {order.delivery_instructions && (
          <p className="text-xs text-muted mb-3">📝 Note for the rider: {order.delivery_instructions}</p>
        )}
        <div className="space-y-2 mb-4">
          {(order.items as any[]).map((item: any, i: number) => (
            <div key={i} className="flex items-center gap-3">
              <div className="relative w-10 h-10 rounded-lg overflow-hidden flex-shrink-0 bg-brand-50">
                <Image
                  src={getDishImage(item.name, 80, 80)}
                  alt={item.name}
                  fill sizes="40px"
                  className="object-cover"
                  onError={(e) => { (e.target as HTMLImageElement).style.display='none'; }}
                />
              </div>
              <div className="flex-1">
                <span className="text-sm text-body">{item.name}</span>
                <span className="text-xs text-muted ml-2">× {item.quantity}</span>
              </div>
              <span className="font-medium text-sm">₹{item.line_total}</span>
            </div>
          ))}
        </div>
        <div className="border-t border-border pt-3 space-y-1 text-sm text-body">
          <div className="flex justify-between"><span>Subtotal</span><span>₹{order.subtotal}</span></div>
          <div className="flex justify-between"><span>Delivery fee</span><span>₹{order.delivery_fee}</span></div>
            {Number(order.discount_amount ?? 0) > 0 && (
              <div className="flex justify-between font-semibold">
                <span>Offer{order.promo_code ? ` (${order.promo_code})` : ''}</span>
                <span>−₹{order.discount_amount}</span>
              </div>
            )}
          <div className="flex justify-between font-bold pt-1 border-t border-border mt-1">
            <span>Total</span><span className="text-primary">₹{order.total}</span>
          </div>
          <div className="text-xs text-muted pt-1">
            💳 {PAY_LABEL[order.payment_method ?? ''] ?? order.payment_method ?? 'COD'} • {' '}
            {order.payment_method === 'COD'
              ? `cash on delivery${order.payment_status === 'PAID' ? ' (settled)' : ''}`
              : `payment ${String(order.payment_status ?? 'PENDING').toLowerCase()}`}
            {order.invoice_no ? ` • invoice ${order.invoice_no}` : ''}
          </div>
        </div>
        {order.estimated_delivery_minutes && (
          <p className="text-xs text-muted mt-2">⏱ Estimated delivery: ~{order.estimated_delivery_minutes} min</p>
        )}
      </div>

      {/* After-delivery actions */}
      {delivered && (
        <div className="mt-4 space-y-4">
          {/* Quick actions */}
          <div className="glass border border-border p-4 flex flex-wrap gap-2">
            <button onClick={reorder} disabled={reorderBusy}
              className="flex items-center gap-1.5 text-xs font-semibold text-primary border border-primary/50 px-3 py-2 rounded-full hover:bg-brand-50 transition-colors disabled:opacity-50">
              {reorderBusy ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
              Reorder
            </button>
            <button onClick={downloadInvoice}
              className="flex items-center gap-1.5 text-xs font-semibold text-body border border-border px-3 py-2 rounded-full hover:bg-bg-secondary/50 transition-colors">
              <Download size={13} /> Download invoice
            </button>
          </div>

          {/* Rate restaurant, rider, write a food review, upload photos */}
          <div className="glass border border-border p-5">
            <h3 className="font-semibold text-heading mb-3">Rate your experience</h3>
            {order.rating ? (
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <Star size={16} style={{ color:'var(--ink)', fill:'var(--ink)' }} />
                  <span className="text-sm font-semibold text-heading">
                    Restaurant {order.rating.restaurant_rating}/5
                    {order.rating.rider_rating ? ` • Rider ${order.rating.rider_rating}/5` : ''}
                  </span>
                </div>
                {order.rating.review_text && (
                  <p className="text-sm text-body bg-bg-secondary rounded-xl p-3 mb-2">“{order.rating.review_text}”</p>
                )}
                {order.rating.photos?.length ? (
                  <div className="flex gap-2 mb-2">
                    {order.rating.photos.map((p, i) => (
                      <img key={i} src={p} alt="Your food photo"
                        className="w-16 h-16 object-cover rounded-lg border border-border" />
                    ))}
                  </div>
                ) : null}
                <p className="text-[11px] text-muted mb-3">You can update your rating and review below.</p>
              </div>
            ) : (
              <p className="text-xs text-muted mb-3">
                Rate the restaurant and your delivery rider, write a food review and add photos of your meal.
              </p>
            )}
            <div className="space-y-2 mb-3">
              <StarPicker label="Restaurant" value={restaurantStars} onChange={setRestaurantStars} />
              <StarPicker label="Delivery rider" value={riderStars} onChange={setRiderStars} />
            </div>
            <textarea
              value={review}
              onChange={e => setReview(e.target.value.slice(0, 2000))}
              rows={3}
              placeholder="How was the food? Tell other customers…"
              className="w-full px-3 py-2 rounded-xl border border-border text-sm text-body bg-input focus:outline-none focus:ring-2 focus:ring-brand-300 mb-2"
            />
            <label className="flex items-center gap-2 text-xs font-semibold text-primary cursor-pointer">
              <Camera size={14} /> Add food photos (up to 3)
              <input type="file" accept="image/*" multiple className="hidden"
                onChange={e => pickPhotos(e.target.files)} />
            </label>
            {photos.length > 0 && (
              <div className="flex gap-2 mt-2">
                {photos.map((p, i) => (
                  <div key={i} className="relative">
                    <img src={p} alt="Food photo" className="w-16 h-16 object-cover rounded-lg border border-border" />
                    <button onClick={() => setPhotos(photos.filter((_, j) => j !== i))}
                      className="absolute -top-1.5 -right-1.5 bg-surface border border-border rounded-full text-[10px] px-1.5 font-bold text-body">
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            )}
            <button onClick={submitRating} disabled={ratingBusy}
              className="w-full mt-3 py-2.5 rounded-xl text-sm font-bold text-white bg-primary/85 hover:bg-primary/90 transition-colors disabled:opacity-60">
              {ratingBusy ? 'Saving…' : 'Submit rating & review'}
            </button>
          </div>

          {/* Report missing / incorrect items */}
          <div className="glass border border-border p-5">
            <h3 className="font-semibold text-heading mb-1 flex items-center gap-1.5">
              <LifeBuoy size={15} className="text-primary" /> Something wrong with the order?
            </h3>
            <p className="text-xs text-muted mb-3">Report missing or incorrect items — our support team follows up.</p>
            <div className="flex flex-wrap gap-2 mb-2">
              {ISSUE_TYPES.map(t => (
                <button key={t.id} onClick={() => setIssueType(t.id)}
                  className={`text-[11px] font-semibold px-3 py-1.5 rounded-full border transition-colors ${
                    issueType === t.id ? 'border-primary bg-brand-50 text-primary' : 'border-border text-body'
                  }`}>
                  {t.label}
                </button>
              ))}
            </div>
            <textarea
              value={issueMsg}
              onChange={e => setIssueMsg(e.target.value)}
              rows={2}
              placeholder="Tell us what was missing or incorrect…"
              className="w-full px-3 py-2 rounded-xl border border-border text-sm text-body bg-input focus:outline-none focus:ring-2 focus:ring-brand-300"
            />
            <button onClick={reportIssue} disabled={issueBusy}
              className="w-full mt-2 py-2.5 rounded-xl text-sm font-bold text-body border border-border hover:bg-bg-secondary/50 transition-colors disabled:opacity-60">
              {issueBusy ? 'Reporting…' : 'Report issue'}
            </button>
            {order.tickets?.length ? (
              <div className="mt-3 space-y-1">
                {order.tickets.map(t => (
                  <p key={t.id} className="text-[11px] text-muted">
                    🎫 {t.subject} — {String(t.status).toLowerCase()}
                  </p>
                ))}
              </div>
            ) : null}
          </div>

          {/* Request a refund where eligible */}
          <div className="glass border border-border p-5">
            <h3 className="font-semibold text-heading mb-1 flex items-center gap-1.5">
              <BadgeIndianRupee size={15} className="text-primary" /> Request a refund
            </h3>
            <p className="text-xs text-muted mb-3">
              Prepaid orders can be refunded within 48 hours of delivery. Cash-on-delivery orders are not refundable.
            </p>
            <input
              value={refundReason}
              onChange={e => setRefundReason(e.target.value)}
              placeholder="Reason (required)"
              className="w-full px-3 py-2 rounded-xl border border-border text-sm text-body bg-input focus:outline-none focus:ring-2 focus:ring-brand-300 mb-2"
            />
            <input
              value={refundDetail}
              onChange={e => setRefundDetail(e.target.value)}
              placeholder="Extra detail (optional)"
              className="w-full px-3 py-2 rounded-xl border border-border text-sm text-body bg-input focus:outline-none focus:ring-2 focus:ring-brand-300"
            />
            <button onClick={requestRefund} disabled={refundBusy}
              className="w-full mt-2 py-2.5 rounded-xl text-sm font-bold text-body border border-border hover:bg-bg-secondary/50 transition-colors disabled:opacity-60">
              {refundBusy ? 'Submitting…' : 'Request refund'}
            </button>
            {order.refunds?.length ? (
              <div className="mt-3 space-y-1">
                {order.refunds.map(r => (
                  <p key={r.id} className="text-[11px] text-muted">
                    💸 ₹{r.refund_amount} — {String(r.status).toLowerCase()} ({new Date(r.created_at).toLocaleDateString()})
                  </p>
                ))}
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
