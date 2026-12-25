import { Request, Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { query, queryOne } from '../config/database';

export async function register(req: Request, res: Response, next: NextFunction) {
  try {
    const { email, password, name, phone, city, diet, allergens } = req.body;
    if (!email || !password || !name) {
      return res.status(400).json({ error: 'email, password, name are required' });
    }
    const existing = await queryOne('SELECT id FROM users WHERE email=$1', [email]);
    if (existing) return res.status(409).json({ error: 'Email already registered' });

    const hash = await bcrypt.hash(password, 12);
    const rows = await query<{ id: string }>(
      `INSERT INTO users (email, password_hash, name, phone, city, diet, allergens)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
      [email, hash, name, phone ?? null, city ?? null,
       diet ?? 'nonveg', allergens ?? []]
    );
    const userId = rows[0].id;
    const token = jwt.sign({ userId }, process.env.JWT_SECRET!, {
      expiresIn: (process.env.JWT_EXPIRES_IN ?? '7d') as any,
    });
    res.status(201).json({ token, userId });
  } catch (err) { next(err); }
}

export async function login(req: Request, res: Response, next: NextFunction) {
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ error: 'email and password required' });
    const user = await queryOne<{ id: string; password_hash: string }>(
      'SELECT id, password_hash FROM users WHERE email=$1', [email]
    );
    if (!user) return res.status(401).json({ error: 'Invalid credentials' });
    const ok = await bcrypt.compare(password, user.password_hash);
    if (!ok) return res.status(401).json({ error: 'Invalid credentials' });
    const token = jwt.sign({ userId: user.id }, process.env.JWT_SECRET!, {
      expiresIn: (process.env.JWT_EXPIRES_IN ?? '7d') as any,
    });
    res.json({ token, userId: user.id });
  } catch (err) { next(err); }
}

export async function getProfile(req: any, res: Response, next: NextFunction) {
  try {
    const user = await queryOne(
      `SELECT id,email,name,phone,city,diet,allergens,address,lat,lng,
              role, restaurant_id, vehicle, created_at
       FROM users WHERE id=$1`,
      [req.userId]
    );
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json(user);
  } catch (err) { next(err); }
}

export async function updateProfile(req: any, res: Response, next: NextFunction) {
  try {
    const { name, phone, city, diet, allergens, address, lat, lng } = req.body;
    const rows = await query(
      `UPDATE users SET name=COALESCE($1,name), phone=COALESCE($2,phone),
       city=COALESCE($3,city), diet=COALESCE($4,diet),
       allergens=COALESCE($5,allergens), address=COALESCE($6,address),
       lat=COALESCE($7,lat), lng=COALESCE($8,lng), updated_at=NOW()
       WHERE id=$9 RETURNING id,email,name,phone,city,diet,allergens`,
      [name, phone, city, diet, allergens, address, lat, lng, req.userId]
    );
    res.json(rows[0]);
  } catch (err) { next(err); }
}
