'use client';
/**
 * RouteMap — Zomato-style real-time live rider tracking on Google Maps / Leaflet/OSM
 *
 * ✅ Bike icon snapped to the OSRM road route
 * ✅ easeInOutQuad animation between every GPS fix (interval-matched duration)
 * ✅ Bike marker rotates toward travel direction (smooth bearing interpolation)
 * ✅ Orange remaining-route shrinks as rider advances; dark-blue traveled path
 * ✅ Live remaining distance + ETA recalculated on every GPS fix
 * ✅ Map camera auto-follows rider (panTo with animation)
 * ✅ Dynamic zoom: zooms in as rider approaches destination
 * ✅ Stale-GPS badge (> 60 s since last fix)
 * ✅ Works with Leaflet/OSM (no key) and Google Maps (key optional)
 * ✅ WebSocket / Socket.IO is the primary GPS channel (2–5 s cadence)
 * ✅ Animated progress bar showing % of route completed
 */
import { useEffect, useRef, useState } from 'react';
import { RouteInfo } from '../../types';
import { fetchOsrmRoute, LatLng } from '../../lib/routing';

declare global {
  interface Window { google?: any; __tgMapsLoading?: boolean; }
}

export interface RouteMapProps {
  restLat: number; restLng: number;
  destLat: number; destLng: number;
  restTitle?: string; restAddress?: string; destAddress?: string;
  rider?: { lat: number; lng: number; updated_at?: string } | null;
  followRider?: boolean;
  prepMinutes?: number;
  height?: number;
  onRouteInfo?: (info: RouteInfo) => void;
  onProgress?: (p: { remaining_km: number | null; eta_min: number | null }) => void;
}

// ── Google Maps loader ───────────────────────────────────────────────────────
function loadGoogleMaps(): Promise<boolean> {
  return new Promise(resolve => {
    const key = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
    if (!key) return resolve(false);
    if (window.google?.maps) return resolve(true);
    if (window.__tgMapsLoading) {
      const wait = () => window.google?.maps ? resolve(true) : setTimeout(wait, 200);
      return wait();
    }
    window.__tgMapsLoading = true;
    const s = document.createElement('script');
    s.src = `https://maps.googleapis.com/maps/api/js?key=${key}&v=weekly`;
    s.async = true;
    s.onload  = () => resolve(!!window.google?.maps);
    s.onerror = () => resolve(false);
    document.head.appendChild(s);
  });
}

