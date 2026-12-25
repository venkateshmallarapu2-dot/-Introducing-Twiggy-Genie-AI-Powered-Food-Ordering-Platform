'use client';
import { useEffect, useState } from 'react';
import Image from 'next/image';
import { useCartStore } from '../../store/cartStore';
import { useAuthStore } from '../../store/authStore';
import { orderApi, paymentApi } from '../../lib/api';
import { OrderPreview, PaymentMethodOption, PaymentMethodId, PromoOffer } from '../../types';
import { Minus, Plus, Trash2, ShoppingCart, ArrowRight, AlertTriangle, MapPin, Phone,
         Tag, MessageSquareText, ShieldCheck, Loader2, X } from 'lucide-react';
import toast from 'react-hot-toast';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { getDishImage, getDishEmoji } from '../../lib/images';
import AddressPicker, { DeliveryAddress } from '../order/AddressPicker';

const FALLBACK_METHODS: PaymentMethodOption[] = [
  { id: 'UPI',         label: 'UPI',                 kind: 'online', icon: '🇮🇳', hint: 'Any UPI app / VPA' },
  { id: 'GOOGLE_PAY',  label: 'Google Pay',          kind: 'online', icon: '🅶',  hint: 'Pay with GPay' },
  { id: 'PHONEPE',     label: 'PhonePe',             kind: 'online', icon: '📶', hint: 'Pay with PhonePe' },
  { id: 'CARD',        label: 'Credit / Debit Card',kind: 'online', icon: '💳', hint: 'Visa, Mastercard, RuPay' },
  { id: 'NET_BANKING', label: 'Net Banking',         kind: 'online', icon: '🏦', hint: 'All major banks' },
  { id: 'COD',         label: 'Cash on Delivery',    kind: 'cod',    icon: '💵', hint: 'Pay the rider in cash' },
];

const PAY_LABEL: Record<string, string> = {
  UPI: 'UPI', GOOGLE_PAY: 'Google Pay', PHONEPE: 'PhonePe',
  CARD: 'Card', NET_BANKING: 'Net Banking', COD: 'Cash on Delivery',
};

function CartItemImage({ name }: { name: string }) {
  const [err, setErr] = useState(false);
  const url = getDishImage(name, 112, 112);
  if (err) {
    return (
      <div className="w-14 h-14 rounded-xl bg-[var(--bg-subtle)] flex items-center justify-center text-2xl flex-shrink-0">
        {getDishEmoji(name)}
      </div>
    );
  }
  return (
    <div className="relative w-14 h-14 rounded-xl overflow-hidden flex-shrink-0 shadow-sm">
      <Image src={url} alt={name} fill sizes="56px" className="object-cover" onError={() => setErr(true)} />
    </div>
  );
}

interface PayModalState {
  payment_id: string;
  method: PaymentMethodId;
  amount: number;
  demo_otp: string;
  otp: string;
}

