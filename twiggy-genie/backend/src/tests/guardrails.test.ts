/**
 * Twiggy Genie – Backend Unit Tests
 * Tests guardrail logic without requiring a live database.
 *
 * Run from backend/: npx ts-node src/tests/guardrails.test.ts
 * Or: npx jest --testPathPattern=guardrails (if jest is configured)
 */

import { checkDishSafety, requiresExtraConfirmation } from '../utils/guards';
import { haversineKm, estimateDeliveryMinutes } from '../utils/distance';
import { computeEtaMinutes } from '../utils/eta';

// ── Minimal test harness (no external deps) ──────────────────────────────────
let passed = 0;
let failed = 0;
const results: Array<{ name: string; ok: boolean; detail?: string }> = [];

function expect_eq(label: string, actual: unknown, expected: unknown) {
  const ok = actual === expected;
  results.push({ name: label, ok, detail: ok ? undefined : `expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}` });
  if (ok) passed++; else failed++;
}

function expect_null(label: string, actual: unknown) {
  const ok = actual === null || actual === undefined;
  results.push({ name: label, ok, detail: ok ? undefined : `expected null/undefined, got ${JSON.stringify(actual)}` });
  if (ok) passed++; else failed++;
}

function expect_truthy(label: string, actual: unknown) {
  const ok = !!actual;
  results.push({ name: label, ok, detail: ok ? undefined : `expected truthy, got ${JSON.stringify(actual)}` });
  if (ok) passed++; else failed++;
}

function expect_gt(label: string, actual: number, min: number) {
  const ok = actual > min;
  results.push({ name: label, ok, detail: ok ? undefined : `expected > ${min}, got ${actual}` });
  if (ok) passed++; else failed++;
}

// ── checkDishSafety ───────────────────────────────────────────────────────────

// veg user + nonveg dish → blocked
expect_truthy('veg user blocked from nonveg dish',
  checkDishSafety({ veg_type: 'nonveg', jain_friendly: false, allergens: [] }, 'veg', []));

// veg user + veg dish → allowed
expect_null('veg user allowed veg dish',
  checkDishSafety({ veg_type: 'veg', jain_friendly: true, allergens: [] }, 'veg', []));

// jain user + non-jain dish → blocked
expect_truthy('jain user blocked from non-jain dish',
  checkDishSafety({ veg_type: 'veg', jain_friendly: false, allergens: [] }, 'jain', []));

// jain user + jain-friendly dish → allowed
expect_null('jain user allowed jain-friendly dish',
  checkDishSafety({ veg_type: 'veg', jain_friendly: true, allergens: [] }, 'jain', []));

// egg user + nonveg dish → blocked
expect_truthy('egg user blocked from nonveg dish',
  checkDishSafety({ veg_type: 'nonveg', jain_friendly: false, allergens: [] }, 'egg', []));

// egg user + egg dish → allowed
expect_null('egg user allowed egg dish',
  checkDishSafety({ veg_type: 'egg', jain_friendly: false, allergens: [] }, 'egg', []));

// nonveg user + nonveg dish → allowed
expect_null('nonveg user allowed nonveg dish',
  checkDishSafety({ veg_type: 'nonveg', jain_friendly: false, allergens: [] }, 'nonveg', []));

// allergen match → blocked regardless of diet
expect_truthy('allergen-peanut dish blocked for user allergic to peanut',
  checkDishSafety({ veg_type: 'veg', jain_friendly: true, allergens: ['peanut'] }, 'veg', ['peanut']));

expect_truthy('allergen-dairy dish blocked for user allergic to dairy',
  checkDishSafety({ veg_type: 'veg', jain_friendly: true, allergens: ['dairy', 'gluten'] }, 'nonveg', ['dairy']));

// allergen mismatch → allowed
expect_null('dish with peanut allowed for user not allergic to peanut',
  checkDishSafety({ veg_type: 'veg', jain_friendly: true, allergens: ['peanut'] }, 'veg', ['dairy']));

