import { Response, NextFunction } from 'express';
import { query, queryOne } from '../config/database';
import { AuthRequest } from '../middleware/auth';
import { checkDishSafety } from '../utils/guards';

async function getOrCreateCart(userId: string) {
  let cart = await queryOne<{ id: string; restaurant_id: string | null }>(
    'SELECT id, restaurant_id FROM carts WHERE user_id=$1', [userId]
  );
  if (!cart) {
    const rows = await query<{ id: string; restaurant_id: string | null }>(
      'INSERT INTO carts (user_id) VALUES ($1) RETURNING id, restaurant_id', [userId]
    );
    cart = rows[0];
  }
  return cart;
}

export async function viewCart(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const cart = await queryOne<{ id: string; restaurant_id: string }>(
      'SELECT id, restaurant_id FROM carts WHERE user_id=$1', [req.userId]
    );
    if (!cart) return res.json({ items: [], subtotal: 0, restaurant_id: null });

    const items = await query(
      `SELECT ci.id, ci.dish_id, d.name, d.veg_type, d.jain_friendly, d.spice_level, d.allergens,
              ci.quantity, ci.unit_price, (ci.quantity * ci.unit_price) AS line_total,
              d.prep_minutes, d.image_url
       FROM cart_items ci
       JOIN dishes d ON d.id = ci.dish_id
       WHERE ci.cart_id = $1`,
      [cart.id]
    );
    const subtotal = items.reduce((s, i: any) => s + Number(i.line_total), 0);
    res.json({ cart_id: cart.id, restaurant_id: cart.restaurant_id, items, subtotal });
  } catch (err) { next(err); }
}

export async function addToCart(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const { dish_id, quantity = 1 } = req.body;
    if (!dish_id) return res.status(400).json({ error: 'dish_id is required' });

    // Fetch dish + restaurant
    const dish = await queryOne<any>(
      `SELECT d.*, r.is_open, r.id as rid FROM dishes d
       JOIN restaurants r ON r.id = d.restaurant_id WHERE d.id=$1`, [dish_id]
    );
    if (!dish) return res.status(404).json({ error: 'Dish not found' });
    if (!dish.is_open) return res.status(400).json({ error: 'Restaurant is currently closed' });
    if (!dish.is_available) return res.status(400).json({ error: 'Dish is currently unavailable' });

    // Safety guardrails
    const user = await queryOne<{ diet: string; allergens: string[] }>(
      'SELECT diet, allergens FROM users WHERE id=$1', [req.userId]
    );
    if (user) {
      const reason = checkDishSafety(dish, user.diet as any, user.allergens ?? []);
      if (reason) return res.status(400).json({ error: reason, guard_violation: true });
    }

    const cart = await getOrCreateCart(req.userId!);

    // If cart has items from a different restaurant, reject
    if (cart.restaurant_id && cart.restaurant_id !== dish.rid) {
      return res.status(400).json({
        error: 'Your cart has items from another restaurant. Clear the cart first.',
        current_restaurant_id: cart.restaurant_id,
      });
    }

    // Set restaurant on cart
    await query('UPDATE carts SET restaurant_id=$1, updated_at=NOW() WHERE id=$2', [dish.rid, cart.id]);

    // Upsert cart item
    const rows = await query<any>(
      `INSERT INTO cart_items (cart_id, dish_id, quantity, unit_price)
       VALUES ($1,$2,$3,$4)
       ON CONFLICT (cart_id, dish_id)
       DO UPDATE SET quantity = cart_items.quantity + EXCLUDED.quantity, 
       unit_price = EXCLUDED.unit_price
       RETURNING *`,
      [cart.id, dish_id, quantity, dish.price]
    );
    res.status(200).json({ message: 'Added to cart', item: rows[0] });
  } catch (err) { next(err); }
}

export async function updateCartItem(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const { dish_id, quantity } = req.body;
    if (!dish_id || quantity == null) return res.status(400).json({ error: 'dish_id and quantity required' });

    const cart = await queryOne<{ id: string }>('SELECT id FROM carts WHERE user_id=$1', [req.userId]);
    if (!cart) return res.status(404).json({ error: 'Cart not found' });

    if (quantity <= 0) {
      await query('DELETE FROM cart_items WHERE cart_id=$1 AND dish_id=$2', [cart.id, dish_id]);
      return res.json({ message: 'Item removed' });
    }
    const rows = await query(
      'UPDATE cart_items SET quantity=$1 WHERE cart_id=$2 AND dish_id=$3 RETURNING *',
      [quantity, cart.id, dish_id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Item not in cart' });
    res.json({ message: 'Updated', item: rows[0] });
  } catch (err) { next(err); }
}

export async function clearCart(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const cart = await queryOne<{ id: string }>('SELECT id FROM carts WHERE user_id=$1', [req.userId]);
    if (!cart) return res.json({ message: 'Cart already empty' });
    await query('DELETE FROM cart_items WHERE cart_id=$1', [cart.id]);
    await query('UPDATE carts SET restaurant_id=NULL WHERE id=$1', [cart.id]);
    res.json({ message: 'Cart cleared' });
  } catch (err) { next(err); }
}
