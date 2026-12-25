'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { MapPin, Navigation, Clock, Zap } from 'lucide-react';
import { orderApi, restaurantApi } from '../../lib/api';
import { Order, Restaurant, RiderInfo, RouteInfo } from '../../types';
import OrderTimeline, { TimelineEntry } from './OrderTimeline';
import RouteMap from '../maps/RouteMap';
import { useRiderTracking } from '../../lib/useRiderTracking';
import { getDishImage } from '../../lib/images';

const EN_ROUTE = ['PICKED_UP', 'ON_THE_WAY', 'OUT_FOR_DELIVERY', 'ARRIVING_SOON'];

function resolveDest(order: Order, rest: { lat: number; lng: number }) {
  const dLat = Number((order as any).dest_lat);
  const dLng = Number((order as any).dest_lng);
  if (Number.isFinite(dLat) && dLat !== 0 && Number.isFinite(dLng) && dLng !== 0) {
    return { lat: dLat, lng: dLng, approx: false };
  }
  if (typeof window !== 'undefined') {
    const lat = parseFloat(localStorage.getItem('tg_lat') ?? '');
    const lng = parseFloat(localStorage.getItem('tg_lng') ?? '');
    if (!isNaN(lat) && !isNaN(lng)) return { lat, lng, approx: false };
  }
  const uLat = Number((order as any).user_lat);
  const uLng = Number((order as any).user_lng);
  if (Number.isFinite(uLat) && uLat !== 0 && Number.isFinite(uLng) && uLng !== 0) {
    return { lat: uLat, lng: uLng, approx: false };
  }
  return { lat: Number(rest.lat) + 0.015, lng: Number(rest.lng) + 0.012, approx: true };
}

/** Live countdown ticker displayed in the ETA chip */
function EtaCountdown({ etaMin }: { etaMin: number }) {
  const [remaining, setRemaining] = useState(etaMin);
  useEffect(() => {
    setRemaining(etaMin);
    if (etaMin <= 0) return;
    const iv = setInterval(() => setRemaining(r => Math.max(0, r - 1/60)), 1000);
    return () => clearInterval(iv);
  }, [etaMin]);
  const mins = Math.floor(remaining);
  const secs = Math.round((remaining - mins) * 60);
  if (mins === 0 && secs <= 30) return <span className="text-green-600 font-bold">Arriving now!</span>;
  return <span>{mins}:{String(secs).padStart(2,'0')} min</span>;
}

/** Animated status banner shown while rider is en route */
function RiderStatusBanner({ status, etaMin, remainingKm }: {
  status: string; etaMin: number | null; remainingKm: number | null;
}) {
  const isArriving = status === 'ARRIVING_SOON';
  const icon = isArriving ? '🏁' : '🛵';
  const label = isArriving ? 'Rider is almost there!' : 'Rider is on the way';

  return (
    <div
      className="rounded-2xl px-5 py-4 flex items-center justify-between gap-3"
      style={{
        background: isArriving
          ? 'linear-gradient(135deg,rgba(46,125,91,.12),rgba(46,125,91,.06))'
          : 'linear-gradient(135deg,rgba(198,167,106,.12),rgba(198,167,106,.06))',
        border: `1px solid ${isArriving ? 'rgba(46,125,91,.35)' : 'rgba(198,167,106,.35)'}`,
      }}>
      <div className="flex items-center gap-3 min-w-0">
        {/* Pulsing rider dot */}
        <div className="relative flex-shrink-0">
          <span className="text-2xl">{icon}</span>
          {!isArriving && (
            <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full border-2 border-white animate-pulse"
              style={{ background: '#C6A76A' }} />
          )}
        </div>
        <div className="min-w-0">
          <p className="text-sm font-bold"
            style={{ color: isArriving ? 'var(--brand-green)' : 'var(--text-primary)' }}>
            {label}
          </p>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
            {remainingKm != null && (
              <span className="text-xs" style={{ color:'var(--text-muted)' }}>
                📍 {remainingKm} km away
              </span>
            )}
            {etaMin != null && etaMin > 0 && (
              <span className="text-xs font-semibold" style={{ color:'var(--text-secondary)' }}>
                🕐 <EtaCountdown etaMin={etaMin} />
              </span>
            )}
          </div>
        </div>
      </div>
      <Link href="/help"
        className="flex-shrink-0 text-xs font-semibold px-3 py-1.5 rounded-full"
        style={{
          background: 'rgba(198,167,106,.15)',
          border: '1px solid rgba(198,167,106,.35)',
          color: 'var(--text-secondary)',
        }}>
        Help
      </Link>
    </div>
  );
}

