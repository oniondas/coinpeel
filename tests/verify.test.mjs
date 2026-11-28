import { test } from 'node:test'; import assert from 'node:assert/strict';
import { parseClaims } from '../js/claims.js'; import { verify, applyFixes, sizeFromWidth } from '../js/verify.js'; import { compareToReceipt } from '../js/listing.js';
const scarf = { ok: true, length_cm: 61.8, width_cm: 21.4, body_width_cm: 21, garment_like: false, err_pct: 2.8, colour_lab: [42, 60, 30], sheen: 0.13 };
const kurta = { ok: true, length_cm: 103, width_cm: 101, body_width_cm: 50.6, garment_length_cm: 103, garment_like: true, err_pct: 2.6, colour_lab: [30, 12, -45], sheen: 0.01 };
test('trap is blocked, fixes unblock it', () => {
  const claims = parseClaims('यह शुद्ध रेशम का दुपट्टा है, दो मीटर लंबा, साइज़ XL, लाल रंग, 450 रुपये');
  const v = verify({ claims, m: scarf, peel: { category: { label: 'scarf', score: .6 }, material: { label: 'polyester', score: .45 } } });
  assert.equal(v.block, true); assert.equal(v.level, 'HIGH');
  assert.ok(v.flags.find((f) => f.id === 'dim0' && f.sev === 3)); assert.ok(v.flags.find((f) => f.id === 'size_label')); assert.ok(v.flags.find((f) => f.id === 'material'));
  const v2 = verify({ claims: applyFixes(claims, v.flags), m: scarf, peel: { category: { label: 'scarf', score: .6 }, material: { label: 'polyester', score: .45 } } });
  assert.equal(v2.block, false); assert.equal(v2.level, 'LOW');
});
test('kurta said L measures M', () => {
  const v = verify({ claims: parseClaims('blue cotton kurta size L Rs 699'), m: kurta, peel: null });
  assert.equal(v.sizeFit.size, 'M'); assert.ok(v.flags.find((f) => f.id === 'size' && f.fix.size === 'M'));
});
test('colour contradiction', () => {
  const v = verify({ claims: parseClaims('green cotton kurta size M Rs 699'), m: kurta, peel: null });
  assert.ok(v.flags.find((f) => f.id === 'colour'));
});
test('size chart', () => { assert.equal(sizeFromWidth(47).size, 'S'); assert.equal(sizeFromWidth(54).size, 'XL'); });
test('doorstep: smaller item fails, same item passes', () => {
  const r = { g: 1, B: 50.6, GL: 103, L: 103, W: 101, e: 2.6, col: [30, 12, -45] };
  assert.equal(compareToReceipt(r, { ...kurta, body_width_cm: 47.3, garment_length_cm: 99.3 }, 'doorstep').ok, false);
  assert.equal(compareToReceipt(r, { ...kurta, body_width_cm: 51.5, garment_length_cm: 103.8 }, 'doorstep').ok, true);
  assert.equal(compareToReceipt(r, { ...kurta, colour_lab: [45, 50, 30] }, 'doorstep').ok, false);
});
test("tiny model's 'other' (not clothing) flags a garment claim but never a book", () => {
  const other = { category: { label: 'other', score: 0.9 }, material: { label: null, score: 0 } };
  const v = verify({ claims: parseClaims('blue kurta size M Rs 699'), m: kurta, peel: other });
  const f = v.flags.find((x) => x.id === 'category'); assert.ok(f); assert.match(f.found, /clothing/); assert.equal(f.fix, null);
  const vb = verify({ claims: parseClaims('hardcover book 24 by 16 cm Rs 350'), m: scarf, peel: other });
  assert.equal(vb.flags.find((x) => x.id === 'category'), undefined);
  assert.equal(verify({ claims: parseClaims('Rs 350'), m: scarf, peel: other }).category, null);
});
