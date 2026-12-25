import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import http from 'http';
import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import routes from './routes/index';
import { errorHandler, notFound } from './middleware/errorHandler';
import { setIo } from './realtime/io';
import { queryOne } from './config/database';

dotenv.config();

const app = express();
const PORT = process.env.PORT ?? 4000;

app.use(cors({
  origin: (origin, callback) => {
    // Allow any trycloudflare.com subdomain, localhost, and configured URLs
    const allowed = [
      process.env.FRONTEND_URL ?? 'http://localhost:3000',
      process.env.MCP_SERVER_URL ?? 'http://localhost:4001',
    ];
    if (!origin || allowed.includes(origin) || /trycloudflare\.com$/.test(origin) || /localhost/.test(origin)) {
      callback(null, true);
    } else {
      callback(null, true); // allow all for now in dev
    }
  },
  credentials: true,
}));

app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));

app.get('/health', (_, res) => res.json({ ok: true, service: 'twiggy-genie-api', ts: new Date() }));

app.use('/api/v1', routes);

app.use(notFound);
app.use(errorHandler);

// ── HTTP + Socket.IO server ─────────────────────────────────────────────────
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: true, credentials: true, methods: ['GET', 'POST'] },
});
setIo(io);

io.on('connection', async socket => {
  // Auth: token via handshake auth or query (same JWT the REST API uses)
  let userId: string | null = null;
  const token = (socket.handshake.auth?.token as string) ||
    (socket.handshake.query?.token as string | undefined);
  if (token) {
    try {
      const payload = jwt.verify(token, process.env.JWT_SECRET!) as { userId: string };
      userId = payload.userId;
    } catch { /* unauthenticated sockets simply cannot join order rooms */ }
  }

  // Customers / riders join the room of an order they are allowed to watch
  socket.on('join_order', async (msg: { order_id?: string }) => {
    const orderId = msg?.order_id;
    if (!userId || !orderId) return;
    try {
      const order = await queryOne<{ user_id: string }>(
        'SELECT user_id FROM orders WHERE id=$1', [orderId]
      );
      const isRider = await queryOne<{ order_id: string }>(
        `SELECT a.order_id FROM delivery_assignments a
          JOIN rider_locations rl ON rl.order_id = a.order_id
         WHERE a.order_id=$1 AND rl.rider_user_id=$2`, [orderId, userId]
      );
      if ((order && order.user_id === userId) || isRider) {
        socket.join(`order:${orderId}`);
        socket.emit('joined_order', { order_id: orderId });
      }
    } catch { /* ignore join failures */ }
  });

  socket.on('leave_order', (msg: { order_id?: string }) => {
    if (msg?.order_id) socket.leave(`order:${msg.order_id}`);
  });
});

server.listen(PORT, () => {
  console.log(`🚀 Twiggy Genie API running on port ${PORT} (REST + Socket.IO)`);
});

export default app;
