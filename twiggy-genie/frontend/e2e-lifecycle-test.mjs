// End-to-end lifecycle: customer place -> staff accept/prepare/ready/handover ->
// rider accept/GPS/pickup/start/reach/deliver -> verify persistence + notifications + permissions.
import fs from 'fs';

const OUT = 'c:\\Users\\venka\\Downloads\\project A\\twiggy-genie\\lifecycle-out.txt';
const log = (m) => fs.appendFileSync(OUT, m + '\n');
fs.writeFileSync(OUT, '');

const BACKEND = 'http://localhost:4000';

async function api(method, path, token, body) {
  const res = await fetch(`${BACKEND}/api/v1${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { ok: res.ok, status: res.status, data: await res.json().catch(() => ({})) };
}

const login = (email, password) =>
  api('POST', '/auth/login', null, { email, password }).then(r => r.data.token);

// ── Actors ──
const custEmail = `life_${Date.now()}@twiggy.test`;
const custReg = await api('POST', '/auth/register', null, {
  email: custEmail, password: 'LifePass1234!', name: 'Lifecycle Cust', city: 'Bengaluru', diet: 'veg', allergens: [],
});
const cust = custReg.data.token;
await api('PUT', '/settings', cust, { lat: 12.9716, lng: 77.5946 });
log('customer registered + location saved');

const staff = await login('staff_r001@twiggy.test', 'StaffPass1234!');
const rider = await login('rider1@twiggy.test', 'RiderPass1234!');
log('staff(r001) + rider(rider1) logged in');

// ── Permission checks (must be 403) ──
const p1 = await api('GET', '/restaurant/orders', cust);
const p2 = await api('GET', '/rider/orders', cust);
const p3 = await api('POST', '/restaurant/orders/00000000-0000-0000-0000-000000000000/accept', rider);
log(`permissions: customer->staff ${p1.status}, customer->rider ${p2.status}, rider->staff ${p3.status} (expect 403)`);

// ── Customer places order at R001 (dish D0001 belongs to R001) ──
await api('POST', '/cart/items', cust, { dish_id: 'D0001', quantity: 2 });
const prev = await api('POST', '/orders/preview', cust, {});
const placed = await api('POST', '/orders', cust, { confirmation_id: prev.data.confirmation_id });
const oid = placed.data.order_id;
log(`order placed ${oid.slice(0, 8)} total ${placed.data.total} eta ${placed.data.eta_minutes}`);

// ── Reject-path coverage with a second order ──
await api('POST', '/cart/items', cust, { dish_id: 'D0003', quantity: 1 });
const prev2 = await api('POST', '/orders/preview', cust, {});
const placed2 = await api('POST', '/orders', cust, { confirmation_id: prev2.data.confirmation_id });
log(`second order placed ${String(placed2.data.order_id).slice(0, 8)} (reject path)`);

// ── Staff dashboard lists ──
const lists = await api('GET', '/restaurant/orders', staff);
log(`staff lists: new=${lists.data.new_orders.length} preparing=${lists.data.preparing.length} ready=${lists.data.ready_for_pickup.length} completed=${lists.data.completed.length}`);

// ── Staff workflow on main order ──
const sAct = (action) => api('POST', `/restaurant/orders/${oid}/${action}`, staff, {});
log(`accept -> ${(await sAct('accept')).data.status}`);
log(`prepare -> ${(await sAct('prepare')).data.status}`);
log(`ready -> ${(await sAct('ready')).data.status}`);
log(`handover -> ${(await sAct('handover')).data.status}`);

// ── Reject second order ──
const rej = await api('POST', `/restaurant/orders/${placed2.data.order_id}/reject`, staff, { reason: 'Dosa batter finished' });
log(`reject second order -> ${rej.data.status}`);

// ── Rider workflow on main order ──
const avail = await api('GET', '/rider/orders', rider);
log(`rider available=${avail.data.available.length} active=${avail.data.active.length} history=${avail.data.history.length}`);

const rAct = (action) => api('POST', `/rider/orders/${oid}/${action}`, rider, {});
log(`accept delivery -> ${(await rAct('accept')).data.assignment_status}`);
log(`arrived restaurant -> ${(await rAct('arrived-restaurant')).data.assignment_status}`);
log(`picked up -> ${(await rAct('picked-up')).data.order_status}`);

// Device GPS: two fixes streamed (what watchPosition does in the dashboard)
await api('POST', '/rider/location', rider, { lat: 13.0500, lng: 77.6200 });
const gps1 = await api('GET', `/orders/${oid}/rider`, cust);
await new Promise(r => setTimeout(r, 1200));
await api('POST', '/rider/location', rider, { lat: 13.0600, lng: 77.6300 });
const gps2 = await api('GET', `/orders/${oid}/rider`, cust);
log(`rider GPS fix1 ${gps1.data.lat},${gps1.data.lng} -> fix2 ${gps2.data.lat},${gps2.data.lng} moved=${gps1.data.lat !== gps2.data.lat}`);

log(`start delivery -> ${(await rAct('start-delivery')).data.order_status}`);
log(`reached customer -> ${(await rAct('reached')).data.order_status}`);
log(`delivered -> ${(await rAct('delivered')).data.order_status}`);

// ── Final persistence checks ──
const fin = await api('GET', `/orders/${oid}`, cust);
log(`final status=${fin.data.status} history_len=${fin.data.history.length}`);
log('history: ' + fin.data.history.map(h => `${h.status}@${new Date(h.created_at).toISOString().slice(11, 19)}`).join(' -> '));

const nots = await api('GET', '/notifications', cust);
const types = nots.data.notifications.map(n => n.type).join(', ');
log(`notifications (${nots.data.notifications.length}): ${types}`);
const want = ['order_placed','order_confirmed','preparing','food_ready','rider_assigned','rider_picked_up','out_for_delivery','rider_approaching','delivered'];
const missing = want.filter(t => !types.includes(t));
log(missing.length === 0 ? 'ALL lifecycle notification types present' : `MISSING notification types: ${missing.join(', ')}`);

const rejOrder = await api('GET', `/orders/${placed2.data.order_id}`, cust);
const rejNote = (rejOrder.data.history ?? []).find(h => h.status === 'REJECTED');
log(`rejected order status=${rejOrder.data.status} note="${rejNote?.note ?? ''}"`);

const riderAfter = await api('GET', '/rider/orders', rider);
log(`rider after delivery: history contains ${riderAfter.data.history.length} delivered assignment(s)`);

log('LIFECYCLE TEST DONE');
process.exit(0);
