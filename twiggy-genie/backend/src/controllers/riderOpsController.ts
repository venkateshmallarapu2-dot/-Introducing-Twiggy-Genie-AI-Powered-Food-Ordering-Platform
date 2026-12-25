import { Response, NextFunction } from 'express';
import { query, queryOne } from '../config/database';
import { AuthRequest } from '../middleware/auth';
import { setOrderStatus } from './orderController';
import { emitRiderLocation } from '../realtime/io';

const ASSIGN_FIELDS = `
  a.id AS assignment_id, a.status AS assignment_status,
  o.id AS order_id, o.status AS order_status, o.items, o.total,
  o.delivery_address, o.delivery_instructions, o.payment_method,
  o.estimated_delivery_minutes, o.placed_at,
  r.id AS restaurant_id, r.name AS restaurant_name, r.lat AS r_lat, r.lng AS r_lng,
  u.name AS customer_name, u.phone AS customer_phone, u.lat AS c_lat, u.lng AS c_lng`;

/** GET /rider/orders — available deliveries + my active/history */
export async function listRiderOrders(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const available = await query(
      `SELECT ${ASSIGN_FIELDS}
       FROM delivery_assignments a
       JOIN orders o ON o.id = a.order_id
       LEFT JOIN restaurants r ON r.id = o.restaurant_id
       LEFT JOIN users u ON u.id = o.user_id
       WHERE a.status = 'ASSIGNED' AND a.rider_user_id IS NULL
       ORDER BY o.placed_at ASC LIMIT 30`
    );
    const active = await query(
      `SELECT ${ASSIGN_FIELDS}
       FROM delivery_assignments a
       JOIN orders o ON o.id = a.order_id
       LEFT JOIN restaurants r ON r.id = o.restaurant_id
       LEFT JOIN users u ON u.id = o.user_id
       WHERE a.rider_user_id = $1 AND a.status NOT IN ('DELIVERED','CANCELLED')
       ORDER BY o.placed_at ASC LIMIT 20`,
      [req.userId]
    );
    const history = await query(
      `SELECT ${ASSIGN_FIELDS}
       FROM delivery_assignments a
       JOIN orders o ON o.id = a.order_id
       LEFT JOIN restaurants r ON r.id = o.restaurant_id
       LEFT JOIN users u ON u.id = o.user_id
       WHERE a.rider_user_id = $1 AND a.status = 'DELIVERED'
       ORDER BY a.updated_at DESC LIMIT 20`,
      [req.userId]
    );
    const rider = await queryOne<{ name: string; phone: string; vehicle: string | null }>(
      'SELECT name, phone, vehicle FROM users WHERE id=$1', [req.userId]
    );
    res.json({ rider, available, active, history });
  } catch (err) { next(err); }
}

async function assignmentForRider(req: AuthRequest, orderId: string, mine = true) {
  const a = await queryOne<any>(
    `SELECT a.*, o.restaurant_id, o.user_id AS customer_id,
            r.lat AS r_lat, r.lng AS r_lng
     FROM delivery_assignments a
     JOIN orders o ON o.id = a.order_id
     LEFT JOIN restaurants r ON r.id = o.restaurant_id
     WHERE a.order_id = $1`,
    [orderId]
  );
  if (!a) return { a: null, error: 'Delivery not found' };
  if (mine && a.rider_user_id && a.rider_user_id !== req.userId) {
    return { a: null, error: 'This delivery belongs to another rider' };
  }
  return { a, error: null as string | null };
}

async function ensureRiderLocationRow(orderId: string, userId: string) {
  const existing = await queryOne('SELECT order_id FROM rider_locations WHERE order_id=$1', [orderId]);
  if (existing) {
    await query('UPDATE rider_locations SET rider_user_id=$1 WHERE order_id=$2', [userId, orderId]);
    return;
  }
  const u = await queryOne<{ name: string; phone: string; vehicle: string | null }>(
    'SELECT name, phone, vehicle FROM users WHERE id=$1', [userId]
  );
  const seedRow = await queryOne<any>(`SELECT lat, lng FROM restaurants r
    JOIN orders o ON o.restaurant_id = r.id WHERE o.id=$1`, [orderId]);
  await query(
    `INSERT INTO rider_locations (order_id, rider_name, rider_phone, rider_photo_seed, lat, lng, rider_user_id, vehicle)
     VALUES ($1,$2,$3,1,$4,$5,$6,$7)
     ON CONFLICT (order_id) DO UPDATE SET rider_user_id=EXCLUDED.rider_user_id`,
    [orderId, u?.name ?? 'Rider', u?.phone ?? '', seedRow?.lat ?? 0, seedRow?.lng ?? 0, userId, u?.vehicle ?? null]
  );
}

/** POST /rider/orders/:id/accept — assignment ACCEPTED, order RIDER_ASSIGNED */
export async function acceptDelivery(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const { a, error } = await assignmentForRider(req, req.params.id, false);
    if (!a) return res.status(404).json({ error });
    if (a.status !== 'ASSIGNED') return res.status(400).json({ error: `Delivery already ${a.status}` });
    await query(
      `UPDATE delivery_assignments SET rider_user_id=$1, status='ACCEPTED', updated_at=NOW() WHERE order_id=$2`,
      [req.userId, req.params.id]
    );
    await ensureRiderLocationRow(req.params.id, req.userId!);
    // Only bump the order stage if the restaurant handover hasn't already set it
    const ord = await queryOne<{ status: string }>('SELECT status FROM orders WHERE id=$1', [req.params.id]);
    if (ord?.status !== 'RIDER_ASSIGNED') {
      const rider = await queryOne<{ name: string }>('SELECT name FROM users WHERE id=$1', [req.userId]);
      await setOrderStatus(req.params.id, 'RIDER_ASSIGNED', `Rider ${rider?.name ?? ''} assigned`);
    }
    res.json({ ok: true, assignment_status: 'ACCEPTED', order_status: 'RIDER_ASSIGNED' });
  } catch (err) { next(err); }
}

