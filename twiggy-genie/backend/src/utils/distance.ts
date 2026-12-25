/** Haversine distance in km */
export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) *
    Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** Rough delivery ETA in minutes: prep + travel (avg 20 km/h in city) */
export function estimateDeliveryMinutes(prepMinutes: number, distanceKm: number): number {
  const travelMinutes = Math.ceil((distanceKm / 20) * 60);
  return prepMinutes + travelMinutes;
}
