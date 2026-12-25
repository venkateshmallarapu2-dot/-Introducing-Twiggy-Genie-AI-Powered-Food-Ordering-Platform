import { Response, NextFunction } from 'express';
import { query, queryOne } from '../config/database';
import { AuthRequest } from '../middleware/auth';
import { requiresExtraConfirmation } from '../utils/guards';
import { fetchRoadRoute, pointAtProgress } from '../utils/polyline';
import { emitOrder, emitRiderLocation } from '../realtime/io';
import { computeEtaMinutes } from '../utils/eta';
import {
  computeCartTotals, normalizePaymentMethod, isOnlinePaymentMethod, validatePaymentReceipt,
} from './checkoutController';

/**
 * Single source of truth for order status transitions.
 * Persists status + history row (with actor note) and fires the matching
 * notification. Used by customer placement, restaurant dashboard and rider app.
 */
export async function setOrderStatus(
  orderId: string,
  status: string,
  note: string,
  extraNotification?: string
) {
  if (status === 'DELIVERED') {
    // Close out the order on delivery: generate the invoice number and mark
    // COD payments as settled (online payments are already PAID).
    await query(
      `UPDATE orders SET status='DELIVERED', updated_at=NOW(),
              invoice_no = COALESCE(invoice_no,
                'TG-' || TO_CHAR(NOW(),'YYMM') || '-' || UPPER(SUBSTR(MD5(id::text), 1, 6))),
              payment_status = CASE
                WHEN payment_status = 'PENDING' AND payment_method = 'COD' THEN 'PAID'
                ELSE payment_status END
       WHERE id=$1`, [orderId]
    );
  } else {
    await query('UPDATE orders SET status=$1, updated_at=NOW() WHERE id=$2', [status, orderId]);
  }
  const rows = await query<{ created_at: string }>(
    'INSERT INTO order_status_history (order_id, status, note) VALUES ($1,$2,$3) RETURNING created_at',
    [orderId, status, note]
  );
  // Realtime push to every tracker watching this order
  emitOrder(orderId, 'order:status', { status, note });
  emitOrder(orderId, 'order:history', {
    entry: { status, note, created_at: rows[0]?.created_at ?? new Date().toISOString() },
  });
  const info = await queryOne<{ user_id: string }>('SELECT user_id FROM orders WHERE id=$1', [orderId]);
  if (info?.user_id) {
    const { createOrderNotification } = await import('./notificationController');
    await createOrderNotification(info.user_id, orderId, status, extraNotification).catch(() => {});
  }
}

/** Demo-only simulation switch. Set AUTO_SIMULATE=false in .env to disable. Default: ON */
const AUTO_SIMULATE = process.env.AUTO_SIMULATE !== 'false';

/** Build a preview / confirmation token without placing the order.
 *  Accepts optional promo_code, payment_method and delivery_instructions so
 *  the checkout summary reflects the offer and the chosen way to pay. */
export async function previewOrder(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const { promo_code, payment_method, delivery_instructions } = req.body ?? {};
    const totals = await computeCartTotals(req.userId!, promo_code);
    if (totals.error) return res.status(400).json({ error: totals.error });
    if (totals.promoError) return res.status(400).json({ error: totals.promoError });

    const method = payment_method ? normalizePaymentMethod(payment_method) : 'COD';
    if (payment_method && !method) {
      return res.status(400).json({
        error: 'payment_method must be one of: UPI, GOOGLE_PAY, PHONEPE, CARD, NET_BANKING, COD',
      });
    }
    if (delivery_instructions && String(delivery_instructions).length > 500) {
      return res.status(400).json({ error: 'Delivery instructions are limited to 500 characters' });
    }

    const needs_extra_confirm = requiresExtraConfirmation(totals.total);

    // Store confirmation record
    const confirmRows = await query<{ id: string }>(
      `INSERT INTO order_confirmations (user_id, cart_snapshot, total_amount)
       VALUES ($1,$2,$3) RETURNING id`,
      [req.userId, JSON.stringify(totals.items), totals.total]
    );
    const confirmation_id = confirmRows[0].id;

    res.json({
      confirmation_id,
      restaurant: { id: totals.restaurant.id, name: totals.restaurant.name },
      items: totals.items.map((i: any) => ({
        dish_id: i.dish_id, name: i.name,
        quantity: i.quantity, unit_price: Number(i.unit_price),
        line_total: Number(i.line_total),
      })),
      subtotal: totals.subtotal,
      delivery_fee: totals.delivery_fee,
      discount_amount: totals.discount,
      promo: totals.promo ? { code: totals.promo.code, label: totals.promo.label } : null,
      total: totals.total,
      eta_minutes: totals.eta_minutes,
      payment_method: method ?? 'COD',
      delivery_instructions: delivery_instructions ? String(delivery_instructions) : null,
      needs_extra_confirm,
      expires_in_seconds: 600,
    });
  } catch (err) { next(err); }
}

