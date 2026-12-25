import { Response, NextFunction } from 'express';
import { query, queryOne } from '../config/database';
import { AuthRequest } from '../middleware/auth';

const RIDER_NAMES = [
  'Ravi Kumar', 'Suresh Babu', 'Mohammed Ali', 'Arjun Sharma',
  'Deepak Singh', 'Venkat Rao', 'Kiran Reddy', 'Ramesh Nair'
];

/** Create or seed a rider for an order that goes OUT_FOR_DELIVERY */
export async function ensureRider(orderId: string, restaurantLat: number, restaurantLng: number) {
  const existing = await queryOne('SELECT order_id FROM rider_locations WHERE order_id=$1', [orderId]);
  if (existing) return;
  const seed = Math.floor(Math.random() * RIDER_NAMES.length);
  const name = RIDER_NAMES[seed];
  const phone = `+91 9${String(Math.floor(Math.random() * 900000000) + 100000000)}`;
  await query(
    `INSERT INTO rider_locations (order_id, rider_name, rider_phone, rider_photo_seed, lat, lng)
     VALUES ($1,$2,$3,$4,$5,$6)
     ON CONFLICT (order_id) DO NOTHING`,
    [orderId, name, phone, seed + 1, restaurantLat, restaurantLng]
  );
}

/** GET /orders/:id/rider — returns rider info + current location */
export async function getRider(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const orderId = req.params.id;
    // Verify ownership
    const order = await queryOne<any>(
      `SELECT o.user_id, o.status, o.delivery_address, o.estimated_delivery_minutes,
              r.lat as r_lat, r.lng as r_lng
       FROM orders o LEFT JOIN restaurants r ON r.id=o.restaurant_id
       WHERE o.id=$1`, [orderId]
    );
    if (!order) return res.status(404).json({ error: 'Order not found' });
    if (order.user_id !== req.userId) return res.status(403).json({ error: 'Forbidden' });

    if (!['RIDER_ASSIGNED', 'PICKED_UP', 'ON_THE_WAY', 'ARRIVING_SOON', 'OUT_FOR_DELIVERY', 'DELIVERED'].includes(order.status)) {
      return res.status(400).json({ error: 'Rider not assigned yet', status: order.status });
    }

    // Ensure rider exists
    if (order.r_lat) {
      await ensureRider(orderId, Number(order.r_lat), Number(order.r_lng));
    }

    const rider = await queryOne<any>('SELECT * FROM rider_locations WHERE order_id=$1', [orderId]);
    if (!rider) return res.status(404).json({ error: 'Rider not found' });

    // Location stream only — no personal rider details (name/phone) are exposed.
    res.json({
      lat: Number(rider.lat),
      lng: Number(rider.lng),
      updated_at: rider.updated_at,
      order_status: order.status,
      eta_minutes: order.estimated_delivery_minutes,
    });
  } catch (err) { next(err); }
}

/** POST /orders/:id/rider/location — simulated GPS update (called by SSE simulator) */
export async function updateRiderLocation(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const { lat, lng } = req.body;
    await query(
      'UPDATE rider_locations SET lat=$1, lng=$2, updated_at=NOW() WHERE order_id=$3',
      [lat, lng, req.params.id]
    );
    res.json({ ok: true });
  } catch (err) { next(err); }
}
