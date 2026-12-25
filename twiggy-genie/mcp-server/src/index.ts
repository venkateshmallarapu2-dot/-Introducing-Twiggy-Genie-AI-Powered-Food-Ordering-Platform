import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { isInitializeRequest } from '@modelcontextprotocol/sdk/types.js';

import { searchRestaurantsSchema, searchRestaurants } from './tools/searchRestaurants';
import { getMenuSchema, getMenu } from './tools/getMenu';
import { addToCartSchema, addToCart, viewCart, updateCartSchema, updateCart, clearCart } from './tools/cartTools';
import {
  listOrdersSchema, listOrders,
  previewOrder, previewOrderSchema, placeOrderSchema, placeOrder,
  trackOrderSchema, trackOrder, cancelOrderSchema, cancelOrder,
} from './tools/orderTools';

dotenv.config();

const app = express();
app.use(cors({ origin: '*', credentials: false }));
app.use(express.json());

const PORT = process.env.PORT ?? 4001;

// ── Session store with TTL ───────────────────────────────────────────────────
// Sessions idle for more than SESSION_TTL_MS are reaped to prevent memory leaks
// in long-running deployments.
const SESSION_TTL_MS = 60 * 60 * 1000; // 1 hour

interface SessionEntry {
  transport: StreamableHTTPServerTransport;
  server: McpServer;
  lastUsed: number; // Date.now() timestamp
}
const sessions = new Map<string, SessionEntry>();

/** Evict sessions that have been idle longer than SESSION_TTL_MS. */
function reapStaleSessions() {
  const cutoff = Date.now() - SESSION_TTL_MS;
  for (const [sid, entry] of sessions) {
    if (entry.lastUsed < cutoff) {
      entry.server.close().catch(() => {});
      sessions.delete(sid);
    }
  }
}
// Run cleanup every 15 minutes
setInterval(reapStaleSessions, 15 * 60 * 1000).unref();

function touchSession(sid: string) {
  const entry = sessions.get(sid);
  if (entry) entry.lastUsed = Date.now();
}

// ── Build MCP server for a given user token ──────────────────────────────────
function buildMcpServer(token: string) {
  const server = new McpServer({
    name: 'twiggy-genie-mcp',
    version: '1.1.0',
  });

  // The SDK's server.tool() overloads inflate zod generic instantiation to the
  // point where tsc reports TS2589/TS2769 on optional schemas. Registration is
  // fully typed at the zod layer in ./tools/*; here we register through a
  // loosely-typed shim so `npm run build` stays green. Runtime behaviour
  // (schema validation included) is identical.
  const registerTool = (
    name: string,
    description: string,
    schema: object,
    cb: (params: any) => Promise<{ content: Array<{ type: 'text'; text: string }> }>
  ) => {
    (server as any).tool(name, description, schema, cb);
  };

  const asText = (data: unknown) =>
    ({ content: [{ type: 'text' as const, text: JSON.stringify(data) }] });

  registerTool(
    'search_restaurants',
    'Search for restaurants by city, cuisine, rating, or keyword. Returns a list of matching restaurants.',
    (searchRestaurantsSchema as any).shape,
    async (params: any) => asText(await searchRestaurants(params, token))
  );

  registerTool(
    'get_menu',
    'Get the menu for a specific restaurant. Can filter by veg_type, jain_friendly, max_price, spice_level, allergen_free.',
    (getMenuSchema as any).shape,
    async (params: any) => asText(await getMenu(params, token))
  );

  registerTool(
    'add_to_cart',
    "Add a dish to the user's cart. The backend enforces diet and allergen guardrails.",
    (addToCartSchema as any).shape,
    async (params: any) => asText(await addToCart(params, token))
  );

  registerTool(
    'view_cart',
    "View the current user's cart including items, quantities, and subtotal.",
    {},
    async () => asText(await viewCart(token))
  );

  registerTool(
    'update_cart',
    'Update quantity of a cart item. Set quantity to 0 to remove.',
    (updateCartSchema as any).shape,
    async (params: any) => asText(await updateCart(params, token))
  );

  registerTool(
    'clear_cart',
    "Clear all items from the user's cart.",
    {},
    async () => asText(await clearCart(token))
  );

  registerTool(
    'list_orders',
    "List the user's most recent orders (newest first). Use this before cancel_order or track_order when the user refers to 'my latest order', 'my recent order', or similar without providing an order ID.",
    (listOrdersSchema as any).shape,
    async (params: any) => asText(await listOrders(params, token))
  );

  registerTool(
    'preview_order',
    'Preview the current cart as an order (subtotal, delivery fee, discount, total, ETA). Returns a confirmation_id that must be passed to place_order. Expires in 10 minutes.',
    (previewOrderSchema as any).shape,
    async (params: any) => asText(await previewOrder(params, token))
  );

  registerTool(
    'place_order',
    'Place the order. Requires a valid confirmation_id from preview_order. The confirmation_id expires in 10 minutes and is single-use. For totals above ₹2,000 you MUST also pass confirmed_high_value: true only after the user has explicitly confirmed the amount.',
    (placeOrderSchema as any).shape,
    async (params: any) => asText(await placeOrder(params, token))
  );

  registerTool(
    'track_order',
    'Get the current status and full history of a placed order.',
    (trackOrderSchema as any).shape,
    async (params: any) => asText(await trackOrder(params, token))
  );

  registerTool(
    'cancel_order',
    'Cancel an order. Only possible when status is PLACED, CONFIRMED, or ACCEPTED.',
    (cancelOrderSchema as any).shape,
    async (params: any) => asText(await cancelOrder(params, token))
  );

  return server;
}

