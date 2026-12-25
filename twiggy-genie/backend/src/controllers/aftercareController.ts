import { Response, NextFunction } from 'express';
import { query, queryOne } from '../config/database';
import { AuthRequest } from '../middleware/auth';
import { checkDishSafety } from '../utils/guards';

// ── helpers ──────────────────────────────────────────────────────────────────
async function ownedOrder(req: AuthRequest, orderId: string) {
  return queryOne<any>(
    `SELECT o.*, r.name AS restaurant_name, r.city AS restaurant_city
     FROM orders o LEFT JOIN restaurants r ON r.id = o.restaurant_id
     WHERE o.id=$1 AND o.user_id=$2`, [orderId, req.userId]
  );
}

// ── Ratings & food reviews ───────────────────────────────────────────────────
const MAX_PHOTOS = 3;
const MAX_PHOTO_BYTES = 1_500_000; // ~1.5 MB per data URL

function validPhotos(raw: any): string[] | null {
  if (raw == null) return [];
  if (!Array.isArray(raw)) return null;
  const photos = raw.filter((p: any) => typeof p === 'string' && p.startsWith('data:image/'));
  if (photos.length !== raw.length || photos.length > MAX_PHOTOS) return null;
  if (photos.some((p: string) => p.length > MAX_PHOTO_BYTES)) return null;
  return photos;
}

/** POST /orders/:id/rate — restaurant + rider rating, food review, photos */
export async function rateOrder(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const { restaurant_rating, rider_rating, review_text } = req.body ?? {};
    const photos = validPhotos(req.body?.photos);
    if (photos === null) {
      return res.status(400).json({
        error: `photos must be up to ${MAX_PHOTOS} image data URLs of at most 1.5 MB each`,
      });
    }
    const r = Number(restaurant_rating);
    const d = Number(rider_rating);
    if (!Number.isInteger(r) || r < 1 || r > 5) {
      return res.status(400).json({ error: 'restaurant_rating must be an integer 1-5' });
    }
    if (rider_rating != null && (!Number.isInteger(d) || d < 1 || d > 5)) {
      return res.status(400).json({ error: 'rider_rating must be an integer 1-5' });
    }
    const order = await ownedOrder(req, req.params.id);
    if (!order) return res.status(404).json({ error: 'Order not found' });
    if (order.status !== 'DELIVERED') {
      return res.status(400).json({ error: 'You can rate an order only after it is delivered' });
    }
    if (review_text != null && String(review_text).length > 2000) {
      return res.status(400).json({ error: 'Review is too long (max 2000 characters)' });
    }
    const rows = await query<any>(
      `INSERT INTO order_ratings (order_id, user_id, restaurant_rating, rider_rating, review_text, photos)
       VALUES ($1,$2,$3,$4,$5,$6::jsonb)
       ON CONFLICT (order_id) DO UPDATE SET
         restaurant_rating = EXCLUDED.restaurant_rating,
         rider_rating      = COALESCE(EXCLUDED.rider_rating, order_ratings.rider_rating),
         review_text       = COALESCE(EXCLUDED.review_text, order_ratings.review_text),
         photos            = EXCLUDED.photos
       RETURNING order_id, restaurant_rating, rider_rating, review_text, photos, created_at`,
      [order.id, req.userId, r, rider_rating != null ? d : null,
       review_text ? String(review_text).trim() || null : null, JSON.stringify(photos)]
    );
    res.status(201).json({ rating: rows[0], message: 'Thanks for your feedback! 🌟' });
  } catch (err) { next(err); }
}

/** GET /orders/:id/rate — the rating already left for this order (if any) */
export async function getOrderRating(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const order = await ownedOrder(req, req.params.id);
    if (!order) return res.status(404).json({ error: 'Order not found' });
    const rating = await queryOne<any>(
      'SELECT * FROM order_ratings WHERE order_id=$1', [order.id]
    );
    res.json({ rating, can_rate: order.status === 'DELIVERED' });
  } catch (err) { next(err); }
}

/** GET /restaurants/:id/reviews — recent food reviews for a restaurant */
export async function listRestaurantReviews(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const rows = await query(
      `SELECT rr.order_id, rr.restaurant_rating, rr.review_text, rr.photos, rr.created_at,
              o.placed_at, o.items
       FROM order_ratings rr JOIN orders o ON o.id = rr.order_id
       WHERE o.restaurant_id = $1
       ORDER BY rr.created_at DESC LIMIT 20`,
      [req.params.id]
    );
    const avg = await queryOne<{ avg: string | null }>(
      `SELECT ROUND(AVG(restaurant_rating), 1) AS avg FROM order_ratings rr
       JOIN orders o ON o.id = rr.order_id WHERE o.restaurant_id = $1`,
      [req.params.id]
    );
    res.json({ reviews: rows, average_rating: avg?.avg ? Number(avg.avg) : null });
  } catch (err) { next(err); }
}

