/**
 * Budget Gate Integration Test
 * Tests the confirmed_high_value enforcement in placeOrder end-to-end.
 * Requires a live backend at BACKEND_URL (defaults to localhost:4000).
 *
 * Run: npx ts-node src/tests/budget_gate.test.ts
 */

import dotenv from 'dotenv';
dotenv.config();

const BASE = process.env.BACKEND_URL ?? 'http://localhost:4000';

let passed = 0;
let failed = 0;
const results: Array<{ name: string; ok: boolean; detail?: string }> = [];

function assert(label: string, condition: boolean, detail?: string) {
  results.push({ name: label, ok: condition, detail: condition ? undefined : detail });
  if (condition) passed++; else failed++;
}

async function api(method: string, path: string, token?: string, body?: object)
  : Promise<{ ok: boolean; status: number; data: any }> {
  const res = await fetch(`${BASE}/api/v1${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data: any = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

async function run() {
  console.log('\n' + '═'.repeat(55));
  console.log('  Budget Gate Integration Test');
  console.log('═'.repeat(55));

  // 1. Create a fresh test user
  const email = `budget_test_${Date.now()}@twiggy.test`;
  const reg = await api('POST', '/auth/register', undefined, {
    email, password: 'BudgetTest1234!', name: 'Budget Tester',
    city: 'Bengaluru', diet: 'veg', allergens: [],
  });
  assert('User registration succeeds', reg.ok, JSON.stringify(reg.data));
  if (!reg.ok) { printSummary(); return; }
  const token = reg.data.token;

  // 2. Find cheapest open veg restaurant
  const rList = await api('GET', '/restaurants?is_open=true&city=Bengaluru&limit=5', token);
  assert('Can list open restaurants', rList.ok && rList.data.restaurants?.length > 0);
  const restaurant = rList.data.restaurants?.[0];

  // 3. Find cheapest dish
  const menu = await api('GET', `/restaurants/${restaurant.id}/menu?veg_type=veg`, token);
  assert('Can get menu', menu.ok && menu.data.dishes?.length > 0);
  const cheapestDish = [...(menu.data.dishes ?? [])].sort((a: any, b: any) => a.price - b.price)[0];
  assert('Cheapest dish found', !!cheapestDish);

  // 4. Add enough items to push total above ₹2000
  //    Each add is 10 qty. If dish price * 10 < 2000, we add 20.
  const qtyNeeded = Math.ceil(2001 / Number(cheapestDish.price)) + 1;
  const addRes = await api('POST', '/cart/items', token, {
    dish_id: cheapestDish.id,
    quantity: Math.min(qtyNeeded, 50), // cap at 50 to avoid massive DB rows
  });
  // If guard blocks (closed/unavailable), skip test
  if (!addRes.ok) {
    console.log(`  ⚠ Skipping: could not add dish: ${addRes.data.error}`);
    printSummary(); return;
  }

  // 5. Preview order — must work, must flag needs_extra_confirm
  const preview = await api('POST', '/orders/preview', token, {});
  assert('preview_order succeeds', preview.ok, JSON.stringify(preview.data));
  const previewTotal = preview.data?.total ?? 0;
  console.log(`  ℹ Preview total: ₹${previewTotal} (needs_extra_confirm=${preview.data?.needs_extra_confirm})`);

  if (previewTotal <= 2000) {
    console.log('  ⚠ Total did not exceed ₹2000 with available dishes — skipping gate test');
    printSummary(); return;
  }

  assert('preview_order returns needs_extra_confirm=true for >₹2000', preview.data.needs_extra_confirm === true);
  const confirmationId = preview.data.confirmation_id;

  // 6. Attempt to place WITHOUT confirmed_high_value — must be rejected with 400
  const placeNoConfirm = await api('POST', '/orders', token, {
    confirmation_id: confirmationId,
    delivery_address: '12, Test Street, Bengaluru',
    house_number: '12',
    street: 'Test Street',
    area: 'Bengaluru',
    contact_phone: '9876543210',
    payment_method: 'COD',
    // confirmed_high_value intentionally absent
  });
  assert(
    'place_order without confirmed_high_value is rejected (400)',
    !placeNoConfirm.ok && placeNoConfirm.status === 400,
    `Got status ${placeNoConfirm.status}: ${JSON.stringify(placeNoConfirm.data)}`
  );
  assert(
    'rejection response includes needs_extra_confirm: true',
    placeNoConfirm.data?.needs_extra_confirm === true,
    JSON.stringify(placeNoConfirm.data)
  );

  // 7. Place WITH confirmed_high_value: true — must succeed
  // Need a fresh confirmation_id (original one was not consumed — place was rejected)
  const preview2 = await api('POST', '/orders/preview', token, {});
  assert('Second preview_order succeeds', preview2.ok, JSON.stringify(preview2.data));
  const confirmId2 = preview2.data?.confirmation_id;

  const placeWithConfirm = await api('POST', '/orders', token, {
    confirmation_id: confirmId2,
    delivery_address: '12, Test Street, Bengaluru',
    house_number: '12',
    street: 'Test Street',
    area: 'Bengaluru',
    contact_phone: '9876543210',
    payment_method: 'COD',
    confirmed_high_value: true,
  });
  assert(
    'place_order WITH confirmed_high_value: true succeeds (201)',
    placeWithConfirm.ok && placeWithConfirm.status === 201,
    `Got status ${placeWithConfirm.status}: ${JSON.stringify(placeWithConfirm.data)}`
  );
  if (placeWithConfirm.ok) {
    assert('Placed order has an order_id', !!placeWithConfirm.data?.order_id);

    // 8. Verify order cancellation works (PLACED status)
    const orderId = placeWithConfirm.data.order_id;
    const cancel = await api('DELETE', `/orders/${orderId}`, token);
    assert('cancel_order succeeds for PLACED order', cancel.ok, JSON.stringify(cancel.data));

    // 9. Verify cancelled order cannot be placed again (confirmation was used)
    const placeAgain = await api('POST', '/orders', token, {
      confirmation_id: confirmId2,
      delivery_address: '12, Test Street, Bengaluru',
      house_number: '12', street: 'Test Street', area: 'Bengaluru',
      contact_phone: '9876543210', payment_method: 'COD', confirmed_high_value: true,
    });
    assert(
      'Reusing a used confirmation_id fails (400)',
      !placeAgain.ok && placeAgain.status === 400,
      `Got status ${placeAgain.status}: ${JSON.stringify(placeAgain.data)}`
    );
  }

  printSummary();
}

function printSummary() {
  console.log('─'.repeat(55));
  results.forEach(r => {
    console.log(`${r.ok ? '  ✅' : '  ❌'}  ${r.name}${r.detail ? `\n       → ${r.detail}` : ''}`);
  });
  console.log('─'.repeat(55));
  console.log(`  Passed: ${passed}  |  Failed: ${failed}  |  Total: ${passed + failed}`);
  console.log('═'.repeat(55) + '\n');
  if (failed > 0) process.exit(1);
}

run().catch(err => {
  console.error('  ❌ Test run failed:', err.message);
  process.exit(1);
});
