/**
 * End-to-end test: checkout (offers, payment verification, instructions),
 * placement, after-delivery rating/review/photos, invoice, reorder,
 * issue reporting and refund eligibility.
 * Run with the backend listening on http://localhost:4000.
 */
const BASE = 'http://localhost:4000/api/v1';
const results = [];
function check(name, cond, extra = '') {
  results.push({ name, ok: !!cond, extra });
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`);
}
async function raw(path, opts) {
  try { return await fetch(BASE + path, opts); }
  catch { await new Promise(r => setTimeout(r, 500)); return fetch(BASE + path, opts); } // one retry on transient reset
}
const post = (path, body, token) => raw(path, {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
  body: JSON.stringify(body ?? {}),
});
const get = (path, token) => raw(path, { headers: token ? { Authorization: 'Bearer ' + token } : {} });

const email = `checkout_${Date.now()}@twiggy.test`;
let token = '';

// 1. Register
let r = await post('/auth/register', { email, password: 'Passw0rd!123', name: 'Checkout Tester', phone: '9876543210', city: 'Bengaluru', diet: 'nonveg' });
check('register returns 201', r.status === 201, String(r.status));
token = (await r.json()).token;

// 2. Open restaurant + dish
r = await get('/restaurants?is_open=true&limit=5');
const rest = (await r.json()).restaurants?.[0] ?? (await r.json())[0];
r = await get(`/restaurants/${rest.id}/menu`);
const menu = await r.json();
const dish = (menu.dishes ?? [])[0];
check('found open restaurant + dish', !!rest && !!dish, `${rest?.id} / ${dish?.id}`);

// 3. Cart
await post('/cart/items', { dish_id: dish.id, quantity: 3 }, token);
r = await get('/cart', token);
const cart = await r.json();
check('cart holds the dish', cart.items?.length === 1 && cart.items[0].quantity === 3);

// 4. Promos catalogue
r = await get('/orders/promos', token);
const promos = (await r.json()).promos ?? [];
check('promo catalogue lists offers', promos.some(p => p.code === 'WELCOME10'), promos.map(p => p.code).join(','));

// 5. Preview with promo + payment method + instructions
r = await post('/orders/preview', { promo_code: 'WELCOME10', payment_method: 'UPI', delivery_instructions: 'Ring the bell twice' }, token);
let preview = await r.json();
check('preview applies ₹100 offer cap',
  r.status === 200 && Number(preview.discount_amount) > 0 && Number(preview.total) === preview.subtotal + preview.delivery_fee - preview.discount_amount,
  `subtotal=${preview.subtotal} fee=${preview.delivery_fee} discount=${preview.discount_amount} total=${preview.total}`);
check('preview echoes payment method', preview.payment_method === 'UPI');

// invalid promo path
r = await post('/orders/preview', { promo_code: 'NOPE123' }, token);
check('invalid promo rejected', r.status === 400, (await r.text()).slice(0, 80));

// 6. COD placement without payment verification must NOT be allowed for online methods
r = await post('/orders', {
  confirmation_id: preview.confirmation_id,
  house_number: '12B', street: '5th Main Road', area: 'Indiranagar',
  contact_phone: '9876543210', dest_lat: 12.9716, dest_lng: 77.5946,
  payment_method: 'GOOGLE_PAY', promo_code: 'WELCOME10',
}, token);
check('online placement without verified payment rejected', r.status === 400, (await r.json()).error ?? '');

// 7. Payment initiate + wrong OTP + correct OTP
r = await post('/payments/initiate', { confirmation_id: preview.confirmation_id, method: 'GOOGLE_PAY', promo_code: 'WELCOME10' }, token);
let pay = await r.json();
check('payment initiated', r.status === 201 && !!pay.payment_id && pay.amount === preview.total, `amount=${pay.amount}`);
r = await post('/payments/verify', { payment_id: pay.payment_id, otp: '000000' }, token);
check('wrong OTP rejected', r.status === 400, (await r.json()).error ?? '');
r = await post('/payments/verify', { payment_id: pay.payment_id, otp: pay.demo_otp }, token);
const verified = await r.json();
check('correct OTP verified with receipt', r.status === 200 && !!verified.receipt);

// 8. Tampered receipt must fail
r = await post('/orders', {
  confirmation_id: preview.confirmation_id,
  house_number: '12B', street: '5th Main Road', area: 'Indiranagar',
  contact_phone: '9876543210', dest_lat: 12.9716, dest_lng: 77.5946,
  payment_method: 'GOOGLE_PAY', promo_code: 'WELCOME10',
  payment: { payment_id: verified.payment_id, receipt: 'deadbeef' },
}, token);
check('tampered payment receipt rejected', r.status === 400, (await r.json()).error ?? '');

// 9. Place the order with the valid receipt
r = await post('/orders', {
  confirmation_id: preview.confirmation_id,
  house_number: '12B', street: '5th Main Road', area: 'Indiranagar', landmark: 'Near metro gate 2',
  contact_phone: '9876543210', dest_lat: 12.9716, dest_lng: 77.5946,
  payment_method: 'GOOGLE_PAY', promo_code: 'WELCOME10',
  delivery_instructions: 'Leave at the door, gate code 1234',
  payment: { payment_id: verified.payment_id, receipt: verified.receipt },
}, token);
const placed = await r.json();
check('order placed as PAID with offer + instructions',
  r.status === 201 && placed.payment_status === 'PAID' && placed.payment_method === 'GOOGLE_PAY'
    && Number(placed.discount_amount) > 0 && placed.delivery_instructions === 'Leave at the door, gate code 1234',
  JSON.stringify({ status: r.status, body: placed }));
const orderId = placed.order_id;
console.log('ORDER_ID=' + orderId);

// cart must be empty now
r = await get('/cart', token);
check('cart cleared after placement', (await r.json()).items?.length === 0);

// 10. Pre-delivery guards
r = await post(`/orders/${orderId}/rate`, { restaurant_rating: 5 }, token);
check('rating blocked before delivery', r.status === 400);
r = await get(`/orders/${orderId}/invoice`, token);
check('invoice blocked before delivery', r.status === 400);
r = await post(`/orders/${orderId}/refund`, { reason: 'test' }, token);
check('refund blocked before delivery', r.status === 400);

// 11. Drive the order to DELIVERED via the backend's own status path
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const here = path.dirname(fileURLToPath(import.meta.url));
const force = spawnSync('npx', ['ts-node', '--transpile-only', 'src/scripts/testForceDelivered.ts', orderId],
  { cwd: path.join(here, 'backend'), shell: true, encoding: 'utf8' });
console.log(force.stdout?.trim() ?? force.stderr?.trim());

{
  r = await get(`/orders/${orderId}`, token);
  const o = await r.json();
  check('order shows PAID + invoice number after delivery',
    o.status === 'DELIVERED' && o.payment_status === 'PAID' && !!o.invoice_no,
    `${o.status}/${o.payment_status}/${o.invoice_no}`);

  const tinyPhoto = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8AAAwAB/AF/pL2AAAAASUVORK5CYII=';
  r = await post(`/orders/${orderId}/rate`, {
    restaurant_rating: 5, rider_rating: 4,
    review_text: 'Biryani was hot and fragrant. Rider was polite.',
    photos: [tinyPhoto],
  }, token);
  const rated = await r.json();
  check('rating + review + photo saved', r.status === 201 && rated.rating?.restaurant_rating === 5 && rated.rating?.photos?.length === 1);

  r = await post(`/orders/${orderId}/rate`, { restaurant_rating: 9 }, token);
  check('invalid star value rejected', r.status === 400);

  r = await get(`/orders/${orderId}/rate`, token);
  check('rating readable', (await r.json()).rating?.restaurant_rating === 5);

  r = await get(`/restaurants/${rest.id}/reviews`);
  const revs = await r.json();
  check('restaurant reviews endpoint exposes the review',
    (revs.reviews ?? []).some(x => x.order_id === orderId && (x.review_text ?? '').includes('Biryani')));

  r = await get(`/orders/${orderId}/invoice`, token);
  const inv = await r.json();
  check('invoice payload complete',
    !!inv.invoice_no && inv.items?.length > 0 && inv.payment?.status === 'PAID'
      && Number(inv.discount_amount) > 0 && inv.total === preview.total,
    `${inv.invoice_no} total=${inv.total}`);

  r = await post(`/orders/${orderId}/issues`, { type: 'missing_items', message: 'Paneer starter was missing', item_names: ['Paneer Tikka'] }, token);
  check('missing-item issue reported', r.status === 201, (await r.json()).ticket?.subject ?? '');

  r = await post(`/orders/${orderId}/refund`, { reason: 'Missing item', detail: 'One starter missing' }, token);
  const refund = await r.json();
  check('refund accepted where eligible', r.status === 201 && refund.refund?.status === 'OPEN' && Number(refund.refund.refund_amount) === Number(preview.total),
    `amount=${refund.refund?.refund_amount}`);

  r = await post(`/orders/${orderId}/refund`, { reason: 'again' }, token);
  check('duplicate refund rejected', r.status === 400);

  r = await post(`/orders/${orderId}/reorder`, {}, token);
  const ro = await r.json();
  check('reorder refills the cart', r.status === 200 && ro.added >= 1, `added=${ro.added} skipped=${ro.skipped?.length ?? 0}`);

  r = await get(`/orders/${orderId}`, token);
  const finalOrder = await r.json();
  check('order detail includes rating, refund and ticket',
    !!finalOrder.rating && finalOrder.refunds?.length === 1 && finalOrder.tickets?.length >= 1);
}

const failed = results.filter(x => !x.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (failed.length) { console.log('FAILED:', failed.map(f => f.name).join(' | ')); process.exit(1); }
