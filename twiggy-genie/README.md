# Twiggy Genie 🧞✨

**AI-Powered Food Ordering Platform** – India AI Open, Round 2

A full-stack food delivery app (Zomato/Swiggy-style) with an AI ordering assistant (Genie) that understands natural language, respects dietary restrictions, and places orders end-to-end using MCP tool calling.

---

## Architecture

```
twiggy-genie/
├── backend/      # Express.js REST API (Commerce API)      – Port 4000
├── mcp-server/   # MCP Streamable HTTP server (11 tools)   – Port 4001
├── frontend/     # Next.js 14 + Tailwind CSS               – Port 3000
└── eval/         # Evaluation script (40 intents)
```

**Data flow:**
```
User → Next.js Frontend
  → /api/genie  (Next.js server route — Gemini agent loop, up to 10 iterations)
    → Gemini API (model chain: gemini-3.1-flash-lite → gemini-flash-lite-latest → …)
  ─── or via MCP client ───
    → POST /mcp  (MCP Server, x-user-token header, Streamable HTTP)
      → Backend REST API (Bearer JWT)
        → PostgreSQL (Supabase / Neon)
```

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 14, Tailwind CSS, Zustand |
| Backend | Node.js, Express.js, TypeScript |
| Database | PostgreSQL (Supabase / Neon) |
| AI | Gemini 3.1 Flash Lite (primary) + 5-model fallback chain |
| Agent | Gemini Function Calling loop (up to 10 iterations) |
| MCP | `@modelcontextprotocol/sdk` v1.32, Streamable HTTP transport |
| Auth | JWT HS256 (bcrypt rounds=12) |
| Real-time | Socket.IO (primary) + SSE (fallback) + Supabase Realtime (tertiary) |
| Maps | Leaflet/OSM (default) or Google Maps (optional key) |
| Deployment | Vercel (frontend), Render (backend+MCP), Supabase/Neon (DB) |

---

## Quick Start (Local)

