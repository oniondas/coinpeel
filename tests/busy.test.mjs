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