export default function CartClient() {
  const { cart, fetchCart, updateItem, clearCart } = useCartStore();
  const { token, user } = useAuthStore();
  const [preview, setPreview] = useState<OrderPreview | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [needsDoubleConfirm, setNeedsDoubleConfirm] = useState(false);
  const [highValueAck, setHighValueAck] = useState(false);
  const [address, setAddress] = useState<DeliveryAddress | null>(null);
  const [addressOpen, setAddressOpen] = useState(false);

  // Checkout extras
  const [methods, setMethods] = useState<PaymentMethodOption[]>(FALLBACK_METHODS);
  const [method, setMethod] = useState<PaymentMethodId>('UPI');
  const [promos, setPromos] = useState<PromoOffer[]>([]);
  const [promoInput, setPromoInput] = useState('');
  const [appliedPromo, setAppliedPromo] = useState<string>('');
  const [instructions, setInstructions] = useState('');
  const [payModal, setPayModal] = useState<PayModalState | null>(null);
  const [payVerifying, setPayVerifying] = useState(false);
  const router = useRouter();

  useEffect(() => { if (token) fetchCart(); }, [token]);

  useEffect(() => {
    if (!token) return;
    paymentApi.methods()
      .then((d: { methods?: PaymentMethodOption[] }) => { if (d?.methods?.length) setMethods(d.methods); })
      .catch(() => {});
    orderApi.promos()
      .then((d: { promos?: PromoOffer[] }) => setPromos(d?.promos ?? []))
      .catch(() => {});
  }, [token]);

  const runPreview = async (promoCode: string, payMethod: PaymentMethodId) => {
    setPreviewLoading(true);
    try {
      const data = await orderApi.preview({
        promo_code: promoCode || undefined,
        payment_method: payMethod,
        delivery_instructions: instructions || undefined,
      });
      setPreview(data);
      setAppliedPromo(data.promo?.code ?? promoCode);
      setNeedsDoubleConfirm(data.needs_extra_confirm);
      setHighValueAck(false);
    } catch (err: any) {
      toast.error(err?.response?.data?.error ?? 'Failed to preview order');
    }
    setPreviewLoading(false);
  };

  const handlePreview = async () => {
    // Address must be set and confirmed before an order can be prepared/placed
    if (!address) {
      setAddressOpen(true);
      toast('Set your delivery address first', { icon: '📍' });
      return;
    }
    await runPreview(appliedPromo, method);
  };

  const applyPromo = async (code: string) => {
    const c = code.trim().toUpperCase();
    if (!c) return;
    if (!address) {
      setAddressOpen(true);
      toast('Set your delivery address first', { icon: '📍' });
      return;
    }
    setAppliedPromo(c);
    setPromoInput(c);
    await runPreview(c, method);
  };

  const changeMethod = async (id: PaymentMethodId) => {
    setMethod(id);
    if (preview) await runPreview(appliedPromo, id);
  };

  const placeWithPayment = async (payment?: { payment_id: string; receipt: string }) => {
    const order = await orderApi.place(preview!.confirmation_id, {
      delivery_address: `${address!.house_number}, ${address!.street}, ${address!.area}`
        + (address!.landmark ? ` (near ${address!.landmark})` : ''),
      house_number: address!.house_number,
      street: address!.street,
      area: address!.area,
      landmark: address!.landmark || undefined,
      contact_phone: address!.contact_phone,
      dest_lat: address!.dest_lat,
      dest_lng: address!.dest_lng,
    }, {
      promo_code: appliedPromo || undefined,
      delivery_instructions: instructions || undefined,
      payment_method: method,
      payment,
      confirmed_high_value: needsDoubleConfirm ? true : undefined,
    });
    return order;
  };

  const handlePlace = async () => {
    // No confirmed address yet → walk the customer through the picker instead of a dead button
    if (!address) {
      setPreview(null);
      setAddressOpen(true);
      toast('Confirm your delivery address before placing the order', { icon: '📍' });
      return;
    }
    if (!preview) return;
    // High-value orders (>₹2,000) need an explicit second tap before any
    // placement/payment is attempted — mirrors the backend hard gate.
    if (needsDoubleConfirm && !highValueAck) {
      setHighValueAck(true);
      toast('Order above ₹2,000 — tap again to confirm and place', { icon: '⚠️' });
      return;
    }
    // Online methods need a verified payment before the order can be placed
    const chosen = methods.find(m => m.id === method);
    if (chosen?.kind === 'online') {
      setPlacing(true);
      try {
        const p = await paymentApi.initiate({
          confirmation_id: preview.confirmation_id,
          method,
          promo_code: appliedPromo || undefined,
        });
        setPayModal({
          payment_id: p.payment_id,
          method,
          amount: p.amount,
          demo_otp: p.demo_otp,
          otp: '',
        });
      } catch (err: any) {
        toast.error(err?.response?.data?.error ?? 'Could not start the payment');
      }
      setPlacing(false);
      return;
    }
    setPlacing(true);
    try {
      const order = await placeWithPayment();
      toast.success(`Order placed! 🎉 Pay ₹${order.total} in cash on delivery`);
      router.push(`/orders/${order.order_id}`);
    } catch (err: any) {
      toast.error(err?.response?.data?.error ?? 'Failed to place order');
      setPreview(null);
      setHighValueAck(false);
    }
    setPlacing(false);
  };

  const confirmPayment = async () => {
    if (!payModal) return;
    if (payModal.otp.trim().length !== 6) {
      toast('Enter the 6-digit verification code', { icon: '🔢' });
      return;
    }
    setPayVerifying(true);
    try {
      const v = await paymentApi.verify({ payment_id: payModal.payment_id, otp: payModal.otp.trim() });
      const order = await placeWithPayment({ payment_id: v.payment_id, receipt: v.receipt });
      setPayModal(null);
      toast.success('Payment verified — order placed! 🎉');
      router.push(`/orders/${order.order_id}`);
    } catch (err: any) {
      toast.error(err?.response?.data?.error ?? 'Payment verification failed');
      setHighValueAck(false);
    }
    setPayVerifying(false);
  };

  if (!token) return (
    <div className="max-w-lg mx-auto text-center py-24 px-4">
      <ShoppingCart size={48} className="mx-auto text-muted mb-4" />
      <h2 className="text-xl font-semibold text-body mb-2">Login to view your cart</h2>
      <Link href="/login" className="text-primary font-medium hover:underline">Login now →</Link>
    </div>
  );

  if (cart.items.length === 0) return (
    <div className="max-w-lg mx-auto text-center py-24 px-4">
      <ShoppingCart size={48} className="mx-auto text-muted mb-4" />
      <h2 className="text-xl font-semibold text-body mb-2">Your cart is empty</h2>
      <Link href="/" className="text-primary font-medium hover:underline">Browse restaurants →</Link>
    </div>
  );

  return (
    <div className="max-w-2xl mx-auto px-4 py-8">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-heading">Your Cart</h1>
        <button
          onClick={() => clearCart()}
          className="text-sm text-red-500 hover:text-red-600 flex items-center gap-1"
        >
          <Trash2 size={14} /> Clear all
        </button>
      </div>

      {/* Cart items */}
      <div className="glass shadow-sm border border-border overflow-hidden mb-6">
        {cart.items.map(item => (
          <div key={item.dish_id} className="flex items-center gap-4 p-4 border-b last:border-0">
            <CartItemImage name={item.name} />

            <div className="flex-1 min-w-0">
              <p className="font-medium text-heading truncate">{item.name}</p>
              <p className="text-primary font-semibold text-sm">₹{item.unit_price}</p>
            </div>

            <div className="flex items-center gap-1 border-2 border-primary rounded-lg overflow-hidden">
              <button
                onClick={() => updateItem(item.dish_id, item.quantity - 1)}
                className="px-2 py-1.5 hover:bg-primary/8 text-primary"
              >
                <Minus size={13} />
              </button>
              <span className="font-bold text-primary text-sm w-5 text-center">{item.quantity}</span>
              <button
                onClick={() => updateItem(item.dish_id, item.quantity + 1)}
                className="px-2 py-1.5 hover:bg-primary/8 text-primary"
              >
                <Plus size={13} />
              </button>
            </div>

            <span className="text-sm font-semibold text-body w-16 text-right">
              ₹{item.line_total}
            </span>
          </div>
        ))}
      </div>

      {/* Delivery address (mandatory step before placing the order) */}
      <div className="mb-4">
        {address ? (
          <div className="glass border border-border p-4 flex items-start gap-3">
            <MapPin size={18} className="text-primary mt-0.5 flex-shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-heading">Delivery address</p>
              <p className="text-sm text-body mt-0.5">
                {address.house_number}, {address.street}, {address.area}
                {address.landmark ? ` (near ${address.landmark})` : ''}
              </p>
              <p className="text-xs text-muted mt-1 flex items-center gap-1">
                <Phone size={11} /> {address.contact_phone}
                <span className="ml-1 font-mono">• pin {address.dest_lat.toFixed(4)}, {address.dest_lng.toFixed(4)}</span>
              </p>
            </div>
            <button onClick={() => setAddressOpen(true)}
              className="text-xs font-semibold text-primary hover:underline flex-shrink-0">
              Change
            </button>
          </div>
        ) : (
          <div className="glass border border-dashed border-border p-4 flex items-center gap-3">
            <MapPin size={18} className="text-primary flex-shrink-0" />
            <div className="flex-1">
              <p className="text-sm font-semibold text-heading">Delivery address required</p>
              <p className="text-xs text-muted mt-0.5">Set and confirm your address (with a map pin) to place this order.</p>
            </div>
            <button onClick={() => setAddressOpen(true)}
              className="text-xs font-bold text-white bg-primary/85 px-4 py-2 rounded-xl hover:bg-primary/90 transition-colors flex-shrink-0">
              Add address
            </button>
          </div>
        )}
      </div>

      {/* Delivery instructions */}
      <div className="glass border border-border p-4 mb-4">
        <label className="flex items-center gap-1.5 text-sm font-semibold text-heading mb-2">
          <MessageSquareText size={14} className="text-primary" /> Delivery instructions (optional)
        </label>
        <textarea
          value={instructions}
          onChange={e => setInstructions(e.target.value.slice(0, 500))}
          rows={2}
          placeholder="e.g. Ring the bell twice, leave at the door, gate code 1234…"
          className="w-full px-3 py-2 rounded-xl border border-border text-sm text-body bg-input focus:outline-none focus:ring-2 focus:ring-brand-300"
        />
        <p className="text-[11px] text-muted mt-1 text-right">{instructions.length}/500</p>
      </div>

      {/* Offers & discounts */}
      <div className="glass border border-border p-4 mb-4">
        <label className="flex items-center gap-1.5 text-sm font-semibold text-heading mb-2">
          <Tag size={14} className="text-primary" /> Offers & discounts
        </label>
        <div className="flex gap-2">
          <input
            value={promoInput}
            onChange={e => setPromoInput(e.target.value.toUpperCase())}
            placeholder="Enter promo code"
            className="flex-1 px-3 py-2 rounded-xl border border-border text-sm text-body bg-input focus:outline-none focus:ring-2 focus:ring-brand-300"
          />
          <button
            onClick={() => applyPromo(promoInput)}
            disabled={previewLoading || !promoInput.trim()}
            className="px-4 py-2 rounded-xl text-sm font-bold text-white bg-primary/85 hover:bg-primary/90 transition-colors disabled:opacity-50">
            Apply
          </button>
        </div>
        {appliedPromo && preview?.promo && (
          <p className="text-xs text-body bg-[var(--bg-subtle)] border rounded-lg px-3 py-2 mt-2"
            style={{ borderColor:'var(--border-medium)' }}>
            ✅ {preview.promo.label} applied — you save ₹{preview.discount_amount}
          </p>
        )}
        {promos.length > 0 && (
          <div className="flex flex-wrap gap-2 mt-3">
            {promos.map(p => (
              <button key={p.code} onClick={() => applyPromo(p.code)}
                className="text-[11px] font-semibold text-primary border border-dashed border-primary/50 rounded-full px-2.5 py-1 hover:bg-brand-50 transition-colors">
                {p.code} · {p.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Payment method */}
      <div className="glass border border-border p-4 mb-4">
        <p className="text-sm font-semibold text-heading mb-2">Payment method</p>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {methods.map(m => (
            <button key={m.id} onClick={() => changeMethod(m.id)}
              className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border text-left transition-colors ${
                method === m.id
                  ? 'border-primary bg-brand-50 ring-2 ring-primary/20'
                  : 'border-border hover:border-primary/50'
              }`}>
              <span className="text-lg leading-none">{m.icon}</span>
              <span className="min-w-0">
                <span className="block text-xs font-bold text-heading truncate">{m.label}</span>
                <span className="block text-[10px] text-muted truncate">{m.hint}</span>
              </span>
            </button>
          ))}
        </div>
        {method !== 'COD' && (
          <p className="text-[11px] text-muted mt-2 flex items-center gap-1">
            <ShieldCheck size={12} style={{ color:'var(--brand-green)' }} />
            Secure verification (OTP) is required before the order is placed.
          </p>
        )}
      </div>

      {/* Preview / Place order */}
      {preview ? (
        <div className="bg-brand-50 border border-brand-200 rounded-2xl p-5 mb-4">
          <h3 className="font-semibold text-heading mb-3">Order Summary</h3>

          {/* Preview items with images */}
          <div className="space-y-2 mb-4">
            {preview.items.map((item: any, i: number) => (
              <div key={i} className="flex items-center gap-3">
                <div className="relative w-10 h-10 rounded-lg overflow-hidden flex-shrink-0">
                  <Image
                    src={getDishImage(item.name, 80, 80)}
                    alt={item.name}
                    fill sizes="40px"
                    className="object-cover"
                    onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                  />
                </div>
                <span className="flex-1 text-sm text-body">{item.name} × {item.quantity}</span>
                <span className="text-sm font-medium">₹{item.line_total}</span>
              </div>
            ))}
          </div>

          <div className="border-t border-brand-200 pt-3 space-y-1 text-sm text-body">
            <div className="flex justify-between"><span>Subtotal</span><span>₹{preview.subtotal}</span></div>
            <div className="flex justify-between"><span>Delivery fee</span><span>₹{preview.delivery_fee}</span></div>
            {Number(preview.discount_amount) > 0 && (
              <div className="flex justify-between font-semibold">
                <span>Offer{preview.promo ? ` (${preview.promo.code})` : ''}</span>
                <span>−₹{preview.discount_amount}</span>
              </div>
            )}
            <div className="flex justify-between font-bold text-base pt-2 border-t border-brand-200 mt-1">
              <span>Total to pay</span><span className="text-primary">₹{preview.total}</span>
            </div>
            <div className="text-xs text-muted mt-1">
              ⏱ Estimated delivery: ~{preview.eta_minutes} min • 💳 {PAY_LABEL[preview.payment_method] ?? preview.payment_method}
            </div>
          </div>

          {needsDoubleConfirm && (
            <div className="flex items-center gap-2 text-xs font-semibold rounded-lg px-3 py-2 mb-3"
                style={{ background:'var(--bg-subtle)', border:'1px solid var(--border-medium)', color:'var(--ink)' }}>
              <AlertTriangle size={16} /> Order above ₹2,000 — please confirm again.
            </div>
          )}

          {/* Confirmed delivery address right above the place-order button */}
          {address && (
            <div className="flex items-start gap-2 bg-surface border border-brand-200 rounded-xl px-3 py-2 mb-3">
              <MapPin size={14} className="text-primary mt-0.5 flex-shrink-0" />
              <p className="text-xs text-body leading-snug">
                <span className="font-semibold">Delivering to:</span>{' '}
                {address.house_number}, {address.street}, {address.area}
                {address.landmark ? ` (near ${address.landmark})` : ''}
                <span className="text-muted"> • 📞 {address.contact_phone}</span>
              </p>
            </div>
          )}
          {instructions.trim() && (
            <div className="flex items-start gap-2 bg-surface border border-brand-200 rounded-xl px-3 py-2 mb-3">
              <MessageSquareText size={14} className="text-primary mt-0.5 flex-shrink-0" />
              <p className="text-xs text-body leading-snug"><span className="font-semibold">Note for the rider:</span> {instructions}</p>
            </div>
          )}

          <button
            onClick={handlePlace}
            disabled={placing || !!payModal}
            className="w-full mt-3 flex items-center justify-center gap-2 py-3 rounded-xl text-white text-sm font-bold
                       bg-primary/85 hover:bg-primary/90 active:bg-primary transition-colors disabled:opacity-60"
          >
            {placing ? 'Starting payment…' : (
              method === 'COD'
                ? 'Place order · Pay on delivery'
                : <> Pay ₹{preview.total} with {PAY_LABEL[method] ?? method} <ArrowRight size={16} /> </>
            )}
          </button>
          <button
            onClick={() => setPreview(null)}
            className="w-full text-muted text-sm mt-2 py-1 hover:text-body"
          >
            Cancel
          </button>
        </div>
      ) : (
        <div className="glass shadow-sm border border-border p-5">
          <div className="flex justify-between text-sm text-body mb-1">
            <span>Subtotal</span>
            <span className="font-semibold text-heading">₹{cart.subtotal.toFixed(2)}</span>
          </div>
          <div className="flex justify-between text-sm text-body mb-4">
            <span>Delivery fee</span>
            <span>₹30.00</span>
          </div>
          <div className="flex justify-between font-bold text-base pb-4 border-b mb-4">
            <span>Total</span>
            <span className="text-primary">₹{(cart.subtotal + 30).toFixed(2)}</span>
          </div>
          <button
            onClick={handlePreview}
            disabled={previewLoading}
            className="w-full flex items-center justify-center gap-2 py-3 rounded-xl text-white text-sm font-bold
                       bg-primary/85 hover:bg-primary/90 active:bg-primary transition-colors disabled:opacity-60"
          >
            {previewLoading ? 'Loading...' : (
              <> Proceed to checkout <ArrowRight size={18} /> </>
            )}
          </button>
          <p className="text-[11px] text-muted text-center mt-2">
            {address
              ? 'Choose an offer, payment method and delivery instructions, then place the order.'
              : 'A confirmed delivery address is required before placing the order.'}
          </p>
        </div>
      )}

      {/* Address picker modal */}
      {addressOpen && (
        <div className="fixed inset-0 z-[70] bg-[#0A1322]/60 flex items-start justify-center overflow-y-auto p-4 py-10">
          <div className="w-full max-w-md">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-lg font-bold text-heading">Confirm delivery address</h2>
              <button onClick={() => setAddressOpen(false)} className="text-muted hover:text-body">
                <X size={18} />
              </button>
            </div>
            <AddressPicker
              initial={{
                house_number: address?.house_number,
                street: address?.street,
                area: address?.area,
                landmark: address?.landmark,
                contact_phone: address?.contact_phone ?? user?.phone ?? '',
                dest_lat: address?.dest_lat,
                dest_lng: address?.dest_lng,
              }}
              onCancel={() => setAddressOpen(false)}
              onConfirm={addr => {
                setAddress(addr);
                setAddressOpen(false);
                // Remember the contact/pin for future orders and live tracking
                try {
                  localStorage.setItem('tg_lat', String(addr.dest_lat));
                  localStorage.setItem('tg_lng', String(addr.dest_lng));
                } catch {}
                toast.success('Delivery address confirmed 📍');
                // Re-price the order against the new address
                if (preview) runPreview(appliedPromo, method);
              }}
            />
          </div>
        </div>
      )}

      {/* Secure payment verification modal */}
      {payModal && (
        <div className="fixed inset-0 z-[80] bg-[#0A1322]/70 flex items-center justify-center p-4">
          <div className="w-full max-w-sm glass border border-border rounded-2xl p-6">
            <div className="flex items-start justify-between mb-1">
              <h2 className="text-lg font-bold text-heading">
                Verify {PAY_LABEL[payModal.method] ?? payModal.method} payment
              </h2>
              <button onClick={() => { setPayModal(null); setPlacing(false); }} className="text-muted hover:text-body">
                <X size={18} />
              </button>
            </div>
            <p className="text-xs text-muted mb-4">
              Amount: <span className="font-bold text-primary">₹{payModal.amount}</span> •
              verification code sent to your payment app.
            </p>
            <input
              value={payModal.otp}
              onChange={e => setPayModal({ ...payModal, otp: e.target.value.replace(/\D/g, '').slice(0, 6) })}
              inputMode="numeric"
              placeholder="6-digit code"
              className="w-full px-3 py-3 rounded-xl border border-border text-center text-lg tracking-[0.4em] font-mono text-body bg-input focus:outline-none focus:ring-2 focus:ring-brand-300"
            />
            <p className="text-[11px] text-muted mt-2">
              Demo gateway code: <span className="font-mono font-semibold">{payModal.demo_otp}</span>
            </p>
            <button
              onClick={confirmPayment}
              disabled={payVerifying || payModal.otp.length !== 6}
              className="w-full mt-4 flex items-center justify-center gap-2 py-3 rounded-xl text-white text-sm font-bold
                         bg-primary/85 hover:bg-primary/90 transition-colors disabled:opacity-60"
            >
              {payVerifying
                ? <><Loader2 size={15} className="animate-spin" /> Verifying payment…</>
                : <><ShieldCheck size={15} /> Verify & place order</>}
            </button>
            <p className="text-[11px] text-muted text-center mt-3 flex items-center justify-center gap-1">
              <ShieldCheck size={12} style={{ color:'var(--brand-green)' }} /> Verified server-side; the order is placed only after this step.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
