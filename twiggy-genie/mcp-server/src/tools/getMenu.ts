import { z } from 'zod';
import { apiCall } from '../utils/apiClient';

export const getMenuSchema = z.object({
  restaurant_id: z.string().describe('Restaurant ID, e.g. R001'),
  veg_type: z.enum(['veg','egg','nonveg']).optional(),
  jain_friendly: z.boolean().optional(),
  max_price: z.number().optional().describe('Maximum dish price in INR'),
  spice_level: z.number().int().min(1).max(5).optional().describe('Max spice level (1=mild, 5=very hot)'),
  allergen_free: z.string().optional().describe('Comma-separated allergens to exclude, e.g. peanut,dairy'),
});

export async function getMenu(params: z.infer<typeof getMenuSchema>, token: string) {
  const qs = new URLSearchParams();
  if (params.veg_type) qs.set('veg_type', params.veg_type);
  if (params.jain_friendly) qs.set('jain_friendly', 'true');
  if (params.max_price) qs.set('max_price', String(params.max_price));
  if (params.spice_level) qs.set('spice_level', String(params.spice_level));
  if (params.allergen_free) qs.set('allergen_free', params.allergen_free);

  const result = await apiCall('GET', `/restaurants/${params.restaurant_id}/menu?${qs}`, token);
  if (!result.ok) throw new Error(result.data?.error ?? 'Failed to get menu');
  return result.data;
}
