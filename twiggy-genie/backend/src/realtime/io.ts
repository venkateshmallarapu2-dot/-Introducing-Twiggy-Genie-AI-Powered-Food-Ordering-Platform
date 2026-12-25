/**
 * Socket.IO realtime hub.
 * The Express controllers push order-status and rider-GPS events here; the
 * customer tracker and rider app subscribe over websockets (with the existing
 * SSE + Supabase Realtime paths kept as fallbacks).
 */
import { Server } from 'socket.io';

let io: Server | null = null;

export function setIo(server: Server) {
  io = server;
}

export function getIo() {
  return io;
}

/** Emit to every client watching a specific order. */
export function emitOrder(orderId: string, event: string, payload: object) {
  try {
    io?.to(`order:${orderId}`).emit(event, { order_id: orderId, ...payload });
  } catch { /* realtime is best-effort */ }
}

export function emitRiderLocation(orderId: string, lat: number, lng: number, updatedAt?: Date | string) {
  emitOrder(orderId, 'rider:location', {
    lat, lng,
    updated_at: updatedAt ? new Date(updatedAt).toISOString() : new Date().toISOString(),
  });
}
