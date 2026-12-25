import { Response, NextFunction } from 'express';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { query, queryOne } from '../config/database';
import { AuthRequest } from '../middleware/auth';
import { computeEtaMinutes } from '../utils/eta';
import { checkDishSafety } from '../utils/guards';

// ── Payment method catalogue ─────────────────────────────────────────────────
export const PAYMENT_METHODS = [
  { id: 'UPI',          label: 'UPI',                kind: 'online', icon: '🇮🇳', hint: 'Any UPI app / VPA' },
  { id: 'GOOGLE_PAY',   label: 'Google Pay',         kind: 'online', icon: '🅶',  hint: 'Pay with GPay' },
  { id: 'PHONEPE',      label: 'PhonePe',            kind: 'online', icon: '📶', hint: 'Pay with PhonePe' },
  { id: 'CARD',         label: 'Credit / Debit Card',kind: 'online', icon: '💳', hint: 'Visa, Mastercard, RuPay' },
  { id: 'NET_BANKING',  label: 'Net Banking',        kind: 'online', icon: '🏦', hint: 'All major banks' },
  { id: 'COD',          label: 'Cash on Delivery',   kind: 'cod',    icon: '💵', hint: 'Pay the rider in cash' },
];
const METHOD_IDS = PAYMENT_METHODS.map(m => m.id);
const ONLINE_IDS = new Set(PAYMENT_METHODS.filter(m => m.kind === 'online').map(m => m.id));

export function normalizePaymentMethod(raw: any): string | null {
  const key = String(raw ?? '').trim().toUpperCase().replace(/[\s-]+/g, '_');
  if (!key) return null;
  const alias: Record<string, string> = { GPAY: 'GOOGLE_PAY', GOOGLEPAY: 'GOOGLE_PAY', CARD: 'CARD', CREDIT_CARD: 'CARD', DEBIT_CARD: 'CARD' };
  const id = alias[key] ?? key;
  return METHOD_IDS.includes(id) ? id : null;
}
export function isOnlinePaymentMethod(raw: any): boolean {
  const id = normalizePaymentMethod(raw);
  return !!id && ONLINE_IDS.has(id);
}

/** GET /payments/methods — the selectable checkout payment options */
export async function listPaymentMethods(_req: AuthRequest, res: Response, next: NextFunction) {
  try { res.json({ methods: PAYMENT_METHODS }); } catch (err) { next(err); }
}

/** GET /orders/promos — active offers available at checkout */
export async function listPromos(_req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const rows = await query(
      `SELECT code, label, discount_percent, flat_amount, max_discount, min_order
       FROM promo_codes WHERE active = true ORDER BY min_order ASC`
    );
    res.json({ promos: rows });
  } catch (err) { next(err); }
}

/** Validate a promo code against a subtotal → discount (0 when not applicable). */
export async function resolvePromo(code: any, subtotal: number) {
  const raw = typeof code === 'string' ? code.trim() : '';
  if (!raw) return { discount: 0, promo: null as any, error: null };
  const promo = await queryOne<any>(
    `SELECT code, label, discount_percent, flat_amount, max_discount, min_order
     FROM promo_codes WHERE UPPER(code) = UPPER($1) AND active = true`, [raw]
  );
  if (!promo) return { discount: 0, promo: null, error: `Promo code "${raw}" is not valid` };
  const minOrder = Number(promo.min_order ?? 0);
  if (subtotal < minOrder) {
    return { discount: 0, promo: null, error: `${promo.label} needs a minimum subtotal of ₹${minOrder}` };
  }
  let discount = (Number(promo.discount_percent ?? 0) / 100) * subtotal + Number(promo.flat_amount ?? 0);
  discount = Math.min(discount, Number(promo.max_discount ?? 500), subtotal);
  discount = Math.max(0, Math.round(discount * 100) / 100);
  return { discount, promo, error: null };
}

