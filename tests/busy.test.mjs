import { test } from 'node:test'; import assert from 'node:assert/strict';
import { loadCv, readImage } from '../tools/bench.mjs';
import { measure } from '../js/measure.js';
const { cv } = await loadCv();
// Real phone photos (Shounak, 29 Nov): a Raspberry Pi case and a ₹10 coin on a heart-print bedsheet, then on a sheet of
// paper laid on that bedsheet. All three failed or read wrong before (merged with the hearts, read as shorts, refused as
// "a patch of light"). Boxes and circles are in photo pixels (3072 x 4096), as the app's drag handles send them.
const k = 4096 / 2000;
const box = (a) => ({ x0: a[0] * k, y0: a[1] * k, x1: a[2] * k, y1: a[3] * k });
const coin = (c) => ({ cx: c[0] * k, cy: c[1] * k, r: c[2] * k });
const marked = {
  hearts: measure(cv, readImage('samples/real/pibox_hearts.jpg'), { coinMm: 27, box: box([650, 875, 1045, 1445]), coin: coin([545, 1068, 70]), tap: { x: 850 * k, y: 1300 * k } }),
  paperA: measure(cv, readImage('samples/real/pibox_paper_a.jpg'), { coinMm: 27, box: box([540, 960, 960, 1520]), coin: coin([702, 854, 64]) }),
  paperB: measure(cv, readImage('samples/real/pibox_paper_b.jpg'), { coinMm: 27, box: box([540, 960, 960, 1520]), coin: coin([697, 841, 64]) }),
};
test('marked by hand: the same case reads the same on a print and on paper', () => {
  for (const [n, r] of Object.entries(marked)) assert.ok(r.ok, `${n}: ${r.reason}`);
  const L = Object.values(marked).map((r) => r.length_cm), Wd = Object.values(marked).map((r) => r.width_cm);
  // the coin read on the top face of a 3 cm tall case: ~10.3 x 7.2 cm in all three photos
  for (const l of L) assert.ok(Math.abs(l - 10.25) / 10.25 < 0.05, `length ${L}`);
  for (const w of [Wd[0], Wd[2]]) assert.ok(Math.abs(w - 7.2) / 7.2 < 0.05, `width ${Wd}`);
});
test('busy print, no marking: refused, or answered with a request to check the outline', () => {
  const r = measure(cv, readImage('samples/real/pibox_hearts.jpg'), { coinMm: 27 });
  assert.ok(!r.ok || r.flags.some((f) => f.id === 'check_outline'), JSON.stringify([r.length_cm, r.width_cm, r.flags]));
});
test('item on a sheet of paper on a busy bedsheet: the paper is the surface', () => {
  const r = measure(cv, readImage('samples/real/pibox_paper_b.jpg'), { coinMm: 27 });
  assert.ok(r.ok, r.reason); assert.equal(r.kind, 'flat'); assert.equal(r.surface, 'sheet');
  assert.ok(Math.abs(r.width_cm - 7.2) / 7.2 < 0.06, `width ${r.width_cm}`);
  assert.ok(r.length_cm > 9.8 && r.length_cm < 11.8, `length ${r.length_cm} (cast shadow below the case is partly trimmed)`);
});
test('same photo, same answer (GrabCut seeded)', () => {
  const a = measure(cv, readImage('samples/real/pibox_paper_b.jpg'), { coinMm: 27 }), b = measure(cv, readImage('samples/real/pibox_paper_b.jpg'), { coinMm: 27 });
  assert.deepEqual([a.length_cm, a.width_cm], [b.length_cm, b.width_cm]);
});
// A second coin (a 25 mm ₹5 pasted onto the paper photo) checks the scale. With the wrong reference coin picked, it says so.
test('a second coin confirms the scale, or catches the wrong coin picked', () => {
  const img = readImage('samples/real/pibox_two_coins.jpg');
  const ok = measure(cv, img, { coinMm: 27 }); assert.ok(ok.ok, ok.reason); assert.equal(ok.coin_check?.status, 'ok'); assert.equal(ok.coin_check.matches_mm, 25);
  const bad = measure(cv, img, { coinMm: 23 }); assert.ok(bad.ok, bad.reason); assert.equal(bad.coin_check?.status, 'mismatch');
  assert.ok(bad.coin_check.fits_mm.includes(27)); assert.ok(bad.flags.some((f) => f.id === 'coin_mismatch'));
});
import { combineBurst } from '../js/measure.js';
test('burst: the median of photo and frames, spread joins the error, a frame of another type is ignored', () => {
  const main = { ok: true, kind: 'top', length_cm: 70, width_cm: 50, err_pct: 2, measures: { chest_cm: 50, length_cm: 70 }, overlay: { lines: [{ name: 'chest', cm: 50 }] } };
  const f = (c, l, kind = 'top') => ({ ok: true, kind, length_cm: l, width_cm: c, err_pct: 2, measures: { chest_cm: c, length_cm: l } });
  const r = combineBurst(main, [f(51, 71), f(49.6, 69.5), f(80, 20, 'flat'), { ok: false }]);
  assert.equal(r.measures.chest_cm, 50); assert.equal(r.length_cm, 70); assert.equal(r.overlay.lines[0].cm, 50); assert.equal(r.burst.n, 3);
  const wild = combineBurst(main, [f(55, 70), f(56, 70)]);
  assert.equal(wild.width_cm, 55); assert.ok(wild.err_pct >= 9, `err ${wild.err_pct}`);
  assert.equal(combineBurst(main, []), main);
});
// Coin pushed against the item (real-phone report, 29 Nov: a coin touching a tablet was missed and the scale went wrong).
// Built from the paper photo: the coin moved to touch the case's right edge. Found by its rim, cut out of the outline.
test('a coin touching the item is found by its rim and kept out of the item', () => {
  const r = measure(cv, readImage('samples/real/scene_coin_touching.jpg'), { coinMm: 27 });
  assert.ok(r.ok, r.reason); assert.equal(r.coin_found, 'rim');
  assert.ok(Math.abs(r.width_cm - 7.3) / 7.3 < 0.07, `width ${r.width_cm} (the coin must not widen the case)`);
});
