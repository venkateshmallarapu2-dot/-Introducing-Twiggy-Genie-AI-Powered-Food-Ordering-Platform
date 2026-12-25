import { Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import { query, queryOne } from '../config/database';
import { AuthRequest } from '../middleware/auth';

// ── Profile ──────────────────────────────────────────────────────────────────

export async function updateSettings(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const { name, phone, city, diet, allergens, address, lat, lng,
            notification_order, notification_promo, language } = req.body;

    const rows = await query(
      `UPDATE users SET
        name             = COALESCE($1, name),
        phone            = COALESCE($2, phone),
        city             = COALESCE($3, city),
        diet             = COALESCE($4, diet),
        allergens        = COALESCE($5, allergens),
        address          = COALESCE($6, address),
        lat              = COALESCE($7, lat),
        lng              = COALESCE($8, lng),
        notification_order = COALESCE($9,  notification_order),
        notification_promo = COALESCE($10, notification_promo),
        language           = COALESCE($11, language),
        updated_at         = NOW()
       WHERE id=$12
       RETURNING id, email, name, phone, city, diet, allergens, address,
                 notification_order, notification_promo, language`,
      [name, phone, city, diet, allergens, address, lat, lng,
       notification_order, notification_promo, language, req.userId]
    );
    res.json(rows[0]);
  } catch (err) { next(err); }
}

export async function changePassword(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const { current_password, new_password } = req.body;
    if (!current_password || !new_password) {
      return res.status(400).json({ error: 'current_password and new_password are required' });
    }
    if (new_password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters' });
    }
    const user = await queryOne<{ password_hash: string }>(
      'SELECT password_hash FROM users WHERE id=$1', [req.userId]
    );
    if (!user) return res.status(404).json({ error: 'User not found' });
    const ok = await bcrypt.compare(current_password, user.password_hash);
    if (!ok) return res.status(400).json({ error: 'Current password is incorrect' });
    const hash = await bcrypt.hash(new_password, 12);
    await query('UPDATE users SET password_hash=$1, updated_at=NOW() WHERE id=$2', [hash, req.userId]);
    res.json({ ok: true, message: 'Password updated successfully' });
  } catch (err) { next(err); }
}

// ── Saved Addresses ───────────────────────────────────────────────────────────

export async function listAddresses(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const rows = await query(
      'SELECT * FROM saved_addresses WHERE user_id=$1 ORDER BY is_default DESC, created_at DESC',
      [req.userId]
    );
    res.json(rows);
  } catch (err) { next(err); }
}

export async function addAddress(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const { label, address, lat, lng, is_default } = req.body;
    if (!label || !address) return res.status(400).json({ error: 'label and address required' });
    if (is_default) {
      await query('UPDATE saved_addresses SET is_default=false WHERE user_id=$1', [req.userId]);
    }
    const rows = await query(
      `INSERT INTO saved_addresses (user_id, label, address, lat, lng, is_default)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [req.userId, label, address, lat ?? null, lng ?? null, is_default ?? false]
    );
    res.status(201).json(rows[0]);
  } catch (err) { next(err); }
}

export async function updateAddress(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const { label, address, lat, lng, is_default } = req.body;
    if (is_default) {
      await query('UPDATE saved_addresses SET is_default=false WHERE user_id=$1', [req.userId]);
    }
    const rows = await query(
      `UPDATE saved_addresses SET
         label=COALESCE($1,label), address=COALESCE($2,address),
         lat=COALESCE($3,lat), lng=COALESCE($4,lng),
         is_default=COALESCE($5,is_default)
       WHERE id=$6 AND user_id=$7 RETURNING *`,
      [label, address, lat, lng, is_default, req.params.id, req.userId]
    );
    if (!rows.length) return res.status(404).json({ error: 'Address not found' });
    res.json(rows[0]);
  } catch (err) { next(err); }
}

export async function deleteAddress(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    await query('DELETE FROM saved_addresses WHERE id=$1 AND user_id=$2', [req.params.id, req.userId]);
    res.json({ ok: true });
  } catch (err) { next(err); }
}
