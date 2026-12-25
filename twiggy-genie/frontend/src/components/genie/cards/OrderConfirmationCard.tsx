'use client';
import Link from 'next/link';
import { CheckCircle } from 'lucide-react';

const PAY_LABEL: Record<string, string> = {
  UPI: 'UPI', GOOGLE_PAY: 'Google Pay', PHONEPE: 'PhonePe',
  CARD: 'Card', NET_BANKING: 'Net Banking', COD: 'Cash on Delivery',
};

export default function OrderConfirmationCard({ data }: { data: any }) {
  const orderId: string = data?.order_id ?? '';
  const total = data?.total;
  const eta = data?.eta_minutes;
  const discount = Number(data?.discount_amount ?? 0);
  const promo = data?.promo?.code;
  const payMethod = data?.payment_method ? PAY_LABEL[data.payment_method] ?? data.payment_method : null;
  const payStatus = data?.payment_status ? String(data.payment_status).toLowerCase() : null;
  const msg = data?.message ?? 'Your order has been placed successfully!';

  return (
    <div className="bg-surface rounded-2xl border border-border p-4 w-full max-w-xs">
      <div className="flex items-center gap-2 mb-2">
        <CheckCircle size={18} style={{ color:'var(--brand-green)' }} />
        <p className="font-bold text-sm text-heading">Order Placed 🎉</p>
      </div>
      <p className="text-xs text-body mb-2">{msg}</p>
      {orderId && (
        <p className="text-[11px] text-muted font-mono mb-2">Order ID: {orderId.slice(0, 8)}…</p>
      )}
      {total != null && <p className="text-xs text-body">Total: <span className="font-bold text-heading">₹{total}</span></p>}
      {discount > 0 && (
        <p className="text-xs text-body">Offer{promo ? ` (${promo})` : ''}: −₹{discount}</p>
      )}
      {payMethod && (
        <p className="text-xs text-muted mt-0.5">
          💳 {payMethod}{payStatus ? ` • ${payStatus === 'paid' ? 'paid' : 'pay on delivery'}` : ''}
        </p>
      )}
      {eta && <p className="text-xs text-muted mt-0.5">⏱ Estimated delivery: ~{eta} min</p>}
      {orderId && (
        <div className="mt-3 flex gap-2">
          <Link href={`/orders/${orderId}/track`}
            className="flex-1 text-center text-white text-xs font-semibold py-1.5 rounded-xl transition-opacity hover:opacity-90"
            style={{ background:'var(--ink)' }}>
            Track Live 🛵
          </Link>
          <Link href="/orders"
            className="flex-1 text-center bg-surface border border-border text-xs font-semibold py-1.5 rounded-xl hover:bg-[var(--bg-subtle)] transition-colors"
            style={{ color:'var(--ink)' }}>
            My Orders
          </Link>
        </div>
      )}
    </div>
  );
}

