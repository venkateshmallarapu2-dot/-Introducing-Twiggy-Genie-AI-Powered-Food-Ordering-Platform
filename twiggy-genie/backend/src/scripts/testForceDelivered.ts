/** Test-only helper: drive an order straight to DELIVERED through the real
 *  setOrderStatus path (invoice number + COD payment closure included). */
import { setOrderStatus } from '../controllers/orderController';
import { pool } from '../config/database';
import dotenv from 'dotenv';
dotenv.config();

async function main() {
  const orderId = process.argv[2];
  if (!orderId) { console.error('usage: ts-node src/scripts/testForceDelivered.ts <orderId>'); process.exit(1); }
  await setOrderStatus(orderId, 'DELIVERED', 'Delivered (test harness)');
  console.log('DELIVERED set for', orderId);
  await pool.end();
}
main().catch(e => { console.error(e); process.exit(1); });
