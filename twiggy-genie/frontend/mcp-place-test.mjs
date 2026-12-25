// MCP placement test — mirrors how /api/genie calls the MCP server.
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const BACKEND = 'http://localhost:4000';
const MCP = 'http://localhost:4001/mcp';

const email = `mcpnode_${Date.now()}@twiggy.test`;
const password = 'McpPass1234!';

async function api(method, path, token, body) {
  const res = await fetch(`${BACKEND}/api/v1${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { ok: res.ok, status: res.status, data: await res.json().catch(() => ({})) };
}

const reg = await api('POST', '/auth/register', null, {
  email, password, name: 'MCP Node Tester', city: 'Bengaluru', diet: 'veg', allergens: [],
});
if (!reg.ok) { console.log('register failed', reg.data); process.exit(1); }
const token = reg.data.token;
console.log('register ok');

// lat/lng to exercise the full ETA path
await api('PUT', '/settings', token, { lat: 12.9716, lng: 77.5946 });

const client = new Client({ name: 'mcp-node-test', version: '1.0.0' });
const transport = new StreamableHTTPClientTransport(new URL(MCP), {
  requestInit: { headers: { 'x-user-token': token } },
});
await client.connect(transport);
console.log('mcp connect ok');

const call = async (name, args) => {
  const result = await client.callTool({ name, arguments: args });
  const text = (result.content ?? []).map(c => c.text).join('');
  return JSON.parse(text);
};

const add = await call('add_to_cart', { dish_id: 'D0007', quantity: 1 });
console.log('mcp add_to_cart ok:', add.message);

const prev = await call('preview_order', {});
console.log('mcp preview ok: eta', prev.eta_minutes, 'total', prev.total);

const placed = await call('place_order', { confirmation_id: prev.confirmation_id });
console.log('mcp place ok:', placed.status, placed.message);

await client.close().catch(() => {});

const orders = await api('GET', '/orders', token);
console.log('orders history count:', Array.isArray(orders.data) ? orders.data.length : orders.data);
for (const o of orders.data) {
  console.log(' order', String(o.id).slice(0, 8), o.status, 'eta', o.estimated_delivery_minutes, 'total', o.total);
}
console.log('MCP NODE TEST DONE');
process.exit(0);