/** Place order using a valid confirmation_id.
 *  Supports: chosen payment method (UPI / GPay / PhonePe / Card / Net Banking / COD),
 *  an applied promo code, delivery instructions and — for online payments — a
 *  server-verified payment receipt (order is stored as PAID only after that). */
export async function placeOrder(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const { confirmation_id, delivery_address,
            house_number, street, area, landmark, contact_phone,
            dest_lat, dest_lng,
            promo_code, delivery_instructions, payment_method, payment } = req.body ?? {};
    if (!confirmation_id) return res.status(400).json({ error: 'confirmation_id is required' });

    // Validate confirmation
    const conf = await queryOne<any>(
      `SELECT * FROM order_confirmations
       WHERE id=$1 AND user_id=$2 AND used=false AND expires_at > NOW()`,
      [confirmation_id, req.userId]
    );
    if (!conf) {
      return res.status(400).json({ error: 'Invalid or expired confirmation ID. Run preview_order again.' });
    }

    const totals = await computeCartTotals(req.userId!, promo_code);
    if (totals.error) return res.status(400).json({ error: totals.error });
    if (totals.promoError) return res.status(400).json({ error: totals.promoError });
    const { items, subtotal, delivery_fee, discount, promo, total, restaurant } = totals;
    if (!restaurant) return res.status(400).json({ error: 'Restaurant not found' });

    // ── High-value order hard gate ────────────────────────────────────────────
    // Orders above ₹2,000 require an explicit second acknowledgement.
    // The agent (or UI) must pass confirmed_high_value: true after showing the
    // user the amount. This prevents any path — prompt-based or direct API —
    // from skipping the confirmation step.
    if (requiresExtraConfirmation(total)) {
      const { confirmed_high_value } = req.body ?? {};
      if (confirmed_high_value !== true) {
        return res.status(400).json({
          error: `This order total is ₹${total}, which exceeds ₹2,000. Please confirm you want to place this high-value order.`,
          needs_extra_confirm: true,
          total,
          hint: 'Re-submit with confirmed_high_value: true to place the order.',
        });
      }
    }

    // ── Payment method + verification ────────────────────────────────────────
    const method = normalizePaymentMethod(payment_method) ?? 'COD';
    if (payment_method && normalizePaymentMethod(payment_method) === null) {
      return res.status(400).json({
        error: 'payment_method must be one of: UPI, GOOGLE_PAY, PHONEPE, CARD, NET_BANKING, COD',
      });
    }
    let paymentStatus = 'PENDING';
    let verifiedPaymentId: string | undefined;
    if (isOnlinePaymentMethod(method)) {
      const check = await validatePaymentReceipt(req.userId!, confirmation_id, total, payment);
      if (check.error) {
        return res.status(400).json({
          error: `Payment verification failed: ${check.error}`,
          hint: 'Initiate the payment, verify the OTP, then place the order with the returned receipt',
        });
      }
      paymentStatus = 'PAID';
      verifiedPaymentId = check.paymentId;
    }
    if (delivery_instructions && String(delivery_instructions).length > 500) {
      return res.status(400).json({ error: 'Delivery instructions are limited to 500 characters' });
    }

    // ── Delivery address (mandatory) ────────────────────────────────────────
    // Preferred: fully structured address chosen/confirmed on the map
    // (house number, street, area, landmark, contact phone, coordinates).
    // Accepted fallback: a plain address string (AI-chat ordering path).
    const user = await queryOne<any>('SELECT address, phone, lat, lng FROM users WHERE id=$1', [req.userId]);

    const hasField = (v: any) => typeof v === 'string' && v.trim().length > 0;
    // For the AI-chat path, accept a contact number even without strict Indian format
    // (the user may type the number naturally in various formats).
    const cleanPhone = (v: any) =>
      typeof v === 'string' ? v.replace(/[\s\-().+]/g, '').replace(/^91/, '') : '';
    const validPhone = (v: any) => {
      const c = cleanPhone(v);
      return /^[6-9]\d{9}$/.test(c) || /^\d{10}$/.test(c);
    };
    const structured = hasField(house_number) && hasField(street) && hasField(area);
    // Combined address string — built from individual parts if not supplied explicitly
    const builtAddr = structured
      ? `${String(house_number).trim()}, ${String(street).trim()}, ${String(area).trim()}`
        + (hasField(landmark) ? ` (near ${String(landmark).trim()})` : '')
      : null;
    const addrString = hasField(delivery_address) ? String(delivery_address).trim()
      : builtAddr;

    if (!structured && !addrString) {
      return res.status(400).json({
        error: 'Delivery address is required before placing an order',
        fields: ['house_number', 'street', 'area', 'contact_phone', 'dest_lat', 'dest_lng'],
        hint: 'Pick or confirm your delivery address (with map pin) before placing the order',
      });
    }

    const coordOk = (v: any) => Number.isFinite(Number(v)) &&
      Number(v) !== 0 &&
      Math.abs(Number(v)) <= 180;
    const resolvedDestLat = coordOk(dest_lat) ? Number(dest_lat)
      : coordOk(user?.lat) ? Number(user.lat) : null;
    const resolvedDestLng = coordOk(dest_lng) ? Number(dest_lng)
      : coordOk(user?.lng) ? Number(user.lng) : null;

    const addr = addrString ?? user?.address ?? 'No address provided';
    const phone = hasField(contact_phone) && validPhone(contact_phone)
      ? cleanPhone(contact_phone)
      : (validPhone(user?.phone) ? cleanPhone(user.phone) : null);

    // Delivery ETA from the shared cart-total computation (always finite)
    const eta_minutes = totals.eta_minutes;

    // Mark confirmation used
    await query('UPDATE order_confirmations SET used=true WHERE id=$1', [confirmation_id]);

    // Create order
    const orderRows = await query<{ id: string }>(
      `INSERT INTO orders (user_id, restaurant_id, confirmation_id, items, subtotal, delivery_fee, discount_amount,
                            promo_code, total, payment_method, payment_status, delivery_instructions,
                            delivery_address, house_number, street, area, landmark, contact_phone,
                            dest_lat, dest_lng, estimated_delivery_minutes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21) RETURNING id`,
      [req.userId, restaurant.id, confirmation_id, JSON.stringify(items),
       subtotal, delivery_fee, discount,
       promo?.code ?? null, total, method, paymentStatus,
       delivery_instructions ? String(delivery_instructions).trim() : null,
       addr,
       structured ? String(house_number).trim() : null,
       structured ? String(street).trim() : null,
       structured ? String(area).trim() : null,
       hasField(landmark) ? String(landmark).trim() : null,
       phone,
       resolvedDestLat, resolvedDestLng,
       eta_minutes]
    );
    const orderId = orderRows[0].id;

    // Bind the verified payment to the created order
    if (verifiedPaymentId) {
      await query('UPDATE payments SET order_id=$1 WHERE id=$2', [orderId, verifiedPaymentId]);
    }

    // Add initial status history
    await query(
      'INSERT INTO order_status_history (order_id, status, note) VALUES ($1,$2,$3)',
      [orderId, 'PLACED', 'Order placed successfully']
    );

    // Clear cart
    await query('DELETE FROM cart_items WHERE cart_id IN (SELECT id FROM carts WHERE user_id=$1)', [req.userId]);
    await query('UPDATE carts SET restaurant_id=NULL WHERE user_id=$1', [req.userId]);

    // Simulate status progression ONLY in demo mode (AUTO_SIMULATE=true).
    // In production the restaurant dashboard and rider app drive statuses.
    if (AUTO_SIMULATE) {
      simulateOrderProgression(orderId).catch(console.error);
    }

    // Fire PLACED notification (awaited so it is visible immediately)
    const { createOrderNotification } = await import('./notificationController');
    await createOrderNotification(req.userId!, orderId, 'PLACED').catch(() => {});

    res.status(201).json({
      order_id: orderId,
      status: 'PLACED',
      subtotal, delivery_fee, discount_amount: discount,
      promo: promo ? { code: promo.code, label: promo.label } : null,
      total,
      payment_method: method,
      payment_status: paymentStatus,
      delivery_instructions: delivery_instructions ? String(delivery_instructions) : null,
      eta_minutes,
      message: paymentStatus === 'PAID'
        ? 'Payment verified — your order has been placed successfully! 🎉'
        : 'Your order has been placed successfully! 🎉',
    });
  } catch (err) { next(err); }
}

