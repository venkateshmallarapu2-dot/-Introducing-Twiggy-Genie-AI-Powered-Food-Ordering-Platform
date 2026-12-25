import { z } from 'zod';
import { apiCall } from '../utils/apiClient';

export const listOrdersSchema = z.object({
  limit: z.number().int().min(1).max(20).default(5)
    .describe('Maximum number of orders to return (default 5, max 20)'),
  status: z.string().optional()
    .describe('Filter by status, e.g. PLACED, PREPARING, DELIVERED, CANCELLED'),
});

export async function listOrders(params: z.infer<typeof listOrdersSchema>, token: string) {
  const qs = new URLSearchParams();
  qs.set('limit', String(params.limit ?? 5));
  if (params.status) qs.set('status', params.status);
  const result = await apiCall('GET', `/orders?${qs}`, token);
  if (!result.ok) throw new Error(result.data?.error ?? 'Failed to list orders');
  // Return the most-recent orders array directly (backend returns plain array)
  const orders = Array.isArray(result.data) ? result.data : (result.data?.orders ?? []);
  return orders;
}

export const previewOrderSchema = z.object({
  promo_code: z.string().optional().describe('Optional offer/promo code to apply at checkout'),
});

export const placeOrderSchema = z.object({
  confirmation_id: z.string().uuid().describe('Confirmation ID returned by preview_order'),
  delivery_address: z.string().optional().describe('Full address string'),
  house_number: z.string().optional().describe('House / flat / door number'),
  street: z.string().optional().describe('Street or road name'),
  area: z.string().optional().describe('Area or locality'),
  landmark: z.string().optional().describe('Nearby landmark'),
  contact_phone: z.string().optional().describe('10-digit mobile number'),
  delivery_instructions: z.string().optional().describe('Note for the rider'),
  payment_method: z.enum(['UPI', 'GOOGLE_PAY', 'PHONEPE', 'CARD', 'NET_BANKING', 'COD'])
    .optional().default('COD').describe('Payment method. Online methods are simulated; COD is always available.'),
  confirmed_high_value: z.boolean().optional().describe(
    'Must be true when the order total exceeds ₹2,000 and the user has explicitly confirmed.'
  ),
});

export const trackOrderSchema = z.object({
  order_id: z.string().uuid(),
});

export const cancelOrderSchema = z.object({
  order_id: z.string().uuid(),
  // Backend allows cancellation in PLACED, CONFIRMED, or ACCEPTED status.
});

export async function previewOrder(params: any, token: string) {
  const result = await apiCall('POST', '/orders/preview', token, params ?? {});
  if (!result.ok) throw new Error(result.data?.error ?? 'Failed to preview order');
  return result.data;
}

export async function placeOrder(params: z.infer<typeof placeOrderSchema>, token: string) {
  const result = await apiCall('POST', '/orders', token, params);
  if (!result.ok) throw new Error(result.data?.error ?? 'Failed to place order');
  return result.data;
}

export async function trackOrder(params: z.infer<typeof trackOrderSchema>, token: string) {
  // For MCP, return the latest order status (not SSE stream)
  const result = await apiCall('GET', `/orders/${params.order_id}`, token);
  if (!result.ok) throw new Error(result.data?.error ?? 'Failed to track order');
  return result.data;
}

export async function cancelOrder(params: z.infer<typeof cancelOrderSchema>, token: string) {
  const result = await apiCall('DELETE', `/orders/${params.order_id}`, token);
  if (!result.ok) throw new Error(result.data?.error ?? 'Failed to cancel order');
  return result.data;
}
