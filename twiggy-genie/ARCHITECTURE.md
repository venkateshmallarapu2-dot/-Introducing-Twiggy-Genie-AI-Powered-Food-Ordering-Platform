# Twiggy Genie – Architecture

## Overview

Twiggy Genie is a full-stack AI-powered food delivery platform. The AI ordering assistant ("Genie") understands natural language, respects per-user dietary preferences, and places orders end-to-end using an MCP tool-calling loop.

---

## Component Map

```
┌─────────────────────────────────────────────────────────────────────┐
│  User (browser / MCP client)                                        │
└──────────────────────────┬──────────────────────────────────────────┘
                           │ HTTPS
                           ▼
┌─────────────────────────────────────────────────────────────────────┐
│  Next.js 14 Frontend  (Vercel)                                      │
│  ┌────────────────┐  ┌──────────────────────────────────────────┐   │
│  │  Pages / UI    │  │  API Routes (server-side)                │   │
│  │  /chat         │  │  POST /api/genie  ← Gemini agent loop   │   │
│  │  /restaurants  │  │  POST /api/support ← Support chat       │   │
│  │  /orders/:id   │  │  GET  /api/proxy/[...path] ← passthru   │   │
│  │  /rider        │  └──────────────────────────────────────────┘   │
│  │  /restaurant   │                                                  │
│  └────────────────┘                                                  │
└──────────────┬───────────────────────────────────────────────────────┘
               │ x-user-token (JWT)   Bearer JWT
               ▼                        ▼
┌──────────────────────────┐  ┌────────────────────────────────────────┐
│  MCP Server  (Render)    │  │  Commerce API / Backend  (Render)      │
│  Port 4001               │  │  Port 4000                             │
│                          │  │                                        │
│  Streamable HTTP /mcp    │  │  Express + TypeScript                  │
│  10 tools (Zod schemas)  │──▶  REST endpoints under /api/v1         │
│  Token pre-validated at  │  │  JWT middleware (authenticate)         │
│  session creation        │  │  Role middleware (loadRole/requireRole)│
│                          │  │  Socket.IO real-time                   │
│  Tools:                  │  │                                        │
│  search_restaurants      │  │  Controllers:                          │
│  get_menu                │  │  auth, restaurant, cart, order,        │
│  add_to_cart             │  │  checkout, aftercare, notification,    │
│  view_cart               │  │  settings, support, staff, riderOps   │
│  update_cart             │  └──────────────────┬─────────────────────┘
│  clear_cart              │                     │ SQL (pg pool)
│  preview_order           │                     ▼
│  place_order             │  ┌────────────────────────────────────────┐
│  track_order             │  │  PostgreSQL  (Supabase / Neon)         │
│  cancel_order            │  │                                        │
└──────────────────────────┘  │  Tables (migration order):            │
                              │  1. users, restaurants, dishes,        │
                              │     carts, cart_items,                 │
                              │     order_confirmations, orders,       │
                              │     order_status_history               │
                              │  2. notifications, saved_addresses,    │
                              │     rider_locations                    │
                              │  3. support_tickets                    │
                              │  4. notifications.data (JSONB col)     │
                              │  5. delivery_assignments, user roles,  │
                              │     Supabase Realtime + RLS            │
                              │  6. orders address fields              │
                              │  7. payment_method, promo_codes,       │
                              │     order_ratings, refund_requests     │
                              │  8. payments ledger                    │
                              └────────────────────────────────────────┘
```

---

## Data Flow — AI Ordering

```
User types message
  → GenieChat.tsx (React)
    → POST /api/genie  (Next.js server route)
      → Gemini 1.5 Flash (tool-calling loop, up to 10 iterations)
        → MCP Client (StreamableHTTPClientTransport)
          → POST /mcp  (MCP Server, x-user-token header)
            → Token validated against /api/v1/auth/profile
            → Tool handler calls Commerce API (Bearer JWT)
              → Guardrails enforced in DB (allergens, diet, closed, budget)
              → PostgreSQL read/write
            ← Tool result (JSON)
          ← MCP response
        ← Gemini text + card data
      ← Streamed response (§CARDS§ sentinel protocol)
    ← Rendered chat bubbles + structured cards
```

---

## Guardrail Layers

| Layer | Mechanism | What it blocks |
|---|---|---|
| **1 — LLM prompt** | System prompt rules 1-10 | Agent attempting to skip steps |
| **2 — API schema** | Zod schemas on MCP tools | Malformed tool arguments |
| **3 — Backend middleware** | `checkDishSafety()` in `guards.ts` | Allergen/diet violations at cart add |
| **4 — Backend controller** | `cartController.addToCart` → `is_open` check | Adding items from closed restaurants |
| **5 — Backend controller** | `computeCartTotals` → `restaurant.is_open` check | Previewing/placing from closed restaurants |
| **6 — Backend controller** | `placeOrder` → `confirmed_high_value` gate | High-value (>₹2,000) order bypass |
| **7 — Database** | `order_confirmations` table (UUID, TTL, single-use, user-scoped) | Confirmation ID reuse / forgery / expiry |

---