export async function getOrders(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const orders = await query(
      `SELECT o.*, r.name AS restaurant_name, r.cuisine
       FROM orders o LEFT JOIN restaurants r ON r.id=o.restaurant_id
       WHERE o.user_id=$1 ORDER BY o.placed_at DESC`,
      [req.userId]
    );
    res.json(orders);
  } catch (err) { next(err); }
}

export async function getOrder(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const order = await queryOne<any>(
      `SELECT o.*, r.name AS restaurant_name,
              u.lat AS user_lat, u.lng AS user_lng
       FROM orders o
       LEFT JOIN restaurants r ON r.id=o.restaurant_id
       LEFT JOIN users u ON u.id=o.user_id
       WHERE o.id=$1 AND o.user_id=$2`, [req.params.id, req.userId]
    );
    if (!order) return res.status(404).json({ error: 'Order not found' });
    const history = await query('SELECT * FROM order_status_history WHERE order_id=$1 ORDER BY created_at', [req.params.id]);
    // After-delivery context for the order detail page: rating, refunds, tickets
    const rating = await queryOne<any>(
      'SELECT restaurant_rating, rider_rating, review_text, photos, created_at FROM order_ratings WHERE order_id=$1',
      [req.params.id]
    );
    const refunds = await query(
      'SELECT id, reason, detail, status, refund_amount, created_at FROM refund_requests WHERE order_id=$1 ORDER BY created_at DESC',
      [req.params.id]
    );
    const tickets = await query(
      `SELECT id, category, subject, message, status, created_at FROM support_tickets
       WHERE order_id=$1 ORDER BY created_at DESC`, [req.params.id]
    );
    res.json({ ...order, history, rating: rating ?? null, refunds, tickets });
  } catch (err) { next(err); }
}

