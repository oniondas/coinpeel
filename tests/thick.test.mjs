import { test } from 'node:test'; import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadCv, readImage } from '../tools/bench.mjs';
import { measure, thicknessFix } from '../js/measure.js';
const { cv } = await loadCv();
// Rendered scene (tools/thick_scenes.py): a 100 x 70 x 30 mm box and a ₹10 coin, shot from 300 mm and 430 mm.
const truth = JSON.parse(fs.readFileSync('samples/thick/truth.json', 'utf8'));
const [lo, hi] = truth.shots.map((s) => measure(cv, readImage('samples/thick/' + s.file), { coinMm: 27 }));
test('one photo reads a thick box too big (its top is closer than the coin)', () => {
  assert.ok(lo.ok && hi.ok); assert.ok(lo.length_cm > 10.8, `low shot ${lo.length_cm}`);
});
test('two heights: true size back within 3 %, height roughly right', () => {
  const r = thicknessFix(lo, hi); assert.ok(r.ok, r.reason);
  assert.ok(Math.abs(r.length_cm - 10) / 10 < 0.03, `length ${r.length_cm}`); assert.ok(Math.abs(r.width_cm - 7) / 7 < 0.03, `width ${r.width_cm}`);
  assert.ok(r.height_cm > 2 && r.height_cm < 4, `height ${r.height_cm}`);
  assert.deepEqual(thicknessFix(hi, lo).length_cm, r.length_cm, 'order does not matter');
});
test('two photos from the same height are refused, not guessed', () => {
  assert.equal(thicknessFix(lo, lo).ok, false);
});
