import { test } from 'node:test'; import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadCv } from '../tools/bench.mjs';
// The shipped garment model must load in the app's own OpenCV.js and stay small.
test('tiny garment model loads in OpenCV.js, is small and fast', async () => {
  const { cv } = await loadCv(); const meta = JSON.parse(fs.readFileSync('js/tiny.json'));
  const buf = fs.readFileSync('js/tiny.onnx'); assert.ok(buf.length < 4e6, `model is ${buf.length} bytes`);
  try { cv.FS_unlink('/tiny_t.onnx'); } catch (_) { /* fresh */ }
  cv.FS_createDataFile('/', 'tiny_t.onnx', new Uint8Array(buf), true, false, false);
  const net = cv.readNet('tiny_t.onnx'); const S = meta.size;
  const img = new cv.Mat(S, S, cv.CV_8UC3, new cv.Scalar(255, 255, 255));
  const blob = cv.blobFromImage(img, 1 / 255, new cv.Size(S, S), new cv.Scalar(0, 0, 0), false, false);
  net.setInput(blob); const t0 = performance.now(); const out = net.forward(); const ms = performance.now() - t0;
  assert.equal(out.data32F.length, meta.classes.length); assert.ok(meta.classes.includes('other'));
  assert.ok(meta.test_acc >= 0.88, 'held-out accuracy recorded in tiny.json'); assert.ok(ms < 1000, `${ms} ms`);
  img.delete(); blob.delete(); out.delete();
});