// ── Geometry helpers ─────────────────────────────────────────────────────────
function haverKm(a: LatLng, b: LatLng): number {
  const R = 6371, dLat = (b.lat - a.lat) * Math.PI / 180, dLng = (b.lng - a.lng) * Math.PI / 180;
  const x = Math.sin(dLat/2)**2 + Math.cos(a.lat*Math.PI/180)*Math.cos(b.lat*Math.PI/180)*Math.sin(dLng/2)**2;
  return R * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1-x));
}
function cumulative(pts: LatLng[]): number[] {
  const c = [0];
  for (let i = 1; i < pts.length; i++) c.push(c[i-1] + haverKm(pts[i-1], pts[i]));
  return c;
}
function projectOnRoute(pts: LatLng[], cum: number[], p: LatLng): { point: LatLng; along: number } {
  let best = { point: pts[0], along: 0, d: Infinity };
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i+1];
    const dLat = b.lat - a.lat, dLng = b.lng - a.lng;
    const t = Math.max(0, Math.min(1, ((p.lat-a.lat)*dLat + (p.lng-a.lng)*dLng) / ((dLat*dLat + dLng*dLng) || 1)));
    const proj = { lat: a.lat + dLat*t, lng: a.lng + dLng*t };
    const d = haverKm(proj, p);
    if (d < best.d) best = { point: proj, along: cum[i] + t*(cum[i+1]-cum[i]), d };
  }
  return { point: best.point, along: best.along };
}
function sliceFrom(pts: LatLng[], cum: number[], fromKm: number): LatLng[] {
  const out: LatLng[] = [];
  for (let i = 0; i < pts.length; i++) {
    if (cum[i] >= fromKm) { out.push(pts[i]); continue; }
    if (i < pts.length-1 && cum[i+1] > fromKm) {
      const t = (fromKm - cum[i]) / ((cum[i+1]-cum[i]) || 1);
      out.push({ lat: pts[i].lat + (pts[i+1].lat - pts[i].lat)*t, lng: pts[i].lng + (pts[i+1].lng - pts[i].lng)*t });
    }
  }
  return out.length ? out : [pts[pts.length-1]];
}
function pointAt(pts: LatLng[], cum: number[], km: number): LatLng {
  if (km <= 0) return pts[0];
  for (let i = 0; i < pts.length-1; i++) {
    if (cum[i+1] >= km) {
      const t = (km - cum[i]) / ((cum[i+1]-cum[i]) || 1);
      return { lat: pts[i].lat + (pts[i+1].lat-pts[i].lat)*t, lng: pts[i].lng + (pts[i+1].lng-pts[i].lng)*t };
    }
  }
  return pts[pts.length-1];
}
/** Bearing (0° = North, clockwise) from a → b */
function bearing(a: LatLng, b: LatLng): number {
  const r = Math.PI / 180;
  const y = Math.sin((b.lng-a.lng)*r) * Math.cos(b.lat*r);
  const x = Math.cos(a.lat*r)*Math.sin(b.lat*r) - Math.sin(a.lat*r)*Math.cos(b.lat*r)*Math.cos((b.lng-a.lng)*r);
  return (Math.atan2(y, x) / r + 360) % 360;
}
/** Shortest-path interpolation between two bearings */
function lerpBearing(a: number, b: number, t: number): number {
  let diff = ((b - a + 540) % 360) - 180;
  return (a + diff * t + 360) % 360;
}
function easeInOutQuad(k: number): number {
  return k < 0.5 ? 2*k*k : -1 + (4-2*k)*k;
}

