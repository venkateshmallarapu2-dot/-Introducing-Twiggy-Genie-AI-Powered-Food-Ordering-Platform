/** COD placement path: no payment verification needed, order starts PENDING,
 *  and payment is closed as PAID when the order is delivered. */
const BASE = 'http://localhost:4000/api/v1';
const post = (p, b, t) => fetch(BASE + p, {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) },
  body: JSON.stringify(b ?? {}),
}).catch(() => null);
const get = (p, t) => fetch(BASE + p, { headers: t ? { Authorization: 'Bearer ' + t } : {} }).catch(() => null);

const email = `cod_${Date.now()}@twiggy.test`;
let r = await post('/auth/register', { email, password: 'Passw0rd!123', name: 'Cod Tester', phone: '9876543210', diet: 'veg' });
const token = (await r.json()).token;

r = await get('/restaurants?is_open=true&limit=3');
const rest = (await r.json()).restaurants?.[0];
r = await get(`/restaurants/${rest.id}/menu`);
const dish = (await r.json()).dishes.find(d => d.veg_type === 'veg') ?? (await r.json()).dishes[0];
await post('/cart/items', { dish_id: dish.id, quantity: 1 }, token);

// Chat-style preview + plain-string address placement with COD
r = await post('/orders/preview', {}, token);
const preview = await r.json();
r = await post('/orders', {
  confirmation_id: preview.confirmation_id,
  delivery_address: '7, MG Road, Bengaluru',
  payment_method: 'COD',
}, token);
const placed = await r.json();
console.log((r.status === 201 && placed.payment_status === 'PENDING' && placed.payment_method === 'COD')
  ? 'PASS  COD order placed as PENDING' : 'FAIL  COD placement — ' + JSON.stringify(placed));

import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const here = path.dirname(fileURLToPath(import.meta.url));
const force = spawnSync('npx', ['ts-node', '--transpile-only', 'src/scripts/testForceDelivered.ts', placed.order_id],
  { cwd: path.join(here, 'backend'), shell: true, encoding: 'utf8' });
console.log(force.stdout?.trim() ?? force.stderr?.trim());

r = await get(`/orders/${placed.order_id}`, token);
const o = await r.json();
console.log((o.payment_status === 'PAID' && o.status === 'DELIVERED')
  ? 'PASS  COD payment closed as PAID on delivery' : 'FAIL  COD closure — ' + o.payment_status + '/' + o.status);

// COD refunds are not eligible (nothing was prepaid)
r = await post(`/orders/${placed.order_id}/refund`, { reason: 'test' }, token);
const body = await r.json();
console.log((r.status === 400 && /prepaid/i.test(body.error ?? ''))
  ? 'PASS  COD refund refused with a clear reason' : 'FAIL  COD refund — ' + JSON.stringify(body));
