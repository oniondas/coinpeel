import { test } from 'node:test'; import assert from 'node:assert/strict';
import { loadCv, readImage } from '../tools/bench.mjs';
import { measure } from '../js/measure.js';
const { cv } = await loadCv();
// Size-chart measurements per garment type, taken from the outline (not the bounding box).
const near = (got, want, tol, what) => assert.ok(Math.abs(got - want) <= tol, `${what} ${got} vs ${want}`);
test('t-shirt: chest pit to pit and length', () => {
  const r = measure(cv, readImage('samples/real/tshirt_marble.jpg'), { coinMm: 27 });
  assert.ok(r.ok, r.reason); assert.equal(r.kind, 'top');
  near(r.measures.chest_cm, 50, 2.5, 'chest'); near(r.measures.length_cm, 73, 3, 'length');   // tape: 50 / 73
});
test('shorts: waist, length, leg opening', () => {
  const r = measure(cv, readImage('samples/garments/shorts.jpg'), { coinMm: 27 });
  assert.ok(r.ok, r.reason); assert.equal(r.kind, 'bottom');
  near(r.measures.waist_cm, 30, 1.5, 'waist'); near(r.measures.length_cm, 28, 1.5, 'length');
});
test('sock laid as an L: foot and leg split at the heel, box is not used', () => {
  const r = measure(cv, readImage('samples/garments/sock_L.jpg'), { coinMm: 27 });
  assert.ok(r.ok, r.reason); assert.equal(r.kind, 'bent');
  assert.ok(r.measures.foot_cm && r.measures.leg_cm, 'foot and leg both measured');
  near(r.measures.width_cm, 9, 1.2, 'width');
});
test('demo samples: kurtas and the t-shirt read as tops on Auto, one chest number everywhere', () => {
  for (const f of ['kurta_indigo', 'kurta_delivered_ok', 'kurta_delivered_small', 'my_tshirt']) {
    const r = measure(cv, readImage(`samples/demo/${f}.jpg`), { coinMm: 27 });
    assert.equal(r.kind, 'top', f); assert.equal(r.body_width_cm, r.measures.chest_cm, f);
  }
  for (const f of ['book', 'scarf_trap']) assert.equal(measure(cv, readImage(`samples/demo/${f}.jpg`), { coinMm: 27 }).kind, 'flat', f);
});
