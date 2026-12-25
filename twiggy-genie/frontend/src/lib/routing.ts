/**
 * OSRM routing client — uses the public demo server.
 * No API key required. Free for non-commercial use.
 * Docs: https://project-osrm.org/docs/v5.5.1/api/
 *
 * Falls back to haversine estimate on failure.
 */

export interface LatLng { lat: number; lng: number; }

export interface OsrmResult {
  points: LatLng[];          // decoded polyline waypoints
  distance_km: number;       // actual road distance
  duration_min: number;      // OSRM travel time in minutes
  source: 'osrm' | 'estimate';
}

/** Decode Google-encoded polyline (OSRM returns encoded polyline). */
function decodePoly(encoded: string): LatLng[] {
  const pts: LatLng[] = [];
  let index = 0, lat = 0, lng = 0;
  while (index < encoded.length) {
    let b, shift = 0, result = 0;
    do { b = encoded.charCodeAt(index++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
    lat += (result & 1) ? ~(result >> 1) : result >> 1;
    shift = 0; result = 0;
    do { b = encoded.charCodeAt(index++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
    lng += (result & 1) ? ~(result >> 1) : result >> 1;
    pts.push({ lat: lat / 1e5, lng: lng / 1e5 });
  }
  return pts;
}

function haversineKm(a: LatLng, b: LatLng): number {
  const R = 6371, dLat = (b.lat - a.lat) * Math.PI / 180, dLng = (b.lng - a.lng) * Math.PI / 180;
  const x = Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * Math.PI / 180) * Math.cos(b.lat * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
}

/** Fallback: straight-line distance + rough 30 km/h average speed */
function estimateFallback(a: LatLng, b: LatLng): OsrmResult {
  const km = Math.round(haversineKm(a, b) * 10) / 10;
  return {
    points: [a, b],
    distance_km: km,
    duration_min: Math.max(5, Math.round((km / 30) * 60)),
    source: 'estimate',
  };
}

/** Fetch road route from OSRM public demo server. */
export async function fetchOsrmRoute(
  origin: LatLng,
  dest: LatLng,
  timeoutMs = 8000
): Promise<OsrmResult> {
  // Skip if coords are identical / zero
  if (
    !Number.isFinite(origin.lat) || !Number.isFinite(dest.lat) ||
    (Math.abs(origin.lat - dest.lat) < 1e-6 && Math.abs(origin.lng - dest.lng) < 1e-6)
  ) {
    return estimateFallback(origin, dest);
  }

  const url =
    `https://router.project-osrm.org/route/v1/driving/` +
    `${origin.lng},${origin.lat};${dest.lng},${dest.lat}` +
    `?overview=full&geometries=polyline&steps=false`;

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    const resp = await fetch(url, { signal: ctrl.signal });
    clearTimeout(timer);

    if (!resp.ok) return estimateFallback(origin, dest);
    const json = await resp.json();

    const route = json?.routes?.[0];
    if (!route) return estimateFallback(origin, dest);

    const points = route.geometry ? decodePoly(route.geometry) : [origin, dest];
    const distance_km = Math.round((route.distance / 1000) * 10) / 10;
    const duration_min = Math.max(1, Math.round(route.duration / 60));

    return { points, distance_km, duration_min, source: 'osrm' };
  } catch (err: any) {
    // Timeout or network error — silent fallback
    if (process.env.NODE_ENV !== 'production') {
      console.warn('[OSRM] fallback to estimate:', err?.message ?? err);
    }
    return estimateFallback(origin, dest);
  }
}
