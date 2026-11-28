// CoinPeel · Tiny garment model: MobileNetV3-Small fine-tuned on Indian catalogue photos (tools/train/train_tiny.py).
// It runs inside the OpenCV.js the app already loads for measuring (cv.dnn), so it adds no new runtime:
// one small file, ~30 ms per photo, fully offline. CLIP is only fetched when a check needs it (fabric, pattern).

let net = null, meta = null, loading = null;
export const tinyState = { status: 'idle', ms: null, loadMs: null, bytes: 0 };

// The download can start before OpenCV is ready (both are mostly network time on a phone).
let bytes = null;
export function prefetchTiny() {
  bytes = bytes || (async () => {
    const mj = await fetch(new URL('./tiny.json', import.meta.url)).then((r) => { if (!r.ok) throw new Error('tiny.json'); return r.json(); });
    // the weights file name lives in tiny.json, so a host that won't serve .onnx can carry the same bytes under another name
    const buf = await fetch(new URL('./' + (mj.file || 'tiny.onnx'), import.meta.url)).then((r) => { if (!r.ok) throw new Error('tiny weights'); return r.arrayBuffer(); });
    return { mj, buf };
  })().catch((e) => { bytes = null; throw e; });
  return bytes;
}
export function loadTiny(cv) {
  if (net) return Promise.resolve(true);
  loading = loading || (async () => {
    tinyState.status = 'loading'; const t0 = performance.now();
    const { mj, buf } = await prefetchTiny();
    meta = mj; tinyState.bytes = buf.byteLength;
    try { cv.FS_unlink('/tiny.onnx'); } catch (_) { /* first load */ }
    cv.FS_createDataFile('/', 'tiny.onnx', new Uint8Array(buf), true, false, false);
    net = cv.readNet('tiny.onnx');
    tinyState.loadMs = Math.round(performance.now() - t0); tinyState.status = 'ready';
    return true;
  })().catch((e) => { loading = null; tinyState.status = 'idle'; throw e; });
  return loading;
}

/** classifyTiny(cv, canvas) → { label, score, top, all, ms, by } . The canvas should show the item on white. */
export function classifyTiny(cv, canvas) {
  const t0 = performance.now(); const S = meta.size;
  const sq = document.createElement('canvas'); sq.width = sq.height = S; const g = sq.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, S, S);
  const k = S / Math.max(canvas.width, canvas.height); const w = canvas.width * k, h = canvas.height * k;
  g.drawImage(canvas, (S - w) / 2, (S - h) / 2, w, h);
  const rgba = cv.imread(sq); const rgb = new cv.Mat(); cv.cvtColor(rgba, rgb, cv.COLOR_RGBA2RGB);
  const blob = cv.blobFromImage(rgb, 1 / 255, new cv.Size(S, S), new cv.Scalar(0, 0, 0), false, false);
  net.setInput(blob); const out = net.forward(); const logits = Array.from(out.data32F);
  rgba.delete(); rgb.delete(); blob.delete(); out.delete();
  const mx = Math.max(...logits); const ex = logits.map((l) => Math.exp(l - mx)); const sum = ex.reduce((a, b) => a + b, 0);
  const all = meta.classes.map((c, i) => ({ label: c, score: ex[i] / sum })).sort((a, b) => b.score - a.score);
  const ms = Math.round(performance.now() - t0); tinyState.ms = ms;
  return { label: all[0].label, score: +all[0].score.toFixed(3), top: all.slice(0, 3), all, ms, by: 'tiny model' };
}
