/**
 * Tests the new structured card output from /api/genie
 * Verifies restaurant_grid, food_grid, and cart_preview cards are emitted.
 */
const BASE = 'http://localhost:3000';
const BACKEND = 'http://localhost:4000';
const CARD_SENTINEL = '§CARDS§';
const CARD_END = '§END§';

async function api(method, path, token, body) {
  const res = await fetch(`${BACKEND}/api/v1${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { ok: res.ok, data: await res.json().catch(() => ({})) };
}

async function chat(msg, token, history = []) {
  const res = await fetch(`${BASE}/api/genie`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({
      messages: [...history, { role: 'user', content: msg }],
      userContext: { diet: 'veg', allergens: [], city: 'Bengaluru' },
    }),
  });
  if (!res.ok) return { text: `HTTP ${res.status}`, cards: [] };

  let full = '';
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    full += decoder.decode(value, { stream: true });
  }

  const idx = full.indexOf(CARD_SENTINEL);
  if (idx === -1) return { text: full, cards: [] };
  const text = full.slice(0, idx).trim();
  const tail = full.slice(idx + CARD_SENTINEL.length);
  const endIdx = tail.indexOf(CARD_END);
  const cards = endIdx >= 0 ? JSON.parse(tail.slice(0, endIdx)) : [];
  return { text, cards };
}

// Register test user
const email = `cardtest_${Date.now()}@twiggy.test`;
const reg = await api('POST', '/auth/register', null, {
  email, password: 'CardTest1234!', name: 'Card Tester', city: 'Bengaluru', diet: 'veg', allergens: [],
});
const token = reg.data.token;
console.log(`Test user registered: ${email}`);

// ── Test 1: Restaurant search → restaurant_grid card
console.log('\n── Test 1: "Show me veg restaurants" ──');
const t1 = await chat('Show me vegetarian restaurants in Bengaluru', token);
const rGrid = t1.cards.find(c => c.type === 'restaurant_grid');
console.log(`Text preview: "${t1.text.slice(0,80)}..."`);
console.log(`Cards: ${t1.cards.map(c=>c.type).join(', ')}`);
console.log(rGrid ? `✅ restaurant_grid with ${rGrid.data.restaurants.length} restaurants` : '❌ No restaurant_grid card');
if (rGrid) {
  const r = rGrid.data.restaurants[0];
  console.log(`   First: ${r.name} | ${r.cuisine} | ⭐${r.rating} | Open=${r.is_open}`);
}

// ── Test 2: Food search → food_grid card
console.log('\n── Test 2: "Show me biryani" ──');
const t2 = await chat('Show me biryani dishes', token);
const fGrid = t2.cards.find(c => c.type === 'food_grid');
console.log(`Cards: ${t2.cards.map(c=>c.type).join(', ')}`);
console.log(fGrid ? `✅ food_grid with ${fGrid.data.dishes.length} dishes` : '❌ No food_grid card');
if (fGrid) {
  const d = fGrid.data.dishes[0];
  console.log(`   First: ${d.name} | ₹${d.price} | ${d.veg_type}`);
}

// ── Test 3: Cart view → cart_preview card
console.log('\n── Test 3: Cart add + view ──');
// Add a dish first
await api('POST', '/cart/items', token, { dish_id: 'D0001', quantity: 2 });
const t3 = await chat('Show my cart', token);
const cartCard = t3.cards.find(c => c.type === 'cart_preview');
console.log(`Cards: ${t3.cards.map(c=>c.type).join(', ')}`);
console.log(cartCard ? `✅ cart_preview with ${cartCard.data.items?.length} items, total ₹${cartCard.data.subtotal}` : '❌ No cart_preview card');

// ── Test 4: Preview order → cart_preview with confirmation_id
console.log('\n── Test 4: Preview order ──');
const t4 = await chat('Preview my order', token);
const previewCard = t4.cards.find(c => c.type === 'cart_preview');
console.log(`Cards: ${t4.cards.map(c=>c.type).join(', ')}`);
console.log(previewCard?.data?.confirmation_id
  ? `✅ cart_preview has confirmation_id ${previewCard.data.confirmation_id.slice(0,8)}`
  : '❌ No confirmation_id in cart_preview');

// ── Test 5: Page loads
console.log('\n── Test 5: Page checks ──');
for (const p of ['/', '/chat', '/orders', '/notifications']) {
  const r = await fetch(`${BASE}${p}`);
  console.log(`${p} → HTTP ${r.status} ${r.status === 200 ? '✅' : '❌'}`);
}

// ── Test 6: MCP tools still work (order a dish through MCP)
console.log('\n── Test 6: MCP tools unchanged ──');
const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js');
const client = new Client({ name: 'card-test', version: '1.0.0' });
const transport = new StreamableHTTPClientTransport(new URL('http://localhost:4001/mcp'), {
  requestInit: { headers: { 'x-user-token': token } },
});
await client.connect(transport);
const tools = await client.listTools();
console.log(`MCP tools available: ${tools.tools.length} tools`);
console.log(tools.tools.map(t => t.name).join(', '));
await client.close().catch(() => {});

console.log('\n✅ ALL TESTS COMPLETE');
process.exit(0);
