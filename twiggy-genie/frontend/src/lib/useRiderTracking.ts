'use client';
/**
 * useRiderTracking — single hook that merges GPS fixes from all three channels:
 *   1. Socket.IO (primary, ~2–5 s cadence)
 *   2. Supabase Realtime (Postgres CDC)
 *   3. SSE /orders/:id/track (belt-and-braces fallback)
 *
 * The hook deduplicates by timestamp so the fastest channel wins without
 * causing duplicate animation frames in RouteMap.
 */
import { useEffect, useRef, useState, useCallback } from 'react';
import { subscribeOrderSocket } from './socket';
import { subscribeOrderRealtime } from './realtime';
import { RiderInfo } from '../types';

export interface RiderFix {
  lat: number;
  lng: number;
  updated_at: string;
  /** Which channel delivered this fix */
  channel: 'socket' | 'realtime' | 'sse';
}

export interface TrackingState {
  rider:       RiderInfo | null;
  orderStatus: string;
  liveChannel: 'socket' | 'realtime' | 'sse' | null;
  /** ms since epoch of the last GPS fix received */
  lastFixTs:   number;
}

export function useRiderTracking(orderId: string, initialRider?: RiderInfo | null) {
  const [state, setState] = useState<TrackingState>({
    rider:       initialRider ?? null,
    orderStatus: '',
    liveChannel: null,
    lastFixTs:   0,
  });

  // Ref stores last-applied timestamp to prevent stale channels from overwriting
  // a fix that was already applied from a faster channel.
  const lastTsRef = useRef(0);

  const applyFix = useCallback((fix: RiderFix) => {
    const ts = new Date(fix.updated_at).getTime();
    if (ts > 0 && ts < lastTsRef.current - 500) return; // ignore clearly older fix
    lastTsRef.current = Math.max(lastTsRef.current, ts || Date.now());

    setState(prev => ({
      ...prev,
      liveChannel: fix.channel,
      lastFixTs: lastTsRef.current,
      rider: prev.rider
        ? { ...prev.rider, lat: fix.lat, lng: fix.lng, updated_at: fix.updated_at }
        : {
            lat: fix.lat, lng: fix.lng,
            updated_at: fix.updated_at,
            order_status: prev.orderStatus,
            eta_minutes: 0,
          },
    }));
  }, []);

  // ── Socket.IO ──────────────────────────────────────────────────────────────
  useEffect(() => {
    const sub = subscribeOrderSocket(orderId, {
      onStatus: s => setState(prev => ({ ...prev, orderStatus: String(s) })),
      onHistoryEntry: () => {},
      onRiderLocation: (lat, lng, updated_at) => {
        applyFix({ lat, lng, updated_at: updated_at ?? new Date().toISOString(), channel: 'socket' });
      },
    });
    return () => sub.close();
  }, [orderId, applyFix]);

  // ── Supabase Realtime ──────────────────────────────────────────────────────
  useEffect(() => {
    const sub = subscribeOrderRealtime(orderId, {
      onOrderStatus: s => setState(prev => ({ ...prev, orderStatus: s })),
      onRiderRow: row => {
        applyFix({
          lat: Number(row.lat),
          lng: Number(row.lng),
          updated_at: row.updated_at,
          channel: 'realtime',
        });
      },
    });
    return () => sub.close();
  }, [orderId, applyFix]);

  // ── SSE fallback ───────────────────────────────────────────────────────────
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const token = localStorage.getItem('tg_token');
    if (!token) return;

    const es = new EventSource(`/api/proxy/orders/${orderId}/track?token=${token}`);
    es.onmessage = e => {
      try {
        const d = JSON.parse(e.data);
        if (d.type === 'status') setState(prev => ({ ...prev, orderStatus: String(d.status) }));
        if (d.type === 'rider' && Number.isFinite(Number(d.lat)) && Number.isFinite(Number(d.lng))) {
          applyFix({
            lat: Number(d.lat),
            lng: Number(d.lng),
            updated_at: d.updated_at ?? new Date().toISOString(),
            channel: 'sse',
          });
        }
      } catch {}
    };
    es.onerror = () => es.close();
    return () => es.close();
  }, [orderId, applyFix]);

  return state;
}
