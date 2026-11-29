// CoinPeel · AR check. On phones with ARCore (Chrome on Android), WebXR finds the floor and gives distances in metres.
// The seller taps the two ends of the item's length, then of its width. The coin measurement stays the answer and the
// proof; AR is a second, independent ruler: if the two disagree beyond their errors, the seller is asked to retake.
// Loaded only when the button is pressed, and the button only shows where immersive AR is supported.

export async function arSupported() {
  try { return !!(navigator.xr && window.isSecureContext && await navigator.xr.isSessionSupported('immersive-ar')); } catch (_) { return false; }
}

// Run the AR session. `ui` is the overlay root (DOM overlay) with #arMsg, #arVal, #arMark and #arClose inside.
// `plan` lists what to measure: [{ key, label, a, b }] (a and b say where to aim for each end).
// Resolves with { [key]: cm } or null if closed early.
export async function arMeasure(ui, plan) {
  const session = await navigator.xr.requestSession('immersive-ar', { requiredFeatures: ['hit-test', 'local'], optionalFeatures: ['dom-overlay'], domOverlay: { root: ui } });
  const canvas = document.createElement('canvas'), gl = canvas.getContext('webgl', { xrCompatible: true, alpha: true });
  await gl.makeXRCompatible?.();
  session.updateRenderState({ baseLayer: new XRWebGLLayer(session, gl) });
  const ref = await session.requestReferenceSpace('local'), viewer = await session.requestReferenceSpace('viewer');
  const src = await session.requestHitTestSource({ space: viewer });
  const msg = ui.querySelector('#arMsg'), val = ui.querySelector('#arVal'), mark = ui.querySelector('#arMark'), close = ui.querySelector('#arClose');
  const pts = [], steps = plan.flatMap((p) => [p.a, p.b]);
  let cur = null, done = null;
  const dist = (p, q) => Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) * 100;
  const show = () => {
    msg.textContent = pts.length < steps.length ? steps[pts.length] : '';
    const parts = [];
    for (let i = 0; i + 1 < pts.length; i += 2) parts.push(`${plan[i / 2].label} ${dist(pts[i], pts[i + 1]).toFixed(1)} cm`);
    if (cur && pts.length % 2 === 1) parts.push(`${plan[(pts.length - 1) / 2].label} ${dist(pts[pts.length - 1], cur).toFixed(1)} cm`);
    val.textContent = parts.join(' · '); mark.disabled = !cur;
  };
  const result = new Promise((res) => { done = res; });
  const end = (r) => { done(r); try { src.cancel?.(); } catch (_) { /* gone */ } session.end().catch(() => {}); };   // answer first: 'end' also resolves (with null)
  mark.onclick = () => {
    if (!cur) return; pts.push({ ...cur });
    if (pts.length === steps.length) end(Object.fromEntries(plan.map((p, i) => [p.key, +dist(pts[2 * i], pts[2 * i + 1]).toFixed(1)])));
    else show();
  };
  close.onclick = () => end(null);
  session.addEventListener('end', () => done(null));
  const frame = (t, f) => {
    const layer = session.renderState.baseLayer; if (!layer) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, layer.framebuffer); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    const hits = f.getHitTestResults(src); const p = hits.length ? hits[0].getPose(ref) : null;
    cur = p ? { x: p.transform.position.x, y: p.transform.position.y, z: p.transform.position.z } : null;
    show(); session.requestAnimationFrame(frame);
  };
  session.requestAnimationFrame(frame); show();
  return result;
}

// Two independent rulers, fused. Coin: its own error budget. AR on a phone: ~0.7 cm per measurement plus 1 % (tap
// placement and plane tracking). Where they agree (within twice the combined spread), the answer is the inverse-variance
// mean, sharper than either. Where they don't, nothing is fused and the seller is asked to retake.
export function arFuse(rows, errPct) {
  const out = rows.map((r) => {
    const sc = Math.max(0.2, r.coin * (errPct || 2) / 100), sa = 0.7 + 0.01 * r.ar, sp = Math.hypot(sc, sa);
    const w1 = 1 / sc ** 2, w2 = 1 / sa ** 2, fused = (r.coin * w1 + r.ar * w2) / (w1 + w2), sf = Math.sqrt(1 / (w1 + w2));
    return { ...r, diff: +(r.ar - r.coin).toFixed(1), ok: Math.abs(r.ar - r.coin) <= 2 * sp, fused: +fused.toFixed(1), err_pct: +(100 * sf / fused).toFixed(1) };
  });
  return { ok: out.every((r) => r.ok), rows: out, err_pct: Math.max(...out.map((r) => r.err_pct)) };
}

// Write the fused numbers back into the measurement, so chips, overlay, receipt and the doorstep check all use them.
export function applyFused(m, f) {
  const v = Object.fromEntries(f.rows.map((r) => [r.key, r.fused])), out = { ...m, err_pct: Math.min(m.err_pct || 99, f.err_pct) };
  if ('long' in v) {
    const lw = m.length_cm >= m.width_cm; out.length_cm = lw ? v.long : v.short; out.width_cm = lw ? v.short : v.long;
    if (m.box_cm) out.box_cm = m.box_cm[0] >= m.box_cm[1] ? [v.long, v.short] : [v.short, v.long];
    if (m.measures) out.measures = { ...m.measures, ...(m.measures.length_cm != null ? { length_cm: out.length_cm, width_cm: out.width_cm } : {}) };
  } else {
    out.measures = { ...m.measures, ...v };
    if (m.kind === 'top') { out.body_width_cm = v.chest_cm; out.garment_length_cm = v.length_cm; }
    if (m.kind === 'bottom' && m.garment_length_cm != null) out.garment_length_cm = v.length_cm;
  }
  if (m.overlay?.lines && out.measures) out.overlay = { ...m.overlay, lines: m.overlay.lines.map((l) => ({ ...l, cm: out.measures[`${l.name}_cm`] ?? l.cm })) };
  return out;
}
