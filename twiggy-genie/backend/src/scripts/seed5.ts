/**
 * Seed 5 – restaurant staff accounts (one per restaurant) + demo riders.
 * Passwords: staff StaffPass1234! / riders RiderPass1234!
 */
import { pool } from '../config/database';
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
dotenv.config();

async function seed5() {
  let lastErr: any;
  for (let attempt = 1; attempt <= 5; attempt++) {
    const client = await pool.connect().catch((e) => { lastErr = e; return null; });
    if (!client) {
      console.log(`Attempt ${attempt}: connection failed, retrying in 5s...`);
      await new Promise(r => setTimeout(r, 5000));
      continue;
    }
    try {
      console.log('Seeding staff & riders...');
      const staffHash = await bcrypt.hash('StaffPass1234!', 10);
      const riderHash = await bcrypt.hash('RiderPass1234!', 10);

      const restaurants = await client.query('SELECT id, name, city FROM restaurants ORDER BY id');
      let staffCount = 0;
      for (const r of restaurants.rows) {
        await client.query(
          `INSERT INTO users (email, password_hash, name, phone, city, role, restaurant_id)
           VALUES ($1,$2,$3,$4,$5,'restaurant',$6)
           ON CONFLICT (email) DO UPDATE SET role='restaurant', restaurant_id=EXCLUDED.restaurant_id`,
          [`staff_${r.id.toLowerCase()}@twiggy.test`, staffHash, `${r.name} Staff`, '+91 9000000000', r.city, r.id]
        );
        staffCount++;
      }
      console.log(`✅ ${staffCount} restaurant staff accounts ready (staff_R001@twiggy.test …)`);

      const riders = [
        ['rider1@twiggy.test', 'Ravi Kumar',   'KA-01-AB-1234', 12.9716, 77.5946],
        ['rider2@twiggy.test', 'Suresh Babu',  'KA-02-CD-5678', 12.9352, 77.6245],
        ['rider3@twiggy.test', 'Mohammed Ali',  'KA-03-EF-9012', 12.9081, 77.6476],
        ['rider4@twiggy.test', 'Arjun Sharma',  'KA-04-GH-3456', 13.0298, 77.5910],
        ['rider5@twiggy.test', 'Deepak Singh',  'KA-05-IJ-7890', 12.9611, 77.6387],
      ] as const;
      for (const [email, name, vehicle, lat, lng] of riders) {
        await client.query(
          `INSERT INTO users (email, password_hash, name, phone, city, role, vehicle, lat, lng)
           VALUES ($1,$2,$3,$4,'Bengaluru','rider',$5,$6,$7)
           ON CONFLICT (email) DO UPDATE SET role='rider', vehicle=EXCLUDED.vehicle, lat=EXCLUDED.lat, lng=EXCLUDED.lng`,
          [email, riderHash, name, '+91 9800000000', vehicle, lat, lng]
        );
      }
      console.log('✅ 5 rider accounts ready (rider1@twiggy.test / RiderPass1234!)');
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
  console.error('Seed 5 failed after retries:', lastErr?.message ?? lastErr);
  process.exit(1);
}

seed5();
