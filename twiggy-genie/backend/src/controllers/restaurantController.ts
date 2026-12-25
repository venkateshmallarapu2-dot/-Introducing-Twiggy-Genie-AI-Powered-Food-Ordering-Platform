import { Request, Response, NextFunction } from 'express';
import { query, queryOne } from '../config/database';

export async function listRestaurants(req: Request, res: Response, next: NextFunction) {
  try {
    const { city, cuisine, q, min_rating, is_open, page = '1', limit = '20' } = req.query;
    const params: any[] = [];
    const conditions: string[] = [];

    if (city) { params.push(city); conditions.push(`LOWER(city) = LOWER($${params.length})`); }
    if (cuisine) { params.push(`%${cuisine}%`); conditions.push(`LOWER(cuisine) ILIKE $${params.length}`); }
    if (q) { params.push(`%${q}%`); conditions.push(`(name ILIKE $${params.length} OR cuisine ILIKE $${params.length})`); }
    if (min_rating) { params.push(Number(min_rating)); conditions.push(`rating >= $${params.length}`); }
    // Only filter is_open when explicitly passed — omitting it shows ALL restaurants
    if (is_open !== undefined && is_open !== '') {
      params.push(is_open === 'true');
      conditions.push(`is_open = $${params.length}`);
    }

    const where = conditions.length ? 'WHERE ' + conditions.join(' AND ') : '';
    const safeLimit = Math.min(Number(limit), 200); // allow up to 200
    const offset = (Number(page) - 1) * safeLimit;
    params.push(safeLimit, offset);

    const rows = await query(
      `SELECT * FROM restaurants ${where} ORDER BY is_open DESC, rating DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );

    // Count
    const countParams = params.slice(0, -2);
    const countRows = await query<{ count: string }>(`SELECT COUNT(*) FROM restaurants ${where}`, countParams);
    const total = Number(countRows[0].count);

    res.json({ restaurants: rows, total, page: Number(page), limit: Number(limit) });
  } catch (err) { next(err); }
}

export async function getRestaurant(req: Request, res: Response, next: NextFunction) {
  try {
    const r = await queryOne('SELECT * FROM restaurants WHERE id=$1', [req.params.id]);
    if (!r) return res.status(404).json({ error: 'Restaurant not found' });
    res.json(r);
  } catch (err) { next(err); }
}

export async function getMenu(req: Request, res: Response, next: NextFunction) {
  try {
    const { veg_type, jain_friendly, max_price, spice_level, allergen_free } = req.query;
    const rId = req.params.id;
    const r = await queryOne('SELECT id, is_open FROM restaurants WHERE id=$1', [rId]);
    if (!r) return res.status(404).json({ error: 'Restaurant not found' });

    const params: any[] = [rId];
    const conditions: string[] = ['restaurant_id = $1', 'is_available = true'];

    if (veg_type) { params.push(veg_type); conditions.push(`veg_type = $${params.length}`); }
    if (jain_friendly === 'true') conditions.push('jain_friendly = true');
    if (max_price) { params.push(Number(max_price)); conditions.push(`price <= $${params.length}`); }
    if (spice_level) { params.push(Number(spice_level)); conditions.push(`spice_level <= $${params.length}`); }
    if (allergen_free) {
      const allergens = (allergen_free as string).split(',').map(a => a.trim());
      params.push(allergens);
      conditions.push(`NOT (allergens && $${params.length}::text[])`);
    }

    const dishes = await query(
      `SELECT * FROM dishes WHERE ${conditions.join(' AND ')} ORDER BY rating DESC`,
      params
    );
    res.json({ restaurant_id: rId, is_open: (r as any).is_open, dishes });
  } catch (err) { next(err); }
}
