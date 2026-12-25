// Live rider verification: AI-chat path order -> wait OUT_FOR_DELIVERY -> sample GPS twice.
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import fs from 'fs';

const OUT = 'c:\\Users\\venka\\Downloads\\project A\\twiggy-genie\\rider-live-out.txt';
const log = (m) => fs.appendFileSync(OUT, m + '\n');
fs.writeFileSync(OUT, '');

const BACKEND = 'http://localhost:4000';
const MCP = 'http://localhost:4001/mcp';
const email = `riderlive_${Date.now()}@twiggy.test`;

async function api(method, path, token, body) {
  const res = await fetch(`${BACKEND}/api/v1${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { ok: res.ok, data: await res.json().catch(() => ({})) };
}

const reg = await api('POST', '/auth/register', null, {
  email, password: 'RiderLive1234!', name: 'Rider Live', city: 'Bengaluru', diet: 'veg', allergens: [],
});
const token = reg.data.token;
log('register ok');

const client = new Client({ name: 'rider-live-test', version: '1.0.0' });
const transport = new StreamableHTTPClientTransport(new URL(MCP), {
  requestInit: { headers: { 'x-user-token': token } },
});
await client.connect(transport);
const call = async (name, args) => {
  const r = await client.callTool({ name, arguments: args });
  return JSON.parse((r.content ?? []).map(c => c.text).join(''));
};
await call('add_to_cart', { dish_id: 'D0011', quantity: 1 });
const prev = await call('preview_order', {});
const placed = await call('place_order', { confirmation_id: prev.confirmation_id });
await client.close().catch(() => {});
const oid = placed.order_id;
log(`AI/MCP order placed: ${oid.slice(0, 8)} (this is exactly what the Genie chat does)`);

let status = 'PLACED';
for (let i = 0; i < 20; i++) {
  await new Promise(r => setTimeout(r, 15000));
  const o = await api('GET', `/orders/${oid}`, token);
  status = o.data.status;
  log(`status @${(i + 1) * 15}s: ${status}`);
  if (status === 'OUT_FOR_DELIVERY' || status === 'DELIVERED' || status === 'CANCELLED') break;
}
if (status !== 'OUT_FOR_DELIVERY' && status !== 'DELIVERED') {
  log(`ended before rider phase (status ${status})`);
  process.exit(0);
}

const r1 = await api('GET', `/orders/${oid}/rider`, token);
if (!r1.ok) { log('rider fetch failed: ' + JSON.stringify(r1.data)); process.exit(0); }
log(`rider assigned for order (location stream only)`);
log(`GPS sample 1: lat=${r1.data.lat} lng=${r1.data.lng} at ${r1.data.updated_at}`);

await new Promise(r => setTimeout(r, 8000));
const r2 = await api('GET', `/orders/${oid}/rider`, token);
log(`GPS sample 2 (+8s): lat=${r2.data.lat} lng=${r2.data.lng} at ${r2.data.updated_at}`);

const moved = (r1.data.lat !== r2.data.lat) || (r1.data.lng !== r2.data.lng);
log(moved
  ? 'RIDER IS MOVING LIVE (coordinates changed between samples) — the map marker will glide along the route'
  : 'RIDER COORDINATES UNCHANGED between samples');

const nots = await api('GET', '/notifications', token);
log(`notifications for this AI order so far: ${nots.data.notifications.length} (latest: ${nots.data.notifications[0]?.title})`);
log('RIDER LIVE TEST DONE');
process.exit(0);
