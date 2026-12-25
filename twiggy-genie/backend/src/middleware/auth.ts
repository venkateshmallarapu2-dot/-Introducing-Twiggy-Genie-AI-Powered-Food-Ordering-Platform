import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { queryOne } from '../config/database';

export interface AuthRequest extends Request {
  userId?: string;
  userDiet?: string;
  userAllergens?: string[];
  userRole?: string;
  userRestaurantId?: string | null;
}

interface JwtPayload { userId: string; }

export function authenticate(req: AuthRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Missing or invalid Authorization header' });
  }
  const token = header.slice(7);
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET!) as JwtPayload;
    req.userId = payload.userId;
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

export async function attachUser(req: AuthRequest, res: Response, next: NextFunction) {
  if (!req.userId) return next();
  const user = await queryOne<{ diet: string; allergens: string[] }>(
    'SELECT diet, allergens FROM users WHERE id = $1', [req.userId]
  );
  if (user) {
    req.userDiet = user.diet;
    req.userAllergens = user.allergens ?? [];
  }
  next();
}

/** Loads role context; use after authenticate. */
export async function loadRole(req: AuthRequest, res: Response, next: NextFunction) {
  const user = await queryOne<{ role: string; restaurant_id: string | null }>(
    'SELECT role, restaurant_id FROM users WHERE id = $1', [req.userId]
  );
  if (!user) return res.status(401).json({ error: 'User not found' });
  req.userRole = user.role;
  req.userRestaurantId = user.restaurant_id;
  next();
}

/** Route factory: requireRole('restaurant') / requireRole('rider') */
export function requireRole(role: 'restaurant' | 'rider') {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (req.userRole !== role) {
      return res.status(403).json({ error: `This action requires a ${role} account` });
    }
    next();
  };
}