// empty allergen list on dish → never blocks via allergen path
expect_null('dish with no allergens never blocks via allergen path',
  checkDishSafety({ veg_type: 'veg', jain_friendly: true, allergens: [] }, 'veg', ['peanut', 'dairy']));

// ── requiresExtraConfirmation ─────────────────────────────────────────────────

expect_eq('order of exactly ₹2000 does not require extra confirm',
  requiresExtraConfirmation(2000), false);

expect_eq('order of ₹2001 requires extra confirm',
  requiresExtraConfirmation(2001), true);

expect_eq('order of ₹500 does not require extra confirm',
  requiresExtraConfirmation(500), false);

expect_eq('order of ₹5000 requires extra confirm',
  requiresExtraConfirmation(5000), true);

// ── haversineKm ──────────────────────────────────────────────────────────────

// Bengaluru city to airport (~30 km straight-line)
const bengaluruCity = { lat: 12.9716, lng: 77.5946 };
const bengaluruAirport = { lat: 13.1986, lng: 77.7066 };
const dist = haversineKm(bengaluruCity.lat, bengaluruCity.lng, bengaluruAirport.lat, bengaluruAirport.lng);
expect_gt('haversine Bengaluru city↔airport > 20 km', dist, 20);
expect_eq('haversine same point = 0 km', haversineKm(12.9716, 77.5946, 12.9716, 77.5946), 0);

// ── estimateDeliveryMinutes ───────────────────────────────────────────────────

// 20 min prep + 10 km distance → 20 + ceil(10/20*60) = 20 + 30 = 50 min
expect_eq('ETA: 20 min prep + 10 km → 50 min',
  estimateDeliveryMinutes(20, 10), 50);

// 15 min prep + 2 km → 15 + 6 = 21 min
expect_eq('ETA: 15 min prep + 2 km → 21 min',
  estimateDeliveryMinutes(15, 2), 21);

// 0 min prep + 0 km → 0 min
expect_eq('ETA: 0 prep + 0 km → 0 min',
  estimateDeliveryMinutes(0, 0), 0);

// ── computeEtaMinutes ─────────────────────────────────────────────────────────

const userWithCoords = { lat: 12.9716, lng: 77.5946 };
const restaurantNearby = { lat: 12.9800, lng: 77.6000 };
const restaurantFar = { lat: 13.0800, lng: 77.7000 };

const etaNearby = computeEtaMinutes(
  [{ prep_minutes: 15 }], userWithCoords, restaurantNearby
);
expect_gt('ETA with real coords is > 0', etaNearby, 0);

// No coords → fallback
const etaNoCoords = computeEtaMinutes([{ prep_minutes: 20 }], {}, {});
expect_gt('ETA fallback (no coords) is at least 15', etaNoCoords, 14);

// NaN prep → fallback to 20 min prep assumption
const etaNaNPrep = computeEtaMinutes([{ prep_minutes: NaN }], {}, {});
expect_gt('ETA with NaN prep falls back gracefully', etaNaNPrep, 14);

// Far restaurant → larger ETA than nearby
const etaFar = computeEtaMinutes([{ prep_minutes: 15 }], userWithCoords, restaurantFar);
expect_gt('ETA far restaurant > ETA nearby restaurant', etaFar, etaNearby);

// ── Summary ──────────────────────────────────────────────────────────────────

console.log('\n' + '═'.repeat(55));
console.log('  Twiggy Genie – Guardrail Unit Tests');
console.log('═'.repeat(55));
results.forEach(r => {
  const icon = r.ok ? '  ✅' : '  ❌';
  console.log(`${icon}  ${r.name}${r.detail ? `\n       → ${r.detail}` : ''}`);
});
console.log('─'.repeat(55));
console.log(`  Passed: ${passed}  |  Failed: ${failed}  |  Total: ${passed + failed}`);
console.log('═'.repeat(55) + '\n');

if (failed > 0) process.exit(1);
