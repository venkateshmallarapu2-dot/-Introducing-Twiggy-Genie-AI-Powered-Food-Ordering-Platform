/**
 * Migration 2 – Additional tables for new customer features.
 * Run: npx ts-node src/scripts/migrate2.ts
 */
import { pool } from '../config/database';
import dotenv from 'dotenv';
dotenv.config();

const schema = `
-- Notifications
CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  order_id UUID REFERENCES orders(id) ON DELETE CASCADE,
  type VARCHAR(50) NOT NULL,
  title VARCHAR(255) NOT NULL,
  body TEXT NOT NULL,
  read BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id);
CREATE INDEX IF NOT EXISTS idx_notifications_read ON notifications(user_id, read);

-- Saved addresses
CREATE TABLE IF NOT EXISTS saved_addresses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  label VARCHAR(100) NOT NULL,
  address TEXT NOT NULL,
  lat DECIMAL(10,6),
  lng DECIMAL(10,6),
  is_default BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_saved_addresses_user ON saved_addresses(user_id);

-- Rider locations (simulated) per active order
CREATE TABLE IF NOT EXISTS rider_locations (
  order_id UUID PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
  rider_name VARCHAR(255) NOT NULL,
  rider_phone VARCHAR(20),
  rider_photo_seed INT DEFAULT 1,
  lat DECIMAL(10,6) NOT NULL,
  lng DECIMAL(10,6) NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- User notification preferences
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS notification_order BOOLEAN DEFAULT true,
  ADD COLUMN IF NOT EXISTS notification_promo BOOLEAN DEFAULT true,
  ADD COLUMN IF NOT EXISTS language VARCHAR(10) DEFAULT 'en';
`;

async function migrate2() {
  let lastErr: any;
  for (let attempt = 1; attempt <= 5; attempt++) {
    const client = await pool.connect().catch((e) => { lastErr = e; return null; });
    if (!client) {
      console.log(`Attempt ${attempt}: connection failed, retrying in 5s...`);
      await new Promise(r => setTimeout(r, 5000));
      continue;
    }
    try {
      console.log('Running migration 2...');
      await client.query(schema);
      console.log('✅ Migration 2 complete.');
      client.release();
      await pool.end();
      return;
    } catch (err) {
      lastErr = err;
      console.error(`Attempt ${attempt} failed:`, (err as any).message);
      client.release(true); // destroy possibly-broken client
      await new Promise(r => setTimeout(r, 5000));
    }
  }
  console.error('Migration 2 failed after retries:', lastErr?.message ?? lastErr);
  process.exit(1);
}

migrate2();