// ── Leaflet smooth animation ─────────────────────────────────────────────────
function animateLeafletMarker(
  markerRef: any,
  rRef: any,
  from: LatLng,
  to: LatLng,
  fromAlong: number,
  toAlong: number,
  fromBearing: number,
  toBearing: number,
  durationMs: number
) {
  const animId = ++rRef.animId;
  const t0 = performance.now();
  let prevPos = from;

  const tick = () => {
    if (animId !== rRef.animId || !markerRef?.setLatLng) return;
    const k = Math.min(1, (performance.now() - t0) / durationMs);
    const e = easeInOutQuad(k);

    let pos: LatLng;
    if (rRef.routePts && rRef.routeCum && Math.abs(toAlong - fromAlong) > 1e-9) {
      const along = fromAlong + (toAlong - fromAlong) * e;
      pos = pointAt(rRef.routePts, rRef.routeCum, Math.max(0, along));
    } else {
      pos = { lat: from.lat + (to.lat - from.lat)*e, lng: from.lng + (to.lng - from.lng)*e };
    }

    markerRef.setLatLng([pos.lat, pos.lng]);

    // Interpolate bearing smoothly
    const brg = lerpBearing(fromBearing, toBearing, e);
    rRef._lastBearing = brg;
    const el = markerRef.getElement?.();
    if (el) {
      const glyph = el.querySelector('.tg-rider-glyph') as HTMLElement | null;
      if (glyph) glyph.style.transform = `rotate(${brg}deg)`;
    }
    prevPos = pos;
    if (k < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  void prevPos; // silence unused var
}

// ── Google Maps smooth animation ─────────────────────────────────────────────
function animateGoogleMarker(
  marker: any,
  from: LatLng,
  to: LatLng,
  durationMs: number,
  animIdRef: { id: number }
) {
  const id = ++animIdRef.id;
  const t0 = performance.now();
  const tick = () => {
    if (animIdRef.id !== id) return;
    const k = Math.min(1, (performance.now() - t0) / durationMs);
    const e = easeInOutQuad(k);
    marker.setPosition({
      lat: from.lat + (to.lat - from.lat)*e,
      lng: from.lng + (to.lng - from.lng)*e,
    });
    if (k < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

// ── Rider icon HTML ──────────────────────────────────────────────────────────
function riderIconHtml(currentBearing = 0) {
  return `
    <div style="position:relative;display:flex;align-items:center;justify-content:center;
      width:52px;height:52px;border-radius:50%;
      background:linear-gradient(135deg,#B99857,#C6A76A,#DCC08E);
      box-shadow:0 4px 20px rgba(198,167,106,.60),0 0 0 2.5px rgba(255,253,247,.95),0 0 0 5px rgba(198,167,106,.20);
      cursor:pointer;z-index:1000;">
      <span class="tg-rider-glyph" style="display:inline-block;font-size:26px;
        will-change:transform;
        transition:transform .3s cubic-bezier(.2,.7,.3,1);
        transform:rotate(${currentBearing}deg);">🛵</span>
      <span style="position:absolute;inset:-10px;border-radius:50%;
        border:3px solid rgba(198,167,106,.5);
        animation:tgPulse 2s ease-out infinite;pointer-events:none;"></span>
      <span style="position:absolute;inset:-18px;border-radius:50%;
        border:2px solid rgba(198,167,106,.25);
        animation:tgPulse 2s ease-out .6s infinite;pointer-events:none;"></span>
    </div>
    <style>
      @keyframes tgPulse{
        0%{transform:scale(.6);opacity:.9}
        100%{transform:scale(1.9);opacity:0}
      }
    </style>`;
}

// ── Main component ───────────────────────────────────────────────────────────
export default function RouteMap(props: RouteMapProps) {
  const {
    restLat, restLng, destLat, destLng,
    restTitle = 'Restaurant', restAddress, destAddress,
    rider, followRider = false, prepMinutes = 0, height = 360,
    onRouteInfo, onProgress,
  } = props;

  const divRef = useRef<HTMLDivElement>(null);
  const refs = useRef<any>({
    map: null, L: null,
    riderMarker: null,
    riderPos:    null as LatLng | null,
    riderAlong:  0,
    riderBearing: 0,
    routeBase: null, routeRemaining: null,
    routePts:  null as LatLng[] | null,
    routeCum:  null as number[] | null,
    routeSpeedKmPerMin: 0.4,
    initialized: false,
    engine: null as 'leaflet'|'google'|null,
    animId: 0,
    googleAnimIdRef: { id: 0 },
    _lastBearing: 0,
    lastRiderUpdate: 0,
    totalRouteKm: 0,
  });

  const [engine,    setEngine]    = useState<'leaflet'|'google'|null>(null);
  const [routeInfo, setRouteInfo] = useState<RouteInfo | null>(null);
  const [liveInfo,  setLiveInfo]  = useState<{ remaining_km: number|null; eta_min: number|null }>({ remaining_km: null, eta_min: null });
  const [staleGps,  setStaleGps]  = useState(false);
  const [loading,   setLoading]   = useState(true);
  const [osrmRoute, setOsrmRoute] = useState<LatLng[] | null>(null);
  const [routeProgress, setRouteProgress] = useState(0); // 0–100 %

  const rest: LatLng = { lat: restLat, lng: restLng };
  const dest: LatLng = { lat: destLat, lng: destLng };

  // ── 1. OSRM route fetch ──────────────────────────────────────────────────
  useEffect(() => {
    let alive = true;
    fetchOsrmRoute(rest, dest).then(result => {
      if (!alive) return;
      setOsrmRoute(result.points);
      const totalEta = Math.round(result.duration_min + prepMinutes);
      const info: RouteInfo = { distance_km: result.distance_km, eta_min: totalEta, source: result.source };
      setRouteInfo(info);
      onRouteInfo?.(info);
      refs.current.routeSpeedKmPerMin =
        result.duration_min > 0 && result.distance_km > 0
          ? result.distance_km / result.duration_min : 0.4;
      refs.current.totalRouteKm = result.distance_km ?? 0;
      const p = { remaining_km: result.distance_km, eta_min: totalEta };
      setLiveInfo(p);
      onProgress?.(p);
    });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restLat, restLng, destLat, destLng, prepMinutes]);

  // ── 2. Store geometry + redraw route polylines ───────────────────────────
  useEffect(() => {
    if (!osrmRoute?.length) return;
    refs.current.routePts = osrmRoute;
    refs.current.routeCum = cumulative(osrmRoute);
    const { L, map, engine: eng } = refs.current;
    if (!map) return;
    if (eng === 'leaflet' && L) {
      refs.current.routeBase?.remove?.();
      refs.current.routeRemaining?.remove?.();
      // Traveled path (behind rider) — dark navy
      refs.current.routeBase = L.polyline(osrmRoute.map((p:LatLng) => [p.lat, p.lng]),
        { color:'#2C3E56', weight:4, opacity:0.5 }).addTo(map);
      // Remaining path (ahead of rider) — champagne gold
      refs.current.routeRemaining = L.polyline(osrmRoute.map((p:LatLng) => [p.lat, p.lng]),
        { color:'#C6A76A', weight:5.5, opacity:0.95, lineCap:'round', lineJoin:'round' }).addTo(map);
      refs.current.riderMarker?.bringToFront?.();
    } else if (eng === 'google') {
      refs.current.routeBase?.setMap?.(null);
      refs.current.routeRemaining?.setMap?.(null);
      refs.current.routeBase = new window.google.maps.Polyline({
        path: osrmRoute, strokeColor:'#2C3E56', strokeOpacity:0.5, strokeWeight:4, map,
      });
      refs.current.routeRemaining = new window.google.maps.Polyline({
        path: osrmRoute, strokeColor:'#C6A76A', strokeOpacity:0.95, strokeWeight:5.5, map,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [osrmRoute]);

  // ── 3. Init map once ─────────────────────────────────────────────────────
  useEffect(() => {
    if (refs.current.initialized || !divRef.current) return;
    refs.current.initialized = true;
    loadGoogleMaps().then(googleOk => {
      refs.current.engine = googleOk ? 'google' : 'leaflet';
      setEngine(googleOk ? 'google' : 'leaflet');
      setLoading(false);
      setTimeout(() => { googleOk ? initGoogle() : initLeaflet(); }, 60);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── 4. Rider GPS update — smooth animation + rotation + live info ────────
  useEffect(() => {
    if (!rider || !refs.current.map || !refs.current.riderMarker) return;
    const rawPos: LatLng = { lat: rider.lat, lng: rider.lng };
    const r = refs.current;
    const now = Date.now();

    // Animation duration matches actual GPS cadence (clamped 1–5 s)
    const elapsed = r.lastRiderUpdate > 0
      ? Math.min(5000, Math.max(1000, now - r.lastRiderUpdate))
      : 2500;
    r.lastRiderUpdate = now;

    if (r.engine === 'leaflet') {
      let target  = rawPos;
      let fromAlong = r.riderAlong;
      let toAlong   = fromAlong;

      if (r.routePts && r.routeCum) {
        const proj = projectOnRoute(r.routePts, r.routeCum, rawPos);
        target  = proj.point;
        toAlong = proj.along;

        // Update orange remaining-route polyline
        const remaining = sliceFrom(r.routePts, r.routeCum, Math.max(fromAlong, toAlong));
        r.routeRemaining?.setLatLngs(remaining.map((p:LatLng) => [p.lat, p.lng]));

        // Live ETA + remaining distance
        const totalKm = r.routeCum[r.routeCum.length-1] ?? 0;
        const remKm   = Math.max(0, totalKm - Math.max(fromAlong, toAlong));
        const remEta  = Math.max(1, Math.round(remKm / (r.routeSpeedKmPerMin || 0.4)));
        const prog    = { remaining_km: Math.round(remKm * 10) / 10, eta_min: remEta };
        setLiveInfo(prog);
        onProgress?.(prog);

        // Progress bar % (0 at restaurant, 100 at customer)
        const pct = totalKm > 0 ? Math.min(100, Math.round((Math.max(fromAlong, toAlong) / totalKm) * 100)) : 0;
        setRouteProgress(pct);
      }

      const from = r.riderPos ?? target;
      // Compute destination bearing for this GPS segment
      const toBearing = (from.lat !== target.lat || from.lng !== target.lng)
        ? bearing(from, target)
        : r.riderBearing;
      const fromBearing = r.riderBearing;

      animateLeafletMarker(r.riderMarker, r, from, target, fromAlong, toAlong, fromBearing, toBearing, elapsed);

      if (followRider) {
        // Dynamic zoom: zoom in as rider gets closer to destination
        const remKm = liveInfo.remaining_km ?? (r.totalRouteKm || 1);
        const targetZoom = remKm < 0.3 ? 17 : remKm < 0.8 ? 16 : remKm < 2 ? 15 : 14;
        r.map.setView([target.lat, target.lng], targetZoom, { animate: true, duration: 0.6 });
      }

      r.riderPos     = target;
      r.riderAlong   = toAlong;
      r.riderBearing = toBearing;
    } else if (r.engine === 'google') {
      const snapped = (r.routePts && r.routeCum)
        ? projectOnRoute(r.routePts, r.routeCum, rawPos).point : rawPos;
      const from = r.riderPos ?? snapped;
      animateGoogleMarker(r.riderMarker, from, snapped, elapsed, r.googleAnimIdRef);

      if (r.routePts && r.routeCum && r.routeRemaining) {
        const proj = projectOnRoute(r.routePts, r.routeCum, rawPos);
        const remaining = sliceFrom(r.routePts, r.routeCum, proj.along);
        r.routeRemaining.setPath(remaining);
        const totalKm = r.routeCum[r.routeCum.length-1] ?? 0;
        const remKm = Math.max(0, totalKm - proj.along);
        const remEta = Math.max(1, Math.round(remKm / (r.routeSpeedKmPerMin || 0.4)));
        const prog = { remaining_km: Math.round(remKm*10)/10, eta_min: remEta };
        setLiveInfo(prog);
        onProgress?.(prog);
        const pct = totalKm > 0 ? Math.min(100, Math.round((proj.along / totalKm) * 100)) : 0;
        setRouteProgress(pct);
      }

      if (followRider) {
        const remKm = liveInfo.remaining_km ?? 1;
        const targetZoom = remKm < 0.3 ? 17 : remKm < 0.8 ? 16 : remKm < 2 ? 15 : 14;
        r.map.setZoom(targetZoom);
        r.map.panTo(snapped);
      }
      r.riderPos = snapped;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rider]);

  // ── 5. Stale GPS badge ───────────────────────────────────────────────────
  useEffect(() => {
    if (!rider?.updated_at) { setStaleGps(false); return; }
    const check = () => setStaleGps((Date.now() - new Date(rider.updated_at!).getTime()) / 1000 > 60);
    check();
    const iv = setInterval(check, 10000);
    return () => clearInterval(iv);
  }, [rider?.updated_at]);

  // ── Leaflet initialiser ──────────────────────────────────────────────────
  function initLeaflet() {
    const el = divRef.current;
    if (!el) return;
    import('leaflet').then(async mod => {
      const L = mod.default;
      await import('leaflet/dist/leaflet.css');
      refs.current.L = L;

      const mid = { lat:(rest.lat+dest.lat)/2, lng:(rest.lng+dest.lng)/2 };
      const map = L.map(el, { zoomControl: true, attributionControl: true })
        .setView([mid.lat, mid.lng], 14);

      // Crisp OSM tiles
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(map);

      const pinIcon = (emoji: string, bg: string, size = 40) =>
        L.divIcon({
          className: '',
          html: `<div style="display:flex;align-items:center;justify-content:center;
            width:${size}px;height:${size}px;border-radius:50%;background:${bg};
            box-shadow:0 2px 12px rgba(0,0,0,.35);font-size:${Math.round(size*.46)}px;
            border:2.5px solid rgba(255,255,255,.92);">${emoji}</div>`,
          iconSize: [size, size], iconAnchor: [size/2, size/2], popupAnchor: [0, -(size/2+4)],
        });

      const makeRiderIcon = () => L.divIcon({
        className: '',
        html: riderIconHtml(refs.current._lastBearing ?? 0),
        iconSize: [52, 52], iconAnchor: [26, 26], popupAnchor: [0, -30],
      });

      L.marker([rest.lat, rest.lng], { icon: pinIcon('🍽️','rgba(255,247,237,.95)', 42) })
        .addTo(map).bindPopup(`<b style="color:#C6A76A">${restTitle}</b>${restAddress ? `<br><small>${restAddress}</small>` : ''}<br><small style="color:#8B8574">Pickup point</small>`);

      L.marker([dest.lat, dest.lng], { icon: pinIcon('🏠','rgba(250,248,242,.95)', 42) })
        .addTo(map).bindPopup(`<b style="color:#C6A76A">Your location</b>${destAddress ? `<br><small>${destAddress}</small>` : ''}`);

      const riderMarker = L.marker([rest.lat, rest.lng], { icon: makeRiderIcon(), zIndexOffset: 2000 })
        .addTo(map).bindPopup('<b style="color:#C6A76A">Delivery partner</b><br><small>Live GPS tracking</small>');
      refs.current.riderMarker = riderMarker;
      refs.current.riderPos    = { ...rest };
      refs.current.riderAlong  = 0;
      refs.current.riderBearing = 0;
      refs.current.map = map;

      if (osrmRoute?.length) {
        refs.current.routePts = osrmRoute;
        refs.current.routeCum = cumulative(osrmRoute);
        refs.current.routeBase = L.polyline(osrmRoute.map((p:LatLng) => [p.lat, p.lng]),
          { color:'#2C3E56', weight:4, opacity:0.5 }).addTo(map);
        refs.current.routeRemaining = L.polyline(osrmRoute.map((p:LatLng) => [p.lat, p.lng]),
          { color:'#C6A76A', weight:5.5, opacity:0.95, lineCap:'round', lineJoin:'round' }).addTo(map);
      } else {
        refs.current.routeRemaining = L.polyline(
          [[rest.lat, rest.lng],[dest.lat, dest.lng]],
          { color:'#C6A76A', weight:4, opacity:0.7, dashArray:'9 11' }).addTo(map);
      }
      (riderMarker as any).bringToFront?.();
      map.fitBounds(L.latLngBounds([[rest.lat, rest.lng],[dest.lat, dest.lng]]).pad(0.32), { maxZoom: 15 });
    }).catch(console.error);
  }

  // ── Google Maps initialiser ──────────────────────────────────────────────
  function initGoogle() {
    const g = window.google; const el = divRef.current;
    if (!g?.maps || !el) return;

    const map = new g.maps.Map(el, {
      center: { lat:(rest.lat+dest.lat)/2, lng:(rest.lng+dest.lng)/2 },
      zoom: 14, streetViewControl: false, mapTypeControl: false,
      gestureHandling: 'cooperative',
      styles: [
        { featureType:'poi', stylers:[{ visibility:'off' }] },
        { featureType:'transit', stylers:[{ visibility:'off' }] },
        { elementType:'geometry', stylers:[{ color:'#1a2a40' }] },
        { elementType:'labels.text.fill', stylers:[{ color:'#8b9db6' }] },
        { featureType:'road', elementType:'geometry', stylers:[{ color:'#213553' }] },
        { featureType:'road.highway', elementType:'geometry', stylers:[{ color:'#2c4a6e' }] },
      ],
    });

    const svgPin = (emoji: string, bg: string) =>
      'data:image/svg+xml;base64,' + btoa(
        `<svg xmlns="http://www.w3.org/2000/svg" width="42" height="42">` +
        `<circle cx="21" cy="21" r="20" fill="${bg}" stroke="rgba(255,255,255,.92)" stroke-width="2.5"/>` +
        `<text x="21" y="28" text-anchor="middle" font-size="20">${emoji}</text></svg>`
      );

    new g.maps.Marker({ position: rest, map, title: restTitle,
      icon:{ url:svgPin('🍽️','#FAF8F2'), scaledSize:new g.maps.Size(42,42), anchor:new g.maps.Point(21,21) }});
    new g.maps.Marker({ position: dest, map, title: 'Your location',
      icon:{ url:svgPin('🏠','#FAF8F2'), scaledSize:new g.maps.Size(42,42), anchor:new g.maps.Point(21,21) }});

    const riderSvg = 'data:image/svg+xml;base64,' + btoa(
      `<svg xmlns="http://www.w3.org/2000/svg" width="56" height="56">` +
      `<defs><radialGradient id="g"><stop offset="0%" stop-color="#DCC08E"/><stop offset="100%" stop-color="#B99857"/></radialGradient></defs>` +
      `<circle cx="28" cy="28" r="26" fill="url(#g)" stroke="white" stroke-width="3"/>` +
      `<text x="28" y="37" text-anchor="middle" font-size="28">🛵</text></svg>`
    );
    refs.current.riderMarker = new g.maps.Marker({
      position: rest, map, zIndex: 2000, title: 'Delivery partner',
      icon: { url:riderSvg, scaledSize:new g.maps.Size(56,56), anchor:new g.maps.Point(28,28) },
    });
    refs.current.riderPos  = { ...rest };
    refs.current.map = map;

    if (osrmRoute?.length) {
      refs.current.routePts = osrmRoute;
      refs.current.routeCum = cumulative(osrmRoute);
      refs.current.routeBase = new g.maps.Polyline({
        path: osrmRoute, strokeColor:'#2C3E56', strokeOpacity:0.5, strokeWeight:4, map,
      });
      refs.current.routeRemaining = new g.maps.Polyline({
        path: osrmRoute, strokeColor:'#C6A76A', strokeOpacity:0.95, strokeWeight:5.5, map,
      });
    }
    map.fitBounds(new g.maps.LatLngBounds(rest, dest));
  }

  // The displayed info prefers live (per-GPS-fix) over the initial OSRM estimate
  const displayInfo = {
    km:  liveInfo.remaining_km  ?? routeInfo?.distance_km ?? null,
    eta: liveInfo.eta_min       ?? routeInfo?.eta_min      ?? null,
  };

  // ── Render ───────────────────────────────────────────────────────────────
  return (
    <div className="relative w-full overflow-hidden rounded-b-xl">
      <div ref={divRef} className="w-full" style={{ height, background:'#101B2C' }} />

      {/* Loading shimmer */}
      {loading && (
        <div className="absolute inset-0 flex items-center justify-center rounded-b-xl"
          style={{ background:'var(--bg-subtle)' }}>
          <div className="text-center">
            <div className="animate-spin w-9 h-9 border-4 border-t-transparent rounded-full mx-auto mb-2"
              style={{ borderColor:'var(--brand-orange)', borderTopColor:'transparent' }} />
            <p className="text-xs" style={{ color:'var(--text-muted)' }}>Loading map…</p>
          </div>
        </div>
      )}

      {/* ── Live ETA + distance panel (top-right) ── */}
      {!loading && (displayInfo.km != null || displayInfo.eta != null) && (
        <div className="absolute top-2 right-2 z-[400]">
          <div className="flex items-center gap-2 px-3 py-2 rounded-xl shadow-lg text-xs font-semibold"
            style={{
              background: 'rgba(14,24,42,.88)',
              backdropFilter: 'blur(16px)',
              border: '1px solid rgba(198,167,106,.5)',
              color: '#FAF8F2',
            }}>
            {displayInfo.km != null && (
              <span style={{ color:'#DCC08E' }}>📍 {displayInfo.km} km</span>
            )}
            {displayInfo.km != null && displayInfo.eta != null && (
              <span style={{ color:'rgba(250,248,242,.3)' }}>·</span>
            )}
            {displayInfo.eta != null && (
              <span style={{ color:'#E4CFA6' }}>🕐 {displayInfo.eta} min</span>
            )}
            {rider && (
              <span className="flex items-center gap-1" style={{ color:'rgba(198,167,106,.9)' }}>
                ·&nbsp;
                <span className="inline-block w-1.5 h-1.5 rounded-full animate-pulse"
                  style={{ background:'#C6A76A' }} />
                LIVE
              </span>
            )}
          </div>
        </div>
      )}

      {/* ── Route progress bar ── */}
      {!loading && rider && routeProgress > 0 && (
        <div className="absolute top-0 left-0 right-0 z-[500] h-1"
          style={{ background:'rgba(14,24,42,.5)' }}>
          <div
            className="h-full rounded-r-full"
            style={{
              width: `${routeProgress}%`,
              background: 'linear-gradient(90deg,#B99857,#C6A76A,#DCC08E)',
              transition: 'width 1.2s cubic-bezier(.2,.7,.3,1)',
              boxShadow: '0 0 8px rgba(198,167,106,.7)',
            }}
          />
        </div>
      )}

      {/* Stale GPS badge */}
      {staleGps && rider && (
        <div className="absolute top-2 left-2 z-[400]">
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium"
            style={{
              background:'rgba(14,24,42,.82)',
              border:'1px solid rgba(198,167,106,.45)',
              color:'#E4CFA6',
            }}>
            <span className="w-1.5 h-1.5 rounded-full inline-block"
              style={{ background:'#C6A76A', animation:'none', opacity:.7 }} />
            Last known location
          </div>
        </div>
      )}

      {/* Map legend (bottom-left) */}
      {!loading && (
        <div className="absolute bottom-2 left-2 z-[400]">
          <div className="flex flex-col gap-1 px-3 py-2 rounded-xl text-xs"
            style={{
              background:'rgba(14,24,42,.82)',
              backdropFilter:'blur(12px)',
              border:'1px solid rgba(250,248,242,.12)',
              color:'#E9E4D8',
            }}>
            <div className="flex items-center gap-1.5">🍽️ <span>Restaurant</span></div>
            <div className="flex items-center gap-1.5">🏠 <span>Your location</span></div>
            {rider && <div className="flex items-center gap-1.5">🛵 <span>Rider (live)</span></div>}
            <div className="flex items-center gap-1.5">
              <span className="inline-block w-4 h-[3px] rounded"
                style={{ background:'linear-gradient(90deg,#C6A76A,#DCC08E)' }} />
              <span>Remaining route</span>
            </div>
          </div>
        </div>
      )}

      {engine === 'leaflet' && !loading && (
        <span className="absolute bottom-2 right-2 z-[400] text-[9px] rounded px-1.5 py-0.5"
          style={{ background:'rgba(250,248,242,.12)', color:'rgba(250,248,242,.45)' }}>
          © OpenStreetMap · OSRM
        </span>
      )}
    </div>
  );
}