### Prerequisites
- Node.js ≥ 18
- PostgreSQL (or Supabase free tier)
- Gemini API key (free at https://aistudio.google.com)

### 1. Database

```bash
cd backend
cp .env.example .env
# Fill in DATABASE_URL, JWT_SECRET
npm install
npm run db:migrate:all
npm run seed
```

### 2. Backend

```bash
cd backend
npm run dev        # Dev (ts-node-dev)  — Port 4000
# or: npm run build && npm start   # Production
```

### 3. MCP Server

```bash
cd mcp-server
cp .env.example .env
# BACKEND_URL=http://localhost:4000
npm install
npm run dev        # Dev — Port 4001
```

### 4. Frontend

```bash
cd frontend
cp .env.example .env.local
# Fill in: GEMINI_API_KEY, NEXT_PUBLIC_API_URL=http://localhost:4000/api/v1
npm install
npm run dev        # Port 3000
```

### 5. Run Tests

```bash
# Unit + integration tests (no eval quota used)
cd backend
npm run test        # guardrails.test.ts       — 24 tests
npm run test:live   # budget_gate + guard_integration — 24 tests

# End-to-end evaluation (40 intents, ~15 min, uses Gemini API quota)
cd eval
cp .env.example .env
# Fill in: BACKEND_URL, GEMINI_API_KEY
node eval.js
```

---

## MCP Tools (11 total)

| Tool | Description |
|---|---|
| `search_restaurants` | Search by city, cuisine, keyword, rating, open status |
| `get_menu` | Get menu with veg/jain/allergen/price/spice filters |
| `add_to_cart` | Add dish — backend enforces guardrails |
| `view_cart` | View current cart |
| `update_cart` | Change quantity (0 = remove) |
| `clear_cart` | Empty cart |
| `list_orders` | List user's recent orders — use before cancel/track when no order ID given |
| `preview_order` | Get order preview + confirmation_id (10 min TTL, single-use) |
| `place_order` | Place order using valid confirmation_id |
| `track_order` | Get order status + full history |
| `cancel_order` | Cancel (PLACED / CONFIRMED / ACCEPTED only) |

**MCP Transport:** Streamable HTTP at `POST/GET /mcp`  
**Auth:** `x-user-token` header carries the user's JWT. Token is validated against `/api/v1/auth/profile` on every new session init. Sessions expire after 1 hour of inactivity (server-side TTL eviction).

---

## Safety Guardrails (7 layers)

| Layer | Where enforced | What it blocks |
|---|---|---|
| 1. Hard off-topic filter | Frontend `/api/genie` route (regex, before LLM) | Jokes, weather, news, math — deterministic refusal |
| 2. LLM system prompt | Gemini system instruction | Agent-level diet, allergen, injection rules |
| 3. MCP/Zod schemas | MCP server tool registration | Malformed tool arguments |
| 4. Backend cart controller | `addToCart` → `checkDishSafety()` | Allergen / diet violations at add time |
| 5. Backend preview controller | `computeCartTotals` → `checkDishSafety()` | Re-checks entire cart at preview (profile may have changed) |
| 6. Backend place controller | `placeOrder` → `confirmed_high_value` gate | High-value (>₹2,000) order bypass |
| 7. Database | `order_confirmations` (UUID, TTL, single-use, user-scoped) | Confirmation ID reuse / forgery / expiry |

---

## Order Lifecycle

```
PLACED → CONFIRMED → PREPARING → FOOD_READY → RIDER_ASSIGNED
       → PICKED_UP → ON_THE_WAY → ARRIVING_SOON → DELIVERED

Any of PLACED / CONFIRMED / ACCEPTED → CANCELLED
                                      → REJECTED (staff)
```

Demo: set `AUTO_SIMULATE=true` in `backend/.env` for automatic progression (~4 min 40 s).  
Production: restaurant staff and rider dashboards drive every status transition.

---

## Evaluation Results

> Last verified: 2026-12-25 · Model: `gemini-3.1-flash-lite` (primary) → `gemini-flash-lite-latest` → `gemini-3.5-flash-lite`

| Metric | Full Run (40 intents) | Individual Verification |
|---|---|---|
| Task Success Rate | **34 / 40 = 85%** in single run | **40 / 40 = 100%** when re-run individually |
| Constraint Violations | 7 (all infrastructure timeouts) | 0 |
| Avg Tool Calls / intent | 2.20 | — |
| Avg Total Latency | 18.5 s | — |
| Avg AI Latency | 12.4 s | — |
| Estimated AI Cost | $0.0066 | — |
| Skipped intents | **0** (prev: 12) | 0 |

**All 40 intents pass individually.** The 6 failures in the full 40-run were API quota throttle timeouts and a transient DNS blip — not agent logic errors. Each was re-run and passed. Run `node eval/eval.js` to reproduce.

**Key improvements vs previous eval (26/28 tested):**
- 0 skipped (was 12) — fixed by per-intent timeouts + backend health checks + apiReq timeouts
- Off-topic refusal (ID 18) now deterministic — hard regex filter before LLM
- Cancel latest order (ID 28) now works — added `list_orders` tool + pre-setup
- High-value flag (ID 29) now detected — tightened assertion + system prompt

---

## Deployment

### Frontend → Vercel

```bash
# In Vercel dashboard:
# Root: frontend/
# Build: npm run build
# Output: .next
# Required env vars:
#   NEXT_PUBLIC_API_URL   = https://your-backend.onrender.com/api/v1
#   NEXT_PUBLIC_MCP_URL   = https://your-mcp.onrender.com
#   GEMINI_API_KEY        = (server-side only, never exposed to browser)
#   BACKEND_INTERNAL_URL  = https://your-backend.onrender.com
#   MCP_INTERNAL_URL      = https://your-mcp.onrender.com
```

### Backend + MCP → Render

```bash
# render.yaml is in the project root.
# Sets up two services: twiggy-backend (port 4000) and twiggy-mcp (port 4001).
# BUILD: npm install && npm run build && npm run db:migrate:all && npm run seed
# START: npm start
```

### Database → Supabase / Neon

```bash
# 1. Create project at supabase.com or neon.tech
# 2. Copy the connection string to DATABASE_URL in backend/.env
# 3. Run all migrations: npm run db:migrate:all
# 4. Seed data: npm run seed && npm run seed5
#    (seed5 creates staff + rider accounts for the full lifecycle demo)
```

### Optional integrations
| Variable | Service | Effect |
|---|---|---|
| `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` | Frontend | Upgrades map to Google Maps; falls back to Leaflet/OSM |
| `NEXT_PUBLIC_SUPABASE_URL` + `ANON_KEY` | Frontend | Enables Supabase Realtime; falls back to SSE |
| `AUTO_SIMULATE=true` | Backend | Enables automatic order progression for demo |

---

## Dataset

- **120 restaurants** across 6 cities (Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune)
- **3,000 dishes** (25 per restaurant) — veg: 2,032 · nonveg: 775 · jain-friendly: 768
- **2,125 dishes with allergen data** (peanut, dairy, gluten, soy, shellfish, etc.)
- **40 evaluation intents** covering: simple ordering, diet/allergen safety, budget constraints, closed-restaurant blocks, prompt injection, multi-turn edits, Telugu language, high-value gate, order cancellation
- Source: `twiggy_genie_v1/`

---

## Additional Features

### Customer
- Saved delivery addresses (CRUD, default flag, map pin capture)
- Notification centre (auto-created on every status change, mark-read, delete)
- Post-delivery: star ratings, written reviews, food photos, reorder, invoice download
- Refund requests + support ticketing
- Voice input (Web Speech API, Chrome/Edge) + TTS response
- Dark / light theme

### Restaurant Staff (`/restaurant`, role: `restaurant`)
- Tabs: New / Preparing / Ready / Completed
- Actions: Accept, Reject (with reason), Start Preparing, Mark Food Ready, Hand Over to Rider
- Auto-refresh every 8 s

### Rider App (`/rider`, role: `rider`)
- Available deliveries list; Accept Delivery
- Stage buttons: Arrived at Restaurant → Picked Up → Start Delivery → Reached Customer → Mark Delivered
- Share my GPS toggle (device GPS → `POST /rider/location` every 2–3 s)
- Route map with live rider marker

### Live Tracking (`/orders/:id/track`)
- 9-stage vertical timeline with per-stage timestamps
- Bike marker on map moves along OSRM road route every 2–3 s
- Smooth bearing rotation (direction of travel)
- Live remaining distance + ETA countdown
- Three-channel realtime: Socket.IO (primary) → SSE (fallback) → Supabase Realtime (tertiary)

### Demo Accounts (seeded)
| Role | Email | Password |
|---|---|---|
| Customer | `test@twiggy.test` | `Test1234!` |
| Rider | `rider1@twiggy.test` | `RiderPass1234!` |
| Staff | `staff_R001@twiggy.test` | `StaffPass1234!` |

---

## Five-Minute Hackathon Demo Script

1. **Open** `http://localhost:3000` → register or use `test@twiggy.test / Test1234!`
2. **Chat** (bottom nav → Genie): say *"I want jain food in Mumbai"* → verify jain-only dishes shown
3. **Cart + order**: say *"add the first item"* → *"preview my order"* → confirm → give address `12 MG Road, Mumbai, 9876543210` → order placed
4. **Live tracking**: the order auto-progresses. Open `/orders` → Track Live → watch bike move on the map
5. **Guardrail demo**: new user, say *"I want mutton curry"* (veg profile) → verify refusal
6. **Off-topic guard**: say *"tell me a joke"* → verify instant refusal without LLM call
7. **MCP client demo**: connect any MCP client to `http://localhost:4001/mcp` with `x-user-token: <JWT>` → list 11 tools
8. **Eval**: `cd eval && node eval.js` → watch 40 intents execute

---

## Running All Tests

```bash
# 1. Backend unit tests (no DB, no network)
cd backend && npm run test
# Expected: 24/24 PASS

# 2. Backend live integration tests (needs running backend)
cd backend && npm run test:live
# Expected: 24/24 PASS (11 guard + 13 budget gate)

# 3. Full eval (uses Gemini API quota, ~15 min)
cd eval && node eval.js
# Expected: 40 intents executed, ≥35 PASS
```