## Order Lifecycle

```
PLACED
  → CONFIRMED      (staff accepts)
  → PREPARING      (kitchen starts)
  → FOOD_READY     (packed)
  → RIDER_ASSIGNED (rider accepts)
  → PICKED_UP      (collected from restaurant)
  → ON_THE_WAY     (en route)
  → ARRIVING_SOON  (near customer)
  → DELIVERED      ✓

Any of PLACED / CONFIRMED / ACCEPTED → CANCELLED
                                      REJECTED (staff rejects)
```

Auto-simulation (demo): controlled by `AUTO_SIMULATE=true` in backend `.env`.  
Production: restaurant staff and rider dashboards drive every status transition.

---

## Real-time Tracking — Three-channel Architecture

```
Socket.IO (primary, ~1-3 s)
  ↑ fallback
SSE /orders/:id/track (secondary, 2 s poll)
  ↑ fallback
Supabase Realtime postgres_changes (tertiary)
```

The frontend connects all three in parallel. Whichever delivers an update first wins; the others are discarded silently.

---

## Authentication & Authorisation

- **Auth:** JWT (bcrypt-hashed passwords, `bcryptjs` rounds=12). Tokens expire per `JWT_EXPIRES_IN` env var (default 7 days).
- **Routes:** `authenticate` middleware verifies JWT and attaches `req.userId`. All cart, order, notification, and settings routes require it.
- **Role-based access:** `loadRole` reads `users.role` (`customer` / `restaurant` / `rider`). `requireRole('restaurant')` and `requireRole('rider')` guard dashboard routes. Cross-role calls return 403.
- **MCP:** `x-user-token` header carries the same JWT. The MCP server validates it against `/api/v1/auth/profile` on session creation before any tool is exposed.

---

## Key Design Decisions

| Decision | Rationale |
|---|---|
| MCP over raw function calling | Interoperable with any MCP-compatible client (Claude, etc.); clean separation between agent logic and API access |
| Backend-enforced guardrails | LLM compliance is unreliable; allergen/diet/closed-restaurant checks run at the DB layer regardless of what the model does |
| Confirmation ID in DB | Prevents replay attacks, enforces preview-before-place, gates high-value orders at the API level |
| Flat ₹30 delivery fee | Simplifies demo; real fee would use distance × rate |
| OSRM public demo server | No API key needed; falls back to haversine straight-line on timeout |
| Supabase Realtime + RLS | Enables push without a custom WebSocket server; `anon` SELECT policies allow the frontend to subscribe while the backend writes via a privileged connection |
| AUTO_SIMULATE flag | Demo deployments can progress orders automatically; production defaults to manual staff/rider workflow |

---

## Directory Structure

```
twiggy-genie/
├── backend/              Express.js REST API
│   ├── src/
│   │   ├── config/       DB pool
│   │   ├── controllers/  One file per domain
│   │   ├── middleware/   auth, errorHandler
│   │   ├── models/       (schema lives in migration scripts)
│   │   ├── realtime/     Socket.IO emitters
│   │   ├── routes/       Single index.ts router
│   │   ├── scripts/      migrate1-8, seed, seed5
│   │   └── utils/        distance, eta, guards, polyline
│   └── package.json
├── mcp-server/           MCP Streamable HTTP server
│   ├── src/
│   │   ├── tools/        One file per tool group
│   │   └── utils/        apiClient
│   └── package.json
├── frontend/             Next.js 14
│   ├── src/
│   │   ├── app/          Pages + API routes
│   │   ├── components/   genie/, maps/, order/, restaurant/, rider/, staff/, ui/
│   │   ├── lib/          api, images, realtime, routing, socket, theme, voice
│   │   ├── store/        authStore, cartStore (Zustand)
│   │   └── types/        index.ts, global.d.ts
│   └── package.json
├── eval/                 Evaluation script (25+ intents)
│   └── eval.js
├── twiggy_genie_v1/      Dataset: 120 restaurants, 3000 dishes, intents
├── ARCHITECTURE.md       ← this file
└── README.md
```

---

## Environment Variables

| Variable | Service | Purpose |
|---|---|---|
| `DATABASE_URL` | backend | PostgreSQL connection string |
| `JWT_SECRET` | backend | HMAC key for JWT + payment receipts |
| `JWT_EXPIRES_IN` | backend | Token lifetime (default `7d`) |
| `FRONTEND_URL` | backend | CORS allow-list |
| `MCP_SERVER_URL` | backend | CORS allow-list |
| `AUTO_SIMULATE` | backend | `true` = demo auto-progression |
| `BACKEND_URL` | mcp-server | Commerce API base URL |
| `GEMINI_API_KEY` | frontend | Gemini API key (server-side only) |
| `MCP_INTERNAL_URL` | frontend | MCP server base URL (server-side) |
| `NEXT_PUBLIC_API_URL` | frontend | Commerce API (client-side) |
| `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` | frontend | Optional; falls back to Leaflet |
| `NEXT_PUBLIC_SUPABASE_URL` | frontend | Optional; falls back to SSE |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | frontend | Optional; falls back to SSE |
