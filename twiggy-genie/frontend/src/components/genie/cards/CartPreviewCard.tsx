'use client';
import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ShoppingCart, ArrowRight, AlertTriangle } from 'lucide-react';
import { getDishImage, getDishEmoji } from '../../../lib/images';

function CartItemRow({ item }: { item: any }) {
  const [err, setErr] = useState(false);
  return (
    <div className="flex items-center gap-2.5">
      <div className="relative w-9 h-9 rounded-lg overflow-hidden flex-shrink-0 bg-brand-50">
        {!err ? (
          <Image src={getDishImage(item.name, 72, 72)} alt={item.name}
            fill sizes="36px" className="object-cover"
            onError={() => setErr(true)} />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-base">
            {getDishEmoji(item.name)}
          </div>
        )}
      </div>
      <span className="flex-1 text-xs text-body truncate">{item.name}</span>
      <span className="text-xs text-muted">× {item.quantity}</span>
      <span className="text-xs font-semibold text-heading">₹{Number(item.line_total ?? item.unit_price * item.quantity)}</span>
    </div>
  );
}

interface CartPreviewCardProps {
  data: any;
  onConfirm?: () => void;
  onCancel?: () => void;
}

export default function CartPreviewCard({ data, onConfirm, onCancel }: CartPreviewCardProps) {
  const isViewOnly = data?.is_view_only;
  const items: any[] = Array.isArray(data?.items) ? data.items : [];
  const subtotal = Number(data?.subtotal ?? 0);
  const deliveryFee = Number(data?.delivery_fee ?? 30);
  const total = Number(data?.total ?? subtotal + deliveryFee);
  const eta = data?.eta_minutes;
  const needsConfirm = data?.needs_extra_confirm;
  const confirmId = data?.confirmation_id;

  return (
    <div className="bg-surface rounded-2xl border border-border overflow-hidden shadow-sm w-full max-w-xs">
      <div className="bg-[var(--bg-subtle)] px-4 py-2.5 border-b border-border flex items-center gap-2">
        <ShoppingCart size={15} style={{ color:'var(--ink)' }} />
        <p className="font-semibold text-sm text-heading">
          {isViewOnly ? 'Your Cart' : 'Order Preview'}
        </p>
        {eta && <span className="ml-auto text-xs text-muted">⏱ ~{eta} min</span>}
      </div>

      <div className="p-3 space-y-2 max-h-48 overflow-y-auto">
        {items.length === 0 ? (
          <p className="text-sm text-muted text-center py-2">Cart is empty</p>
        ) : (
          items.map((it: any, i: number) => <CartItemRow key={i} item={it} />)
        )}

        {items.length > 0 && (
          <div className="border-t border-border pt-2 space-y-1 text-xs text-body">
            <div className="flex justify-between"><span>Subtotal</span><span>₹{subtotal}</span></div>
            <div className="flex justify-between"><span>Delivery</span><span>₹{deliveryFee}</span></div>
            <div className="flex justify-between font-bold text-sm pt-1 border-t border-border">
              <span>Total</span><span style={{ color:'var(--ink)' }}>₹{total}</span>
            </div>
          </div>
        )}

        {needsConfirm && (
          <div className="flex items-center gap-2 rounded-xl p-2.5 text-xs"
            style={{ background:'var(--bg-subtle)', border:'1px solid var(--border-medium)', color:'var(--ink)' }}>
            <AlertTriangle size={14} /> Order above ₹2,000 — please confirm again.
          </div>
        )}
      </div>

      {!isViewOnly && confirmId && onConfirm && (
        <div className="px-3 pb-3 flex gap-2">
          <button onClick={onConfirm}
            className="flex-1 text-white text-xs font-semibold py-2 rounded-xl transition-opacity hover:opacity-90 flex items-center justify-center gap-1"
            style={{ background:'var(--ink)' }}>
            Confirm Order <ArrowRight size={13} />
          </button>
          {onCancel && (
            <button onClick={onCancel} className="px-4 text-xs text-muted hover:text-body">Cancel</button>
          )}
        </div>
      )}

      {isViewOnly && (
        <div className="px-3 pb-3">
          <Link href="/cart"
            className="block text-center w-full text-white text-xs font-semibold py-2 rounded-xl transition-opacity hover:opacity-90"
            style={{ background:'var(--ink)' }}>
            View Full Cart →
          </Link>
        </div>
      )}
    </div>
  );
}

