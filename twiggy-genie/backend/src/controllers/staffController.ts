import { Response, NextFunction } from 'express';
import { query, queryOne } from '../config/database';
import { AuthRequest } from '../middleware/auth';
import { setOrderStatus } from './orderController';

const ORDER_FIELDS = `
  o.id, o.status, o.items, o.subtotal, o.delivery_fee, o.discount_amount, o.promo_code, o.total,
  o.payment_method, o.payment_status,
  o.delivery_address, o.delivery_instructions, o.estimated_delivery_minutes, o.placed_at,
  r.name AS restaurant_name, r.cuisine,
  u.name AS customer_name, u.phone AS customer_phone`;

async function staffOrderOrFail(req: AuthRequest, orderId: string) {
  return queryOne<any>(
    `SELECT o.*, o.user_id FROM orders o
     WHERE o.id=$1 AND o.restaurant_id=$2`,
    [orderId, req.userRestaurantId]
  );
}

/** GET /restaurant/orders — grouped dashboard lists */
export async function listStaffOrders(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const rows = await query(
      `SELECT ${ORDER_FIELDS}
       FROM orders o
       LEFT JOIN restaurants r ON r.id=o.restaurant_id
       LEFT JOIN users u ON u.id=o.user_id
       WHERE o.restaurant_id=$1 AND o.status <> 'CANCELLED'
       ORDER BY o.placed_at DESC LIMIT 100`,
      [req.userRestaurantId]
    );
    const group = (arr: any[]) => arr;
    res.json({
      new_orders:       group(rows.filter(o => o.status === 'PLACED')),
      preparing:       group(rows.filter(o => ['PREPARING', 'CONFIRMED', 'ACCEPTED'].includes(o.status))),
      ready_for_pickup: group(rows.filter(o => ['FOOD_READY', 'RIDER_ASSIGNED', 'PICKED_UP'].includes(o.status))),
      completed:        group(rows.filter(o => ['DELIVERED', 'REJECTED', 'CANCELLED'].includes(o.status))),
    });
  } catch (err) { next(err); }
}

/** POST /restaurant/orders/:id/accept — PLACED → CONFIRMED */
export async function acceptStaffOrder(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const order = await staffOrderOrFail(req, req.params.id);
    if (!order) return res.status(404).json({ error: 'Order not found for this restaurant' });
    if (order.status !== 'PLACED') return res.status(400).json({ error: `Order is already ${order.status}` });
    await setOrderStatus(req.params.id, 'CONFIRMED', 'Accepted by restaurant');
    res.json({ ok: true, status: 'CONFIRMED' });
  } catch (err) { next(err); }
}

/** POST /restaurant/orders/:id/reject — body {reason} */
export async function rejectStaffOrder(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const reason = (req.body?.reason ?? '').trim() || 'Restaurant could not accept this order';
    const order = await staffOrderOrFail(req, req.params.id);
    if (!order) return res.status(404).json({ error: 'Order not found for this restaurant' });
    if (order.status !== 'PLACED') return res.status(400).json({ error: `Cannot reject an order that is ${order.status}` });
    await setOrderStatus(req.params.id, 'REJECTED', `Rejected by restaurant: ${reason}`, reason);
    res.json({ ok: true, status: 'REJECTED' });
  } catch (err) { next(err); }
}

/** POST /restaurant/orders/:id/prepare — CONFIRMED → PREPARING */
export async function startPreparing(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const order = await staffOrderOrFail(req, req.params.id);
    if (!order) return res.status(404).json({ error: 'Order not found for this restaurant' });
    if (!['CONFIRMED', 'ACCEPTED'].includes(order.status)) {
      return res.status(400).json({ error: `Confirm the order before preparing (current: ${order.status})` });
    }
    await setOrderStatus(req.params.id, 'PREPARING', 'Kitchen started preparing your food');
    res.json({ ok: true, status: 'PREPARING' });
  } catch (err) { next(err); }
}

/** POST /restaurant/orders/:id/ready — PREPARING → FOOD_READY (+ assignment row) */
export async function markFoodReady(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const order = await staffOrderOrFail(req, req.params.id);
    if (!order) return res.status(404).json({ error: 'Order not found for this restaurant' });
    if (order.status !== 'PREPARING') return res.status(400).json({ error: `Food ready requires PREPARING (current: ${order.status})` });
    await setOrderStatus(req.params.id, 'FOOD_READY', 'Food is packed and ready for pickup');
    // Make the delivery visible to riders
    await query(
      `INSERT INTO delivery_assignments (order_id, status) VALUES ($1,'ASSIGNED')
       ON CONFLICT (order_id) DO NOTHING`,
      [req.params.id]
    );
    res.json({ ok: true, status: 'FOOD_READY' });
  } catch (err) { next(err); }
}

/** POST /restaurant/orders/:id/handover — FOOD_READY → RIDER_ASSIGNED */
export async function handOverToRider(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const order = await staffOrderOrFail(req, req.params.id);
    if (!order) return res.status(404).json({ error: 'Order not found for this restaurant' });
    if (!['FOOD_READY', 'PICKED_UP'].includes(order.status)) {
      return res.status(400).json({ error: `Handover requires FOOD_READY (current: ${order.status})` });
    }
    if (order.status === 'FOOD_READY') {
      await setOrderStatus(req.params.id, 'RIDER_ASSIGNED', 'Handed over for delivery — awaiting rider pickup');
    }
    res.json({ ok: true, status: 'RIDER_ASSIGNED' });
  } catch (err) { next(err); }
}