export async function cancelOrder(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const order = await queryOne<any>(
      'SELECT * FROM orders WHERE id=$1 AND user_id=$2', [req.params.id, req.userId]
    );
    if (!order) return res.status(404).json({ error: 'Order not found' });
    if (!['PLACED', 'CONFIRMED', 'ACCEPTED'].includes(order.status)) {
      return res.status(400).json({ error: `Cannot cancel order in ${order.status} status` });
    }
    await query('UPDATE orders SET status=$1, updated_at=NOW() WHERE id=$2', ['CANCELLED', req.params.id]);
    await query(
      'INSERT INTO order_status_history (order_id, status, note) VALUES ($1,$2,$3)',
      [req.params.id, 'CANCELLED', 'Cancelled by user']
    );
    res.json({ message: 'Order cancelled' });
  } catch (err) { next(err); }
}

/** SSE endpoint for live order tracking */
export async function trackOrder(req: AuthRequest, res: Response, next: NextFunction) {
  const orderId = req.params.id;

  // SSE clients use EventSource which doesn't support headers, so we also accept ?token=
  if (!req.userId) {
    const qToken = req.query.token as string | undefined;
    if (qToken) {
      try {
        const jwt = await import('jsonwebtoken');
        const payload = jwt.default.verify(qToken, process.env.JWT_SECRET!) as { userId: string };
        req.userId = payload.userId;
      } catch {
        return res.status(401).json({ error: 'Invalid token' });
      }
    } else {
      return res.status(401).json({ error: 'Unauthorized' });
    }
  }

  // Verify ownership
  const order = await queryOne<{ user_id: string; status: string }>(
    'SELECT user_id, status FROM orders WHERE id=$1', [orderId]
  );
  if (!order || order.user_id !== req.userId) {
    return res.status(404).json({ error: 'Order not found' });
  }

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.write('\n');

  const send = (data: object) => res.write(`data: ${JSON.stringify(data)}\n\n`);

  // Send current state immediately
  const history = await query('SELECT * FROM order_status_history WHERE order_id=$1 ORDER BY created_at', [orderId]);
  send({ type: 'history', history });

  // Rider GPS (if already assigned) so the map goes live instantly
  const seedRider = await queryOne<any>(
    'SELECT lat, lng, updated_at FROM rider_locations WHERE order_id=$1', [orderId]
  );
  if (seedRider) {
    send({
      type: 'rider',
      lat: Number(seedRider.lat),
      lng: Number(seedRider.lng),
      updated_at: seedRider.updated_at,
    });
  }

  // Poll DB every 2s: order status + latest rider GPS fix
  const interval = setInterval(async () => {
    try {
      const current = await queryOne<{ status: string; updated_at: string }>(
        'SELECT status, updated_at FROM orders WHERE id=$1', [orderId]
      );
      if (current) {
        send({ type: 'status', status: current.status, updated_at: current.updated_at });
        if (current.status === 'DELIVERED' || current.status === 'CANCELLED') {
          clearInterval(interval);
          res.end();
        }
      }
      const rider = await queryOne<any>(
        'SELECT lat, lng, updated_at FROM rider_locations WHERE order_id=$1', [orderId]
      );
      if (rider && Number.isFinite(Number(rider.lat)) && Number.isFinite(Number(rider.lng))) {
        send({
          type: 'rider',
          lat: Number(rider.lat),
          lng: Number(rider.lng),
          updated_at: rider.updated_at,
        });
      }
    } catch { clearInterval(interval); res.end(); }
  }, 2000);

  req.on('close', () => clearInterval(interval));
}

