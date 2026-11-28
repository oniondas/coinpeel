import { test } from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { loadCv, readImage } from '../tools/bench.mjs';
import { measure } from '../js/measure.js';
const { cv } = await loadCv();
const truth = JSON.parse(fs.readFileSync('samples/demo/truth.json', 'utf8'));
for (const t of truth) test(`measures ${t.file} within 4%`, () => {
  const r = measure(cv, readImage('samples/demo/' + t.file));
  assert.ok(r.ok, r.reason);
  assert.ok(Math.abs(r.length_cm - t.length_cm) / t.length_cm < 0.04, `L ${r.length_cm} vs ${t.length_cm}`);
  assert.ok(Math.abs(r.width_cm - t.width_cm) / t.width_cm < 0.04, `W ${r.width_cm} vs ${t.width_cm}`);
});
const expect = JSON.parse(fs.readFileSync('samples/gate/expect.json', 'utf8'));
for (const [f, gate] of Object.entries(expect)) test(`gate rejects ${f} as ${gate}`, () => {
  const r = measure(cv, readImage('samples/gate/' + f)); assert.equal(r.ok, false); assert.equal(r.gate, gate, r.reason);
});