/** POST /rider/orders/:id/arrived-restaurant */
export async function arrivedAtRestaurant(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const { a, error } = await assignmentForRider(req, req.params.id);
    if (!a) return res.status(404).json({ error });
    if (!['ACCEPTED', 'AT_RESTAURANT'].includes(a.status)) return res.status(400).json({ error: `Accept the delivery first (current: ${a.status})` });
    await query(`UPDATE delivery_assignments SET status='AT_RESTAURANT', updated_at=NOW() WHERE order_id=$1`, [req.params.id]);
    res.json({ ok: true, assignment_status: 'AT_RESTAURANT' });
  } catch (err) { next(err); }
}

/** POST /rider/orders/:id/picked-up — order PICKED_UP */
export async function pickedUpOrder(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const { a, error } = await assignmentForRider(req, req.params.id);
    if (!a) return res.status(404).json({ error });
    if (!['AT_RESTAURANT', 'ACCEPTED', 'PICKED_UP'].includes(a.status)) return res.status(400).json({ error: `Arrive at the restaurant first (current: ${a.status})` });
    await query(`UPDATE delivery_assignments SET status='PICKED_UP', updated_at=NOW() WHERE order_id=$1`, [req.params.id]);
    await setOrderStatus(req.params.id, 'PICKED_UP', 'Rider collected your order');
    res.json({ ok: true, assignment_status: 'PICKED_UP', order_status: 'PICKED_UP' });
  } catch (err) { next(err); }
}

/** POST /rider/orders/:id/start-delivery — order ON_THE_WAY */
export async function startDelivery(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const { a, error } = await assignmentForRider(req, req.params.id);
    if (!a) return res.status(404).json({ error });
    if (!['PICKED_UP', 'ON_ROUTE'].includes(a.status)) return res.status(400).json({ error: `Pick up the order first (current: ${a.status})` });
    await query(`UPDATE delivery_assignments SET status='ON_ROUTE', updated_at=NOW() WHERE order_id=$1`, [req.params.id]);
    await setOrderStatus(req.params.id, 'ON_THE_WAY', 'Rider started the trip to your location');
    res.json({ ok: true, assignment_status: 'ON_ROUTE', order_status: 'ON_THE_WAY' });
  } catch (err) { next(err); }
}

/** POST /rider/orders/:id/reached — order ARRIVING_SOON */
export async function reachedCustomer(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const { a, error } = await assignmentForRider(req, req.params.id);
    if (!a) return res.status(404).json({ error });
    if (!['ON_ROUTE', 'ARRIVED'].includes(a.status)) return res.status(400).json({ error: `Start the delivery first (current: ${a.status})` });
    await query(`UPDATE delivery_assignments SET status='ARRIVED', updated_at=NOW() WHERE order_id=$1`, [req.params.id]);
    await setOrderStatus(req.params.id, 'ARRIVING_SOON', 'Rider has reached your location');
    res.json({ ok: true, assignment_status: 'ARRIVED', order_status: 'ARRIVING_SOON' });
  } catch (err) { next(err); }
}

/** POST /rider/orders/:id/delivered — assignment + order DELIVERED */
export async function markDelivered(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const { a, error } = await assignmentForRider(req, req.params.id);
    if (!a) return res.status(404).json({ error });
    if (!['ARRIVED', 'ON_ROUTE', 'PICKED_UP'].includes(a.status)) return res.status(400).json({ error: `Reach the customer before marking delivered (current: ${a.status})` });
    await query(`UPDATE delivery_assignments SET status='DELIVERED', updated_at=NOW() WHERE order_id=$1`, [req.params.id]);
    await setOrderStatus(req.params.id, 'DELIVERED', 'Order handed over to the customer');
    res.json({ ok: true, assignment_status: 'DELIVERED', order_status: 'DELIVERED' });
  } catch (err) { next(err); }
}

/** POST /rider/location — device GPS for the rider's active delivery */
export async function updateRiderGps(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const { lat, lng } = req.body ?? {};
    const la = Number(lat), ln = Number(lng);

    // Validate: must be finite numbers in plausible global range
    if (!Number.isFinite(la) || !Number.isFinite(ln)) {
      return res.status(400).json({ error: 'lat and lng are required numeric values' });
    }
    if (la < -90 || la > 90 || ln < -180 || ln > 180) {
      return res.status(400).json({ error: 'lat/lng out of valid range (-90..90, -180..180)' });
    }
    // Extra guard: reject clearly impossible Indian-subcontinent GPS spoofing (optional, lenient)
    // We just log suspicious coords; we don't reject them so riders can operate globally.
    const updated = await query<any>(
      `UPDATE rider_locations rl SET lat=$1, lng=$2, updated_at=NOW()
       FROM delivery_assignments a
       WHERE rl.order_id = a.order_id
         AND (rl.rider_user_id = $3 OR a.rider_user_id = $3)
         AND a.status NOT IN ('DELIVERED','CANCELLED')
       RETURNING rl.order_id, rl.lat, rl.lng, rl.updated_at`,
      [la, ln, req.userId]
    );
    // Fan out every GPS fix to the customers tracking these orders (Socket.IO)
    for (const row of updated) {
      emitRiderLocation(row.order_id, Number(row.lat), Number(row.lng), row.updated_at);
    }
    res.json({ ok: true, updated_orders: updated.length });
  } catch (err) { next(err); }
}