// ── Reorder ──────────────────────────────────────────────────────────────────
/** POST /orders/:id/reorder — refill the cart from a previous order */
export async function reorderItems(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const order = await ownedOrder(req, req.params.id);
    if (!order) return res.status(404).json({ error: 'Order not found' });

    const items = Array.isArray(order.items) ? order.items : [];
    if (!items.length) return res.status(400).json({ error: 'This order has no items to reorder' });

    const user = await queryOne<any>('SELECT diet, allergens FROM users WHERE id=$1', [req.userId]);
    const dishIds = items.map((i: any) => i.dish_id).filter(Boolean);
    const dishes = dishIds.length
      ? await query<any>(`SELECT * FROM dishes WHERE id = ANY($1::varchar[])`, [dishIds])
      : [];
    const byId = new Map(dishes.map((d: any) => [d.id, d]));

    // A cart is single-restaurant: start fresh so reordering always works
    await query('DELETE FROM cart_items WHERE cart_id IN (SELECT id FROM carts WHERE user_id=$1)', [req.userId]);
    await query(`UPDATE carts SET restaurant_id=$1, updated_at=NOW() WHERE user_id=$2`, [order.restaurant_id, req.userId]);

    let added = 0;
    const skipped: Array<{ name: string; reason: string }> = [];
    for (const it of items) {
      const dish = byId.get(it.dish_id);
      if (!dish || dish.restaurant_id !== order.restaurant_id) {
        skipped.push({ name: it.name ?? it.dish_id, reason: 'no longer on the menu' });
        continue;
      }
      if (dish.is_available === false) {
        skipped.push({ name: dish.name, reason: 'currently unavailable' });
        continue;
      }
      const unsafe = checkDishSafety(dish, user?.diet ?? 'nonveg', user?.allergens ?? []);
      if (unsafe) {
        skipped.push({ name: dish.name, reason: unsafe });
        continue;
      }
      const qty = Math.max(1, Math.min(20, Number(it.quantity) || 1));
      await query(
        `INSERT INTO cart_items (cart_id, dish_id, quantity, unit_price)
         VALUES ((SELECT id FROM carts WHERE user_id=$1), $2, $3, $4)
         ON CONFLICT (cart_id, dish_id) DO UPDATE SET quantity = EXCLUDED.quantity`,
        [req.userId, dish.id, qty, dish.price]
      );
      added += qty;
    }
    if (added === 0) {
      return res.status(400).json({ error: 'None of the items could be re-added', skipped });
    }
    res.json({ added, skipped, restaurant_id: order.restaurant_id, message: 'Items added back to your cart' });
  } catch (err) { next(err); }
}

// ── Invoice ──────────────────────────────────────────────────────────────────
/** GET /orders/:id/invoice — downloadable invoice payload */
export async function getOrderInvoice(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const order = await ownedOrder(req, req.params.id);
    if (!order) return res.status(404).json({ error: 'Order not found' });

    let invoiceNo = order.invoice_no;
    if (!invoiceNo) {
      if (order.status !== 'DELIVERED') {
        return res.status(400).json({ error: 'The invoice is available once the order is delivered' });
      }
      const rows = await query<{ invoice_no: string }>(
        `UPDATE orders SET invoice_no = COALESCE(invoice_no,
           'TG-' || TO_CHAR(NOW(),'YYMM') || '-' || UPPER(SUBSTR(MD5(id::text), 1, 6)))
         WHERE id=$1 RETURNING invoice_no`, [order.id]
      );
      invoiceNo = rows[0].invoice_no;
    }
    const deliveredAt = await queryOne<{ created_at: string }>(
      `SELECT created_at FROM order_status_history WHERE order_id=$1 AND status='DELIVERED'
       ORDER BY created_at DESC LIMIT 1`, [order.id]
    );
    res.json({
      invoice_no: invoiceNo,
      order_id: order.id,
      status: order.status,
      issued_at: deliveredAt?.created_at ?? order.placed_at,
      seller: {
        name: order.restaurant_name,
        city: order.restaurant_city,
      },
      billed_to: {
        address: order.delivery_address,
        phone: order.contact_phone,
      },
      items: (order.items ?? []).map((i: any) => ({
        name: i.name, quantity: Number(i.quantity),
        unit_price: Number(i.unit_price), line_total: Number(i.line_total),
      })),
      subtotal: Number(order.subtotal),
      delivery_fee: Number(order.delivery_fee),
      discount_amount: Number(order.discount_amount ?? 0),
      promo_code: order.promo_code ?? null,
      total: Number(order.total),
      payment: { method: order.payment_method, status: order.payment_status },
    });
  } catch (err) { next(err); }
}

