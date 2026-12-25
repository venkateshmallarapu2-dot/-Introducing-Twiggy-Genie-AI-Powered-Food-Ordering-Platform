/**
 * Migration 5 – Full order lifecycle, dashboards, realtime, RLS.
 * Safe to re-run (all statements are IF NOT EXISTS / DO blocks).
 */
import { pool } from '../config/database';
import dotenv from 'dotenv';
dotenv.config();

const schema = `
-- ── Extended order lifecycle ────────────────────────────────────────────────
DO $$ BEGIN
  ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_status_check;
  ALTER TABLE orders ADD CONSTRAINT orders_status_check CHECK (status IN (
    'PLACED','CONFIRMED','PREPARING','FOOD_READY','RIDER_ASSIGNED','PICKED_UP',
    'ON_THE_WAY','ARRIVING_SOON','DELIVERED','CANCELLED','REJECTED',
    -- legacy values kept so existing rows stay valid
    'ACCEPTED','OUT_FOR_DELIVERY'
  ));
EXCEPTION WHEN OTHERS THEN RAISE NOTICE 'orders status constraint: %', SQLERRM; END $$;

-- ── User roles (customer / restaurant staff / rider) ────────────────────────
ALTER TABLE users ADD COLUMN IF NOT EXISTS role VARCHAR(20) DEFAULT 'customer'
  CHECK (role IN ('customer','restaurant','rider'));
ALTER TABLE users ADD COLUMN IF NOT EXISTS restaurant_id VARCHAR(10) REFERENCES restaurants(id);
ALTER TABLE users ADD COLUMN IF NOT EXISTS vehicle TEXT;
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);

-- ── Delivery assignments (rider workflow) ──────────────────────────────────
CREATE TABLE IF NOT EXISTS delivery_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
  rider_user_id UUID REFERENCES users(id),
  status VARCHAR(20) DEFAULT 'ASSIGNED' CHECK (status IN
    ('ASSIGNED','ACCEPTED','AT_RESTAURANT','PICKED_UP','ON_ROUTE','ARRIVED','DELIVERED','CANCELLED')),
  reason TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_assignments_rider ON delivery_assignments(rider_user_id);
CREATE INDEX IF NOT EXISTS idx_assignments_status ON delivery_assignments(status);

-- ── Rider locations: link to real rider account + vehicle ────────────────────
ALTER TABLE rider_locations ADD COLUMN IF NOT EXISTS rider_user_id UUID REFERENCES users(id);
ALTER TABLE rider_locations ADD COLUMN IF NOT EXISTS vehicle TEXT;

-- ── Realtime publication (Supabase Realtime) ────────────────────────────────
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE orders;
EXCEPTION WHEN duplicate_object THEN NULL;
   WHEN undefined_object THEN RAISE NOTICE 'publication supabase_realtime missing'; END $$;
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE order_status_history;
EXCEPTION WHEN duplicate_object THEN NULL;
   WHEN undefined_object THEN RAISE NOTICE 'publication supabase_realtime missing'; END $$;
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE rider_locations;
EXCEPTION WHEN duplicate_object THEN NULL;
   WHEN undefined_object THEN RAISE NOTICE 'publication supabase_realtime missing'; END $$;
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE delivery_assignments;
EXCEPTION WHEN duplicate_object THEN NULL;
   WHEN undefined_object THEN RAISE NOTICE 'publication supabase_realtime missing'; END $$;

-- ── RLS: backend connects as postgres (BYPASSRLS); anon needs SELECT for realtime ──
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE rider_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE delivery_assignments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS rt_orders_select ON orders;
CREATE POLICY rt_orders_select ON orders FOR SELECT TO anon USING (true);
DROP POLICY IF EXISTS rt_history_select ON order_status_history;
CREATE POLICY rt_history_select ON order_status_history FOR SELECT TO anon USING (true);
DROP POLICY IF EXISTS rt_riderloc_select ON rider_locations;
CREATE POLICY rt_riderloc_select ON rider_locations FOR SELECT TO anon USING (true);
DROP POLICY IF EXISTS rt_assign_select ON delivery_assignments;
CREATE POLICY rt_assign_select ON delivery_assignments FOR SELECT TO anon USING (true);
`;

async function migrate5() {
  let lastErr: any;
  for (let attempt = 1; attempt <= 5; attempt++) {
    const client = await pool.connect().catch((e) => { lastErr = e; return null; });
    if (!client) {
      console.log(`Attempt ${attempt}: connection failed, retrying in 5s...`);
      await new Promise(r => setTimeout(r, 5000));
      continue;
    }
    try {
      console.log('Running migration 5...');
      await client.query(schema);
      console.log('✅ Migration 5 complete.');
      client.release();
      await pool.end();
      return;
    } catch (err) {
      lastErr = err;
      console.error(`Attempt ${attempt} failed:`, (err as any).message);
      client.release(true);
      await new Promise(r => setTimeout(r, 5000));
    }
  }
  console.error('Migration 5 failed after retries:', lastErr?.message ?? lastErr);
  process.exit(1);
}

migrate5();
