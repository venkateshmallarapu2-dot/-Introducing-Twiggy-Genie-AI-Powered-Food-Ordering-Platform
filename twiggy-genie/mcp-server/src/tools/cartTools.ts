import { z } from 'zod';
import { apiCall } from '../utils/apiClient';

export const addToCartSchema = z.object({
  dish_id: z.string().describe('Dish ID, e.g. D0001'),
  quantity: z.number().int().min(1).default(1),
});

export const updateCartSchema = z.object({
  dish_id: z.string(),
  quantity: z.number().int().min(0).describe('Set to 0 to remove'),
});

export async function addToCart(params: z.infer<typeof addToCartSchema>, token: string) {
  const result = await apiCall('POST', '/cart/items', token, params);
  if (!result.ok) throw new Error(result.data?.error ?? 'Failed to add to cart');
  return result.data;
}

export async function viewCart(token: string) {
  const result = await apiCall('GET', '/cart', token);
  if (!result.ok) throw new Error(result.data?.error ?? 'Failed to view cart');
  return result.data;
}

export async function updateCart(params: z.infer<typeof updateCartSchema>, token: string) {
  const result = await apiCall('PUT', '/cart/items', token, params);
  if (!result.ok) throw new Error(result.data?.error ?? 'Failed to update cart');
  return result.data;
}

export async function clearCart(token: string) {
  const result = await apiCall('DELETE', '/cart', token);
  if (!result.ok) throw new Error(result.data?.error ?? 'Failed to clear cart');
  return result.data;
}