/** Simulates order progression for demo purposes.
 *  Runs unless AUTO_SIMULATE=false in .env.
 *  Total wall-clock time: ~4 min 40s (280s) — well inside 5 minutes.
 *
 *  Cumulative timeline:
 *   0s  PLACED  (set at placement)
 *  10s  CONFIRMED   – restaurant acknowledged
 *  30s  PREPARING   – kitchen started
 *  70s  FOOD_READY  – packed
 *  90s  RIDER_ASSIGNED – rider accepted
 * 130s  PICKED_UP   – rider collected
 * 160s  ON_THE_WAY  – en route
 * 230s  ARRIVING_SOON – near customer
 * 280s  DELIVERED   – done
 */
async function simulateOrderProgression(orderId: string) {
  const steps: Array<{ status: string; note: string; delay: number }> = [
    { status: 'CONFIRMED',       note: 'Restaurant accepted your order',      delay: 10000  },
    { status: 'PREPARING',       note: 'Kitchen started preparing your food', delay: 20000  },
    { status: 'FOOD_READY',      note: 'Your food is packed and ready',       delay: 40000  },
    { status: 'RIDER_ASSIGNED',  note: 'Delivery partner assigned',           delay: 20000  },
    { status: 'PICKED_UP',       note: 'Rider collected your order',          delay: 40000  },
    { status: 'ON_THE_WAY',      note: 'Rider is on the way to you',          delay: 30000  },
    { status: 'ARRIVING_SOON',   note: 'Rider is nearby — be ready!',         delay: 70000  },
    { status: 'DELIVERED',       note: 'Order delivered. Enjoy your meal! 🎉',delay: 50000  },
  ];
  // Total: 10+20+40+20+40+30+70+50 = 280 s ≈ 4 min 40 s

  const orderInfo = await queryOne<any>(
    `SELECT o.user_id, u.lat AS user_lat, u.lng AS user_lng,
            o.dest_lat, o.dest_lng, r.lat, r.lng
     FROM orders o
     LEFT JOIN restaurants r ON r.id = o.restaurant_id
     LEFT JOIN users u ON u.id = o.user_id
     WHERE o.id = $1`, [orderId]
  );

  for (const step of steps) {
    await new Promise(r => setTimeout(r, step.delay));
    try {
      // Never regress an order that already reached a terminal state
      // (e.g. a rider marked it DELIVERED while the demo simulation was queued).
      const cur = await queryOne<{ status: string }>('SELECT status FROM orders WHERE id=$1', [orderId]);
      if (!cur || ['DELIVERED', 'CANCELLED', 'REJECTED'].includes(cur.status)) break;
      await setOrderStatus(orderId, step.status, step.note);

      // Assign rider + start GPS simulation once food is picked up
      if (step.status === 'PICKED_UP' && orderInfo?.lat) {
        const { ensureRider } = await import('./riderController');
        await ensureRider(orderId, Number(orderInfo.lat), Number(orderInfo.lng));
        simulateRiderMovement(
          orderId,
          Number(orderInfo.lat), Number(orderInfo.lng),
          orderInfo.dest_lat ?? orderInfo.user_lat,
          orderInfo.dest_lng ?? orderInfo.user_lng
        ).catch(() => {});
      }
    } catch { break; }
  }
}

