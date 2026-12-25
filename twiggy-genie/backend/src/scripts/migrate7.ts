/**
 * Migration 7 – Checkout, payments, delivery OTP, ratings & refunds.
 * Safe to re-run.
 */
import { pool } from '../config/database';
import dotenv from 'dotenv';
dotenv.config();

const schema = `
ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_method VARCHAR(24) DEFAULT 'COD';
ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_status VARCHAR(24) DEFAULT 'PENDING';
ALTER TABLE orders ADD COLUMN IF NOT EXISTS promo_code TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS discount_amount NUMERIC DEFAULT 0;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_instructions TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_otp INTEGER;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS invoice_no TEXT;

CREATE TABLE IF NOT EXISTS promo_codes (
  code VARCHAR(32) PRIMARY KEY,
  label TEXT NOT NULL,
  discount_percent NUMERIC DEFAULT 0,
  flat_amount NUMERIC DEFAULT 0,
  max_discount NUMERIC DEFAULT 500,
  min_order NUMERIC DEFAULT 0,
  active BOOLEAN DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS order_ratings (
  order_id UUID PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id),
  restaurant_rating INT CHECK (restaurant_rating BETWEEN 1 AND 5),
  rider_rating INT CHECK (rider_rating BETWEEN 1 AND 5),
  review_text TEXT,
  photos JSONB DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS refund_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id),
  reason TEXT NOT NULL,
  detail TEXT,
  status VARCHAR(20) DEFAULT 'OPEN' CHECK (status IN ('OPEN','APPROVED','REJECTED','REFUNDED')),
  refund_amount NUMERIC DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_refunds_order ON refund_requests(order_id);
`;

async function migrate7() {
  let lastErr: any;
  for (let attempt = 1; attempt <= 5; attempt++) {
    const client = await pool.connect().catch((e) => { lastErr = e; return null; });
    if (!client) {
      await new Promise(r => setTimeout(r, 5000));
      continue;
    }
    try {
      await client.query(schema);
      await client.query(`
        INSERT INTO promo_codes (code, label, discount_percent, flat_amount, max_discount, min_order) VALUES
          ('WELCOME10', '10% off your feast (max ₹100)', 10, 0, 100, 0),
          ('AURORA15',  '15% off orders above ₹500 (max ₹150)', 15, 0, 150, 500),
          ('FEAST50',   'Flat ₹50 off orders above ₹400', 0, 50, 50, 400)
        ON CONFLICT (code) DO NOTHING;
      `);
      console.log('✅ Migration 7 complete (checkout, payments, OTP, ratings, refunds).');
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
  console.error('Migration 7 failed:', lastErr?.message ?? lastErr);
  process.exit(1);
}

migrate7();
