/**
 * Migration 4 – Rich notification payloads (full order snapshot per notification).
 */
import { pool } from '../config/database';
import dotenv from 'dotenv';
dotenv.config();

const schema = `
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS data JSONB DEFAULT '{}';
`;

async function migrate4() {
  let lastErr: any;
  for (let attempt = 1; attempt <= 5; attempt++) {
    const client = await pool.connect().catch((e) => { lastErr = e; return null; });
    if (!client) {
      console.log(`Attempt ${attempt}: connection failed, retrying in 5s...`);
      await new Promise(r => setTimeout(r, 5000));
      continue;
    }
    try {
      console.log('Running migration 4...');
      await client.query(schema);
      console.log('✅ Migration 4 complete.');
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
  console.error('Migration 4 failed after retries:', lastErr?.message ?? lastErr);
  process.exit(1);
}

migrate4();