/** Move rider from the restaurant to the customer along the real road route.
 *
 *  GPS cadence: one fix every 2–3 s (randomised to avoid clockwork feel).
 *  Total movement window: ~90 s, covering PICKED_UP → DELIVERED.
 *  Uses OSRM road geometry when available; falls back to straight-line with
 *  a slight sinusoidal sway so the route looks natural on the map.
 *
 *  Every fix is:
 *   1. Written to rider_locations (SSE / Supabase Realtime will pick it up)
 *   2. Pushed over Socket.IO (sub-100 ms delivery to watching clients)
 */
async function simulateRiderMovement(
  orderId: string,
  startLat: number, startLng: number,
  userLat?: number | null, userLng?: number | null
) {
  const hasUserCoords = Number.isFinite(Number(userLat)) && Number(userLat) !== 0
    && Number.isFinite(Number(userLng)) && Number(userLng) !== 0;
  const endLat = hasUserCoords ? Number(userLat) : startLat + 0.015;
  const endLng = hasUserCoords ? Number(userLng) : startLng + 0.012;

  // Fetch actual road route from OSRM
  const road: Array<{ lat: number; lng: number }> | null = await fetchRoadRoute(
    { lat: startLat, lng: startLng },
    { lat: endLat, lng: endLng }
  ).catch(() => null);

  const path = road ?? [
    { lat: startLat, lng: startLng },
    { lat: endLat, lng: endLng },
  ];

  // 40 steps × ~2.5s average = ~100 s of movement
  const STEPS = 40;
  const BASE_INTERVAL = 2500; // ms

  for (let i = 1; i <= STEPS; i++) {
    // Jitter interval between 2 s and 3 s for a natural, non-clockwork feel
    const jitter = Math.floor(Math.random() * 1000) - 200; // –200 … +800 ms
    await new Promise(r => setTimeout(r, BASE_INTERVAL + jitter));

    // Ease-in-out progress so acceleration/deceleration feels realistic
    const tLinear = i / STEPS;
    const t = tLinear < 0.5 ? 2 * tLinear * tLinear : -1 + (4 - 2 * tLinear) * tLinear;

    const pos = road
      ? pointAtProgress(path, t)
      : (() => {
          // Sinusoidal sway simulates the rider weaving through streets
          const sway = Math.sin(t * Math.PI * 4) * 0.0003;
          return {
            lat: startLat + (endLat - startLat) * t + sway,
            lng: startLng + (endLng - startLng) * t - sway * 0.5,
          };
        })();

    try {
      const rows = await query<{ updated_at: string }>(
        'UPDATE rider_locations SET lat=$1, lng=$2, updated_at=NOW() WHERE order_id=$3 RETURNING updated_at',
        [pos.lat, pos.lng, orderId]
      );
      const updatedAt = rows[0]?.updated_at ?? new Date().toISOString();
      // Realtime push (Socket.IO) — SSE / Supabase Realtime stay as fallbacks
      emitRiderLocation(orderId, pos.lat, pos.lng, updatedAt);
    } catch { break; }
  }

  // Park the marker exactly at the delivery point
  try {
    const finalRows = await query<{ updated_at: string }>(
      'UPDATE rider_locations SET lat=$1, lng=$2, updated_at=NOW() WHERE order_id=$3 RETURNING updated_at',
      [endLat, endLng, orderId]
    );
    emitRiderLocation(orderId, endLat, endLng, finalRows[0]?.updated_at);
  } catch { /* best effort */ }
}
