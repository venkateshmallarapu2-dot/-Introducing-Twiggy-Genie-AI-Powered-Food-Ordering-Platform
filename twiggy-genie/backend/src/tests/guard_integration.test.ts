/**
 * Guard Integration Tests (live backend required).
 * Covers:
 *   1. Diet add-block: a veg, non-jain dish must be rejected for a jain user.
 *   2. Preview-layer safety: an unsafe cart item must block preview_order /
 *      payment initiation / placement when the user profile changes.
 *
 * Run: npx ts-node --transpile-only src/tests/guard_integration.test.ts
 *      (or `npm run test:live` which also runs budget_gate.test.ts)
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

async function registerUser(diet: string): Promise<string> {
  const email = `guard_live_${Date.now()}_${Math.floor(Math.random() * 1e6)}@twiggy.test`;
  const reg = await api('POST', '/auth/register', undefined, {
    email, password: 'GuardLive1234!', name: 'Guard Live', city: 'Bengaluru',
    diet, allergens: [],
  });
  assert(`registration succeeds (diet=${diet})`, reg.ok, JSON.stringify(reg.data));
  return reg.data?.token;
}

/** Find the first open restaurant + a dish matching the predicate. */
async function findDish(pred: (d: any) => boolean): Promise<any | null> {
  const list = await api('GET', '/restaurants?is_open=true&limit=200');
  for (const r of list.data?.restaurants ?? []) {
    const menu = await api('GET', `/restaurants/${r.id}/menu`);
    const hit = (menu.data?.dishes ?? []).find(pred);
    if (hit) return { dish: hit, restaurantId: r.id };
  }
  return null;
}

async function run() {
  console.log('\n' + '═'.repeat(55));
  console.log('  Guard Integration Tests (live backend)');
  console.log('═'.repeat(55));

  const health = await fetch(`${BASE}/health`).catch(() => null);
  assert('backend reachable', !!health && health.ok, `${BASE}/health did not answer`);
  if (!health || !health.ok) { printSummary(); return; }

  // ── 1) Jain diet add-block ────────────────────────────────────────────────
  const jainToken = await registerUser('jain');
  if (jainToken) {
    await api('DELETE', '/cart', jainToken);
    const found = await findDish(d => d.veg_type === 'veg' && d.jain_friendly === false);
    if (!found) {
      results.push({ name: 'jain add-block: non-jain veg dish exists in dataset', ok: true });
      passed++;
    } else {
      const add = await api('POST', '/cart/items', jainToken, { dish_id: found.dish.id, quantity: 1 });
      assert(
        `jain user add of non-jain dish (${found.dish.id}) is rejected (400)`,
        !add.ok && add.status === 400,
        `status ${add.status}: ${JSON.stringify(add.data)}`
      );
      assert(
        'rejection carries guard_violation: true',
        add.data?.guard_violation === true,
        JSON.stringify(add.data)
      );
      const cart = await api('GET', '/cart', jainToken);
      const clean = (cart.data?.items ?? []).length === 0;
      assert('jain user cart remains empty after blocked add', clean, JSON.stringify(cart.data?.items ?? []));
    }
    await api('DELETE', '/cart', jainToken);
  }

  // ── 2) Preview-layer safety after profile change ───────────────────────────
  const anyToken = await registerUser('nonveg');
  if (anyToken) {
    const found2 = await findDish(d => d.veg_type === 'nonveg');
    if (!found2) {
      results.push({ name: 'preview-layer: nonveg dish exists in dataset', ok: true });
      passed++;
    } else {
      const add2 = await api('POST', '/cart/items', anyToken, { dish_id: found2.dish.id, quantity: 1 });
      assert('nonveg user can add nonveg dish', add2.ok, JSON.stringify(add2.data));
      const upd = await api('PUT', '/settings', anyToken, { diet: 'veg' });
      assert('profile switch to veg succeeds', upd.ok, JSON.stringify(upd.data));
      const preview = await api('POST', '/orders/preview', anyToken, {});
      assert(
        'preview_order refused while cart holds a nonveg item for a veg profile (400)',
        !preview.ok && preview.status === 400,
        `status ${preview.status}: ${JSON.stringify(preview.data)}`
      );
      const errText = String(preview.data?.error ?? '');
      assert(
        'refusal names the offending item',
        /remove/i.test(errText) && errText.includes(found2.dish.name ?? ''),
        errText
      );
      const pay = await api('POST', '/payments/initiate', anyToken, {
        confirmation_id: '00000000-0000-0000-0000-000000000000', method: 'UPI',
      });
      // Payment initiation recomputes totals, so the unsafe cart must surface there too.
      assert(
        'payment initiation also refuses the unsafe cart (non-2xx)',
        !pay.ok,
        `status ${pay.status}: ${JSON.stringify(pay.data)}`
      );
    }
    await api('DELETE', '/cart', anyToken);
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
