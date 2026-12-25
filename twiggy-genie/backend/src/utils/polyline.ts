/**
 * OSRM helpers for the backend rider simulation.
 * Decodes Google-encoded polylines and fetches a road route from the public
 * OSRM demo server (no API key). All failures degrade to straight-line
 * interpolation so the simulation never breaks the order flow.
 */

export interface Pt { lat: number; lng: number; }

/** Decode a Google/OSRM encoded polyline (precision 5). */
export function decodePoly(encoded: string): Pt[] {
  const pts: Pt[] = [];
  let index = 0, lat = 0, lng = 0;
  while (index < encoded.length) {
    let b: number, shift = 0, result = 0;
    do { b = encoded.charCodeAt(index++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
    lat += (result & 1) ? ~(result >> 1) : result >> 1;
    shift = 0; result = 0;
    do { b = encoded.charCodeAt(index++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
    lng += (result & 1) ? ~(result >> 1) : result >> 1;
    pts.push({ lat: lat / 1e5, lng: lng / 1e5 });
  }
  return pts;
}

/** Thin an OSRM polyline so updates stay light (keeps shape via even sampling). */
function thin(pts: Pt[], max = 120): Pt[] {
  if (pts.length <= max) return pts;
  const out: Pt[] = [];
  const step = (pts.length - 1) / (max - 1);
  for (let i = 0; i < max; i++) out.push(pts[Math.round(i * step)]);
  return out;
}

/** Fetch an actual road route (restaurant → customer) from OSRM. */
export async function fetchRoadRoute(
  origin: Pt,
  dest: Pt,
  timeoutMs = 8000
): Promise<Pt[] | null> {
  if (![origin.lat, origin.lng, dest.lat, dest.lng].every(Number.isFinite)) return null;
  if (Math.abs(origin.lat - dest.lat) < 1e-6 && Math.abs(origin.lng - dest.lng) < 1e-6) return null;

  const url =
    `https://router.project-osrm.org/route/v1/driving/` +
    `${origin.lng},${origin.lat};${dest.lng},${dest.lat}` +
    `?overview=full&geometries=polyline&steps=false`;

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    const resp = await fetch(url, { signal: ctrl.signal });
    clearTimeout(timer);
    if (!resp.ok) return null;
    const json: any = await resp.json();
    const geom: string | undefined = json?.routes?.[0]?.geometry;
    if (!geom) return null;
    const pts = thin(decodePoly(geom));
    return pts.length >= 2 ? pts : null;
  } catch {
    return null;
  }
}

/** Positions interpolated along a polyline for a given progress fraction. */
export function pointAtProgress(pts: Pt[], t: number): Pt {
  const clamped = Math.max(0, Math.min(1, t));
  const idx = clamped * (pts.length - 1);
  const i = Math.floor(idx);
  const f = idx - i;
  const a = pts[i], b = pts[Math.min(pts.length - 1, i + 1)];
  return { lat: a.lat + (b.lat - a.lat) * f, lng: a.lng + (b.lng - a.lng) * f };
}