export default function LiveTrackClient({ orderId }: { orderId: string }) {
  const [order, setOrder] = useState<Order | null>(null);
  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [status, setStatus] = useState('');
  const [history, setHistory] = useState<TimelineEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [routeInfo, setRouteInfo] = useState<RouteInfo | null>(null);
  const [progress, setProgress] = useState<{ remaining_km: number | null; eta_min: number | null }>({
    remaining_km: null, eta_min: null,
  });
  const [nowTick, setNowTick] = useState(Date.now());
  const riderLoadedRef = useRef(false);

  // ── Centralised real-time channel (Socket.IO + Supabase Realtime + SSE) ──
  const tracking = useRiderTracking(orderId);

  // Merge tracking status into local state
  useEffect(() => {
    if (tracking.orderStatus) setStatus(tracking.orderStatus);
  }, [tracking.orderStatus]);

  // Bootstrap order + restaurant on mount
  useEffect(() => {
    (async () => {
      try {
        const o = await orderApi.get(orderId);
        setOrder(o);
        setStatus(o.status);
        setHistory((o.history ?? []) as TimelineEntry[]);
        if (o.restaurant_id) {
          const r = await restaurantApi.get(o.restaurant_id).catch(() => null);
          setRestaurant(r);
        }
        // If rider was already assigned, fetch their details once
        if (['RIDER_ASSIGNED','PICKED_UP','ON_THE_WAY','OUT_FOR_DELIVERY','ARRIVING_SOON','DELIVERED']
            .includes(o.status) && !riderLoadedRef.current) {
          riderLoadedRef.current = true;
          orderApi.rider(orderId).catch(() => {});
        }
      } catch {}
      setLoading(false);
    })();
    // ETA countdown ticker
    const iv = setInterval(() => setNowTick(Date.now()), 5000);
    return () => clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId]);

  if (loading) return (
    <div className="flex justify-center py-24">
      <div className="animate-spin w-8 h-8 border-4 border-t-transparent rounded-full"
        style={{ borderColor:'var(--brand-orange)', borderTopColor:'transparent' }} />
    </div>
  );
  if (!order || !restaurant) return (
    <div className="text-center py-20" style={{ color:'var(--text-muted)' }}>Order not found.</div>
  );

  const dest = resolveDest(order, { lat: restaurant.lat, lng: restaurant.lng });
  const etaBase = order.estimated_delivery_minutes ?? routeInfo?.eta_min ?? null;
  const remaining = (() => {
    if (!etaBase || ['DELIVERED', 'CANCELLED', 'REJECTED'].includes(status)) return null;
    const elapsed = Math.floor((nowTick - new Date(order.placed_at).getTime()) / 60000);
    return Math.max(1, etaBase - elapsed);
  })();
  const enRoute = EN_ROUTE.includes(status);

  // Rider prop for the map — merge API rider with live GPS fixes
  const mapRider: { lat: number; lng: number; updated_at?: string } | null =
    tracking.rider
      ? { lat: tracking.rider.lat, lng: tracking.rider.lng, updated_at: tracking.rider.updated_at }
      : null;

  const liveEta  = progress.eta_min ?? remaining;
  const liveKm   = progress.remaining_km;

  return (
    <div className="max-w-3xl mx-auto px-4 py-8">
      {/* Header */}
      <div className="flex items-center justify-between mb-1">
        <Link href="/orders" className="text-sm font-medium hover:underline"
          style={{ color:'var(--brand-orange)' }}>← All orders</Link>
        <span className="text-xs font-mono tabular-nums" style={{ color:'var(--text-muted)' }}>
          #{String(order.id).slice(0, 8)}
        </span>
      </div>
      <h1 className="text-2xl font-bold mb-1" style={{ color:'var(--text-primary)' }}>
        Order tracking
      </h1>
      <p className="text-sm mb-1" style={{ color:'var(--text-secondary)' }}>
        {restaurant.name} · ₹{order.total}
      </p>

      {/* Sub-headline: ETA + route info + live channel badge */}
      <div className="flex items-center flex-wrap gap-2 text-xs mb-6" style={{ color:'var(--text-muted)' }}>
        <Clock size={12} style={{ color:'var(--brand-orange)' }} />
        {liveEta != null
          ? <span className="font-semibold" style={{ color:'var(--brand-orange)' }}>
              Arriving in ~{liveEta} min
            </span>
          : status === 'DELIVERED'
            ? <span className="font-semibold" style={{ color:'var(--brand-green)' }}>Delivered ✓</span>
            : <span>Preparing your order…</span>
        }
        {routeInfo?.distance_km != null && (
          <>
            <span style={{ color:'rgba(0,0,0,.2)' }}>·</span>
            <span>~{routeInfo.distance_km} km</span>
            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-medium"
              style={{
                background: routeInfo.source === 'osrm' ? 'var(--brand-green-light)' : 'var(--bg-subtle)',
                color: routeInfo.source === 'osrm' ? 'var(--brand-green)' : 'var(--text-muted)',
              }}>
              {routeInfo.source === 'osrm' ? 'road route' : 'estimate'}
            </span>
          </>
        )}
        {tracking.liveChannel && (
          <>
            <span style={{ color:'rgba(0,0,0,.2)' }}>·</span>
            <span className="flex items-center gap-1">
              <Zap size={10} style={{ color:'var(--brand-orange)' }} />
              {tracking.liveChannel === 'socket' ? 'Socket.IO' :
               tracking.liveChannel === 'realtime' ? 'Supabase RT' : 'SSE'}
            </span>
          </>
        )}
        {enRoute && liveKm != null && (
          <>
            <span style={{ color:'rgba(0,0,0,.2)' }}>·</span>
            <span className="font-semibold" style={{ color:'var(--text-secondary)' }}>
              {liveKm} km away
            </span>
          </>
        )}
      </div>

      {/* Order timeline */}
      <div className="mb-5">
        <OrderTimeline status={status} history={history} etaMinutes={etaBase} />
      </div>

      {/* Live map card */}
      <div className="glass rounded-2xl border overflow-hidden mb-5"
        style={{ borderColor:'var(--border-light)' }}>
        {/* Map header */}
        <div className="flex items-center justify-between px-4 py-2.5 border-b"
          style={{ background:'var(--bg-subtle)', borderColor:'var(--border-light)' }}>
          <span className="text-xs font-semibold flex items-center gap-1.5"
            style={{ color:'var(--text-secondary)' }}>
            <Navigation size={13} style={{ color:'var(--brand-orange)' }} />
            Live route map
          </span>
          <div className="flex items-center gap-2">
            {enRoute && (
              <span className="flex items-center gap-1.5 text-[10px] font-bold px-2 py-0.5 rounded-full"
                style={{
                  background: 'var(--navy, #14243A)',
                  color: '#FAF8F2',
                }}>
                <span className="w-1.5 h-1.5 rounded-full inline-block animate-pulse"
                  style={{ background:'#C6A76A' }} />
                LIVE
              </span>
            )}
            <span className="text-[10px] font-medium px-2 py-0.5 rounded-full"
              style={{
                background: enRoute ? 'rgba(198,167,106,.12)' : 'var(--bg-subtle)',
                color: enRoute ? 'var(--brand-orange)' : 'var(--text-muted)',
                border: `1px solid ${enRoute ? 'rgba(198,167,106,.3)' : 'transparent'}`,
              }}>
              {enRoute ? '🛵 Rider moving' : status === 'DELIVERED' ? '✓ Delivered' : 'Awaiting pickup'}
            </span>
          </div>
        </div>

        <RouteMap
          restLat={Number(restaurant.lat)} restLng={Number(restaurant.lng)}
          destLat={dest.lat} destLng={dest.lng}
          restTitle={restaurant.name}
          restAddress={`${restaurant.cuisine} · ${restaurant.city}`}
          destAddress={order.delivery_address ?? undefined}
          rider={mapRider}
          followRider={enRoute}
          height={360}
          onRouteInfo={setRouteInfo}
          onProgress={setProgress}
        />

        {dest.approx && (
          <p className="px-4 py-2 text-xs border-t"
            style={{
              color:'var(--text-muted)',
              background:'var(--bg-subtle)',
              borderColor:'var(--border-light)',
            }}>
            Delivery pin is approximate. Use "Use my current location" in Settings for an exact pin.
          </p>
        )}
      </div>

      {/* Rider status banner */}
      {enRoute && (
        <div className="mb-5">
          <RiderStatusBanner
            status={status}
            etaMin={liveEta}
            remainingKm={liveKm}
          />
        </div>
      )}

      {/* Order items */}
      <div className="glass rounded-2xl border p-5" style={{ borderColor:'var(--border-light)' }}>
        <h3 className="font-semibold mb-3" style={{ color:'var(--text-primary)' }}>Order details</h3>
        <p className="text-sm mb-3 flex items-start gap-1.5" style={{ color:'var(--text-secondary)' }}>
          <MapPin size={14} className="mt-0.5 flex-shrink-0" style={{ color:'var(--brand-orange)' }} />
          {order.delivery_address || 'No address provided'}
        </p>
        <div className="space-y-2">
          {(order.items as any[]).map((item, i) => (
            <div key={i} className="flex items-center gap-3">
              <div className="relative w-10 h-10 rounded-lg overflow-hidden flex-shrink-0"
                style={{ background:'var(--bg-subtle)' }}>
                <Image src={getDishImage(item.name, 80, 80)} alt={item.name}
                  fill sizes="40px" className="object-cover"
                  onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
              </div>
              <span className="flex-1 text-sm" style={{ color:'var(--text-secondary)' }}>
                {item.name} × {item.quantity}
              </span>
              <span className="font-medium text-sm" style={{ color:'var(--text-primary)' }}>
                ₹{item.line_total}
              </span>
            </div>
          ))}
        </div>
        <div className="border-t mt-3 pt-3 flex justify-between font-bold"
          style={{ borderColor:'var(--border-light)', color:'var(--text-primary)' }}>
          <span>Total</span>
          <span style={{ color:'var(--brand-orange)' }}>₹{order.total}</span>
        </div>
        <Link href={`/orders/${orderId}`}
          className="mt-4 inline-block text-sm font-medium hover:underline"
          style={{ color:'var(--brand-orange)' }}>
          View full order history →
        </Link>
      </div>
    </div>
  );
}
