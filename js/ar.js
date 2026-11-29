// CoinPeel · AR check. On phones with ARCore (Chrome on Android), WebXR finds the floor and gives distances in metres.
// The seller taps the two ends of the item's length, then of its width. The coin measurement stays the answer and the
// proof; AR is a second, independent ruler: if the two disagree beyond their errors, the seller is asked to retake.
// Loaded only when the button is pressed, and the button only shows where immersive AR is supported.

export async function arSupported() {
  try { return !!(navigator.xr && window.isSecureContext && await navigator.xr.isSessionSupported('immersive-ar')); } catch (_) { return false; }
}

// Run the AR session. `ui` is the overlay root (DOM overlay) with #arMsg, #arVal, #arMark and #arClose inside.
// Resolves with { length_cm, width_cm } or null if closed early.
export async function arMeasure(ui, text) {
  const session = await navigator.xr.requestSession('immersive-ar', { requiredFeatures: ['hit-test', 'local'], optionalFeatures: ['dom-overlay'], domOverlay: { root: ui } });
  const canvas = document.createElement('canvas'), gl = canvas.getContext('webgl', { xrCompatible: true, alpha: true });
  await gl.makeXRCompatible?.();
  session.updateRenderState({ baseLayer: new XRWebGLLayer(session, gl) });
  const ref = await session.requestReferenceSpace('local'), viewer = await session.requestReferenceSpace('viewer');
  const src = await session.requestHitTestSource({ space: viewer });
  const msg = ui.querySelector('#arMsg'), val = ui.querySelector('#arVal'), mark = ui.querySelector('#arMark'), close = ui.querySelector('#arClose');
  const pts = [], steps = [text.a1, text.a2, text.b1, text.b2];
  let cur = null, done = null;
  const dist = (p, q) => Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) * 100;
  const show = () => {
    msg.textContent = pts.length < 4 ? steps[pts.length] : '';
    const live = cur && pts.length % 2 === 1 ? dist(pts[pts.length - 1], cur) : null;
    const parts = [];
    if (pts.length >= 2) parts.push(`${text.len} ${dist(pts[0], pts[1]).toFixed(1)} cm`);
    if (live != null) parts.push(`${pts.length === 1 ? text.len : text.wid} ${live.toFixed(1)} cm`);
    val.textContent = parts.join(' · '); mark.disabled = !cur;
  };
  const result = new Promise((res) => { done = res; });
  const end = (r) => { done(r); try { src.cancel?.(); } catch (_) { /* gone */ } session.end().catch(() => {}); };   // answer first: 'end' also resolves (with null)
  mark.onclick = () => {
    if (!cur) return; pts.push({ ...cur });
    if (pts.length === 4) { const L = dist(pts[0], pts[1]), W = dist(pts[2], pts[3]); end({ length_cm: +Math.max(L, W).toFixed(1), width_cm: +Math.min(L, W).toFixed(1) }); }
    else show();
  };
  close.onclick = () => end(null);
  session.addEventListener('end', () => done(null));
  const frame = (t, f) => {
    if (!session.renderState.baseLayer) return;
    const layer = session.renderState.baseLayer; gl.bindFramebuffer(gl.FRAMEBUFFER, layer.framebuffer); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    const hits = f.getHitTestResults(src); const p = hits.length ? hits[0].getPose(ref) : null;
    cur = p ? { x: p.transform.position.x, y: p.transform.position.y, z: p.transform.position.z } : null;
    show(); session.requestAnimationFrame(frame);
  };
  session.requestAnimationFrame(frame); show();
  return result;
}

// Coin and AR as two rulers: agreement within their combined error (AR: ~1 cm per end on a phone, plus 2 %).
export function arAgree(m, ar) {
  const coin = [Math.max(m.length_cm, m.width_cm), Math.min(m.length_cm, m.width_cm)], a = [ar.length_cm, ar.width_cm];
  const rows = [0, 1].map((k) => { const tol = Math.hypot(coin[k] * (m.err_pct || 2) / 100, 1.4 + 0.02 * a[k]); return { coin: coin[k], ar: a[k], diff: +(a[k] - coin[k]).toFixed(1), ok: Math.abs(a[k] - coin[k]) <= tol }; });
  return { ok: rows.every((r) => r.ok), rows };
}
