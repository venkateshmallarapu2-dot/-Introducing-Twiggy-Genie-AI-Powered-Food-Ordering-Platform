'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import toast from 'react-hot-toast';
import {
  Bike, Navigation, MapPin, Phone, Package, CheckCircle2, LocateFixed, Crosshair,
} from 'lucide-react';
import { riderApi } from '../../lib/api';
import { DeliveryCard, RouteInfo } from '../../types';
import { useAuthStore } from '../../store/authStore';
import RouteMap from '../maps/RouteMap';

interface RiderData {
  rider: { name: string; phone: string; vehicle: string | null };
  available: DeliveryCard[];
  active: DeliveryCard[];
  history: DeliveryCard[];
}

export default function RiderDashboard() {
  const { token, user, refreshUser } = useAuthStore();
  const [data, setData] = useState<RiderData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [routeInfo, setRouteInfo] = useState<RouteInfo | null>(null);
  const [gpsOn, setGpsOn] = useState(false);
  const [lastFix, setLastFix] = useState<{ lat: number; lng: number } | null>(null);
  const watchRef = useRef<number | null>(null);
  const lastSentRef = useRef(0);

  useEffect(() => { if (token) refreshUser(); }, [token]);

  const load = useCallback(() => riderApi.listOrders()
    .then(setData)
    .catch(() => {})
    .finally(() => setLoading(false)), []);

  useEffect(() => { if (token && user?.role === 'rider') load(); else setLoading(false); }, [token, user?.role]);

  // Live refresh of available/active lists
  useEffect(() => {
    if (user?.role !== 'rider') return;
    const iv = setInterval(load, 8000);
    return () => clearInterval(iv);
  }, [user?.role, load]);

  const act = async (label: string, fn: () => Promise<any>) => {
    setBusy(label);
    try {
      await fn();
      toast.success(`${label} ✓`);
      await load();
    } catch (err: any) {
      toast.error(err?.response?.data?.error ?? `${label} failed`);
    }
    setBusy(null);
  };

  // Device GPS: watch position and stream to backend (real GPS, rider opt-in)
  const startGps = () => {
    if (!navigator.geolocation) { toast.error('Geolocation unsupported'); return; }
    watchRef.current = navigator.geolocation.watchPosition(
      pos => {
        const fix = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setLastFix(fix);
        setGpsOn(true);
        const now = Date.now();
        // Send every 2–3 s (matches map animation cadence)
        if (now - lastSentRef.current > 2000) {
          lastSentRef.current = now;
          riderApi.sendLocation(fix.lat, fix.lng).catch(() => {});
        }
      },
      () => toast.error('Location permission denied'),
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 5000 }
    );
    toast.success('Live GPS sharing on');
  };
  const stopGps = () => {
    if (watchRef.current != null) navigator.geolocation.clearWatch(watchRef.current);
    watchRef.current = null;
    setGpsOn(false);
    toast('GPS sharing off', { icon: '⏹' });
  };
  useEffect(() => () => { if (watchRef.current != null) navigator.geolocation.clearWatch(watchRef.current); }, []);

  if (!token) return (
    <div className="max-w-lg mx-auto text-center py-24 px-4">
      <Bike size={44} className="mx-auto text-muted mb-4" />
      <h2 className="text-xl font-semibold text-body mb-2">Rider login required</h2>
      <Link href="/login" className="text-primary font-medium hover:underline">Login →</Link>
    </div>
  );

  if (loading) return (
    <div className="max-w-3xl mx-auto px-4 py-8 space-y-3">
      {[1,2,3].map(i => <div key={i} className="h-28 bg-bg-secondary rounded-2xl animate-pulse" />)}
    </div>
  );

  if (user?.role !== 'rider') return (
    <div className="max-w-lg mx-auto text-center py-24 px-4">
      <Crosshair size={44} className="mx-auto text-muted mb-4" />
      <h2 className="text-xl font-semibold text-body mb-2">This dashboard is for rider accounts</h2>
      <p className="text-sm text-muted">
        Demo rider login: <span className="font-mono text-body">rider1@twiggy.test</span> / <span className="font-mono text-body">RiderPass1234!</span>
      </p>
      <Link href="/login" className="inline-block mt-4 text-primary font-medium hover:underline">Switch account →</Link>
    </div>
  );

  const active = data?.active ?? [];
  const current = active[0] ?? null;
  const available = data?.available ?? [];

  const stageButtons = (a: DeliveryCard) => {
    const s = a.assignment_status;
    const btn = (label: string, fn: () => Promise<any>, primary = true) => (
      <button onClick={() => act(label, fn)} disabled={busy !== null}
        className={`text-xs font-semibold px-3 py-1.5 rounded-full disabled:opacity-50 ${
          primary ? 'ag-btn-primary text-white hover:opacity-90' : 'text-primary border border-brand-300 hover:bg-brand-50'
        }`}>
        {busy === label ? '…' : label}
      </button>
    );
    return (
      <div className="flex flex-wrap gap-2 mt-3 pt-3 border-t border-border">
        {s === 'ACCEPTED' && <>
          {btn('Arrived at Restaurant', () => riderApi.arrivedRestaurant(a.order_id))}
        </>}
        {['ACCEPTED', 'AT_RESTAURANT'].includes(s) && <>
          {btn('Picked Up Order', () => riderApi.pickedUp(a.order_id))}
        </>}
        {['PICKED_UP', 'ON_ROUTE'].includes(s) && <>
          {btn(s === 'PICKED_UP' ? 'Start Delivery' : 'Delivery Underway', () => riderApi.startDelivery(a.order_id))}
        </>}
        {['ON_ROUTE', 'ARRIVED'].includes(s) && <>
          {btn('Reached Customer', () => riderApi.reached(a.order_id), false)}
        </>}
        {['ON_ROUTE', 'ARRIVED'].includes(s) && <>
          {btn('Mark as Delivered', () => riderApi.delivered(a.order_id))}
        </>}
        <span className="text-[11px] text-muted self-center">
          Stage: {s.replace(/_/g, ' ')}
        </span>
      </div>
    );
  };

  return (
    <div className="max-w-3xl mx-auto px-4 py-8">
      <div className="flex items-start justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-heading">Rider Dashboard</h1>
          <p className="text-sm text-muted">
            {data?.rider?.name ?? user?.name} • {data?.rider?.vehicle ?? 'Vehicle not set'} • auto-refresh 8s
          </p>
        </div>
        <button onClick={gpsOn ? stopGps : startGps}
          className={`flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-full border transition-colors ${
            gpsOn ? 'bg-[var(--brand-green-light)] border-[var(--brand-green-border)] text-[var(--brand-green)]' : 'border-border text-body hover:border-brand-300'
          }`}>
          <LocateFixed size={14} /> {gpsOn ? 'GPS ON' : 'Share my GPS'}
        </button>
      </div>

      {gpsOn && lastFix && (
        <p className="text-xs text-[var(--brand-green)] bg-[var(--brand-green-light)] border border-[var(--brand-green-border)] rounded-full px-3 py-1.5 inline-block mb-4">
          Live device GPS streaming to customer map — last fix {lastFix.lat.toFixed(5)}, {lastFix.lng.toFixed(5)}
        </p>
      )}

      {/* Active delivery */}
      <h2 className="font-semibold text-heading mb-3 flex items-center gap-2"><Package size={16} className="text-primary" /> Active delivery</h2>
      {!current ? (
        <div className="glass border border-border rounded-2xl p-6 text-center text-sm text-muted mb-6">
          No active delivery. Accept an available order below to start.
        </div>
      ) : (
        <div className="glass border border-brand-200 rounded-2xl p-5 mb-6">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-semibold text-heading">{current.restaurant_name}</p>
              <p className="text-xs text-muted font-mono">#{String(current.order_id).slice(0, 8)} • ₹{current.total}</p>
              <p className="text-xs text-muted mt-1">👤 {current.customer_name} • <Phone size={10} className="inline" /> {current.customer_phone}</p>
              <p className="text-xs text-muted mt-1">📍 {current.delivery_address || 'No address'}</p>
              {current.delivery_instructions && (
                <p className="text-xs text-muted mt-1 truncate">📝 {current.delivery_instructions}</p>
              )}
              {current.payment_method && (
                <p className="text-xs text-muted mt-1">
                  💳 {String(current.payment_method).replace(/_/g, ' ')} • {' '}
                  {current.payment_method === 'COD' ? 'collect cash on delivery' : 'prepaid'}
                </p>
              )}
              {current.estimated_delivery_minutes != null && (
                <p className="text-xs text-muted mt-1">⏱ Target ETA ~{current.estimated_delivery_minutes} min</p>
              )}
              <div className="mt-2 flex flex-wrap gap-1">
                {((current.items ?? []) as any[]).slice(0, 5).map((it, i) => (
                  <span key={i} className="text-[11px] bg-bg-secondary border border-border rounded-full px-2 py-0.5">
                    {it.name} × {it.quantity}
                  </span>
                ))}
              </div>
            </div>
            <a href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(current.delivery_address ?? '')}`}
              target="_blank" rel="noreferrer"
              className="flex items-center gap-1.5 text-xs font-semibold text-white px-3 py-1.5 rounded-full transition-opacity hover:opacity-90 flex-shrink-0"
              style={{ background:'var(--ink)' }}>
              <Navigation size={13} /> Navigate
            </a>
          </div>
          {stageButtons(current)}
        </div>
      )}

      {/* Route map for active delivery */}
      {current && current.r_lat != null && (
        <div className="glass rounded-2xl border border-border overflow-hidden mb-6">
          <div className="flex items-center justify-between px-4 py-2 bg-bg-secondary border-b border-border">
            <span className="text-xs font-semibold text-body flex items-center gap-1.5">
              <MapPin size={13} className="text-primary" /> Pickup → Customer route
            </span>
            {routeInfo?.distance_km != null && (
              <span className="text-[10px] text-muted">~{routeInfo.distance_km} km{routeInfo.eta_min != null ? ` • ~${routeInfo.eta_min} min` : ''}</span>
            )}
          </div>
          <RouteMap
            restLat={Number(current.r_lat)} restLng={Number(current.r_lng)}
            destLat={current.c_lat != null ? Number(current.c_lat) : Number(current.r_lat) + 0.015}
            destLng={current.c_lng != null ? Number(current.c_lng) : Number(current.r_lng) + 0.012}
            restTitle={current.restaurant_name}
            destAddress={current.delivery_address ?? undefined}
            rider={lastFix ? { ...lastFix, updated_at: new Date().toISOString() } : null}
            followRider={gpsOn}
            height={300}
            onRouteInfo={setRouteInfo}
          />
          <p className="px-4 py-2 text-[11px] text-muted bg-bg-secondary border-t border-border">
            Rider marker follows your device GPS when sharing is on • route via OSRM (OpenStreetMap){routeInfo?.source === 'osrm' ? ' ✓' : ''}.
          </p>
        </div>
      )}

      {/* Available deliveries */}
      <h2 className="font-semibold text-heading mb-3 flex items-center gap-2"><CheckCircle2 size={16} className="text-primary" /> Available deliveries</h2>
      {available.length === 0 ? (
        <div className="glass border border-border rounded-2xl p-6 text-center text-sm text-muted mb-6">
          No food-ready orders waiting for a rider right now.
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 mb-6">
          {available.map(o => (
            <div key={o.order_id} className="glass border border-border rounded-2xl p-4">
              <p className="font-semibold text-heading text-sm">{o.restaurant_name}</p>
              <p className="text-xs text-muted font-mono">#{String(o.order_id).slice(0, 8)} • ₹{o.total}</p>
              <p className="text-xs text-muted mt-1 truncate">📍 {o.delivery_address || 'No address'}</p>
              <button onClick={() => act('Delivery accepted', () => riderApi.accept(o.order_id))} disabled={busy !== null}
                className="mt-3 w-full text-xs font-semibold text-white ag-btn-primary px-3 py-2 rounded-xl hover:opacity-90 disabled:opacity-50">
                {busy === 'Delivery accepted' ? '…' : 'Accept Delivery'}
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Completed */}
      <h2 className="font-semibold text-heading mb-3 flex items-center gap-2"><Bike size={16} className="text-primary" /> Completed deliveries</h2>
      {(data?.history ?? []).length === 0 ? (
        <div className="glass border border-border rounded-2xl p-6 text-center text-sm text-muted">
          Nothing delivered yet.
        </div>
      ) : (
        <div className="space-y-2">
          {(data?.history ?? []).map(o => (
            <div key={o.order_id} className="glass border border-border rounded-xl px-4 py-3 flex items-center justify-between">
              <span className="text-sm text-body">{o.restaurant_name} <span className="text-xs text-muted font-mono">#{String(o.order_id).slice(0, 8)}</span></span>
              <span className="text-sm font-semibold text-heading">₹{o.total}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}