/** Cart + totals + promo math shared by preview, payment initiation and placement. */
export async function computeCartTotals(userId: string, promoCode?: any) {
  const cart = await queryOne<{ id: string; restaurant_id: string }>(
    'SELECT id, restaurant_id FROM carts WHERE user_id=$1', [userId]
  );
  if (!cart) return { error: 'Cart is empty' as string | null, cart: null, items: [], restaurant: null,
    subtotal: 0, delivery_fee: 30, discount: 0, promo: null, promoError: null, total: 30, eta_minutes: 15 };

  const items = await query<any>(
    `SELECT ci.dish_id, d.name, ci.quantity, ci.unit_price,
            (ci.quantity * ci.unit_price) AS line_total, d.prep_minutes,
            d.veg_type, d.jain_friendly, d.allergens
     FROM cart_items ci JOIN dishes d ON d.id = ci.dish_id
     WHERE ci.cart_id = $1`, [cart.id]
  );
  if (!items.length) return { error: 'Cart is empty', cart, items: [], restaurant: null,
    subtotal: 0, delivery_fee: 30, discount: 0, promo: null, promoError: null, total: 30, eta_minutes: 15 };

  const restaurant = await queryOne<any>('SELECT * FROM restaurants WHERE id=$1', [cart.restaurant_id]);
  if (!restaurant) return { error: 'Restaurant not found', cart, items, restaurant: null,
    subtotal: 0, delivery_fee: 30, discount: 0, promo: null, promoError: null, total: 30, eta_minutes: 15 };
  if (!restaurant.is_open) return { error: 'Restaurant is currently closed', cart, items, restaurant,
    subtotal: 0, delivery_fee: 30, discount: 0, promo: null, promoError: null, total: 30, eta_minutes: 15 };

  const user = await queryOne<any>('SELECT * FROM users WHERE id=$1', [userId]);

  // Defense-in-depth: re-check every cart line against the CURRENT user profile
  // (diet/allergens may have changed after items were added, and this is the
  // single choke point behind preview_order, payment initiation and placement).
  for (const it of items) {
    const unsafe = checkDishSafety(
      { veg_type: it.veg_type, jain_friendly: it.jain_friendly, allergens: it.allergens ?? [] },
      user?.diet ?? 'nonveg', user?.allergens ?? []
    );
    if (unsafe) {
      return { error: `Remove "${it.name}" from the cart first — ${unsafe}`, cart, items, restaurant,
        subtotal: 0, delivery_fee: 30, discount: 0, promo: null, promoError: null, total: 30, eta_minutes: 15 };
    }
  }

  const subtotal = items.reduce((s: number, i: any) => s + Number(i.line_total), 0);
  const delivery_fee = 30;
  const { discount, promo, error: promoError } = await resolvePromo(promoCode, subtotal);
  const total = Math.max(0, Math.round((subtotal + delivery_fee - discount) * 100) / 100);
  const eta_minutes = computeEtaMinutes(items, user, restaurant);

  return { error: null, cart, items, restaurant, subtotal, delivery_fee, discount, promo, promoError, total, eta_minutes };
}

/** HMAC receipt binding one verified payment to its owner + exact amount. */
export function paymentReceipt(paymentId: string, userId: string, amount: number): string {
  return crypto.createHmac('sha256', process.env.JWT_SECRET!)
    .update(`${paymentId}|${userId}|${Number(amount).toFixed(2)}`)
    .digest('hex');
}

/** POST /payments/initiate — body { confirmation_id, method, promo_code } */
export async function initiatePayment(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const { confirmation_id, method, promo_code } = req.body ?? {};
    const payMethod = normalizePaymentMethod(method);
    if (!payMethod) return res.status(400).json({ error: `payment method must be one of: ${METHOD_IDS.join(', ')}` });
    if (!isOnlinePaymentMethod(payMethod)) {
      return res.status(400).json({ error: 'Cash on Delivery does not need payment verification' });
    }
    if (!confirmation_id) return res.status(400).json({ error: 'confirmation_id is required (run preview first)' });

    const conf = await queryOne<any>(
      `SELECT id, user_id, used, expires_at FROM order_confirmations
       WHERE id=$1 AND user_id=$2`, [confirmation_id, req.userId]
    );
    if (!conf) return res.status(404).json({ error: 'Confirmation not found' });
    if (conf.used) return res.status(400).json({ error: 'This confirmation was already used' });
    if (new Date(conf.expires_at) <= new Date()) {
      return res.status(400).json({ error: 'Confirmation expired — preview the order again' });
    }

    const totals = await computeCartTotals(req.userId!, promo_code);
    if (totals.error) return res.status(400).json({ error: totals.error });

    // One live payment attempt per confirmation — expire any stale ones first
    await query(
      `UPDATE payments SET status='EXPIRED'
       WHERE confirmation_id=$1 AND user_id=$2 AND status='INITIATED'`, [confirmation_id, req.userId]
    );
    const otp = String(Math.floor(100000 + Math.random() * 900000));
    const rows = await query<{ id: string }>(
      `INSERT INTO payments (user_id, confirmation_id, method, amount, otp_hash, expires_at)
       VALUES ($1,$2,$3,$4,$5, NOW() + INTERVAL '10 minutes') RETURNING id`,
      [req.userId, confirmation_id, payMethod, totals.total, await bcrypt.hash(otp, 10)]
    );
    res.status(201).json({
      payment_id: rows[0].id,
      method: payMethod,
      amount: totals.total,
      verification: 'OTP',
      expires_in_seconds: 600,
      // Demo gateway: a real PSP sends the OTP out-of-band. The UI asks the
      // customer to enter exactly this code, and the server verifies the hash.
      demo_otp: otp,
      message: `Complete the ${PAYMENT_METHODS.find(m => m.id === payMethod)?.label} verification to place your order`,
    });
  } catch (err) { next(err); }
}

