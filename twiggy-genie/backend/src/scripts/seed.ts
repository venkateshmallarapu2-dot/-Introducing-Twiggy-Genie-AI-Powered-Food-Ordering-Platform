import { pool } from '../config/database';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
dotenv.config();

const DATA_DIR = path.join(__dirname, '../../../../twiggy_genie_v1');

interface Restaurant {
  id: string; name: string; city: string; cuisine: string; description: string;
  lat: number; lng: number; rating: number; open_hours: string; is_open: boolean; price_band: number;
}

interface Dish {
  id: string; restaurant_id: string; name: string; veg_type: string;
  jain_friendly: boolean; spice_level: number; allergens: string[];
  price: number; prep_minutes: number; rating: number;
}

async function bulkUpsert(client: any, table: string, columns: string[], rows: any[][], conflictCol: string, updateCols: string[]) {
  const CHUNK = 200;
  for (let i = 0; i < rows.length; i += CHUNK) {
    const chunk = rows.slice(i, i + CHUNK);
    const placeholders: string[] = [];
    const values: any[] = [];
    let idx = 1;
    for (const row of chunk) {
      placeholders.push(`(${row.map(() => `$${idx++}`).join(',')})`);
      values.push(...row);
    }
    const updateSet = updateCols.map(c => `${c}=EXCLUDED.${c}`).join(',');
    const sql = `INSERT INTO ${table} (${columns.join(',')}) VALUES ${placeholders.join(',')} ON CONFLICT (${conflictCol}) DO UPDATE SET ${updateSet}`;
    await client.query(sql, values);
    process.stdout.write(`\r  ${Math.min(i + CHUNK, rows.length)} / ${rows.length}  `);
  }
}

async function seed() {
  const client = await pool.connect();
  try {
    console.log('Seeding restaurants...');
    const restaurants: Restaurant[] = JSON.parse(
      fs.readFileSync(path.join(DATA_DIR, 'restaurants.json'), 'utf-8')
    );
    const rRows = restaurants.map(r => [
      r.id, r.name, r.city, r.cuisine, r.description,
      r.lat, r.lng, r.rating, r.open_hours, r.is_open, r.price_band
    ]);
    await bulkUpsert(client, 'restaurants',
      ['id','name','city','cuisine','description','lat','lng','rating','open_hours','is_open','price_band'],
      rRows, 'id',
      ['name','city','cuisine','description','lat','lng','rating','open_hours','is_open','price_band']
    );
    console.log(`\n✅ Seeded ${restaurants.length} restaurants.`);

    console.log('Seeding dishes...');
    const dishes: Dish[] = JSON.parse(
      fs.readFileSync(path.join(DATA_DIR, 'dishes.json'), 'utf-8')
    );
    const dRows = dishes.map(d => [
      d.id, d.restaurant_id, d.name, d.veg_type, d.jain_friendly,
      d.spice_level, d.allergens, d.price, d.prep_minutes, d.rating
    ]);
    await bulkUpsert(client, 'dishes',
      ['id','restaurant_id','name','veg_type','jain_friendly','spice_level','allergens','price','prep_minutes','rating'],
      dRows, 'id',
      ['name','veg_type','jain_friendly','spice_level','allergens','price','prep_minutes','rating']
    );
    console.log(`\n✅ Seeded ${dishes.length} dishes.`);
  } catch (err) {
    console.error('\nSeed failed:', err);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

seed();
