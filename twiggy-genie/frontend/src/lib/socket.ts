'use client';
/**
 * Socket.IO realtime client for order tracking.
 * Primary live channel (websockets, ~3–5s GPS cadence). The SSE stream and
 * Supabase Realtime subscriptions stay connected as fallbacks — whichever
 * delivers an update first wins, so tracking never goes dark.
 */
import { io, Socket } from 'socket.io-client';

export interface SocketHandlers {
  onStatus?: (status: string, note?: string) => void;
  onHistoryEntry?: (entry: { status: string; note?: string; created_at: string }) => void;
  onRiderLocation?: (lat: number, lng: number, updated_at?: string) => void;
}

function socketBase(): string {
  // Direct websocket link to the Socket.IO server; override for tunnels/deploys.
  return process.env.NEXT_PUBLIC_SOCKET_URL ?? 'http://localhost:4000';
}

export function subscribeOrderSocket(orderId: string, h: SocketHandlers) {
  if (typeof window === 'undefined') return { close: () => {}, live: false };

  let socket: Socket | null = null;
  try {
    const token = localStorage.getItem('tg_token');
    socket = io(socketBase(), {
      transports: ['websocket', 'polling'],
      auth: token ? { token } : undefined,
      reconnectionAttempts: 6,
      reconnectionDelay: 1500,
      timeout: 8000,
    });

    socket.on('connect', () => {
      socket?.emit('join_order', { order_id: orderId });
    });
    socket.on('order:status', (d: any) => {
      if (d?.order_id && d.order_id !== orderId) return;
      if (d?.status) h.onStatus?.(String(d.status), d.note);
    });
    socket.on('order:history', (d: any) => {
      if (d?.order_id && d.order_id !== orderId) return;
      if (d?.entry) h.onHistoryEntry?.(d.entry);
    });
    socket.on('rider:location', (d: any) => {
      if (d?.order_id && d.order_id !== orderId) return;
      if (Number.isFinite(Number(d?.lat)) && Number.isFinite(Number(d?.lng))) {
        h.onRiderLocation?.(Number(d.lat), Number(d.lng), d.updated_at);
      }
    });
  } catch {
    return { close: () => {}, live: false };
  }

  return {
    close: () => { try { socket?.close(); } catch {} },
    live: true,
  };
}
