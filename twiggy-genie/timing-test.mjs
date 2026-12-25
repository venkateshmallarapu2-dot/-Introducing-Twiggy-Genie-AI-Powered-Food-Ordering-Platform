/**
 * Timing test: places an order and polls until DELIVERED.
 * Proves total time < 5 minutes with the new 280s schedule.
 */
const BACKEND = 'http://localhost:4000';

async function api(method, path, token, body) {
  const res = await fetch(`${BACKEND}/api/v1${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { ok: res.ok, data: await res.json().catch(() => ({})) };
}

const email = `timing_${Date.now()}@twiggy.test`;
const reg = await api('POST', '/auth/register', null, {
  email, password: 'TimingTest1234!', name: 'Timer', city: 'Bengaluru', diet: 'veg', allergens: [],
});
const token = reg.data.token;

await api('POST', '/cart/items', token, { dish_id: 'D0001', quantity: 1 });
const prev = await api('POST', '/orders/preview', token, {});
const placed = await api('POST', '/orders', token, { confirmation_id: prev.data.confirmation_id });
const oid = placed.data.order_id;
const startMs = Date.now();

console.log(`Order ${oid.slice(0,8)} placed. Polling for status updates...`);
console.log('Expected schedule: CONFIRMED@10s PREPARING@30s FOOD_READY@70s RIDER_ASSIGNED@90s PICKED_UP@130s ON_THE_WAY@160s ARRIVING_SOON@230s DELIVERED@280s');
console.log('─────────────────────────────────────────────────────────────');

let prev_status = 'PLACED';
let delivered = false;

while (!delivered) {
  await new Promise(r => setTimeout(r, 4000));
  const o = await api('GET', `/orders/${oid}`, token);
  const s = o.data.status;
  const elapsed = Math.round((Date.now() - startMs) / 1000);

  if (s !== prev_status) {
    console.log(`  [${String(elapsed).padStart(3)}s] ${prev_status.padEnd(18)} → ${s}`);
    prev_status = s;
  }

  if (s === 'DELIVERED') {
    delivered = true;
    const totalSec = Math.round((Date.now() - startMs) / 1000);
    console.log('─────────────────────────────────────────────────────────────');
    console.log(`Total time: ${totalSec}s (${(totalSec/60).toFixed(1)} min) — target < 300s (5 min)`);
    console.log(totalSec <= 300 ? '✅ WITHIN 5 MINUTES' : '❌ EXCEEDED 5 MINUTES');

    // Show notification count
    const nots = await api('GET', '/notifications', token);
    console.log(`Notifications fired: ${nots.data.notifications.length}`);
    nots.data.notifications.forEach(n => console.log(`  ${n.title}`));
  }
  if (elapsed > 360) {
    console.log('⚠ Timeout — order did not deliver within 6 min');
    break;
  }
}
process.exit(0);