// ── Report missing / incorrect items ─────────────────────────────────────────
const ISSUE_TYPES: Record<string, string> = {
  missing_items: 'missing_food',
  wrong_items: 'wrong_food',
  damaged: 'order_issue',
  late_delivery: 'delivery_delay',
  other: 'order_issue',
};

/** POST /orders/:id/issues — report missing/incorrect/damaged items */
export async function reportOrderIssue(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const { type, message, item_names } = req.body ?? {};
    const category = ISSUE_TYPES[String(type ?? '')];
    if (!category) {
      return res.status(400).json({ error: `type must be one of: ${Object.keys(ISSUE_TYPES).join(', ')}` });
    }
    if (!message || !String(message).trim()) {
      return res.status(400).json({ error: 'message describing the issue is required' });
    }
    const order = await ownedOrder(req, req.params.id);
    if (!order) return res.status(404).json({ error: 'Order not found' });

    const names = Array.isArray(item_names) ? item_names.filter((n: any) => typeof n === 'string').join(', ') : '';
    const subject = `Order ${order.id.slice(0, 8)}: ${String(type).replace(/_/g, ' ')}`;
    const body = names
      ? `${String(message).trim()}\n\nAffected items: ${names}`
      : String(message).trim();
    const rows = await query<any>(
      `INSERT INTO support_tickets (user_id, order_id, category, subject, message)
       VALUES ($1,$2,$3,$4,$5)
       RETURNING id, category, subject, status, created_at`,
      [req.userId, order.id, category, subject, body]
    );
    res.status(201).json({
      ticket: rows[0],
      message: 'Issue reported — our support team will look into it shortly',
    });
  } catch (err) { next(err); }
}

// ── Refunds ─────────────────────────────────────────────────────────────────
const REFUND_WINDOW_HOURS = 48;

/** POST /orders/:id/refund — request a refund where eligible */
export async function requestRefund(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const { reason, detail, amount } = req.body ?? {};
    if (!reason || !String(reason).trim()) {
      return res.status(400).json({ error: 'reason is required' });
    }
    const order = await ownedOrder(req, req.params.id);
    if (!order) return res.status(404).json({ error: 'Order not found' });

    const why: string[] = [];
    if (order.status !== 'DELIVERED') why.push('the order must be delivered first');
    if (order.payment_status !== 'PAID' || order.payment_method === 'COD') {
      why.push('only prepaid orders (paid online via UPI, GPay, PhonePe, card or net banking) are refundable');
    }
    const ageH = (Date.now() - new Date(order.placed_at).getTime()) / 3_600_000;
    if (ageH > REFUND_WINDOW_HOURS) {
      why.push(`refund requests are accepted within ${REFUND_WINDOW_HOURS} hours of placing the order`);
    }
    const existing = await queryOne<any>(
      `SELECT id, status FROM refund_requests WHERE order_id=$1 AND status IN ('OPEN','APPROVED')`,
      [order.id]
    );
    if (existing) why.push(`a ${existing.status.toLowerCase()} refund request already exists for this order`);
    if (why.length) {
      return res.status(400).json({ error: `Refund not available: ${why.join('; ')}`, eligible: false });
    }

    const requested = Number(amount);
    const refundAmount = Number.isFinite(requested) && requested > 0
      ? Math.min(Math.round(requested * 100) / 100, Number(order.total))
      : Number(order.total);

    const rows = await query<any>(
      `INSERT INTO refund_requests (order_id, user_id, reason, detail, refund_amount)
       VALUES ($1,$2,$3,$4,$5)
       RETURNING id, status, refund_amount, created_at`,
      [order.id, req.userId, String(reason).trim(), detail ? String(detail) : null, refundAmount]
    );
    const tickets = await query<any>(
      `INSERT INTO support_tickets (user_id, order_id, category, subject, message)
       VALUES ($1,$2,'payment_refund',$3,$4)
       RETURNING id, category, subject, status, created_at`,
      [req.userId, order.id,
       `Order ${order.id.slice(0, 8)}: refund request`,
       `Reason: ${String(reason).trim()}${detail ? `\nDetail: ${String(detail)}` : ''}\nRequested amount: ₹${refundAmount}`]
    );
    res.status(201).json({
      refund: rows[0],
      ticket: tickets[0],
      eligible: true,
      message: 'Refund request submitted — you will be notified once it is reviewed',
    });
  } catch (err) { next(err); }
}

/** GET /orders/:id/refunds — refund requests for an order */
export async function listOrderRefunds(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const order = await ownedOrder(req, req.params.id);
    if (!order) return res.status(404).json({ error: 'Order not found' });
    const rows = await query(
      'SELECT * FROM refund_requests WHERE order_id=$1 ORDER BY created_at DESC', [order.id]
    );
    res.json({ refunds: rows });
  } catch (err) { next(err); }
}
