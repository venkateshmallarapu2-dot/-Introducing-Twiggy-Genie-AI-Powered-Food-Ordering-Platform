import { pool } from '../config/database';
import dotenv from 'dotenv';
dotenv.config();

async function fix() {
  const client = await pool.connect();
  try {
    await client.query('ALTER TABLE dishes DROP CONSTRAINT IF EXISTS dishes_spice_level_check');
    await client.query('ALTER TABLE dishes ADD CONSTRAINT dishes_spice_level_check CHECK (spice_level BETWEEN 0 AND 5)');
    console.log('✅ Constraint fixed: spice_level now allows 0-5');
  } finally {
    client.release();
    await pool.end();
  }
}
fix().catch(console.error);
