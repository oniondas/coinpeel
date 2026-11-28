import { test } from 'node:test'; import assert from 'node:assert/strict';
import { loadCv, readImage } from '../tools/bench.mjs';
import { measure } from '../js/measure.js';
const { cv } = await loadCv();
// Real phone photo (Shounak, 28 Nov): green polo on grey marble, ₹10 small and far from the shirt. It used to fail three ways:
// shirt lost in the marble's light/dark veins, coin seen only as two gold arcs, and the FIRST photo after page load measured
// with dead buffer views (the WASM heap grew mid-measure). This test runs it first in a fresh process to catch that last one.
test('real t-shirt on marble: first measurement in a fresh page equals the second, coin found', () => {
  const img = readImage('samples/real/tshirt_marble.jpg');
  const a = measure(cv, img, { coinMm: 27 }), b = measure(cv, img, { coinMm: 27 });
  assert.ok(a.ok, a.reason); assert.deepEqual([a.length_cm, a.width_cm], [b.length_cm, b.width_cm]);
  assert.ok(a.length_cm > 65 && a.length_cm < 85 && a.width_cm > 60 && a.width_cm < 85, `${a.length_cm} x ${a.width_cm}`);
});
test('tapping the coin finds it where it was tapped', () => {
  const r = measure(cv, readImage('samples/real/tshirt_marble.jpg'), { coinMm: 27, coinHint: { x: 331, y: 2348 } });
  assert.ok(r.ok, r.reason);
  const miss = measure(cv, readImage('samples/real/tshirt_marble.jpg'), { coinMm: 27, coinHint: { x: 1500, y: 300 } });
  assert.ok(!miss.ok || miss.overlay.coin.cx < 400, 'a tap on bare floor must not invent a coin there');
});
