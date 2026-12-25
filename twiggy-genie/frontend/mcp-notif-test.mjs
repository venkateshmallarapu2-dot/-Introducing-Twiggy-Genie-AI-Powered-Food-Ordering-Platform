// Verifies AI/MCP-placed orders produce notifications carrying FULL order details.
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const BACKEND = 'http://localhost:4000';
const MCP = 'http://localhost:4001/mcp';
const email = `mcpnotif_${Date.now()}@twiggy.test`;

async function api(method, path, token, body) {
  const res = await fetch(`${BACKEND}/api/v1${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { ok: res.ok, data: await res.json().catch(() => ({})) };
}

const reg = await api('POST', '/auth/register', null, {
  email, password: 'NotifPass1234!', name: 'Notif Tester', city: 'Bengaluru', diet: 'veg', allergens: [],
});
if (!reg.ok) { console.log('register failed', reg.data); process.exit(1); }
const token = reg.data.token;
console.log('register ok');

const client = new Client({ name: 'mcp-notif-test', version: '1.0.0' });
const transport = new StreamableHTTPClientTransport(new URL(MCP), {
  requestInit: { headers: { 'x-user-token': token } },
});
await client.connect(transport);
console.log('mcp connect ok (AI chat path)');

const call = async (name, args) => {
  const r = await client.callTool({ name, arguments: args });
  return JSON.parse((r.content ?? []).map(c => c.text).join(''));
};

await call('add_to_cart', { dish_id: 'D0001', quantity: 2 });
console.log('mcp add_to_cart ok (2 x Mysore Masala Dosa)');
const prev = await call('preview_order', {});
console.log('mcp preview ok: total', prev.total, 'eta', prev.eta_minutes);
const placed = await call('place_order', { confirmation_id: prev.confirmation_id });
console.log('mcp place ok:', placed.status);
await client.close().catch(() => {});

const dump = async (label) => {
  const nots = await api('GET', '/notifications', token);
  console.log(`--- notifications ${label}: count ${nots.data.notifications.length}, unread ${nots.data.unread}`);
  for (const n of nots.data.notifications) {
    const d = n.data || {};
    const items = Array.isArray(d.items) ? d.items : [];
    console.log(` [${n.type}] ${n.title} | read=${n.read} | restaurant=${d.restaurant_name ?? '-'} | items=${items.length} (${items.map(i => `${i.name} x${i.quantity}`).join('; ')}) | subtotal=${d.subtotal} fee=${d.delivery_fee} total=${d.total} eta=${d.eta_minutes}`);
  }
};

await dump('right after AI-chat placement');
console.log('waiting 20s for ACCEPTED step...');
await new Promise(r => setTimeout(r, 20000));
await dump('after ACCEPTED step');
console.log('MCP NOTIFICATION TEST DONE');
process.exit(0);
