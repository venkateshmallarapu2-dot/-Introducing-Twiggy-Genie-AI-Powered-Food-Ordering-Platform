import { haversineKm, estimateDeliveryMinutes } from './distance';

/** Always returns a finite integer ETA; never NaN (smallint column). */
export function computeEtaMinutes(items: any[], user: any, restaurant: any): number {
  const prepValues = (items ?? [])
    .map(i => Number(i?.prep_minutes))
    .filter(n => Number.isFinite(n) && n > 0);
  const maxPrep = prepValues.length ? Math.max(...prepValues) : 20;

  const uLat = Number(user?.lat);
  const uLng = Number(user?.lng);
  const rLat = Number(restaurant?.lat);
  const rLng = Number(restaurant?.lng);

  const hasCoords = [uLat, uLng, rLat, rLng].every(v => Number.isFinite(v) && v !== 0);
  if (!hasCoords) return Math.max(15, Math.round(maxPrep + 15));

  const dist = haversineKm(uLat, uLng, rLat, rLng);
  const eta = estimateDeliveryMinutes(maxPrep, dist);
  return Number.isFinite(eta) && eta > 0 ? Math.round(eta) : Math.max(15, Math.round(maxPrep + 15));
}
