// Logic review (29 Nov): parser and verifier cases found while testing the app end to end.
import { test } from 'node:test'; import assert from 'node:assert/strict';
import { parseClaims } from '../js/claims.js'; import { verify } from '../js/verify.js'; import { buildListing, makeReceipt, compareToReceipt } from '../js/listing.js';
test('Bengali digits are read as a price', () => { assert.equal(parseClaims('খাঁটি সিল্ক ওড়না, লাল, ৪৫০ টাকা').price, 450); });
test('grouped thousands are one price', () => {
  assert.equal(parseClaims('Silk saree ₹1,299').price, 1299); assert.equal(parseClaims('Silk saree Rs. 12,499').price, 12499); assert.equal(parseClaims('lehenga Rs 1,29,999').price, 129999);
});
test('"1.5 m" is a length, not size M', () => { const c = parseClaims('Red dupatta, 1.5 m long, Rs 300'); assert.equal(c.size, undefined); assert.deepEqual(c.dims_cm, [150]); });
test('a chest claim is not a length', () => { const c = parseClaims('kurta 40 inch chest Rs 500'); assert.equal(c.dims_cm, undefined); assert.equal(c.chest_cm, 101.6); });
const top = { ok: true, kind: 'top', length_cm: 70, width_cm: 90, body_width_cm: 50.6, garment_length_cm: 70, garment_like: true, err_pct: 2, colour_lab: [30, 12, -45], sheen: 0.01, overlay: { product: [0, 0, 10, 0, 10, 10] } };
test('chest claim checked against the flat chest', () => {
  assert.ok(!verify({ claims: parseClaims('blue cotton kurta 38 inch chest Rs 500'), m: top, peel: null }).flags.find((f) => f.id === 'chest'));
  assert.ok(verify({ claims: parseClaims('blue cotton kurta 44 inch chest Rs 500'), m: top, peel: null }).flags.find((f) => f.id === 'chest'));
});
const shorts = { ...top, kind: 'bottom', body_width_cm: 38, garment_like: true };
test('a size on shorts is not checked against a chest chart', () => {
  const v = verify({ claims: parseClaims('blue cotton shorts size M Rs 250'), m: shorts, peel: null });
  assert.equal(v.isGarment, false); assert.equal(v.isBottom, true); assert.ok(!v.flags.find((f) => /^size/.test(f.id)));
  assert.equal(buildListing({ claims: parseClaims('blue cotton shorts size M Rs 250'), m: shorts, v, peel: null }).size, 'M');
});
test('an un-fixed "XL scarf" is not compared by chest at the door', async () => {
  const scarf = { ok: true, length_cm: 62, width_cm: 21, body_width_cm: 21, garment_length_cm: 62, garment_like: false, err_pct: 2, colour_lab: [42, 60, 30], sheen: 0.1, overlay: { product: [0, 0, 10, 0, 10, 10] }, px_per_mm: 1 };
  const claims = parseClaims('red polyester scarf size XL Rs 450'); const v = verify({ claims, m: scarf, peel: null });
  const L = buildListing({ claims, m: scarf, v, peel: null }); assert.equal(L.size, null);
  const r = await makeReceipt({ m: scarf, listing: L, photoHash: '0'.repeat(64), coinLabel: '₹10 coin' }); assert.equal(r.g, 0);
  assert.equal(compareToReceipt(r, scarf, 'doorstep').rows[0].k, 'Length');
});
test('doorstep: a kurta 2.9 cm narrower is caught even with ±3.5% and ±4.1% photos', () => {
  const r = { g: 1, B: 49.7, GL: 102.9, L: 102.9, W: 100, e: 3.5, col: [30, 12, -45] };
  const m = (B, GL, e) => ({ body_width_cm: B, garment_length_cm: GL, err_pct: e, colour_lab: [30, 12, -45] });
  assert.equal(compareToReceipt(r, m(46.8, 100.4, 4.1), 'doorstep').ok, false);
  assert.equal(compareToReceipt(r, m(50.1, 103.2, 3.7), 'doorstep').ok, true);
});
