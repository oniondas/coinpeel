import { test } from 'node:test'; import assert from 'node:assert/strict';
import { arAgree } from '../js/ar.js';
// Two rulers: the coin photo and AR (phone's floor tracking). Real report (29 Nov): a tablet read 27.7 x 19.5 cm by the
// coin while the tape said ~24 cm; AR at 24.1 must flag that, and agree with a right coin reading.
test('AR and coin: disagreement beyond both errors is flagged, agreement passes', () => {
  assert.equal(arAgree({ length_cm: 27.7, width_cm: 19.5, err_pct: 2 }, { length_cm: 24.1, width_cm: 17 }).ok, false);
  assert.equal(arAgree({ length_cm: 24.3, width_cm: 17.2, err_pct: 2 }, { length_cm: 24.1, width_cm: 17.6 }).ok, true);
  assert.equal(arAgree({ length_cm: 17.2, width_cm: 24.3, err_pct: 2 }, { length_cm: 24.1, width_cm: 17.6 }).ok, true, 'order of sides');
});
