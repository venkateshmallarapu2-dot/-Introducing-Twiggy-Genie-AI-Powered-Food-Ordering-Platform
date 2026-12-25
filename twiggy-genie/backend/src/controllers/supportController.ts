import { Response, NextFunction } from 'express';
import { query } from '../config/database';
import { AuthRequest } from '../middleware/auth';

const CATEGORIES = [
  'order_issue', 'payment_refund', 'missing_food', 'wrong_food',
  'delivery_delay', 'cancellation', 'other'
];

export async function createTicket(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const { category, subject, message, order_id, contact_email } = req.body;
    if (!subject || !message) {
      return res.status(400).json({ error: 'subject and message are required' });
    }
    if (category && !CATEGORIES.includes(category)) {
      return res.status(400).json({ error: `category must be one of: ${CATEGORIES.join(', ')}` });
    }
    const rows = await query<any>(
      `INSERT INTO support_tickets (user_id, order_id, category, subject, message, contact_email)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING id, category, subject, status, created_at`,
      [req.userId, order_id ?? null, category ?? 'other', subject, message, contact_email ?? null]
    );
    res.status(201).json(rows[0]);
  } catch (err) { next(err); }
}

export async function listTickets(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const rows = await query(
      `SELECT id, category, subject, message, status, reply, created_at, updated_at
       FROM support_tickets WHERE user_id=$1 ORDER BY created_at DESC LIMIT 50`,
      [req.userId]
    );
    res.json(rows);
  } catch (err) { next(err); }
}
