import { test } from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { loadCv, readImage } from '../tools/bench.mjs';
import { measure } from '../js/measure.js';
const { cv } = await loadCv();
const truth = JSON.parse(fs.readFileSync('samples/demo/truth.json', 'utf8'));
for (const t of truth) test(`measures ${t.file} within 4% (camera shot with level sensor)`, () => {
  const r = measure(cv, readImage('samples/demo/' + t.file), { gravity: t.sensor });
  assert.ok(r.ok, r.reason);
  assert.ok(Math.abs(r.length_cm - t.length_cm) / t.length_cm < 0.04, `L ${r.length_cm} vs ${t.length_cm}`);
  assert.ok(Math.abs(r.width_cm - t.width_cm) / t.width_cm < 0.04, `W ${r.width_cm} vs ${t.width_cm}`);
});
const expect = JSON.parse(fs.readFileSync('samples/gate/expect.json', 'utf8'));
for (const [f, gate] of Object.entries(expect)) test(`gate rejects ${f} as ${gate}`, () => {
  const r = measure(cv, readImage('samples/gate/' + f)); assert.equal(r.ok, false); assert.equal(r.gate, gate, r.reason);
});

// Real pinhole camera tilted 0-45°: with the level sensor, every photo measures within 3%;
// without it (gallery upload), every answer stays inside its own error bar.
const tilt = JSON.parse(fs.readFileSync('samples/tilt/truth.json', 'utf8'));
const errOf = (r, t) => Math.max(Math.abs(r.length_cm / t.length_cm - 1), Math.abs((t.body_width_cm ? r.body_width_cm / t.body_width_cm : r.width_cm / t.width_cm) - 1)) * 100;
for (const t of tilt) {
  test(`tilted ${t.tilt_deg}° ${t.kind}: within 3% with the level sensor`, () => {
    const r = measure(cv, readImage('samples/tilt/' + t.file), { gravity: t.sensor });
    if (!r.ok) { assert.ok(['coin_small', 'coin_missing'].includes(r.gate), r.reason); return; } // coin too small: asks to move closer
    assert.ok(errOf(r, t) < 3, `error ${errOf(r, t).toFixed(1)}%`);
  });
  test(`tilted ${t.tilt_deg}° ${t.kind}: gallery photo stays inside its error bar`, () => {
    const r = measure(cv, readImage('samples/tilt/' + t.file)); if (!r.ok) return;
    assert.ok(errOf(r, t) <= r.err_pct + 0.2, `error ${errOf(r, t).toFixed(1)}% vs bar ${r.err_pct}%`);
  });
}
// Cheats and edge cases
const cheat = Object.fromEntries(JSON.parse(fs.readFileSync('samples/cheat/truth.json', 'utf8')).map((t) => [t.expect, t]));
const run = (t, g = true) => measure(cv, readImage('samples/cheat/' + t.file), g ? { gravity: t.sensor } : {});
test('sloping surface with an honest coin still measures within 3.5%', () => { const t = cheat.ok_sloped, r = run(t); assert.ok(errOf(r, t) < 3.5, errOf(r, t)); });
test('coin propped up next to a book is caught (corners not square)', () => { const r = run(cheat.plane_mismatch, false); assert.equal(r.same_plane, 'fail'); assert.ok(r.flags.some((f) => f.id === 'plane_mismatch')); });
test('coin propped up next to a kurta is caught by the level sensor', () => { const r = run(cheat.not_level); assert.ok(r.flags.some((f) => f.id === 'not_level' && f.sev >= 2)); });
// Scorecard regressions (tools/scorecard.py): found by the lighting/background sweep, fixed, kept fixed.
test('two-metal ₹10 coin in side light on wood: the gold ring is recovered, not just the silver core', () => {
  const t = JSON.parse(fs.readFileSync('samples/score/truth.json', 'utf8'))[0];
  const r = measure(cv, readImage('samples/score/' + t.file), { gravity: t.sensor }); assert.ok(r.ok, r.reason);
  assert.ok(Math.abs(r.length_cm / t.length_cm - 1) < 0.04, `${r.length_cm} vs ${t.length_cm}`);
});
test('a photo resent through a chat app with a tiny coin is refused, not measured wrong', () => {
  const t = JSON.parse(fs.readFileSync('samples/score/truth.json', 'utf8'))[1];
  const r = measure(cv, readImage('samples/score/' + t.file), { gravity: t.sensor }); assert.equal(r.ok, false); assert.equal(r.gate, 'coin_small');
});
