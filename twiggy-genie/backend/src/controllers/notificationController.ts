import { Response, NextFunction } from 'express';
import { query, queryOne, pool } from '../config/database';
import { AuthRequest } from '../middleware/auth';

export async function getNotifications(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const rows = await query(
      `SELECT * FROM notifications WHERE user_id=$1 ORDER BY created_at DESC LIMIT 50`,
      [req.userId]
    );
    const unread = rows.filter((n: any) => !n.read).length;
    res.json({ notifications: rows, unread });
  } catch (err) { next(err); }
}

export async function markRead(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const { ids } = req.body; // array of notification ids, or empty for mark-all
    if (ids && ids.length) {
      await query(
        `UPDATE notifications SET read=true WHERE user_id=$1 AND id = ANY($2::uuid[])`,
        [req.userId, ids]
      );
    } else {
      await query('UPDATE notifications SET read=true WHERE user_id=$1', [req.userId]);
    }
    res.json({ ok: true });
  } catch (err) { next(err); }
}

export async function deleteNotification(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    await query('DELETE FROM notifications WHERE id=$1 AND user_id=$2', [req.params.id, req.userId]);
    res.json({ ok: true });
  } catch (err) { next(err); }
}

/**
 * Called on every order status change (customer placement, restaurant dashboard
 * actions and rider app actions all funnel through setOrderStatus). Stores a
 * full order snapshot in `data` so the notification center renders complete
 * order details and the progress lifecycle.
 */
export async function createOrderNotification(
  userId: string,
  orderId: string,
  status: string,
  note?: string
) {
  const map: Record<string, { title: string; body: string; type: string }> = {
    PLACED:           { type: 'order_placed',     title: '✅ Order Placed!',            body: 'Your order has been placed successfully.' },
    CONFIRMED:        { type: 'order_confirmed',  title: '✅ Order Confirmed',           body: 'The restaurant has confirmed your order.' },
    ACCEPTED:         { type: 'order_accepted',   title: '🍳 Order Accepted',           body: 'The restaurant has accepted your order and will start preparing it.' },
    PREPARING:        { type: 'preparing',        title: '👨‍🍳 Food Preparation Started', body: 'Your food is being freshly prepared.' },
    FOOD_READY:       { type: 'food_ready',       title: '🥡 Food Ready for Pickup',    body: 'Your food is packed and ready.' },
    RIDER_ASSIGNED:   { type: 'rider_assigned',   title: '🛵 Rider Assigned',           body: 'A delivery partner has been assigned to your order.' },
    PICKED_UP:        { type: 'rider_picked_up',  title: '🛵 Rider Picked Up Order',    body: 'Your delivery partner has collected your food.' },
    ON_THE_WAY:       { type: 'out_for_delivery', title: '🛵 On The Way!',              body: 'Your order is on the way to you.' },
    OUT_FOR_DELIVERY: { type: 'out_for_delivery', title: '🛵 On The Way!',              body: 'Your delivery partner is on the way.' },
    ARRIVING_SOON:    { type: 'rider_approaching',title: '📍 Arriving Soon',            body: 'Your rider is approaching your location. Please be ready.' },
    DELIVERED:        { type: 'delivered',        title: '🎉 Order Delivered!',         body: 'Your order has been delivered. Enjoy your meal!' },
    CANCELLED:        { type: 'cancelled',        title: '❌ Order Cancelled',          body: 'Your order has been cancelled.' },
    REJECTED:         { type: 'order_rejected',   title: '❌ Order Rejected',            body: note ?? 'The restaurant could not accept your order.' },
  };
  const n = map[status];
  if (!n) return;

  try {
    // Full order snapshot (restaurant name + item lines + totals + ETA)
      const order = await queryOne<any>(
      `SELECT o.id, o.status, o.items, o.subtotal, o.delivery_fee, o.discount_amount, o.promo_code, o.total,
              o.payment_method, o.payment_status, o.delivery_instructions,
              o.estimated_delivery_minutes, o.delivery_address, o.placed_at,
              r.name AS restaurant_name, r.cuisine
       FROM orders o LEFT JOIN restaurants r ON r.id = o.restaurant_id
       WHERE o.id = $1`,
      [orderId]
    );

    let data: any = { status };
    if (order) {
      const rawItems = Array.isArray(order.items) ? order.items : [];
      data = {
        status: order.status ?? status,
        restaurant_name: order.restaurant_name ?? null,
        cuisine: order.cuisine ?? null,
        items: rawItems.map((i: any) => ({
          dish_id: i.dish_id ?? null,
          name: i.name,
          quantity: Number(i.quantity) || 1,
          unit_price: Number(i.unit_price) || 0,
          line_total: Number(i.line_total) || 0,
        })),
        subtotal: Number(order.subtotal) || 0,
        delivery_fee: Number(order.delivery_fee) || 0,
        discount_amount: Number(order.discount_amount) || 0,
        promo_code: order.promo_code ?? null,
        total: Number(order.total) || 0,
        payment_method: order.payment_method ?? null,
        payment_status: order.payment_status ?? null,
        delivery_instructions: order.delivery_instructions ?? null,
        eta_minutes: Number.isFinite(Number(order.estimated_delivery_minutes))
          ? Number(order.estimated_delivery_minutes)
          : null,
        delivery_address: order.delivery_address ?? null,
        placed_at: order.placed_at ?? null,
      };
    }

    await pool.query(
      `INSERT INTO notifications (user_id, order_id, type, title, body, data)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [userId, orderId, n.type, n.title, n.body, JSON.stringify(data)]
    );
  } catch (e) { console.error('createOrderNotification failed:', e); }
}
