/**
 * Supabase Realtime subscription with graceful fallback.
 * The customer tracker also keeps its SSE stream; whichever delivers first wins.
 * Requires: NEXT_PUBLIC_SUPABASE_URL + NEXT_PUBLIC_SUPABASE_ANON_KEY, and the
 * tables added to the `supabase_realtime` publication (backend migrate5).
 */
import { createClient, type RealtimeChannel } from '@supabase/supabase-js';

export interface RealtimeHandlers {
  onOrderStatus?: (status: string) => void;
  onHistoryRow?: (row: { status: string; note?: string; created_at: string }) => void;
  onRiderRow?: (row: { lat: number; lng: number; updated_at: string }) => void;
}

export function subscribeOrderRealtime(orderId: string, h: RealtimeHandlers) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return { close: () => {}, live: false };

  let channels: RealtimeChannel[] = [];
  try {
    const sb = createClient(url, key, { realtime: { params: { eventsPerSecond: 5 } } });

    const orders = sb.channel(`tg-ord-${orderId}`)
      .on('postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'orders', filter: `id=eq.${orderId}` },
        (payload: any) => h.onOrderStatus?.(payload.new?.status))
      .subscribe();
    channels.push(orders);

    if (h.onHistoryRow) {
      const hist = sb.channel(`tg-hist-${orderId}`)
        .on('postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'order_status_history', filter: `order_id=eq.${orderId}` },
          (payload: any) => h.onHistoryRow?.(payload.new))
        .subscribe();
      channels.push(hist);
    }

    if (h.onRiderRow) {
      const rl = sb.channel(`tg-rl-${orderId}`)
        .on('postgres_changes',
          { event: 'UPDATE', schema: 'public', table: 'rider_locations', filter: `order_id=eq.${orderId}` },
          (payload: any) => h.onRiderRow?.(payload.new))
        .subscribe();
      channels.push(rl);
    }

    return {
      close: () => channels.forEach(c => sb.removeChannel(c).catch(() => {})),
      live: true,
    };
  } catch {
    return { close: () => {}, live: false };
  }
}