// ── Streamable HTTP transport endpoint ──────────────────────────────────────
app.post('/mcp', async (req, res) => {
  const token = req.headers['x-user-token'] as string;
  if (!token) {
    return res.status(401).json({ error: 'x-user-token header required' });
  }

  const sessionId = req.headers['mcp-session-id'] as string | undefined;

  try {
    if (sessionId && sessions.has(sessionId)) {
      // Existing session — touch lastUsed to reset idle timer
      touchSession(sessionId);
      const { transport } = sessions.get(sessionId)!;
      await transport.handleRequest(req, res, req.body);

    } else if (!sessionId && isInitializeRequest(req.body)) {
      // New session — validate token against the backend first so expired /
      // forged tokens are rejected at the door.
      const backendBase = process.env.BACKEND_URL ?? 'http://localhost:4000';
      let tokenValid = false;
      try {
        const authCheck = await fetch(`${backendBase}/api/v1/auth/profile`, {
          headers: { Authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(5000),
        });
        tokenValid = authCheck.ok;
      } catch {
        // Backend temporarily unreachable — allow session creation so the
        // tool calls surface a proper error rather than a silent 401.
        tokenValid = true;
      }
      if (!tokenValid) {
        return res.status(401).json({ error: 'Invalid or expired user token' });
      }

      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: () => crypto.randomUUID(),
        onsessioninitialized: (sid) => {
          sessions.set(sid, { transport, server: mcpServer, lastUsed: Date.now() });
        },
      });
      const mcpServer = buildMcpServer(token);
      await mcpServer.connect(transport);
      await transport.handleRequest(req, res, req.body);

    } else if (sessionId && !sessions.has(sessionId)) {
      // Session ID given but not found — expired or server restarted
      res.status(404).json({ error: 'Session not found or expired. Re-initialize with a new session.' });

    } else {
      res.status(400).json({ error: 'Invalid request: missing session ID or not an initialize request' });
    }
  } catch (err: any) {
    console.error('[MCP] POST error:', err?.message);
    if (!res.headersSent) res.status(500).json({ error: err?.message ?? 'MCP error' });
  }
});

// SSE channel for server-sent notifications
app.get('/mcp', async (req, res) => {
  const sessionId = req.headers['mcp-session-id'] as string;
  if (!sessionId || !sessions.has(sessionId)) {
    return res.status(404).json({ error: 'Session not found' });
  }
  touchSession(sessionId);
  const { transport } = sessions.get(sessionId)!;
  await transport.handleRequest(req, res);
});

// Explicit session teardown
app.delete('/mcp', async (req, res) => {
  const sessionId = req.headers['mcp-session-id'] as string;
  if (sessionId && sessions.has(sessionId)) {
    const { server } = sessions.get(sessionId)!;
    await server.close().catch(() => {});
    sessions.delete(sessionId);
  }
  res.status(200).json({ ok: true });
});

app.get('/health', (_, res) => res.json({
  ok: true,
  service: 'twiggy-genie-mcp',
  version: '1.1.0',
  sessions: sessions.size,
  tools: 11,
}));

app.listen(PORT, () => {
  console.log(`🧞 Twiggy Genie MCP Server v1.1.0 running on port ${PORT} (11 tools, session TTL 1h)`);
});
