import { z } from 'zod';
import { apiCall } from '../utils/apiClient';

export const searchRestaurantsSchema = z.object({
  city: z.string().optional().describe('City name (e.g. Bengaluru, Mumbai)'),
  cuisine: z.string().optional().describe('Cuisine type (e.g. South Indian, Chinese)'),
  q: z.string().optional().describe('Free text search over name and cuisine'),
  min_rating: z.number().min(1).max(5).optional(),
  is_open: z.boolean().optional().describe('Filter to only open restaurants'),
  page: z.number().int().min(1).default(1),
  limit: z.number().int().min(1).max(50).default(10),
});

export async function searchRestaurants(params: z.infer<typeof searchRestaurantsSchema>, token: string) {
  const qs = new URLSearchParams();
  if (params.city) qs.set('city', params.city);
  if (params.cuisine) qs.set('cuisine', params.cuisine);
  if (params.q) qs.set('q', params.q);
  if (params.min_rating) qs.set('min_rating', String(params.min_rating));
  if (params.is_open !== undefined) qs.set('is_open', String(params.is_open));
  qs.set('page', String(params.page ?? 1));
  qs.set('limit', String(params.limit ?? 10));

  const result = await apiCall('GET', `/restaurants?${qs}`, token);
  if (!result.ok) throw new Error(result.data?.error ?? 'Failed to search restaurants');
  return result.data;
}
