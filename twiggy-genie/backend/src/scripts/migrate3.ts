/**
 * Migration 3 – Support tickets for Help & Support center.
 */
import { pool } from '../config/database';
import dotenv from 'dotenv';
dotenv.config();

const schema = `
CREATE TABLE IF NOT EXISTS support_tickets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  order_id UUID REFERENCES orders(id) ON DELETE SET NULL,
  category VARCHAR(50) NOT NULL,
  subject VARCHAR(255) NOT NULL,
  message TEXT NOT NULL,
  contact_email VARCHAR(255),
  status VARCHAR(20) DEFAULT 'OPEN' CHECK (status IN ('OPEN','IN_PROGRESS','RESOLVED','CLOSED')),
  reply TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_support_tickets_user ON support_tickets(user_id);
`;

async function migrate3() {
  let lastErr: any;
  for (let attempt = 1; attempt <= 5; attempt++) {
    const client = await pool.connect().catch((e) => { lastErr = e; return null; });
    if (!client) {
      console.log(`Attempt ${attempt}: connection failed, retrying in 5s...`);
      await new Promise(r => setTimeout(r, 5000));
      continue;
    }
    try {
      console.log('Running migration 3...');
      await client.query(schema);
      console.log('✅ Migration 3 complete.');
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
  console.error('Migration 3 failed after retries:', lastErr?.message ?? lastErr);
  process.exit(1);
}

migrate3();
