import { test } from 'node:test'; import assert from 'node:assert/strict';
import { arFuse, applyFused } from '../js/ar.js';
// Two rulers: the coin photo and AR (phone's floor tracking). Real report (29 Nov): a tablet read 27.7 x 19.5 cm by the
// coin while the tape said ~24 cm; AR at 24.1 must flag that, and fuse with a right coin reading.
test('AR + coin: disagreement beyond both errors is flagged, agreement fuses sharper than either', () => {
  assert.equal(arFuse([{ key: 'long', coin: 27.7, ar: 24.1 }, { key: 'short', coin: 19.5, ar: 17 }], 2).ok, false);
  const f = arFuse([{ key: 'long', coin: 24.3, ar: 24.1 }, { key: 'short', coin: 17.2, ar: 17.6 }], 2);
  assert.equal(f.ok, true);
  for (const r of f.rows) assert.ok(r.fused >= Math.min(r.coin, r.ar) && r.fused <= Math.max(r.coin, r.ar));
  assert.ok(f.err_pct < 2, `fused error ${f.err_pct}% below the coin's 2%`);
});
test('fused numbers flow back into a flat item (sides kept) and a T-shirt (chest drives size)', () => {
  const f = arFuse([{ key: 'long', coin: 24.3, ar: 24.1 }, { key: 'short', coin: 17.2, ar: 17.6 }], 2);
  const m = applyFused({ kind: 'flat', length_cm: 17.2, width_cm: 24.3, err_pct: 2, box_cm: [17.2, 24.3] }, f);
  assert.ok(m.width_cm > m.length_cm && m.box_cm[1] > m.box_cm[0], 'orientation kept'); assert.ok(m.err_pct < 2);
  const g = arFuse([{ key: 'chest_cm', coin: 50.4, ar: 49.6 }, { key: 'length_cm', coin: 70.2, ar: 70.9 }], 2.5);
  const top = applyFused({ kind: 'top', err_pct: 2.5, measures: { chest_cm: 50.4, length_cm: 70.2, span_cm: 80 }, body_width_cm: 50.4, garment_length_cm: 70.2,
    overlay: { lines: [{ name: 'chest', cm: 50.4 }, { name: 'span', cm: 80 }] } }, g);
  assert.equal(top.body_width_cm, top.measures.chest_cm); assert.equal(top.overlay.lines[0].cm, top.measures.chest_cm); assert.equal(top.measures.span_cm, 80);
});
