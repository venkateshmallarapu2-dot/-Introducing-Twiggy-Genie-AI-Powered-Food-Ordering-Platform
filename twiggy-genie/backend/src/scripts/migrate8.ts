/**
 * Migration 8 – secure payment verification ledger.
 * One row per payment attempt; verified receipts are bound (HMAC) to the
 * confirmation + amount before an order can be placed as PAID.
 * Safe to re-run.
 */
import { pool } from '../config/database';
import dotenv from 'dotenv';
dotenv.config();
const schema = `
CREATE TABLE IF NOT EXISTS payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  confirmation_id UUID REFERENCES order_confirmations(id) ON DELETE SET NULL,
  order_id UUID REFERENCES orders(id) ON DELETE SET NULL,
  method VARCHAR(24) NOT NULL,
  amount NUMERIC(10,2) NOT NULL,
  status VARCHAR(16) DEFAULT 'INITIATED' CHECK (status IN ('INITIATED','VERIFIED','FAILED','EXPIRED')),
  otp_hash TEXT NOT NULL,
  attempts INT DEFAULT 0,
  verified_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ NOT NULL DEFAULT NOW() + INTERVAL '10 minutes',
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_payments_user ON payments(user_id);
CREATE INDEX IF NOT EXISTS idx_payments_confirmation ON payments(confirmation_id);
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_payment_status_check;
ALTER TABLE orders ADD CONSTRAINT orders_payment_status_check
  CHECK (payment_status IN ('PENDING','PAID','FAILED','REFUNDED'));
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_payment_method_check;
ALTER TABLE orders ADD CONSTRAINT orders_payment_method_check
  CHECK (payment_method IN ('UPI','GOOGLE_PAY','PHONEPE','CARD','NET_BANKING','COD'));
`;
async function migrate8() {
  let lastErr: any;
  for (let attempt = 1; attempt <= 5; attempt++) {
    const client = await pool.connect().catch((e) => { lastErr = e; return null; });
    if (!client) {
      await new Promise(r => setTimeout(r, 5000));
      continue;
    }
    try {
      await client.query(schema);
      console.log('✅ Migration 8 complete (payments ledger + payment constraints).');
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
  console.error('Migration 8 failed:', lastErr?.message ?? lastErr);
  process.exit(1);
}
migrate8();
