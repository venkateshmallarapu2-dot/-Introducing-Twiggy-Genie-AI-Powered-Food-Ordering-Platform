/**
 * Migration 6 – structured, map-confirmed delivery addresses on orders.
 * Adds house/street/area/landmark/contact + destination coordinates so live
 * tracking and rider routing use the exact customer pin.
 * Safe to re-run (IF NOT EXISTS everywhere).
 */
import { pool } from '../config/database';
import dotenv from 'dotenv';
dotenv.config();

const schema = `
ALTER TABLE orders ADD COLUMN IF NOT EXISTS house_number TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS street TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS area TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS landmark TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS contact_phone VARCHAR(20);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS dest_lat DOUBLE PRECISION;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS dest_lng DOUBLE PRECISION;
`;

async function migrate6() {
  let lastErr: any;
  for (let attempt = 1; attempt <= 5; attempt++) {
    const client = await pool.connect().catch((e) => { lastErr = e; return null; });
    if (!client) {
      console.log(`Attempt ${attempt}: connection failed, retrying in 5s...`);
      await new Promise(r => setTimeout(r, 5000));
      continue;
    }
    try {
      console.log('Running migration 6 (delivery address fields)...');
      await client.query(schema);
      console.log('✅ Migration 6 complete.');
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
  console.error('Migration 6 failed after retries:', lastErr?.message ?? lastErr);
  process.exit(1);
}

migrate6();