/** POST /payments/verify — body { payment_id, otp } */
export async function verifyPayment(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const { payment_id, otp } = req.body ?? {};
    if (!payment_id || !otp) return res.status(400).json({ error: 'payment_id and otp are required' });
    const pay = await queryOne<any>(
      'SELECT * FROM payments WHERE id=$1 AND user_id=$2', [payment_id, req.userId]
    );
    if (!pay) return res.status(404).json({ error: 'Payment not found' });
    if (pay.status === 'VERIFIED') {
      return res.json({ payment_id: pay.id, receipt: paymentReceipt(pay.id, req.userId!, Number(pay.amount)), method: pay.method, amount: Number(pay.amount) });
    }
    if (pay.status !== 'INITIATED') return res.status(400).json({ error: `Payment is ${pay.status}` });
    if (new Date(pay.expires_at) <= new Date()) {
      await query(`UPDATE payments SET status='EXPIRED' WHERE id=$1`, [pay.id]);
      return res.status(400).json({ error: 'Payment attempt expired — start the payment again' });
    }
    const ok = await bcrypt.compare(String(otp), pay.otp_hash);
    if (!ok) {
      const attempts = Number(pay.attempts ?? 0) + 1;
      await query(`UPDATE payments SET attempts=$1 WHERE id=$2`, [attempts, pay.id]);
      if (attempts >= 5) {
        await query(`UPDATE payments SET status='FAILED' WHERE id=$1`, [pay.id]);
        return res.status(400).json({ error: 'Too many wrong codes — payment failed, start again' });
      }
      return res.status(400).json({ error: `Incorrect verification code — ${5 - attempts} attempt(s) left` });
    }
    await query(`UPDATE payments SET status='VERIFIED', verified_at=NOW() WHERE id=$1`, [pay.id]);
    res.json({
      payment_id: pay.id,
      receipt: paymentReceipt(pay.id, req.userId!, Number(pay.amount)),
      method: pay.method,
      amount: Number(pay.amount),
      message: 'Payment verified successfully',
    });
  } catch (err) { next(err); }
}

/** Validates a payment receipt supplied to placeOrder. Returns an error string or null. */
export async function validatePaymentReceipt(
  userId: string, confirmationId: string, total: number, payment: any
): Promise<{ error: string | null; paymentId?: string }> {
  if (!payment || !payment.payment_id || !payment.receipt) {
    return { error: 'Verify the payment before placing this order' };
  }
  const pay = await queryOne<any>(
    'SELECT * FROM payments WHERE id=$1 AND user_id=$2', [payment.payment_id, userId]
  );
  if (!pay) return { error: 'Payment not found' };
  if (pay.status !== 'VERIFIED') return { error: 'Payment is not verified yet' };
  if (pay.confirmation_id !== confirmationId) return { error: 'Payment does not belong to this order confirmation' };
  if (pay.order_id) return { error: 'Payment was already used for another order' };
  if (Math.abs(Number(pay.amount) - Number(total)) > 0.01) {
    return { error: 'Payment amount does not match the order total — the cart may have changed' };
  }
  const expected = paymentReceipt(pay.id, userId, Number(pay.amount));
  const a = Buffer.from(String(payment.receipt));
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return { error: 'Invalid payment receipt' };
  return { error: null, paymentId: pay.id };
}
