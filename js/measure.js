// CoinPeel · The Coin — deterministic measurement from one top-down photo.
// A ₹10 coin (27 mm) is the ruler. No AI, no server: runs in the seller's browser.
// Pure function of (cv, RGBA pixels) so the same code runs in the app and in Node tests.

// Diameters per RBI coin series (2011 and 2019 series differ for ₹1, ₹2, ₹5). ₹10 is 27 mm in both: the safe default.
export const COINS = {
  inr10: { label: '₹10 coin', mm: 27.0 },
  inr5_2019: { label: '₹5 coin (2019)', mm: 25.0 },
  inr5: { label: '₹5 coin (2011)', mm: 23.0 },
  inr2_2019: { label: '₹2 coin (2019)', mm: 23.0 },
  inr2: { label: '₹2 coin (2011)', mm: 25.0 },
  inr1_2019: { label: '₹1 coin (2019)', mm: 20.0 },
  inr1: { label: '₹1 coin (2011)', mm: 21.93 },
};

const MAX_SIDE = 2000;

// sRGB -> linear, once per byte value: the per-pixel Lab pass was the slowest JavaScript in a measurement (same numbers).
const LIN = new Float64Array(256);
for (let i = 0; i < 256; i++) { const c = i / 255; LIN[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
function labOf(r, g, b) {
  // sRGB -> CIE Lab (D65). Small, exact enough for colour naming and background modelling.
  const R = LIN[r], G = LIN[g], B = LIN[b];
  let x = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047;
  let y = (R * 0.2126 + G * 0.7152 + B * 0.0722);
  let z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
  const h = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  x = h(x); y = h(y); z = h(z);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
export { labOf };
// Lab for a whole image, inlined (no array per pixel). Same formula as labOf.
function labFill(px, stride, N, L, A, B) {
  const h = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  for (let i = 0, p = 0; i < N; i++, p += stride) {
    const R = LIN[px[p]], G = LIN[px[p + 1]], Bl = LIN[px[p + 2]];
    const x = h((R * 0.4124 + G * 0.3576 + Bl * 0.1805) / 0.95047), y = h(R * 0.2126 + G * 0.7152 + Bl * 0.0722), z = h((R * 0.0193 + G * 0.1192 + Bl * 0.9505) / 1.08883);
    L[i] = 116 * y - 16; A[i] = 500 * (x - y); B[i] = 200 * (y - z);
  }
}

function median(arr) { const a = Float64Array.from(arr).sort(); return a.length ? a[a.length >> 1] : 0; }
function quantile(arr, q) { const a = Float64Array.from(arr).sort(); return a.length ? a[Math.min(a.length - 1, Math.floor(q * a.length))] : 0; }

/**
 * measure(cv, {data,width,height}, opts) -> result
 * result.ok=false carries a `gate` code and a retake instruction the seller can act on in <1 s.
 */
function measureCore(cv, img, opts = {}) {
  const coinMm = opts.coinMm || 27.0;
  const t0 = (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const mats = []; let surf = null;   // the surface's colour (photo border), for the app to recognise a surface it has seen
  const keep = (m) => (mats.push(m), m);
  try {
    let src = keep(cv.matFromImageData(img)); const full = src;
    const s = Math.min(1, MAX_SIDE / Math.max(src.cols, src.rows));
    if (s < 1) { const d = keep(new cv.Mat()); cv.resize(src, d, new cv.Size(Math.round(src.cols * s), Math.round(src.rows * s)), 0, 0, cv.INTER_AREA); src = d; }
    const W = src.cols, H = src.rows, N = W * H;
    const rgb = keep(new cv.Mat()); cv.cvtColor(src, rgb, cv.COLOR_RGBA2RGB);
    const gray = keep(new cv.Mat()); cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY);

    // ---- Quality gate 1: blur (variance of Laplacian, normalised to 1024 px) ----
    const lap = keep(new cv.Mat()); cv.Laplacian(gray, lap, cv.CV_64F);
    const mu = keep(new cv.Mat()), sd = keep(new cv.Mat()); cv.meanStdDev(lap, mu, sd);
    let blur = sd.doubleAt(0, 0) ** 2;

    // ---- Background model from the photo border (any plain surface: floor, bedsheet, table) ----
    const px = rgb.data;
    const L = new Float32Array(N), A = new Float32Array(N), B = new Float32Array(N);
    labFill(px, 3, N, L, A, B);
    const bw = Math.max(4, Math.round(Math.min(W, H) * 0.04));
    const bl = [], ba = [], bb = [], bidx = [];
    for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) {
      if (x < bw || y < bw || x >= W - bw || y >= H - bw) { const i = y * W + x; bl.push(L[i]); ba.push(A[i]); bb.push(B[i]); bidx.push(i); }
    }
    const mL = median(bl), mA = median(ba), mB = median(bb); surf = [mL, mA, mB].map((x) => +x.toFixed(1));
    // Background may have a lighting gradient: fit L = c0 + c1*x + c2*y on border pixels (least squares, 3x3).
    let sxx = 0, sxy = 0, syy = 0, sx = 0, sy = 0, n = 0, sl = 0, sxl = 0, syl = 0;
    for (const i of bidx) { const x = (i % W) / W, y = Math.floor(i / W) / H, l = L[i]; if (Math.abs(l - mL) > 25) continue; n++; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y; sl += l; sxl += x * l; syl += y * l; }
    const M = [[n, sx, sy], [sx, sxx, sxy], [sy, sxy, syy]], v = [sl, sxl, syl];
    const det = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
    const D = det(M); let c = [mL, 0, 0];
    if (Math.abs(D) > 1e-9) c = [0, 1, 2].map((k) => det(M.map((row, r) => row.map((val, j) => (j === k ? v[r] : val)))) / D);
    const bgL = (i) => c[0] + c[1] * ((i % W) / W) + c[2] * (Math.floor(i / W) / H);
    // Object/background separation, done twice: pass 1 models the surface from the photo border (flat colour + a linear
    // light gradient); pass 2 refits it on every pixel pass 1 called "surface", with a curved (quadratic) light falloff,
    // which a window, a desk lamp or a bulb's hotspot produce (virtual-studio finding: a coin vanished into a lit wood table).
    function segment(bgL, bgA, bgB, sample) {
      const dist = new Float32Array(N), shadowPx = new Uint8Array(N), dlFull = new Float32Array(N), chr = new Float32Array(N);
      for (let i = 0; i < N; i++) {
        const bl0 = bgL(i), da = A[i] - bgA(i), db = B[i] - bgB(i), chroma = Math.sqrt(da * da + db * db); chr[i] = chroma;
        // Shadow suppression: darker than the surface by 8-45% with the same hue = cast shadow, not object
        const ratio = L[i] / Math.max(1, bl0);
        const shadow = ratio > 0.55 && ratio < 0.92 && chroma < 5 + 10 * (1 - ratio);
        dlFull[i] = (L[i] - bl0) * 0.6; if (shadow) shadowPx[i] = 255;
        const dl = shadow ? 0 : dlFull[i];
        dist[i] = Math.sqrt(dl * dl + da * da + db * db);
      }
      // A cast shadow is a thin fringe around an item. A wide "shadow-coloured" region is a grey or black item on a light
      // surface (virtual-studio finding: a grey scarf vanished in half): give those pixels back their real contrast.
      const sm = new cv.Mat(H, W, cv.CV_8UC1); sm.data.set(shadowPx);
      const k = cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(5, 5)); cv.morphologyEx(sm, sm, cv.MORPH_OPEN, k);
      const cs = new cv.MatVector(), hh = new cv.Mat(); cv.findContours(sm, cs, hh, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE);
      const back = cv.Mat.zeros(H, W, cv.CV_8UC1); const wide = 0.012 * Math.max(W, H); let any = false;
      for (let i = 0; i < cs.size(); i++) { const c = cs.get(i); const a = cv.contourArea(c), per = cv.arcLength(c, true);
        // a band running off the photo is a person's shadow, not a grey item
        const br = cv.boundingRect(c), edge = br.x <= 1 || br.y <= 1 || br.x + br.width >= W - 1 || br.y + br.height >= H - 1;
        // a small round "shadow" on its own is a grey coin (a ₹10 core under a tube light reads as a shadow on white)
        let round = false;
        if (!edge && a > N * 0.00003 && a < N * 0.003 && c.rows >= 20) { const e = cv.fitEllipse(c), fl = a / Math.max(1, Math.PI * e.size.width * e.size.height / 4);
          round = Math.abs(1 - fl) < 0.1 && Math.min(e.size.width, e.size.height) > 0.35 * Math.max(e.size.width, e.size.height); }
        if (round || (!edge && a > N * 0.002 && 2 * a / Math.max(1, per) > wide)) { cv.drawContours(back, cs, i, new cv.Scalar(255), -1); any = true; } c.delete(); }
      if (any) { const bd2 = back.data; for (let i = 0; i < N; i++) if (bd2[i] && shadowPx[i]) { const da = A[i] - bgA(i), db = B[i] - bgB(i); dist[i] = Math.sqrt(dlFull[i] * dlFull[i] + da * da + db * db); } }
      sm.delete(); k.delete(); cs.delete(); hh.delete(); back.delete();
      const bd = sample.map((i) => dist[i]);
      // robust to an item touching the border: median + spread, not a high quantile
      const q50 = quantile(bd, 0.5), q75 = quantile(bd, 0.75);
      const thr = Math.max(10, q50 + 7 * (q75 - q50) + 4);
      // Real-photo finding (green shirt on grey marble): the marble's light/dark veins push the threshold above the shirt,
      // but marble has almost no colour. When the floor is busy in brightness yet quiet in colour, colour alone also counts.
      const bc = sample.map((i) => chr[i]), c50 = quantile(bc, 0.5), c75 = quantile(bc, 0.75), thrC = Math.max(6, c50 + 7 * (c75 - c50) + 3);
      return { dist, thr, bgNoise: q50, chr: thrC < thr * 0.6 ? chr : null, thrC };
    }
    const k5 = keep(cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(5, 5)));
    const k9 = keep(cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(9, 9)));
    const mask = keep(new cv.Mat(H, W, cv.CV_8UC1));
    // NOTE: a typed-array view of a Mat goes dead when the WASM heap grows (any allocation may grow it). Take .data right
    // before each use. Real-photo finding: the first big photo after page load was segmented with dead views.
    // Hysteresis: weak pixels (over ~0.45 x threshold) count when they join strong ones. Virtual-studio finding: under a side
    // light a grey kurta's far half sits just under the threshold and the outline broke in two.
    const lab32 = keep(new cv.Mat()), weak = keep(new cv.Mat(H, W, cv.CV_8UC1)), k15 = keep(cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(15, 15)));   // square: separable, fast
    const toMask = (seg) => {
      const lo = Math.max(seg.thr * 0.45, seg.bgNoise * 1.8 + 2); let md = mask.data, wd = weak.data;
      const C = seg.chr, tc = seg.thrC, loC = tc * 0.6;
      for (let i = 0; i < N; i++) { const v = seg.dist[i], c = C ? C[i] : 0, st = v > seg.thr || c > tc; md[i] = st ? 255 : 0; wd[i] = !st && (v > lo || c > loC) ? 255 : 0; }
      // A striped kurta is thin lines a few px apart: the opening that removes specks would erase it. If closing first
      // keeps far more, use that; otherwise keep the plain opening (closing first glues shadow fringe onto outlines).
      const m2 = new cv.Mat(); cv.morphologyEx(mask, m2, cv.MORPH_CLOSE, k5); cv.morphologyEx(m2, m2, cv.MORPH_OPEN, k5);
      cv.morphologyEx(mask, mask, cv.MORPH_OPEN, k5);
      if (cv.countNonZero(m2) > 1.3 * cv.countNonZero(mask) + N * 0.001) m2.copyTo(mask); m2.delete();
      // only wide weak regions (a whole dim sleeve), never the thin soft fringe along every edge, which would grow outlines
      cv.morphologyEx(weak, weak, cv.MORPH_OPEN, k15);
      wd = weak.data;
      if (cv.countNonZero(weak)) {      // weak areas that run off the photo are light and shadow on the floor, not the item
        const wl = new cv.Mat(), nw = cv.connectedComponents(weak, wl, 8, cv.CV_32S), wl2 = wl.data32S, offEdge = new Uint8Array(nw);
        for (let x = 0; x < W; x++) { offEdge[wl2[x]] = 1; offEdge[wl2[(H - 1) * W + x]] = 1; }
        for (let y = 0; y < H; y++) { offEdge[wl2[y * W]] = 1; offEdge[wl2[y * W + W - 1]] = 1; }
        wd = weak.data; for (let i = 0; i < N; i++) if (wd[i] && offEdge[wl2[i]]) wd[i] = 0; wl.delete();
      }
      if (cv.countNonZero(weak)) {
        wd = weak.data; md = mask.data; for (let i = 0; i < N; i++) if (wd[i]) md[i] = 128;
        const n = cv.connectedComponents(mask, lab32, 8, cv.CV_32S), ld = lab32.data32S, strong = new Uint8Array(n); md = mask.data;
        for (let i = 0; i < N; i++) if (md[i] === 255) strong[ld[i]] = 1;
        for (let i = 0; i < N; i++) md[i] = md[i] && strong[ld[i]] ? 255 : 0;
      }
      cv.morphologyEx(mask, mask, cv.MORPH_CLOSE, k9);
    };
    // Pass 1 runs on a 1-in-4 grid only (it just has to find where the surface is), so the two passes cost about one.
    let seg = null;
    {
      const g = 4, w4 = Math.floor(W / g), h4 = Math.floor(H / g), small = new cv.Mat(h4, w4, cv.CV_8UC1), sd = small.data;
      const bd1 = bidx.map((i) => { const bl0 = bgL(i), da = A[i] - mA, db = B[i] - mB, dl = (L[i] - bl0) * 0.6; return Math.sqrt(dl * dl + da * da + db * db); });
      const t1 = Math.max(10, quantile(bd1, 0.5) + 7 * (quantile(bd1, 0.75) - quantile(bd1, 0.5)) + 4);
      for (let y = 0; y < h4; y++) for (let x = 0; x < w4; x++) {
        const i = (y * g) * W + x * g, bl0 = bgL(i), da = A[i] - mA, db = B[i] - mB, ratio = L[i] / Math.max(1, bl0);
        const dl = (L[i] - bl0) * 0.6;   // no shadow rule here: shadows and grey items are kept OUT of the surface samples
        sd[y * w4 + x] = Math.sqrt(dl * dl + da * da + db * db) > t1 ? 255 : 0;
      }
      const kd = cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(9, 9)); cv.dilate(small, small, kd);
      const sd2 = small.data, smp = []; for (let y = 0; y < h4; y++) for (let x = 0; x < w4; x++) if (!sd2[y * w4 + x] && ((x * 7 + y * 3) % 5 === 0)) smp.push((y * g) * W + x * g);
      small.delete(); kd.delete();
      if (smp.length > 400) {
        const cl = quadFit(smp, L, W, H), ca = quadFit(smp, A, W, H), cb = quadFit(smp, B, W, H);
        if (cl && ca && cb) {
          const q = (c) => (i) => { const x = (i % W) / W, y = Math.floor(i / W) / H; return c[0] + c[1] * x + c[2] * y + c[3] * x * x + c[4] * x * y + c[5] * y * y; };
          seg = segment(q(cl), q(ca), q(cb), smp);
        }
      }
    }
    if (seg) { toMask(seg); if (cv.countNonZero(mask) < N * 0.002) seg = null; }   // curved fit swallowed the item: use the flat one
    if (!seg) { seg = segment(bgL, () => mA, () => mB, bidx); toMask(seg); }
    // Fallback (see measure()): the item/surface split came from a colour model of a busy surface instead (GrabCut)
    if (opts._mask && opts._mask.length === N) mask.data.set(opts._mask);
    const { dist, thr, bgNoise } = seg;
    if (opts.probe) opts.probe.out = { thr, bgNoise, v: opts.probe.pts.map(([x, y]) => +dist[Math.round(y) * W + Math.round(x)].toFixed(1)) };
    if (bgNoise > 14 && !opts._mask) return fail('busy_background', 'Background is too busy. Put the item and coin on a plain sheet, floor or table.', { blur });

    const contours = keep(new cv.MatVector()), hier = keep(new cv.Mat());
    cv.findContours(mask, contours, hier, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_NONE);
    const minA = N * 0.00003; // ~10 px across at 2000 px: a coin shot from table height for a long kurta
    const blobs = [];
    for (let i = 0; i < contours.size(); i++) {
      const ct = contours.get(i); const area = cv.contourArea(ct);
      if (area < minA) { if (opts.debug && area > 30) (opts.small = opts.small || []).push([Math.round(area), cv.boundingRect(ct).x, cv.boundingRect(ct).y]); ct.delete(); continue; }
      const hull = new cv.Mat(); cv.convexHull(ct, hull); const solidity = area / Math.max(1, cv.contourArea(hull)); hull.delete();
      const r = cv.boundingRect(ct);
      const touches = r.x <= 1 || r.y <= 1 || r.x + r.width >= W - 1 || r.y + r.height >= H - 1;
      let ell = null, fill = 0;
      if (ct.rows >= 20) { ell = cv.fitEllipse(ct); const ea = Math.PI * ell.size.width * ell.size.height / 4; fill = area / Math.max(1, ea); }
      blobs.push({ ct, area, solidity, ell, fill, touches, rect: r });
    }
    if (opts.debug) opts.allb = [...blobs].sort((a, b) => b.area - a.area).slice(0, 5).map((b) => [Math.round(b.area), b.rect.x, b.rect.y, b.rect.width, b.rect.height, b.touches]);
    if (!blobs.length) return fail('nothing_found', 'Nothing found on the surface. Place the item and the coin on a plain background.', { blur });

    // ---- The Coin: the most ellipse-like, convex, solid blob that is smaller than the product ----
    const cands = [];
    for (const b of blobs) {
      if (!b.ell || b.touches) continue;
      const ax = [b.ell.size.width, b.ell.size.height]; const ratio = Math.min(...ax) / Math.max(...ax);
      if (ratio < 0.35) continue; // steep views are still coins; the tilt gate below decides
      const fillErr = Math.abs(1 - b.fill);
      if (fillErr > 0.06 + 1.5 / Math.sqrt(b.area) || b.solidity < 0.93) continue; // small coins: pixel steps
      b.score = (1 - fillErr) * b.solidity * ratio; b.lab = blobLab(b, L, A, B, W); cands.push(b);
    }
    // Virtual-studio finding: printed dots on a bedsheet, or sequins on a scarf, are round too. The coin is the round thing
    // that is NOT repeated: if several look-alikes share a colour, only a candidate clearly unlike them can be the coin.
    let pool = cands, dotD = 0;
    const alike = (a, b) => b.area > a.area / 3 && b.area < a.area * 3;
    const top = [...cands].sort((a, b) => b.score - a.score)[0];
    if (top) {
      const twins = cands.filter((c) => c !== top && alike(top, c));
      if (twins.length >= 3) {
        dotD = 2 * Math.sqrt(median(twins.map((c) => c.area)) / Math.PI);
        const ref = [0, 1, 2].map((k) => median(twins.map((c) => c.lab[k])));
        if (opts.debug) opts.cands = { ref: ref.map((v) => +v.toFixed(1)), c: cands.map((c) => [Math.round(c.ell.center.x), Math.round(c.ell.center.y), Math.round(c.area), +c.score.toFixed(2), c.lab.map((v) => +v.toFixed(0)), +deltaE(c.lab, ref).toFixed(0)]) };
        pool = cands.filter((c) => deltaE(c.lab, ref) > 15 && cands.filter((o) => o !== c && alike(c, o) && deltaE(o.lab, c.lab) < 12).length < 2);
      }
    }
    let coin = null, best = -1, coinDist = dist, how0 = 'surface';
    // The seller tapped the coin (after "coin not found"): only round things near the tap count, look-alikes or not.
    const hint = opts.coinHint ? { x: opts.coinHint.x * s, y: opts.coinHint.y * s } : null;
    const reach = 0.05 * Math.max(W, H);
    const near = (b) => b.ell && Math.hypot(b.ell.center.x - hint.x, b.ell.center.y - hint.y) < reach + Math.max(b.ell.size.width, b.ell.size.height) / 2;
    if (hint) { pool = cands.filter(near); if (!pool.length) pool = blobs.filter((b) => !b.touches && near(b) && b.area < N * 0.02); }
    for (const b of pool) if (b.score > best) { best = b.score; coin = b; }
    if (hint && coin && !(coin.score > 0)) coin = pool.sort((a, b) => Math.hypot(a.ell.center.x - hint.x, a.ell.center.y - hint.y) - Math.hypot(b.ell.center.x - hint.x, b.ell.center.y - hint.y))[0];
    // Virtual-studio finding: a small coin on marble, wood grain or under a bulb's hotspot differs from the floor right
    // around it, but not from the floor's average. Second look: compare every pixel with its own neighbourhood.
    // Real-photo finding: a ₹10 on grey marble. The silver core matches the floor and only two gold arcs of the ring
    // show up, neither of them round. Close the gaps (a ring then encloses its core) and look again.
    if (!coin && blobs.length) {
      const big = blobs.reduce((a, b) => (b.area > a.area ? b : a));
      const mc = keep(new cv.Mat()), kc = keep(cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(15, 15))); cv.morphologyEx(mask, mc, cv.MORPH_CLOSE, kc);
      const cc = keep(new cv.MatVector()), hc = keep(new cv.Mat()); cv.findContours(mc, cc, hc, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_NONE);
      let bestC = null;
      for (let i = 0; i < cc.size(); i++) {
        const ct = cc.get(i), area = cv.contourArea(ct); if (area < minA * 2 || area > big.area / 4 || ct.rows < 20) continue;
        const r = cv.boundingRect(ct); if (r.x <= 1 || r.y <= 1 || r.x + r.width >= W - 1 || r.y + r.height >= H - 1) continue;
        const hull = new cv.Mat(); cv.convexHull(ct, hull); const solidity = area / Math.max(1, cv.contourArea(hull)); hull.delete();
        const ell = cv.fitEllipse(ct), fill = area / Math.max(1, Math.PI * ell.size.width * ell.size.height / 4), ratio = Math.min(ell.size.width, ell.size.height) / Math.max(ell.size.width, ell.size.height);
        if (ratio < 0.35 || Math.abs(1 - fill) > 0.06 + 1.5 / Math.sqrt(area) || solidity < 0.93) continue;
        const b = { ct, area, solidity, ell, fill, touches: false, rect: r, score: (1 - Math.abs(1 - fill)) * solidity * ratio };
        if (hint && !near(b)) continue;
        // the closed blob must not be one of many (print dots): count look-alikes among the closed blobs
        if (!bestC || b.score > bestC.score) bestC = b;
      }
      if (bestC && !hint) { const twins = []; for (let i = 0; i < cc.size(); i++) { const a = cv.contourArea(cc.get(i)); if (a > bestC.area / 2 && a < bestC.area * 2) twins.push(a); } if (twins.length > 3) bestC = null; }
      if (bestC) { coin = bestC; how0 = 'closed'; }
      // Still nothing: pieces of one ring lie on opposite sides of the core. Group nearby small pieces; if their joint
      // outline (convex hull) is an ellipse, that is the coin.
      if (!coin) {
        const sm = blobs.filter((b) => b !== big && !b.touches && b.area < big.area / 8 && b.area >= minA * 0.5);
        const cen = (b) => [b.rect.x + b.rect.width / 2, b.rect.y + b.rect.height / 2], used = new Set(); let bestG = null;
        for (const b of sm) {
          if (used.has(b)) continue; const c0 = cen(b), rr = 3 * Math.max(b.rect.width, b.rect.height) + 10;
          const grp = sm.filter((o) => Math.hypot(cen(o)[0] - c0[0], cen(o)[1] - c0[1]) < rr); if (grp.length < 2 || grp.length > 6) continue;
          const pts = []; for (const g of grp) pts.push(...g.ct.data32S);
          const pm = cv.matFromArray(pts.length / 2, 1, cv.CV_32SC2, pts), hull = new cv.Mat(); cv.convexHull(pm, hull, false, true);
          const ha = cv.contourArea(hull), hp = Array.from(hull.data32S); pm.delete(); hull.delete();
          if (hp.length < 10 || ha > big.area / 4 || ha < minA * 2) continue;
          const hm = cv.matFromArray(hp.length / 2, 1, cv.CV_32FC2, hp.map(Number)), ell = cv.fitEllipse(hm); hm.delete();
          const ea = Math.PI * ell.size.width * ell.size.height / 4, fill = ha / Math.max(1, ea), ratio = Math.min(ell.size.width, ell.size.height) / Math.max(ell.size.width, ell.size.height);
          const cover = grp.reduce((t, g) => t + g.area, 0) / ha;
          if (ratio < 0.5 || Math.abs(1 - fill) > 0.08 || cover < 0.25) continue;
          if (hint && !near({ ell })) continue;
          grp.forEach((g) => used.add(g));
          const g = { ct: grp[0].ct, area: ha, solidity: 1, ell, fill, touches: false, rect: cv.boundingRect(grp.sort((a, b) => b.area - a.area)[0].ct), score: ratio * (1 - Math.abs(1 - fill)), parts: grp };
          const xs = grp.map((q) => [q.rect.x, q.rect.y, q.rect.x + q.rect.width, q.rect.y + q.rect.height]);
          const x0 = Math.min(...xs.map((q) => q[0])), y0 = Math.min(...xs.map((q) => q[1])); g.rect = { x: x0, y: y0, width: Math.max(...xs.map((q) => q[2])) - x0, height: Math.max(...xs.map((q) => q[3])) - y0 };
          if (!bestG || g.score > bestG.score) bestG = g;
        }
        if (bestG) { coin = bestG; how0 = 'pieces'; }
      }
    }
    if (!coin && blobs.length) {
      const lc = coinLocal(cv, L, A, B, W, H, blobs, minA, hint);
      if (lc) { coin = lc.blob; coinDist = lc.dist; how0 = 'local'; }
      else if (!hint && top && pool !== cands) return fail('busy_background', 'The surface has round dots or prints that look like coins. Put the item and coin on a plain sheet or floor.', { blur });
    }
    // ---- Coin check (real-phone finding, 29 Nov: a printed heart was taken as the coin; a coin touching a tablet was
    // missed). A coin has a sharp rim the whole way round, right where its ellipse says. Check the pick on 72 rays; if it
    // fails, or there is no pick, look for circles by their edges (Hough) and keep one that passes the same check.
    let G = null;
    {
      const g3 = keep(new cv.Mat()), gx = keep(new cv.Mat()), gy = keep(new cv.Mat()); cv.GaussianBlur(gray, g3, new cv.Size(3, 3), 0);
      cv.Sobel(g3, gx, cv.CV_32F, 1, 0, 3); cv.Sobel(g3, gy, cv.CV_32F, 0, 1, 3); const X = gx.data32F, Y = gy.data32F; G = new Float32Array(N);
      for (let i = 0; i < N; i++) G[i] = Math.sqrt(X[i] * X[i] + Y[i] * Y[i]);
    }
    const cov0 = coin ? rimCoverage(G, W, H, coin.ell) : 0;
    if (opts.debug) opts.coinCov = +cov0.toFixed(2);
    if (!(cov0 >= 0.6) && !(hint && coin)) {
      const hc = houghCoins(cv, gray, G, W, H, hint);
      if (opts.debug) opts.hough = hc.map((c) => [Math.round(c.ell.center.x), Math.round(c.ell.center.y), Math.round(c.ell.size.width), +c.cov.toFixed(2)]);
      const best = hc[0];
      if (best && best.cov >= Math.max(0.72, cov0 + 0.15)) { coin = best; how0 = 'rim'; coinDist = dist; }
    }
    if (!coin && hint) return fail('coin_missing', 'Could not see a coin where you tapped. Tap right on the coin, or retake with the coin a hand\'s width from the item.', { blur, tapCoin: true });
    if (!coin) return fail('coin_missing', 'Coin not found. Put a ₹10 coin flat next to the item, fully visible and not touching it.', { blur, ...(opts.debug ? { thr, bgNoise, blobs: blobs.map((b) => ({ area: b.area, solidity: +b.solidity.toFixed(3), fill: +b.fill.toFixed(3), touches: b.touches, cx: b.rect.x + b.rect.width / 2, cy: b.rect.y + b.rect.height / 2, ratio: b.ell ? +(Math.min(b.ell.size.width, b.ell.size.height) / Math.max(b.ell.size.width, b.ell.size.height)).toFixed(3) : null })) } : {}) });
    const others = blobs.filter((b) => b !== coin && !(coin.parts || []).includes(b)).sort((a, b) => b.area - a.area);
    if (!others.length || others[0].area < coin.area * 4) return fail('product_missing', 'The coin is there but the item does not stand out from the surface. Lay it on a sheet of a different colour.', { blur });
    let prod = others[0];
    // a coin found by its rim may sit on or against the item: cut its disc out of the item's outline
    if (coin.fromRim && cv.pointPolygonTest(prod.ct, coin.ell.center, true) > -0.6 * coin.ell.size.width) {
      const pm = keep(cv.Mat.zeros(H, W, cv.CV_8UC1)), mv = keep(new cv.MatVector()); mv.push_back(prod.ct); cv.drawContours(pm, mv, 0, new cv.Scalar(255), -1);
      cv.circle(pm, new cv.Point(Math.round(coin.ell.center.x), Math.round(coin.ell.center.y)), Math.round(coin.ell.size.width * 0.56), new cv.Scalar(0), -1);
      cv.morphologyEx(pm, pm, cv.MORPH_OPEN, k5);
      const c4 = keep(new cv.MatVector()), h4 = keep(new cv.Mat()); cv.findContours(pm, c4, h4, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_NONE);
      let bi = -1, ba = 0; for (let i = 0; i < c4.size(); i++) { const a = cv.contourArea(c4.get(i)); if (a > ba) { ba = a; bi = i; } }
      if (bi >= 0) { const ct = keep(c4.get(bi)); prod = { ...prod, ct, area: ba, rect: cv.boundingRect(ct) }; }
    }
    if (opts.debug) opts.others = others.slice(0, 4).map((b) => [Math.round(b.area), b.rect.x, b.rect.y, b.rect.width, b.rect.height, b.touches]);
    // Printed surface: dots that touch the item join its outline as bumps (virtual studio and scorecard: +1 cm on every
    // item on a polka-dot sheet). An opening one dot wide removes bumps that size and leaves the item's own shape.
    // Same for thin spurs: a tile's grout line or a strip of shadow that joins the outline through a narrow neck. Only
    // pieces bigger than corner rounding are cut away, so a clean outline is left exactly as it was.
    const spur = dotD > 3 ? dotD * 1.6 : 0.04 * Math.min(prod.rect.width, prod.rect.height);
    if (spur >= 5 && !prod.touches) {
      const pm = keep(cv.Mat.zeros(H, W, cv.CV_8UC1)), mv = keep(new cv.MatVector()); mv.push_back(prod.ct);
      cv.drawContours(pm, mv, 0, new cv.Scalar(255), -1);
      const kk = Math.round(spur) | 1;
      // work only on the item's box (a big round kernel over the whole photo cost seconds on a phone)
      const r0 = prod.rect, bx = Math.max(0, r0.x - kk), by = Math.max(0, r0.y - kk), rr = new cv.Rect(bx, by, Math.min(W, r0.x + r0.width + kk) - bx, Math.min(H, r0.y + r0.height + kk) - by);
      const pr = keep(pm.roi(rr)), op = keep(cv.Mat.zeros(H, W, cv.CV_8UC1)), opr = keep(op.roi(rr)), tmp = keep(new cv.Mat());
      // as repeated 3x3 steps (an octagon of the same size): a big round kernel costs about a second on a phone
      const it = Math.max(1, Math.round(kk / 2)), k3 = keep(cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(3, 3))), anc = new cv.Point(-1, -1);
      cv.erode(pr, tmp, k3, anc, it); cv.dilate(tmp, tmp, k3, anc, it); tmp.copyTo(opr);
      if (dotD > 3) op.copyTo(pm);
      else {
        const df = keep(new cv.Mat()); cv.subtract(pm, op, df);
        const lb = keep(new cv.Mat()), stt = keep(new cv.Mat()), cen = keep(new cv.Mat()), nl = cv.connectedComponentsWithStats(df, lb, stt, cen, 8, cv.CV_32S);
        const big = new Uint8Array(nl); let anyBig = false;
        for (let l = 1; l < nl; l++) if (stt.intAt(l, cv.CC_STAT_AREA) > 0.3 * kk * kk) { big[l] = 1; anyBig = true; }
        if (anyBig) { const ld = lb.data32S, pd = pm.data; for (let i = 0; i < N; i++) if (big[ld[i]]) pd[i] = 0; }
      }
      const c2 = keep(new cv.MatVector()), h2 = keep(new cv.Mat()); cv.findContours(pm, c2, h2, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_NONE);
      let bi = -1, ba = 0; for (let i = 0; i < c2.size(); i++) { const a = cv.contourArea(c2.get(i)); if (a > ba) { ba = a; bi = i; } }
      if (bi >= 0 && ba > prod.area * 0.85) prod = { ...prod, ct: c2.get(bi), area: ba };
    }
    if (prod.touches) return fail('product_cut', 'The item runs off the edge of the photo. Step back so the whole item is in frame.', { blur });
    // Virtual-studio finding: a bulb right above the item makes a bright pool on the floor that joins the item's outline.
    // A real edge is sharp; the edge of a pool of light is soft. If much of the outline is soft, refuse.
    {
      const gx = keep(new cv.Mat()), gy = keep(new cv.Mat()), g3 = keep(new cv.Mat()); cv.GaussianBlur(gray, g3, new cv.Size(3, 3), 0);
      cv.Sobel(g3, gx, cv.CV_32F, 1, 0, 3); cv.Sobel(g3, gy, cv.CV_32F, 0, 1, 3);
      const X = gx.data32F, Y = gy.data32F, G = (x, y) => { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= W || y >= H) return 0; const i = y * W + x; return Math.sqrt(X[i] * X[i] + Y[i] * Y[i]); };
      const softOf = (cp) => {
        const n = cp.length / 2, st = Math.max(1, Math.floor(n / 400)), gs = [];
        for (let k = 0; k < n; k += st) { let m = 0; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) m = Math.max(m, G(cp[2 * k] + dx, cp[2 * k + 1] + dy)); gs.push(m); }
        const gmed = quantile(gs, 0.75); return gs.filter((v) => v < 0.2 * gmed).length / Math.max(1, gs.length);
      };
      let soft = softOf(prod.ct.data32S);
      // Real-photo finding (29 Nov, a 3 cm tall Pi case on white paper): its soft cast shadow joined the outline and the
      // photo was refused as "a patch of light". Where the outline is soft, look inward along the normal for the item's own
      // sharp edge and move the outline there. Sharp parts of the outline do not move.
      for (let pass = 0; pass < 3 && soft > (pass ? 0.12 : (opts._snapAt ?? 0.3)) && !opts._mask; pass++) {
        const cp = prod.ct.data32S, n = cp.length / 2, r0 = prod.rect, maxD = 0.35 * Math.min(r0.width, r0.height), out = new Int32Array(cp.length);
        let moved = 0;
        for (let k = 0; k < n; k++) {
          const a = (k - 4 + n) % n, b = (k + 4) % n; let tx = cp[2 * b] - cp[2 * a], ty = cp[2 * b + 1] - cp[2 * a + 1]; const tl = Math.hypot(tx, ty) || 1;
          let nx = -ty / tl, ny = tx / tl; const x0 = cp[2 * k], y0 = cp[2 * k + 1];
          // inward = towards the item's inside: test which side is in the contour
          if (cv.pointPolygonTest(prod.ct, new cv.Point(x0 + nx * 3, y0 + ny * 3), false) < 0) { nx = -nx; ny = -ny; }
          let here = 0; for (let d = -1; d <= 1; d++) here = Math.max(here, G(x0 + nx * d, y0 + ny * d));
          let best = here, bd = 0; for (let d = 2; d <= maxD; d++) { const v = G(x0 + nx * d, y0 + ny * d); if (v > best) { best = v; bd = d; } }
          if (bd && best > 2.5 * here + 8) { out[2 * k] = Math.round(x0 + nx * bd); out[2 * k + 1] = Math.round(y0 + ny * bd); moved++; } else { out[2 * k] = x0; out[2 * k + 1] = y0; }
        }
        if (moved > n * 0.05) {
          // rebuild a clean outline from the moved points (fill + largest contour) so it stays a simple polygon
          const pmk = keep(cv.Mat.zeros(H, W, cv.CV_8UC1)), pm1 = keep(cv.matFromArray(n, 1, cv.CV_32SC2, Array.from(out))), mv = keep(new cv.MatVector()); mv.push_back(pm1);
          cv.drawContours(pmk, mv, 0, new cv.Scalar(255), -1); cv.morphologyEx(pmk, pmk, cv.MORPH_OPEN, k5);
          const c3 = keep(new cv.MatVector()), h3 = keep(new cv.Mat()); cv.findContours(pmk, c3, h3, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_NONE);
          let bi = -1, ba = 0; for (let i = 0; i < c3.size(); i++) { const ar = cv.contourArea(c3.get(i)); if (ar > ba) { ba = ar; bi = i; } }
          if (bi >= 0 && ba > prod.area * 0.5) { const ct2 = keep(c3.get(bi)); const s2 = softOf(ct2.data32S);
            if (opts.debug) (opts.snap = opts.snap || []).push([+soft.toFixed(3), +s2.toFixed(3), moved, n]);
            if (s2 < soft - 0.01) { prod = { ...prod, ct: ct2, area: ba, rect: cv.boundingRect(ct2) }; soft = s2; continue; } }
        }
        break;
      }
      if (opts.debug) opts.soft = +soft.toFixed(3);
      if (soft > (opts.softMax ?? 0.38)) return fail('glare', 'Part of the outline looks like a patch of light or shadow, not the item. Move the lamp or step out of the light and retake.', { blur });
    }

    // ---- Sub-pixel coin rim: 180 rays from the rough centre, strongest outward drop in the
    // background-distance map = true metal edge (ignores the soft cast shadow), ellipse refit ----
    let refined = refineCoin(cv, coinDist, W, H, coin.ell);
    if (refined) coin.ell = refined.ell;
    // Two-metal ₹10/₹20 coins: on a gold-ish surface (wood, warm light) the outer ring can melt into the floor and only the
    // silver core is found, so everything would read ~1.4x too big. Look for a uniform ring just outside the found rim.
    const ring = outerRing(cv, L, A, B, W, H, coin.ell);
    if (ring) { coin.ell = ring.ell; refined = ring; }
    // Phones shoot ~4000 px but we work at 2000: re-find the coin rim on the full-resolution photo, where a 25 px coin is
    // 50 px and one pixel of rim error is half as large a share of the scale.
    if (s < 1) { const fr = coinFullRes(cv, full, s, coin.ell); if (fr) { coin.ell = fr.ell; refined = fr; } }
    const rim = refined ? refined.pts : ellipsePoints(coin.ell, 90);
    const major = Math.max(coin.ell.size.width, coin.ell.size.height);
    const minorPx = Math.min(coin.ell.size.width, coin.ell.size.height);
    const ratioTilt = Math.acos(Math.min(1, minorPx / major)) * 180 / Math.PI; // the coin's squash alone, a solution-free check
    if (ratioTilt > 50) return fail('tilt', `Phone tilted about ${ratioTilt.toFixed(0)}°. Hold the phone flatter above the item and retake.`, { blur, tiltDeg: ratioTilt });
    if (minorPx < 14) return fail('coin_small', 'Coin is too small in the photo. Move the phone closer.', { blur });
    // Blur measured on the coin itself (rim + embossing), not the plain background
    const cr = coin.rect, pad = Math.round(cr.width * 0.1);
    const roiR = new cv.Rect(Math.max(0, cr.x - pad), Math.max(0, cr.y - pad), Math.min(W - Math.max(0, cr.x - pad), cr.width + 2 * pad), Math.min(H - Math.max(0, cr.y - pad), cr.height + 2 * pad));
    const roi = keep(gray.roi(roiR)); const lap2 = keep(new cv.Mat()); cv.Laplacian(roi, lap2, cv.CV_64F);
    const mu2 = keep(new cv.Mat()), sd2 = keep(new cv.Mat()); cv.meanStdDev(lap2, mu2, sd2);
    blur = sd2.doubleAt(0, 0) ** 2;
    if (blur < (opts.blurMin ?? 8)) return fail('blur', 'Photo is blurry. Hold still, tap to focus and retake.', { blur });

    // ---- Perspective correction (full 3D, not a one-direction stretch) ----
    // A flat coin is a circle on the surface. Its image (an ellipse) fixes the surface's orientation relative to the
    // camera up to a two-way ambiguity. We undo the camera rotation with a homography, so the surface looks as if
    // photographed from straight above: then one scale (from the coin) holds everywhere on the surface.
    const f0 = (opts.focalPx ? opts.focalPx * s : 0.75 * Math.max(W, H)); // typical phone main camera (~26 mm equiv.)
    const g = opts.gravity && opts.gravity.length === 3 ? unit3(opts.gravity) : null;
    const prodPts = prod.ct.data32S;
    const solve = (f) => {
      const cands = coinNormals(coin.ell, f, W / 2, H / 2);
      return cands.map((n) => rectify(n, f, W / 2, H / 2, rim, prodPts, coinMm, cv, mats));
    };
    let sols = solve(f0).filter(Boolean);
    if (!sols.length) return fail('tilt', 'Could not read the coin\'s angle. Lay the coin flat and retake from above.', { blur });
    // choose: phone sensor (gravity) if we have it, else the gentler tilt (right in most real shots)
    let pick = 0, how = 'coin';
    if (g && sols.length > 1) { pick = Math.abs(dot3(sols[0].n, g)) >= Math.abs(dot3(sols[1].n, g)) ? 0 : 1; how = 'coin, sign from phone sensor'; }
    else if (sols.length > 1) pick = sols[0].tilt <= sols[1].tilt ? 0 : 1;
    let S0 = sols[pick]; const S1 = sols[1 - pick] || S0;
    const gN = g ? (g[2] < 0 ? g.map((x) => -x) : g) : null;
    const levelGap = gN ? Math.acos(Math.min(1, Math.abs(dot3(S0.n, gN)))) * 180 / Math.PI : null;
    // Fusion: a small coin reads the angle to ~1-3°, the phone's level sensor to ~1°. When the two agree within the
    // coin's own noise, the surface is level and the sensor's angle is used. When they disagree, the surface is
    // sloped (or the coin is not flat): trust the coin, which sits on the surface, and say so.
    const coinNoiseDeg = 120 / Math.max(10, S0.coinPx); // measured on the tilt bench: ~2-4° for a 30-60 px coin
    let useSensor = false;
    if (gN && levelGap <= Math.max(3, 2.5 * coinNoiseDeg)) { const Sg = rectify(gN, f0, W / 2, H / 2, rim, prodPts, coinMm, cv); if (Sg) { S0 = Sg; useSensor = true; how = 'phone level sensor (coin agrees)'; } }
    // Scorecard finding: a coin under ~30 px across (a photo forwarded through a chat app, or shot from too far) can read
    // 10-17% off with a clean-looking fit. Refuse it instead of returning a confident wrong number.
    if (S0.coinPx < 30 && Math.max(W, H) < 1600) return fail('coin_small', 'The coin is too small in this photo. Move closer, or use the original camera photo (not one forwarded through a chat app).', { blur });
    const tiltDeg = S0.tilt;
    if (tiltDeg > 50) return fail('tilt', `Phone tilted about ${tiltDeg.toFixed(0)}°. Hold the phone flatter above the item and retake.`, { blur, tiltDeg });
    const P = S0.P, pxPerMm = S0.pxPerMm, stretch = major / Math.max(1, minorPx);
    // Minimum-area rectangle on corrected points (rotating calipers via OpenCV)
    const pm = cv.matFromArray(P.length, 1, cv.CV_32FC2, P.flat()); mats.push(pm);
    const rr = cv.minAreaRect(pm);
    const lenMm = Math.max(rr.size.width, rr.size.height), widMm = Math.min(rr.size.width, rr.size.height);

    // Width profile (for garments: body width away from the sleeves). Try both rectangle axes and
    // keep the one where the middle is clearly narrower than the widest band (sleeves/shoulders).
    const bins = 40;
    const profileAlong = (ang) => {
      const ux = Math.cos(ang), uy = Math.sin(ang), vx = -uy, vy = ux;
      const proj = P.map(([x, y]) => [x * ux + y * uy, x * vx + y * vy]);
      let u0 = Infinity, u1 = -Infinity; for (const p of proj) { if (p[0] < u0) u0 = p[0]; if (p[0] > u1) u1 = p[0]; }
      const prof = Array.from({ length: bins }, () => [Infinity, -Infinity]);
      for (const [u, w] of proj) { const k = Math.min(bins - 1, Math.floor((u - u0) / (u1 - u0 + 1e-9) * bins)); if (w < prof[k][0]) prof[k][0] = w; if (w > prof[k][1]) prof[k][1] = w; }
      let pr = prof.map(([a, b]) => (isFinite(a) ? (b - a) / 10 : 0));
      // Put the shoulders/sleeves (the widest band) at the start. Real-photo finding: comparing the two ends' sums flipped a
      // polo, because its narrow collar end summed less than the flared hem, and "chest" was read across the sleeves.
      const sm3 = pr.map((v, i) => (pr[Math.max(0, i - 1)] + v + pr[Math.min(bins - 1, i + 1)]) / 3);
      const amax = sm3.indexOf(Math.max(...sm3));
      if (amax > bins / 2) pr = pr.reverse();
      const band = pr.slice(Math.floor(bins * 0.45), Math.floor(bins * 0.7)).filter((x) => x > 0);
      const body = band.length ? median(band) : 0;
      return { pr, body, ratio: body / Math.max(...pr), len: (u1 - u0) / 10 };
    };
    const a0 = rr.angle * Math.PI / 180;
    const pa = profileAlong(a0), pb = profileAlong(a0 + Math.PI / 2);
    const pbest = pa.ratio <= pb.ratio ? pa : pb;
    const profile = pbest.pr, bodyWidthCm = pbest.body, garmentLenCm = pbest.len, garmentLike = pbest.ratio < 0.85;

    // ---- What a seller and a size chart actually use: garment measurements from the outline's landmarks ----
    // Real-photo finding (29 Nov): a boxy Pi case was read as shorts. An outline that fills its rectangle almost fully is a
    // box, a book or a folded cloth, never a laid-out garment (t-shirts fill ~0.55-0.65 of it; a pair of shorts laid flat up to ~0.97).
    const fillRect = Math.abs(polyArea(P)) / Math.max(1, lenMm * widMm);
    const autoKind = !opts.kind && fillRect > 0.975 ? 'flat' : opts.kind;
    if (opts.debug) opts.fillRect = +fillRect.toFixed(3);
    let gm = null; try { gm = garmentMeasure(cv, P, autoKind); } catch (e) { gm = null; }
    const toImg = ([x, y]) => applyH(S0.Hinv, x * pxPerMm, y * pxPerMm);

    // ---- Colour from pixels: Lab median over the product mask (eroded to skip edges/shadows) ----
    const pmask = keep(cv.Mat.zeros(H, W, cv.CV_8UC1));
    const one = new cv.MatVector(); one.push_back(prod.ct); cv.drawContours(pmask, one, 0, new cv.Scalar(255), -1); one.delete();
    cv.erode(pmask, pmask, k9);
    const cl = [], ca = [], cb = [], rs = [], gs = [], bs = [];
    const pd = pmask.data, px2 = rgb.data;   // fresh views (see NOTE at the mask)
    for (let i = 0; i < N; i += 3) if (pd[i]) { cl.push(L[i]); ca.push(A[i]); cb.push(B[i]); rs.push(px2[i * 3]); gs.push(px2[i * 3 + 1]); bs.push(px2[i * 3 + 2]); }
    const colourLab = [median(cl), median(ca), median(cb)];
    const colourRgb = [median(rs), median(gs), median(bs)].map(Math.round);
    // Sheen proxy: share of specular-bright pixels inside the item (synthetic satin vs matte cotton)
    const lMed = colourLab[0]; let spec = 0; for (const l of cl) if (l > lMed + 22) spec++;
    const sheen = cl.length ? spec / cl.length : 0;

    // ---- Error budget, computed, not guessed: rim noise + unknown lens focal length + (without the sensor) the
    // coin's two-way ambiguity. Each is measured by re-running the correction with the alternative. ----
    const dims = (sol) => { if (!sol) return null; const m2 = cv.matFromArray(sol.P.length, 1, cv.CV_32FC2, sol.P.flat()); const r2 = cv.minAreaRect(m2); m2.delete(); return [Math.max(r2.size.width, r2.size.height), Math.min(r2.size.width, r2.size.height)]; };
    const d0 = [lenMm, widMm];
    const rel = (d) => (d ? Math.max(Math.abs(d[0] / d0[0] - 1), Math.abs(d[1] / d0[1] - 1)) * 100 : 0);
    const alt = (f) => { if (useSensor) return dims(rectify(gN, f, W / 2, H / 2, rim, prodPts, coinMm, cv)); const ss = solve(f).filter(Boolean); if (!ss.length) return null; const k = ss.length > 1 && Math.abs(dot3(ss[1].n, S0.n)) > Math.abs(dot3(ss[0].n, S0.n)) ? 1 : 0; return dims(ss[k]); };
    const focalErr = tiltDeg < 2 ? 0 : Math.max(rel(alt(f0 * 0.9)), rel(alt(f0 * 1.1))) // phone main cameras: ~24-28 mm equivalent;
    // without the sensor, the coin's second reading is a real possibility only if it is a photo someone could take (≤50°)
    // Below ~12° the gentler reading is right in ~98% of simulated shots (tools/bench_tilt.mjs), so only count it above.
    const ambErr = !g && sols.length > 1 && S0.tilt > 12 && S1.tilt <= 50 && Math.abs(S1.tilt - S0.tilt) > 1 ? rel(dims(S1)) : 0;
    // Coin-only angle is noisy for a small coin: re-run with the angle nudged by its noise and keep the worst change.
    let dirErr = 0;
    if (!useSensor) {
      const n = S0.n, a = unit3(cross3(n, Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0])), b = cross3(n, a), e = coinNoiseDeg * Math.PI / 180;
      for (const v of [a, b]) for (const sg of [1, -1]) { const n2 = unit3(n.map((x, i) => x + sg * Math.tan(e) * v[i])); dirErr = Math.max(dirErr, rel(dims(rectify(n2, f0, W / 2, H / 2, rim, prodPts, coinMm, cv)))); }
    }
    const rimErr = 100 * 0.5 / (S0.coinPx || major); // coin diameter from ~180 sub-pixel rim points
    const shapeErr = garmentLike ? 1.0 : 0; // body width is read off the outline between sleeves and hem
    // After the correction the coin must be a circle. If it isn't (blocky chat-app JPEG, a coin of a few px), the rim fit
    // is off by about that much: count it instead of trusting a clean-looking number. Small fits wobble ~1/coinPx anyway.
    const roundErr = Math.max(0, 100 * (1 - (S0.round ?? 1)) - 100 * 1.5 / Math.max(10, S0.coinPx));
    const errPct = Math.max(1.2, rimErr + focalErr + ambErr + dirErr + shapeErr + roundErr);
    // ---- Same-plane check (anti-cheat): a straight-edged item must come out square after the correction.
    // A coin propped up, or not on the item's surface, bends the correction and the corners stop being 90°. ----
    const plane = planeCheck(cv, P, garmentLike);
    const flags = [];
    if (plane.status === 'fail') flags.push({ id: 'plane_mismatch', sev: 2, why: `Corners come out ${plane.maxDev.toFixed(0)}° off square after correction: the coin may not be lying flat on the same surface as the item.` });
    if (levelGap != null && levelGap > 10) flags.push({ id: 'not_level', sev: 2, why: `The coin says the surface is tilted ${levelGap.toFixed(0)}° but the phone's level sensor disagrees: the coin may not be lying flat, or the surface slopes. Lay the coin flat on the same surface as the item and retake.` });
    if (!g && tiltDeg > 12 && plane.status !== 'pass') flags.push({ id: 'tilt_unverified', sev: 1, why: `Photo taken about ${tiltDeg.toFixed(0)}° off straight-down, from the gallery: we can't confirm the coin lies flat. Use the camera button for a checked measurement.` });
    if (ambErr > 4) flags.push({ id: 'tilt_ambiguous', sev: 1, why: `Tilted photo without the phone's level sensor: size is ±${errPct.toFixed(0)}%. Retake with the camera button, held flatter.` });
    // ---- Scale cross-check from other coins in the photo (₹1, ₹2, ₹5, ₹10, ₹20) ----
    // Each other round, solid blob of coin size is read with the reference coin's scale. If it comes out at a real Indian
    // coin size, it confirms the scale. If it only fits when the reference is a different coin, the seller probably
    // picked the wrong coin in the list: say which one fits.
    const xcheck = coinCrossCheck(cands.filter((b) => b !== coin && !(coin.parts || []).includes(b) && b !== prod), coin, coinMm);
    if (xcheck?.status === 'mismatch') flags.push({ id: 'coin_mismatch', sev: 2, why: `Another coin in the photo reads ${xcheck.other_mm} mm with this scale, which is no Indian coin. It fits if your reference coin is ${xcheck.fits_mm.map(coinName).join(' or ')}: check the coin chosen in the list.` });
    const ms = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
    return {
      ok: true,
      length_cm: +(lenMm / 10).toFixed(1), width_cm: +(widMm / 10).toFixed(1),
      body_width_cm: +bodyWidthCm.toFixed(1), garment_length_cm: +garmentLenCm.toFixed(1), garment_like: garmentLike, area_cm2: +(Math.abs(polyArea(P)) / 100).toFixed(0),
      tilt_deg: +tiltDeg.toFixed(1), stretch: +stretch.toFixed(3), px_per_mm: +pxPerMm.toFixed(3), correction: how, coin_found: how0,
      level_gap_deg: levelGap == null ? null : +levelGap.toFixed(1), same_plane: plane.status, flags,
      ...(xcheck ? { coin_check: xcheck } : {}), surface_lab: surf,
      err_parts: { round: +roundErr.toFixed(1), rim: +rimErr.toFixed(2), focal: +focalErr.toFixed(2), angle: +dirErr.toFixed(2), ambiguity: +ambErr.toFixed(2) },
      outline_mm: P.filter((_, i) => i % Math.max(1, Math.floor(P.length / 48)) === 0).map(([x, y]) => [+x.toFixed(1), +y.toFixed(1)]),
      err_pct: +errPct.toFixed(1), blur: +blur.toFixed(0), colour_lab: colourLab.map((x) => +x.toFixed(1)), colour_rgb: colourRgb,
      sheen: +sheen.toFixed(3), profile_cm: profile.map((x) => +x.toFixed(1)), ms: Math.round(ms),
      overlay: { scale: s, W, H, coin: { cx: coin.ell.center.x, cy: coin.ell.center.y, w: coin.ell.size.width, h: coin.ell.size.height, angle: coin.ell.angle },
        product: Array.from(prod.ct.data32S), rect: rectPoints(rr, pxPerMm, S0.Hinv), ...(S0.Hm ? { Hm: S0.Hm.flat().map((v) => +v.toPrecision(9)), px_per_mm: pxPerMm } : {}),
        ...(gm ? { box: gm.box.map(toImg), lines: gm.lines.map((l) => ({ name: l.name, cm: l.cm, a: toImg(l.a), b: toImg(l.b), ...(l.path ? { path: l.path.map(toImg) } : {}) })) } : {}) },
      ...(gm ? { kind: gm.kind, measures: gm.measures, box_cm: gm.boxCm } : {}),
      // one chest number on every screen: for a top, the listing, size check, receipt and doorstep use the chest line
      ...(gm?.kind === 'top' ? { body_width_cm: gm.measures.chest_cm, garment_length_cm: gm.measures.length_cm } : {}),
    };
  } finally {
    for (const m of mats) { try { m.delete(); } catch (_) { /* already freed */ } }
  }

  function fail(gate, msg, extra = {}) { return { ok: false, gate, reason: msg, surface_lab: surf, ...extra }; }
}

function refineCoin(cv, dist, W, H, ell) {
  const cx = ell.center.x, cy = ell.center.y, R = (ell.size.width + ell.size.height) / 4;
  const at = (x, y) => { const x0 = Math.floor(x), y0 = Math.floor(y); if (x0 < 0 || y0 < 0 || x0 >= W - 1 || y0 >= H - 1) return 0;
    const fx = x - x0, fy = y - y0, i = y0 * W + x0; return dist[i] * (1 - fx) * (1 - fy) + dist[i + 1] * fx * (1 - fy) + dist[i + W] * (1 - fx) * fy + dist[i + W + 1] * fx * fy; };
  const pts = [];
  for (let k = 0; k < 180; k++) {
    const a = (k / 180) * 2 * Math.PI, dx = Math.cos(a), dy = Math.sin(a);
    let best = 0, br = -1; const step = 0.25, r0 = R * 0.75, r1 = R * 1.25;
    for (let r = r0; r <= r1; r += step) { const g = at(cx + dx * (r - 1), cy + dy * (r - 1)) - at(cx + dx * (r + 1), cy + dy * (r + 1)); if (g > best) { best = g; br = r; } }
    if (br > 0) pts.push(cx + dx * br, cy + dy * br);
  }
  if (pts.length < 60) return null;
  const fit = (arr) => { const m = cv.matFromArray(arr.length / 2, 1, cv.CV_32FC2, arr); const e = cv.fitEllipse(m); m.delete(); return e; };
  let e = fit(pts);
  // one robust pass: drop rays whose radius disagrees with the fit by >2.5 MAD
  const res = []; for (let i = 0; i < pts.length; i += 2) { const r = Math.hypot(pts[i] - e.center.x, pts[i + 1] - e.center.y); res.push(r); }
  const med = [...res].sort((a, b) => a - b)[res.length >> 1]; const mad = [...res.map((r) => Math.abs(r - med))].sort((a, b) => a - b)[res.length >> 1] + 0.3;
  const kept = []; res.forEach((r, j) => { if (Math.abs(r - med) < 2.5 * mad + 0.02 * med) kept.push(pts[2 * j], pts[2 * j + 1]); });
  if (kept.length >= 60) e = fit(kept);
  return { ell: e, pts: kept.length >= 60 ? kept : pts };
}

function outerRing(cv, L, A, B, W, H, ell) {
  const cx = ell.center.x, cy = ell.center.y, a = ell.size.width / 2, b = ell.size.height / 2, t = ell.angle * Math.PI / 180;
  const lab = (x, y) => { const xi = Math.round(x), yi = Math.round(y); if (xi < 0 || yi < 0 || xi >= W || yi >= H) return null; const i = yi * W + xi; return [L[i], A[i], B[i]]; };
  const pt = (u, s) => [cx + s * (a * Math.cos(u) * Math.cos(t) - b * Math.sin(u) * Math.sin(t)), cy + s * (a * Math.cos(u) * Math.sin(t) + b * Math.sin(u) * Math.cos(t))];
  const de = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  const mean = (arr) => [0, 1, 2].map((k) => arr.reduce((s, v) => s + v[k], 0) / arr.length);
  const RAYS = 120, ringS = [], bgS = [];
  for (let k = 0; k < RAYS; k++) { const u = 2 * Math.PI * k / RAYS; const r = lab(...pt(u, 1.22)), g = lab(...pt(u, 1.95)); if (r && g) { ringS.push(r); bgS.push(g); } }
  if (ringS.length < RAYS * 0.9) return null;
  const ringC = mean(ringS), bgC = mean(bgS);
  if (de(ringC, bgC) < 6) return null;                                       // nothing different around the coin: plain coin
  if (ringS.filter((v) => de(v, ringC) < 9).length < RAYS * 0.8) return null; // not a uniform ring (product or clutter nearby)
  const pts = [], radii = [];
  for (let k = 0; k < RAYS; k++) {
    const u = 2 * Math.PI * k / RAYS; let edge = -1; const g = lab(...pt(u, 1.95)); if (!g) continue;  // this ray's own floor colour
    for (let s = 1.15; s <= 1.8; s += 0.01) { const v = lab(...pt(u, s)); if (!v) break; if (de(v, g) < de(v, ringC)) { edge = s - 0.005; break; } }
    if (edge > 0) { pts.push(...pt(u, edge)); radii.push(edge); }
  }
  if (radii.length < RAYS * 0.85) return null;
  const sr = [...radii].sort((x, y) => x - y), med = sr[sr.length >> 1];
  if (med < 1.25 || med > 1.7) return null;                                   // ₹10 core:ring diameters sit around 1:1.4
  // must be a clean concentric ring on most rays (the coin's own cast shadow can spoil one side: drop those rays)
  const tol = 0.04 + 1.5 / Math.min(a, b), good = [];
  radii.forEach((r, j) => { if (Math.abs(r - med) < tol) good.push(pts[2 * j], pts[2 * j + 1]); });
  if (good.length / 2 < RAYS * 0.65) return null;
  const m = cv.matFromArray(good.length / 2, 1, cv.CV_32FC2, good); const e = cv.fitEllipse(m); m.delete();
  return { ell: e, pts: good };
}

// Map the corrected (mm) rectangle corners back to image pixels for drawing
// least-squares quadratic surface v = c0 + c1 x + c2 y + c3 x² + c4 xy + c5 y² over sample pixels (x, y in 0..1)
// Coin search against each pixel's own neighbourhood (normalised box filter that ignores the item), for coins that
// the whole-photo surface model misses. Returns a coin-like blob only if it is round, solid, clearly contrasted and unique.
function coinLocal(cv, L, A, B, W, H, blobs, minA, hint = null) {
  const N = W * H, prod = blobs.reduce((a, b) => (b.area > a.area ? b : a));
  const ex = cv.Mat.zeros(H, W, cv.CV_8UC1); const cs = new cv.MatVector(); cs.push_back(prod.ct);
  cv.drawContours(ex, cs, 0, new cv.Scalar(255), -1); cs.delete();
  const kd = cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(31, 31)); cv.dilate(ex, ex, kd); kd.delete();
  const K = (Math.round(0.03 * Math.max(W, H)) | 1), ks = new cv.Size(K, K), ed = ex.data;
  const w = new cv.Mat(H, W, cv.CV_32FC1), wd = w.data32F, ed1 = ex.data; for (let i = 0; i < N; i++) wd[i] = ed1[i] ? 0 : 1;
  const den = new cv.Mat(); cv.boxFilter(w, den, -1, ks); const dd = den.data32F;
  const ch = [L, A, B].map((V) => { const m = new cv.Mat(H, W, cv.CV_32FC1), md = m.data32F, wd1 = w.data32F; for (let i = 0; i < N; i++) md[i] = V[i] * wd1[i];
    const o = new cv.Mat(); cv.boxFilter(m, o, -1, ks); m.delete(); const r = Float32Array.from(o.data32F); o.delete(); return r; });
  const dist = new Float32Array(N);
  const ed2 = ex.data, dd2 = den.data32F;
  for (let i = 0; i < N; i++) { if (ed2[i] || dd2[i] < 0.2) continue; const q = 1 / dd2[i];
    const dl = (L[i] - ch[0][i] * q) * 0.6, da = A[i] - ch[1][i] * q, db = B[i] - ch[2][i] * q; dist[i] = Math.sqrt(dl * dl + da * da + db * db); }
  w.delete(); den.delete();
  const smp = []; for (let i = 0; i < N; i += 97) if (!ed2[i]) smp.push(dist[i]);
  const q50 = quantile(smp, 0.5), q90 = quantile(smp, 0.9), q99 = quantile(smp, 0.99);
  const maxA = prod.area / 4, found = [];
  const bin = new cv.Mat(H, W, cv.CV_8UC1), k3 = cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(3, 3));
  for (const t of [Math.max(8, q99), Math.max(8, q90 * 2 + 4), Math.max(8, (q99 + q90) / 2)]) {
    let bd = bin.data; for (let i = 0; i < N; i++) bd[i] = dist[i] > t ? 255 : 0;
    cv.morphologyEx(bin, bin, cv.MORPH_OPEN, k3);
    const ct = new cv.MatVector(), hh = new cv.Mat(); cv.findContours(bin, ct, hh, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_NONE);
    for (let j = 0; j < ct.size(); j++) {
      const c = ct.get(j), area = cv.contourArea(c);
      if (area < minA || area > maxA || c.rows < 20) { c.delete(); continue; }
      const r = cv.boundingRect(c); if (r.x <= 1 || r.y <= 1 || r.x + r.width >= W - 1 || r.y + r.height >= H - 1) { c.delete(); continue; }
      const hull = new cv.Mat(); cv.convexHull(c, hull); const solidity = area / Math.max(1, cv.contourArea(hull)); hull.delete();
      const ell = cv.fitEllipse(c), fill = area / Math.max(1, Math.PI * ell.size.width * ell.size.height / 4);
      const ratio = Math.min(ell.size.width, ell.size.height) / Math.max(ell.size.width, ell.size.height);
      if (ratio < 0.35 || Math.abs(1 - fill) > 0.06 + 1.5 / Math.sqrt(area) || solidity < 0.93) { c.delete(); continue; }
      bd = bin.data; let sIn = 0, nIn = 0; for (let y = r.y; y < r.y + r.height; y++) for (let x = r.x; x < r.x + r.width; x++) { const i = y * W + x; if (bd[i]) { sIn += dist[i]; nIn++; } }
      const contrast = sIn / Math.max(1, nIn);
      if (found.some((f) => Math.hypot(f.ell.center.x - ell.center.x, f.ell.center.y - ell.center.y) < Math.max(f.ell.size.width, 4) / 2)) { c.delete(); continue; }
      found.push({ ct: c, area, solidity, ell, fill, touches: false, rect: r, contrast, score: (1 - Math.abs(1 - fill)) * solidity * ratio * Math.min(1, contrast / (3 * q90 + 6)) });
    }
    ct.delete(); hh.delete();
  }
  bin.delete(); k3.delete(); ex.delete();
  const keepCt = (b) => { found.forEach((f) => { if (f !== b) f.ct.delete(); }); return b; };
  if (hint) {                                                   // the seller pointed at it: nearest round thing to the tap
    const reach = 0.05 * Math.max(W, H), d = (f) => Math.hypot(f.ell.center.x - hint.x, f.ell.center.y - hint.y);
    const nearF = found.filter((f) => d(f) < reach + Math.max(f.ell.size.width, f.ell.size.height) / 2 && f.contrast > Math.max(8, 1.5 * q90)).sort((a, b) => d(a) - d(b));
    return nearF.length ? { blob: keepCt(nearF[0]), dist } : (keepCt(null), null);
  }
  if (!found.length) return null;
  // must be one of a kind: marble flecks and print dots repeat
  const alike = (a, b) => b.area > a.area / 3 && b.area < a.area * 3;
  const top = found.sort((a, b) => b.score - a.score)[0];
  if (top.contrast < Math.max(12, 2.5 * q90) || top.score < 0.5 || found.filter((f) => f !== top && alike(top, f) && f.score > 0.6 * top.score).length >= 2) { keepCt(null); return null; }
  return { blob: keepCt(top), dist };
}
function coinFullRes(cv, full, s, ell) {
  const k = 1 / s, cx = ell.center.x * k, cy = ell.center.y * k, R = Math.max(ell.size.width, ell.size.height) / 2 * k;
  const x0 = Math.max(0, Math.floor(cx - 2.2 * R)), y0 = Math.max(0, Math.floor(cy - 2.2 * R));
  const x1 = Math.min(full.cols, Math.ceil(cx + 2.2 * R)), y1 = Math.min(full.rows, Math.ceil(cy + 2.2 * R)), w = x1 - x0, h = y1 - y0;
  if (w < 2 * R || h < 2 * R) return null;
  const sub = full.roi(new cv.Rect(x0, y0, w, h)), roi = sub.clone(); sub.delete(); const d = roi.data, step = w * 4, n = w * h;
  const L = new Float32Array(n), A = new Float32Array(n), B = new Float32Array(n);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const p = y * step + x * 4, l = labOf(d[p], d[p + 1], d[p + 2]), i = y * w + x; L[i] = l[0]; A[i] = l[1]; B[i] = l[2]; }
  roi.delete();
  const bl = [], ba = [], bb = [];                              // the floor right around the coin (median: ignores the item's edge)
  for (let q = 0; q < 240; q++) { const a = q / 240 * 2 * Math.PI, r = R * (1.6 + 0.4 * (q % 3) / 2), x = Math.round(cx - x0 + r * Math.cos(a)), y = Math.round(cy - y0 + r * Math.sin(a));
    if (x >= 0 && y >= 0 && x < w && y < h) { const i = y * w + x; bl.push(L[i]); ba.push(A[i]); bb.push(B[i]); } }
  if (bl.length < 120) return null;
  const mL = median(bl), mA = median(ba), mB = median(bb), dist = new Float32Array(n);
  for (let i = 0; i < n; i++) { const dl = (L[i] - mL) * 0.6, da = A[i] - mA, db = B[i] - mB; dist[i] = Math.sqrt(dl * dl + da * da + db * db); }
  const e0 = { center: { x: cx - x0, y: cy - y0 }, size: { width: ell.size.width * k, height: ell.size.height * k }, angle: ell.angle };
  const r = refineCoin(cv, dist, w, h, e0); if (!r) return null;
  const e = r.ell, maj0 = Math.max(ell.size.width, ell.size.height), maj1 = Math.max(e.size.width, e.size.height) * s;
  if (Math.abs(maj1 / maj0 - 1) > 0.08) return null;           // disagrees with the 2000 px fit: keep that one
  const pts = r.pts.map((v, i) => (v + (i % 2 ? y0 : x0)) * s);
  return { ell: { center: { x: (e.center.x + x0) * s, y: (e.center.y + y0) * s }, size: { width: e.size.width * s, height: e.size.height * s }, angle: e.angle }, pts, fullRes: true };
}
// Garment measurements from the corrected outline P (mm). The item is drawn into a small grid aligned with its own axis
// (principal axis, snapped to the photo's axes when within 12°, since people lay clothes square to the camera), then:
//  top (t-shirt/kurta/shirt): length (collar to hem), chest (pit to pit, 2.5 cm below the armpit), sleeve span as laid
//  bottom (shorts/trousers): length, waist (flat), leg opening
//  bent (socks): length along the item (centre line), width; flat (book/box/scarf): the aligned box.
function garmentMeasure(cv, P, kindHint) {
  // Axis: the tightest box around the item (its straight hem / waist edges). PCA was unstable on near-square shorts and
  // drew diagonal lines on real ones.
  const pts = cv.matFromArray(P.length, 1, cv.CV_32FC2, P.flat()); const rr0 = cv.minAreaRect(pts); pts.delete();
  let ang = rr0.angle * Math.PI / 180;
  // ...but keep the photo's own axes when they fit nearly as tightly: an L-shaped sock's tightest box is diagonal.
  const boxArea = (a) => { const c = Math.cos(a), s2 = Math.sin(a); let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const [x, y] of P) { const u = x * c + y * s2, v = -x * s2 + y * c; x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v); } return (x1 - x0) * (y1 - y0); };
  if (boxArea(0) <= 1.08 * boxArea(ang)) ang = 0;
  const q = ((ang % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2), snap = (6) * Math.PI / 180;   // a phone photo is usually square to the item
  if (q < snap) ang -= q; else if (Math.PI / 2 - q < snap) ang += Math.PI / 2 - q;
  const best = (a) => {
    const c = Math.cos(a), s = Math.sin(a), R = P.map(([x, y]) => [x * c + y * s, -x * s + y * c]);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (const [x, y] of R) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    return { a, c, s, R, x0, x1, y0, y1 };
  };
  // Try both axes: a t-shirt laid flat can be wider (sleeve span) than long. Keep the reading whose shape signature
  // (two legs at one end, or a sleeve band at one end) is clearest; with neither, rows run along the long direction.
  const A1 = analyze(best(ang), kindHint), A2 = analyze(best(ang + Math.PI / 2), kindHint);
  const sig = (a) => (a.kind === 'bottom' ? 2 + a.strength : a.kind === 'top' ? 1 + a.strength : 0) + (kindHint ? a.strength : 0);
  let pick = sig(A1) === sig(A2) ? (A1.boxCm[0] >= A2.boxCm[0] ? A1 : A2) : (sig(A1) > sig(A2) ? A1 : A2);
  if (!kindHint && sig(pick) === 0) pick = A1.boxCm[0] >= A2.boxCm[0] ? A1 : A2;
  return pick;
  function analyze(F, kindHint) {
  const ext = Math.max(F.x1 - F.x0, F.y1 - F.y0), res = Math.max(1, ext / 500);  // mm per cell
  const gw = Math.ceil((F.x1 - F.x0) / res) + 3, gh = Math.ceil((F.y1 - F.y0) / res) + 3;
  const grid = cv.Mat.zeros(gh, gw, cv.CV_8UC1), poly = cv.matFromArray(F.R.length, 1, cv.CV_32SC2, F.R.flatMap(([x, y]) => [Math.round((x - F.x0) / res) + 1, Math.round((y - F.y0) / res) + 1]));
  const mv = new cv.MatVector(); mv.push_back(poly); cv.fillPoly(grid, mv, new cv.Scalar(255)); mv.delete(); poly.delete();
  const gd = grid.data, rowsOf = (gdat, w, h) => { const rows = []; for (let y = 0; y < h; y++) { const runs = []; let st = -1; for (let x = 0; x <= w; x++) { const on = x < w && gdat[y * w + x]; if (on && st < 0) st = x; if (!on && st >= 0) { if (x - st > 1) runs.push([st, x]); st = -1; } } rows.push(runs); } return rows; };
  const rows = rowsOf(gd, gw, gh); grid.delete();
  const span = (r) => (r.length ? (r[r.length - 1][1] - r[0][0]) * res : 0), filled = (r) => r.reduce((t, [a, b]) => t + (b - a), 0) * res;
  const used = rows.map((r, i) => [r, i]).filter(([r]) => r.length); const top0 = used[0][1], bot0 = used[used.length - 1][1], H = bot0 - top0 + 1;
  const sp = rows.map(span), sm = sp.map((v, i) => (sp[Math.max(0, i - 2)] + sp[Math.max(0, i - 1)] + v + sp[Math.min(gh - 1, i + 1)] + sp[Math.min(gh - 1, i + 2)]) / 5);
  const toMm = (gx, gy) => { const x = (gx - 1) * res + F.x0, y = (gy - 1) * res + F.y0; return [x * F.c - y * F.s, x * F.s + y * F.c]; };
  const line = (name, gy, xa, xb) => ({ name, cm: +((xb - xa) * res / 10).toFixed(1), a: toMm(xa, gy + 0.5), b: toMm(xb, gy + 0.5) });
  const vline = (name, gx, ya, yb) => ({ name, cm: +((yb - ya) * res / 10).toFixed(1), a: toMm(gx, ya), b: toMm(gx, yb) });
  const frac = (f) => Math.round(top0 + f * (H - 1));
  const box = [toMm(1, top0), toMm(gw - 2, top0), toMm(gw - 2, bot0 + 1), toMm(1, bot0 + 1)];
  const boxCm = [+((bot0 - top0 + 1) * res / 10).toFixed(1), +((gw - 3) * res / 10).toFixed(1)];
  const twoRuns = (y) => rows[y].filter(([a, b]) => (b - a) * res > 15).length >= 2;
  // --- shape signatures
  const endTwo = (from, to) => { let n = 0, t = 0; for (let y = from; y <= to; y++) { t++; if (twoRuns(y)) n++; } return n / Math.max(1, t); };
  // Shorts and trousers: the gap between the legs. Real shorts laid flat often have the legs touching, so two separate
  // runs are rare; the notch (bare floor reaching up into the middle from the hem end) is what stays.
  const notchFrom = (fromTop) => { let best = 0, bx = -1; const xs0 = Math.round(gw * 0.3), xs1 = Math.round(gw * 0.7);
    for (let x = xs0; x <= xs1; x++) { let d = 0; if (fromTop) { for (let y = top0; y <= bot0 && !gd_at(rows[y], x); y++) d++; } else { for (let y = bot0; y >= top0 && !gd_at(rows[y], x); y--) d++; }
      if (d > best) { best = d; bx = x; } }
    // a gap between two legs has fabric on both sides (the open corner of an L-shaped sock does not)
    if (bx >= 0) { const yh = fromTop ? top0 + (best >> 1) : bot0 - (best >> 1), r = rows[yh] || [];
      if (!(r.some(([, b]) => b <= bx) && r.some(([a]) => a > bx))) best = 0; }
    return { mm: best * res, x: bx }; };
  const nB = notchFrom(false), nT = notchFrom(true), Hmm = H * res;
  // How full the outer 3 cm strip at each end is: a waistband is a straight, full edge; a hem end has two legs splaying.
  const endFill = (fromTop) => { let f = 0, n = 0; for (let d = 0; d <= Math.round(30 / res); d++) { const r = rows[fromTop ? top0 + d : bot0 - d]; if (!r) continue; f += r.reduce((t, [a, b]) => t + b - a, 0); n += gw - 3; } return f / Math.max(1, n); };
  const efT = endFill(true), efB = endFill(false);
  const legsBottom = Math.max(endTwo(frac(0.75), frac(0.97)), nB.mm > Math.max(25, 0.1 * Hmm) ? 1 : 0), legsTop = Math.max(endTwo(frac(0.03), frac(0.25)), nT.mm > Math.max(25, 0.1 * Hmm) ? 1 : 0);
  const band = (f0, f1) => { const v = sm.slice(frac(f0), frac(f1) + 1).filter((x) => x > 0); return v.length ? median(v) : 0; };
  const maxTop = Math.max(...sm.slice(top0, frac(0.4) + 1)), maxBot = Math.max(...sm.slice(frac(0.6), bot0 + 1));
  const bodyUp = band(0.45, 0.75), bodyDown = band(0.25, 0.55), sleevesUp = maxTop / Math.max(1, bodyUp) >= maxBot / Math.max(1, bodyDown);
  const body = sleevesUp ? bodyUp : bodyDown;
  let fillAll = 0; rows.forEach((r) => (fillAll += filled(r) * res)); const boxFill = fillAll / Math.max(1, boxCm[0] * boxCm[1] * 100);
  // Sleeves stick out on BOTH sides of the body; the foot of an L-shaped sock sticks out on one side only.
  function twoSided() {
    const yS = sm.indexOf(sleevesUp ? maxTop : maxBot, sleevesUp ? 0 : frac(0.6)), rs = rows[yS]; if (!rs || !rs.length) return false;
    const ys = sleevesUp ? [frac(0.45), frac(0.75)] : [frac(0.25), frac(0.55)], b0 = [], b1 = [];
    for (let y = ys[0]; y <= ys[1]; y++) if (rows[y].length) { b0.push(rows[y][0][0]); b1.push(rows[y][rows[y].length - 1][1]); }
    if (!b0.length) return false; const oL = median(b0) - rs[0][0], oR = rs[rs.length - 1][1] - median(b1);
    return Math.min(oL, oR) > 0.25 * Math.max(oL, oR, 1);
  }
  let kind = kindHint || null, strength = 0;
  const isBottom = Math.max(legsBottom, legsTop) > 0.5 && Math.min(legsBottom, legsTop) < 0.2, sleeve = (sleevesUp ? maxTop : maxBot) / Math.max(1, body);
  if (!kind) {
    // Sleeves on both sides first: a t-shirt's neck dip looks like a leg gap, and a kurta's long sleeves leave the box
    // emptier than a sock's L does.
    if (sleeve > 1.25 && body > 0 && boxFill > 0.42 && twoSided()) { kind = 'top'; strength = Math.min(1, sleeve - 1.25); }
    else if (isBottom && boxFill > 0.58) { kind = 'bottom'; strength = Math.max(legsBottom, legsTop) - Math.min(legsBottom, legsTop); }
    else if (boxFill < 0.62) kind = 'bent';
    else kind = 'flat';
  } else strength = kind === 'top' ? sleeve : kind === 'bottom' ? Math.max(nB.mm, nT.mm) / Math.max(1, Hmm) + Math.max(legsBottom, legsTop) + Math.abs(efT - efB) : 0;
  const lines = [], measures = {};
  if (kind === 'top') {
    const up = sleevesUp;                    // sleeves at the top of the grid?
    const yAt = (f) => (up ? frac(f) : frac(1 - f)), dir = up ? 1 : -1;
    // armpit: walking down from the sleeve band, first row where the width falls back near the body width
    const yS = sm.indexOf(up ? maxTop : maxBot, up ? 0 : frac(0.6));
    let yA = yS; while (yA >= top0 && yA <= bot0 && sm[yA] > body * 1.12) yA += dir;
    const yC = Math.max(top0, Math.min(bot0, yA + dir * Math.round(25 / res)));
    const rc = rows[yC]; const cx0 = rc[0][0], cx1 = rc[rc.length - 1][1];
    lines.push(line('chest', yC, cx0, cx1)); measures.chest_cm = lines[0].cm;
    // length: collar/shoulder top to hem, through the body's middle
    // length: shoulder's high point (beside the neck, not down in the neck dip) to the hem, like a tape on a size chart
    let xm = Math.round((cx0 + cx1) / 2), ya = top0, yb = bot0, bestL = -1;
    for (let x = Math.round(cx0 + 0.25 * (cx1 - cx0)); x <= Math.round(cx1 - 0.25 * (cx1 - cx0)); x++) {
      let a = -1, b = -1; for (let y = top0; y <= bot0; y++) if (gd_at(rows[y], x)) { a = y; break; }
      for (let y = bot0; y >= top0; y--) if (gd_at(rows[y], x)) { b = y + 1; break; }
      if (a >= 0 && b - a > bestL) { bestL = b - a; ya = a; yb = b; xm = x; } }
    const L1 = vline('length', xm, up ? ya : ya, up ? yb : yb); lines.push(L1); measures.length_cm = L1.cm;
    const rs = rows[yS]; lines.push(line('span', yS, rs[0][0], rs[rs.length - 1][1])); measures.span_cm = lines[2].cm;
    void yAt;
  } else if (kind === 'bottom') {
    // widest row within the band's first 6 cm: a waistband laid a little crooked or a ragged edge must not give a sliver
    const bandBest = (fromTop, mm0, mm1) => { let by = -1, bw = -1; for (let d = Math.round(mm0 / res); d <= Math.round(Math.min(mm1, 0.15 * Hmm) / res); d++) {
      const y = fromTop ? top0 + d : bot0 - d; const r = rows[y]; if (!r || !r.length) continue; const w = r[r.length - 1][1] - r[0][0]; if (w > bw) { bw = w; by = y; } } return by; };
    // Which end is the waist: the end the leg gap opens away from; with the legs lying together, the narrower end
    // (two legs laid flat spread wider than the waistband: true on 15 of 16 real shorts that showed a gap).
    const spanAt = (y) => { const r = rows[y]; return r && r.length ? r[r.length - 1][1] - r[0][0] : 0; };
    const clear = Math.abs(nB.mm - nT.mm) > 0.06 * Hmm;
    const waistTop = clear ? nB.mm > nT.mm : spanAt(bandBest(true, 5, 60)) <= spanAt(bandBest(false, 5, 60));
    const yW = bandBest(waistTop, 5, 60); const rw = rows[yW]; lines.push(line('waist', yW, rw[0][0], rw[rw.length - 1][1])); measures.waist_cm = lines[0].cm;
    const yL = bandBest(!waistTop, 8, 60); const rl = rows[yL];
    let leg = rl.reduce((a, r) => (r[1] - r[0] > a[1] - a[0] ? r : a), rl[0]);
    const xn = (waistTop ? nB : nT).x;                     // legs touching: split the hem at the notch
    if (rl.length === 1) leg = xn > leg[0] + 0.25 * (leg[1] - leg[0]) && xn < leg[1] - 0.25 * (leg[1] - leg[0]) ? (xn - leg[0] >= leg[1] - xn ? [leg[0], xn] : [xn, leg[1]]) : [leg[0], Math.round((leg[0] + leg[1]) / 2)];
    lines.push(line('leg', yL, leg[0], leg[1])); measures.leg_cm = lines[1].cm;
    const xm = Math.round((leg[0] + leg[1]) / 2); lines.push(vline('length', xm, top0, bot0 + 1)); measures.length_cm = lines[2].cm;
  } else if (kind === 'bent') {
    // A sock lies as an L: measure along its centre line. Shortest path between the two tips, where steps near the edge
    // cost more, so the path keeps to the middle of the fabric; its length is the length along the item.
    const g2 = cv.Mat.zeros(gh, gw, cv.CV_8UC1), pl = cv.matFromArray(F.R.length, 1, cv.CV_32SC2, F.R.flatMap(([x, y]) => [Math.round((x - F.x0) / res) + 1, Math.round((y - F.y0) / res) + 1]));
    const mv2 = new cv.MatVector(); mv2.push_back(pl); cv.fillPoly(g2, mv2, new cv.Scalar(255)); mv2.delete(); pl.delete();
    const dtm = new cv.Mat(); cv.distanceTransform(g2, dtm, cv.DIST_L2, 5); const dt = Float32Array.from(dtm.data32F); dtm.delete(); g2.delete();
    const n = gw * gh; let dmax = 0; for (let k = 0; k < n; k++) if (dt[k] > dmax) dmax = dt[k];
    const dij = (src, centred) => {
      const D = new Float64Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1), heap = []; D[src] = 0; heap.push([0, src]);
      const push = (it) => { heap.push(it); let c = heap.length - 1; while (c) { const p2 = (c - 1) >> 1; if (heap[p2][0] <= heap[c][0]) break; [heap[p2], heap[c]] = [heap[c], heap[p2]]; c = p2; } };
      const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let c = 0; for (;;) { const l = 2 * c + 1, r = l + 1; let m = c; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === c) break; [heap[m], heap[c]] = [heap[c], heap[m]]; c = m; } } return top; };
      heap.length = 0; push([0, src]);
      while (heap.length) { const [d, k] = pop(); if (d > D[k]) continue; const x = k % gw, y = (k - x) / gw;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { if (!dx && !dy) continue; const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= gw || yy >= gh) continue; const kk = yy * gw + xx; if (dt[kk] <= 0) continue;
          const step = dx && dy ? Math.SQRT2 : 1, w = centred ? step * (1 + 6 * (1 - dt[kk] / dmax) ** 2) : step; if (d + w < D[kk]) { D[kk] = d + w; prev[kk] = k; push([d + w, kk]); } } }
      return { D, prev };
    };
    let seed = 0; for (let k = 0; k < n; k++) if (dt[k] === dmax) { seed = k; break; }
    // End points on the fabric's middle, not its corners: search only cells at least ~a third of the width from the edge
    // (a cuff corner is farther from the toe than the cuff's middle is), then add that margin back at both ends.
    const inner = [...dt].filter((v) => v > 0).sort((a, b) => a - b), rIn = 0.6 * inner[Math.floor(inner.length * 0.75)];
    const far = (D) => { let b = -1, bk = seed; for (let k = 0; k < n; k++) if (D[k] < Infinity && dt[k] >= rIn && D[k] > b) { b = D[k]; bk = k; } return bk; };
    const e1 = far(dij(seed, false).D), e2 = far(dij(e1, false).D), { prev } = dij(e1, true);
    const path = []; for (let k = e2; k >= 0; k = prev[k]) path.push([k % gw, Math.floor(k / gw)]);
    const smp = path.filter((_, i) => i % 4 === 0 || i === path.length - 1); let len = 2 * rIn * res; for (let i = 1; i < smp.length; i++) len += Math.hypot(smp[i][0] - smp[i - 1][0], smp[i][1] - smp[i - 1][1]) * res;
    const widths = path.map(([x, y]) => 2 * dt[y * gw + x] * res).filter((w) => w > 0); const wid = widths.length ? median(widths) : 0;
    measures.along_cm = +(len / 10).toFixed(1); measures.width_cm = +(wid / 10).toFixed(1);
    // A bent item (sock) has two parts: split the centre line at its corner; each part runs to the outer edge of the bend.
    const A0 = smp[0], B0 = smp[smp.length - 1], cl = Math.hypot(B0[0] - A0[0], B0[1] - A0[1]) || 1; let ci = -1, dev = 0;
    smp.forEach(([x, y], i) => { const d = Math.abs((B0[0] - A0[0]) * (A0[1] - y) - (A0[0] - x) * (B0[1] - A0[1])) / cl; if (d > dev) { dev = d; ci = i; } });
    let toeFirst = null;
    if (ci > 0 && ci < smp.length - 1 && dev * res > 0.6 * wid) {
      const seg = (a, b) => { let t = 0; for (let i = a + 1; i <= b; i++) t += Math.hypot(smp[i][0] - smp[i - 1][0], smp[i][1] - smp[i - 1][1]) * res; return t; };
      // Which end is the toe: it tapers (rounded), the cuff stays a straight tube. Mean half-width over each end's last fifth.
      const endW = (a, b) => { const v = smp.slice(a, b).map(([x, y]) => dt[y * gw + x]); return v.reduce((t, x) => t + x, 0) / Math.max(1, v.length); };
      const k5 = Math.max(1, Math.round(smp.length / 5)); toeFirst = endW(0, k5) < endW(smp.length - k5, smp.length);
      const p1 = (seg(0, ci) + rIn * res + wid / 2) / 10, p2 = (seg(ci, smp.length - 1) + rIn * res + wid / 2) / 10;
      measures.foot_cm = +(toeFirst ? p1 : p2).toFixed(1); measures.leg_cm = +(toeFirst ? p2 : p1).toFixed(1);
    }
    const thin = (arr) => { const st = Math.max(1, Math.floor(arr.length / 20)); return arr.filter((_, i) => i % st === 0 || i === arr.length - 1).map(([x, y]) => toMm(x + 0.5, y + 0.5)); };
    if (measures.foot_cm) {   // draw the two parts the chips name: foot (heel to toe) and leg (cuff to heel)
      const s1 = thin(smp.slice(0, ci + 1)), s2 = thin(smp.slice(ci)), firstIsFoot = toeFirst;
      const [pf, pl] = firstIsFoot ? [s1, s2] : [s2, s1];
      lines.push({ name: 'foot', cm: measures.foot_cm, a: pf[0], b: pf[pf.length - 1], path: pf });
      lines.push({ name: 'cuff', cm: measures.leg_cm, a: pl[0], b: pl[pl.length - 1], path: pl });
    } else { const pp = thin(smp); lines.push({ name: 'along', cm: measures.along_cm, a: pp[0], b: pp[pp.length - 1], path: pp }); }
  } else {
    measures.length_cm = boxCm[0]; measures.width_cm = boxCm[1];
  }
  return { kind, strength, lines, measures, box, boxCm };
  }
  function gd_at(r, x) { return r.some(([a, b]) => x >= a && x < b); }
}
function quadFit(idx, V, W, H) {
  const M = Array.from({ length: 6 }, () => new Float64Array(7));
  for (const i of idx) { const x = (i % W) / W, y = Math.floor(i / W) / H, f = [1, x, y, x * x, x * y, y * y], v = V[i];
    for (let r = 0; r < 6; r++) { for (let c = 0; c < 6; c++) M[r][c] += f[r] * f[c]; M[r][6] += f[r] * v; } }
  for (let c = 0; c < 6; c++) { let p = c; for (let r = c + 1; r < 6; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]]; if (Math.abs(M[c][c]) < 1e-12) return null;
    for (let r = 0; r < 6; r++) if (r !== c) { const k = M[r][c] / M[c][c]; for (let j = c; j < 7; j++) M[r][j] -= k * M[c][j]; } }
  return M.map((row, r) => row[6] / row[r]);
}
function blobLab(b, L, A, B, W) {      // mean colour of the inner part of a blob's fitted ellipse
  const e = b.ell, rx = e.size.width / 2 * 0.6, ry = e.size.height / 2 * 0.6, t = e.angle * Math.PI / 180, out = [0, 0, 0]; let n = 0;
  for (let k = 0; k < 40; k++) { const u = (k / 40) * 2 * Math.PI, rr = (k % 2) ? 1 : 0.5;
    const x = Math.round(e.center.x + rr * (rx * Math.cos(u) * Math.cos(t) - ry * Math.sin(u) * Math.sin(t))), y = Math.round(e.center.y + rr * (rx * Math.cos(u) * Math.sin(t) + ry * Math.sin(u) * Math.cos(t)));
    const i = y * W + x; if (i < 0 || i >= L.length) continue; out[0] += L[i]; out[1] += A[i]; out[2] += B[i]; n++; }
  return out.map((v) => v / Math.max(1, n));
}
const deltaE = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
function rectPoints(rr, pxPerMm, Hinv) {
  const a = rr.angle * Math.PI / 180, cx = rr.center.x, cy = rr.center.y, w = rr.size.width / 2, h = rr.size.height / 2;
  const ca = Math.cos(a), sa = Math.sin(a);
  return [[-w, -h], [w, -h], [w, h], [-w, h]].map(([x, y]) => applyH(Hinv, (cx + x * ca - y * sa) * pxPerMm, (cy + x * sa + y * ca) * pxPerMm));
}

// ---------- small 3D geometry helpers (no dependencies) ----------
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit3 = (v) => { const n = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / n, v[1] / n, v[2] / n]; };
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mul3 = (A, B) => A.map((r) => [0, 1, 2].map((j) => r[0] * B[0][j] + r[1] * B[1][j] + r[2] * B[2][j]));
const tr3 = (A) => [0, 1, 2].map((i) => [A[0][i], A[1][i], A[2][i]]);
function applyH(Hm, x, y) { const w = Hm[2][0] * x + Hm[2][1] * y + Hm[2][2]; return [(Hm[0][0] * x + Hm[0][1] * y + Hm[0][2]) / w, (Hm[1][0] * x + Hm[1][1] * y + Hm[1][2]) / w]; }
function polyArea(P) { let a = 0; for (let i = 0; i < P.length; i++) { const [x1, y1] = P[i], [x2, y2] = P[(i + 1) % P.length]; a += x1 * y2 - x2 * y1; } return a / 2; }
function ellipsePoints(e, n) { const out = [], t = e.angle * Math.PI / 180, a = e.size.width / 2, b = e.size.height / 2; for (let k = 0; k < n; k++) { const u = 2 * Math.PI * k / n; out.push(e.center.x + a * Math.cos(u) * Math.cos(t) - b * Math.sin(u) * Math.sin(t), e.center.y + a * Math.cos(u) * Math.sin(t) + b * Math.sin(u) * Math.cos(t)); } return out; }

// Symmetric 3x3 eigen-decomposition (Jacobi). Returns {w:[λ], V: columns = eigenvectors}.
function eig3(A) {
  const a = A.map((r) => r.slice()); const V = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let sweep = 0; sweep < 50; sweep++) {
    let off = 0; for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) off += a[i][j] * a[i][j];
    if (off < 1e-24) break;
    for (let p = 0; p < 3; p++) for (let q = p + 1; q < 3; q++) {
      if (Math.abs(a[p][q]) < 1e-300) continue;
      const th = (a[q][q] - a[p][p]) / (2 * a[p][q]); const t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1));
      const c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < 3; k++) { const akp = a[k][p], akq = a[k][q]; a[k][p] = c * akp - s * akq; a[k][q] = s * akp + c * akq; }
      for (let k = 0; k < 3; k++) { const apk = a[p][k], aqk = a[q][k]; a[p][k] = c * apk - s * aqk; a[q][k] = s * apk + c * aqk; }
      for (let k = 0; k < 3; k++) { const vkp = V[k][p], vkq = V[k][q]; V[k][p] = c * vkp - s * vkq; V[k][q] = s * vkp + c * vkq; }
    }
  }
  return { w: [a[0][0], a[1][1], a[2][2]], V };
}

// The two surface normals (camera coordinates, pointing away from the camera) consistent with the coin's image.
function coinNormals(e, f, cx, cy) {
  const t = e.angle * Math.PI / 180, ct = Math.cos(t), st = Math.sin(t);
  const A2 = 4 / (e.size.width * e.size.width), B2 = 4 / (e.size.height * e.size.height);
  // M = R diag(A2,B2) R^T, in camera-normalised coordinates (x = (u-cx)/f)
  const m00 = (ct * ct * A2 + st * st * B2) * f * f, m01 = (ct * st * (A2 - B2)) * f * f, m11 = (st * st * A2 + ct * ct * B2) * f * f;
  const x0 = (e.center.x - cx) / f, y0 = (e.center.y - cy) / f;
  const Q = [[m00, m01, -(m00 * x0 + m01 * y0)], [m01, m11, -(m01 * x0 + m11 * y0)], [0, 0, 0]];
  Q[2][0] = Q[0][2]; Q[2][1] = Q[1][2]; Q[2][2] = m00 * x0 * x0 + 2 * m01 * x0 * y0 + m11 * y0 * y0 - 1;
  let { w, V } = eig3(Q);
  if (w.filter((x) => x > 0).length === 1) w = w.map((x) => -x);
  const idx = [0, 1, 2].sort((i, j) => w[j] - w[i]); const l1 = w[idx[0]], l2 = w[idx[1]], l3 = w[idx[2]];
  if (!(l1 >= l2 && l2 > 0 && l3 < 0)) return [[0, 0, 1]];
  const a1 = Math.sqrt(Math.max(0, (l1 - l2) / (l1 - l3))), a3 = Math.sqrt(Math.max(0, (l2 - l3) / (l1 - l3)));
  const col = (k) => [V[0][idx[k]], V[1][idx[k]], V[2][idx[k]]];
  const e1 = col(0), e3 = col(2);
  const out = [1, -1].map((sg) => { let n = unit3([sg * a1 * e1[0] + a3 * e3[0], sg * a1 * e1[1] + a3 * e3[1], sg * a1 * e1[2] + a3 * e3[2]]); if (n[2] < 0) n = n.map((x) => -x); return n; });
  return Math.abs(dot3(out[0], out[1])) > 0.99999 ? [out[0]] : out;
}

// Rotate the camera so it looks straight at the surface (normal n), map coin rim + item outline, scale by the coin.
function rectify(n, f, cx, cy, rim, prodPts, coinMm, cv) {
  const z = [0, 0, 1]; const ax = cross3(n, z); const sn = Math.hypot(...ax), c = dot3(n, z);
  let R = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  if (sn > 1e-9) { const k = ax.map((x) => x / sn); const K = [[0, -k[2], k[1]], [k[2], 0, -k[0]], [-k[1], k[0], 0]]; const K2 = mul3(K, K);
    R = [0, 1, 2].map((i) => [0, 1, 2].map((j) => (i === j ? 1 : 0) + sn * K[i][j] + (1 - c) * K2[i][j])); }
  const Km = [[f, 0, cx], [0, f, cy], [0, 0, 1]], Ki = [[1 / f, 0, -cx / f], [0, 1 / f, -cy / f], [0, 0, 1]];
  const Hm = mul3(mul3(Km, R), Ki), Hinv = mul3(mul3(Km, tr3(R)), Ki);
  const rr = []; for (let i = 0; i < rim.length; i += 2) rr.push(...applyH(Hm, rim[i], rim[i + 1]));
  const m = cv.matFromArray(rr.length / 2, 1, cv.CV_32FC2, rr); const e = cv.fitEllipse(m); m.delete();
  const coinPx = (e.size.width + e.size.height) / 2; const pxPerMm = coinPx / coinMm;
  if (!(pxPerMm > 0) || !isFinite(pxPerMm)) return null;
  const P = []; for (let i = 0; i < prodPts.length; i += 2) { const [x, y] = applyH(Hm, prodPts[i], prodPts[i + 1]); P.push([x / pxPerMm, y / pxPerMm]); }
  const tilt = Math.acos(Math.min(1, Math.abs(n[2]))) * 180 / Math.PI;
  const round = Math.min(e.size.width, e.size.height) / Math.max(e.size.width, e.size.height); // a true flat coin comes out round
  return { n, P, pxPerMm, coinPx, round, tilt, Hm, Hinv: [[Hinv[0][0] , Hinv[0][1], Hinv[0][2]], Hinv[1], Hinv[2]] };
}

// Straight-edged item (book, box, wallet): after a correct correction its corners are ~90°.
function planeCheck(cv, P, garmentLike) {
  if (garmentLike) return { status: 'n/a', maxDev: 0 };
  const m = cv.matFromArray(P.length, 1, cv.CV_32FC2, P.flat()); const hull = new cv.Mat(); cv.convexHull(m, hull);
  const peri = cv.arcLength(hull, true); const ap = new cv.Mat(); cv.approxPolyDP(hull, ap, 0.02 * peri, true);
  const q = []; for (let i = 0; i < ap.rows; i++) q.push([ap.data32F[2 * i], ap.data32F[2 * i + 1]]);
  m.delete(); hull.delete(); ap.delete();
  if (q.length !== 4) return { status: 'n/a', maxDev: 0 };
  let maxDev = 0;
  for (let i = 0; i < 4; i++) { const a = q[(i + 3) % 4], b = q[i], c = q[(i + 1) % 4]; const u = [a[0] - b[0], a[1] - b[1]], v = [c[0] - b[0], c[1] - b[1]];
    const ang = Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1]) / (Math.hypot(...u) * Math.hypot(...v))))) * 180 / Math.PI; maxDev = Math.max(maxDev, Math.abs(ang - 90)); }
  return { status: maxDev > 6 ? 'fail' : 'pass', maxDev };
}
export { garmentMeasure };

// ---- Busy surfaces (real-photo finding, 29 Nov: a Pi case on a heart-print bedsheet, and on a sheet of paper laid on it) ----
// The main pipeline models the surface from the photo's border. When the border is a busy print, or is not the surface at
// all (a sheet of paper in the middle of a printed bedsheet), that model fails. Two fallbacks, tried in order:
//  1. "Paper": a colour model (GrabCut) finds one big plain region holding the item. Everything outside it is painted the
//     region's own colour, and the main pipeline runs as if the photo were shot on that plain sheet.
//  2. "Print": the colour model's foreground is the mask. The item's outline is then re-cut in a close crop, where the
//     print right around it is the background, so a printed heart touching the item is cut away.
const RETRY = new Set(['nothing_found', 'busy_background', 'product_missing', 'glare', 'coin_missing', 'product_cut']);
export function measure(cv, img, opts = {}) {
  if (opts.box) return measureInBox(cv, img, opts);
  const r0 = measureCore(cv, img, opts);
  if (r0.ok || opts.noFallback || !RETRY.has(r0.gate) || opts.coinHint) return r0;
  let fg = null; try { fg = surfaceSplit(cv, img); } catch (e) { fg = null; }
  if (!fg) return r0;
  try {
    if (fg.paper) {
      const r1 = measureCore(cv, fg.paper, { ...opts, noFallback: true, _snapAt: 0.12 });
      if (r1.ok && r1.err_pct <= 6) return { ...r1, surface: 'sheet', ms: r1.ms + fg.ms, surface_lab: r0.surface_lab };
    }
    if (fg.mask) {
      const r2 = measureCore(cv, img, { ...opts, noFallback: true, _mask: fg.mask });
      // a colour model on a print can glue a printed shape onto the item: answer, but ask the seller to check the outline
      if (r2.ok && r2.err_pct <= 6) return { ...r2, surface: 'print', ms: r2.ms + fg.ms, surface_lab: r0.surface_lab, err_pct: +(r2.err_pct + 0.8).toFixed(1),
        flags: [...(r2.flags || []), { id: 'check_outline', sev: 1, why: 'Busy surface: check the green outline. If it is off, drag the box to fit the item.' }] };
    }
  } catch (e) { /* keep the first answer */ }
  return r0;
}

function surfaceSplit(cv, img) {
  const t0 = Date.now(), mats = []; const keep = (m) => (mats.push(m), m);
  try {
    const src = keep(cv.matFromImageData(img));
    const s = Math.min(1, MAX_SIDE / Math.max(src.cols, src.rows)), W = Math.round(src.cols * s), H = Math.round(src.rows * s);
    const work = keep(new cv.Mat()); if (s < 1) cv.resize(src, work, new cv.Size(W, H), 0, 0, cv.INTER_AREA); else src.copyTo(work);
    const rgbW = keep(new cv.Mat()); cv.cvtColor(work, rgbW, cv.COLOR_RGBA2RGB);
    const g = 480 / Math.max(W, H), w = Math.round(W * g), h = Math.round(H * g);
    const sm = keep(new cv.Mat()); cv.resize(rgbW, sm, new cv.Size(w, h), 0, 0, cv.INTER_AREA);
    const gm = keep(new cv.Mat()), bg = keep(new cv.Mat()), fgm = keep(new cv.Mat()), m = Math.round(0.03 * Math.max(w, h));
    seedRng(cv); cv.grabCut(sm, gm, new cv.Rect(m, m, w - 2 * m, h - 2 * m), bg, fgm, 4, cv.GC_INIT_WITH_RECT);
    const fg = keep(new cv.Mat(h, w, cv.CV_8UC1)); { const gd = gm.data, fd = fg.data; for (let i = 0; i < w * h; i++) fd[i] = gd[i] === 1 || gd[i] === 3 ? 255 : 0; }
    const k3 = keep(cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(3, 3))); cv.morphologyEx(fg, fg, cv.MORPH_OPEN, k3);
    const lb = keep(new cv.Mat()), st = keep(new cv.Mat()), ce = keep(new cv.Mat()); const n = cv.connectedComponentsWithStats(fg, lb, st, ce, 8, cv.CV_32S);
    const comps = []; for (let l = 1; l < n; l++) comps.push({ l, a: st.intAt(l, cv.CC_STAT_AREA), x: st.intAt(l, cv.CC_STAT_LEFT), y: st.intAt(l, cv.CC_STAT_TOP), w: st.intAt(l, cv.CC_STAT_WIDTH), h: st.intAt(l, cv.CC_STAT_HEIGHT) });
    comps.sort((a, b) => b.a - a.a); if (!comps.length) return null;
    const big = comps[0]; const out = { ms: 0 };
    // 1. a plain sheet: big, and mostly one colour
    if (big.a > 0.18 * w * h) {
      const sd = sm.data, ld = lb.data32S, Ls = [], As = [], Bs = [];
      for (let i = 0; i < w * h; i += 2) if (ld[i] === big.l) { const q = labOf(sd[i * 3], sd[i * 3 + 1], sd[i * 3 + 2]); Ls.push(q[0]); As.push(q[1]); Bs.push(q[2]); }
      const mL = median(Ls), mA = median(As), mB = median(Bs); let near = 0; for (let k = 0; k < Ls.length; k++) if (Math.hypot(Ls[k] - mL, As[k] - mA, Bs[k] - mB) < 14) near++;
      if (near / Ls.length > 0.55) {
        // sheet = the big region with its holes filled (the item and coin sit inside it), shrunk a little off its torn edge
        const sh = keep(cv.Mat.zeros(h, w, cv.CV_8UC1));
        // only paper-coloured pixels: a dark shadow or laptop edge the colour model glued onto the sheet is left out, so it
        // stays an open notch (outside) while the item and coin, enclosed by paper, are filled back in as holes
        { const d = sh.data, pq = sm.data; for (let i = 0; i < w * h; i++) { if (ld[i] !== big.l) continue; const q = labOf(pq[i * 3], pq[i * 3 + 1], pq[i * 3 + 2]); d[i] = Math.hypot(q[0] - mL, q[1] - mA, q[2] - mB) < 22 ? 255 : 0; } }
        cv.morphologyEx(sh, sh, cv.MORPH_OPEN, k3);
        const cs = keep(new cv.MatVector()), hh = keep(new cv.Mat()); cv.findContours(sh, cs, hh, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE);
        { let bi = 0, ba = 0; for (let i = 0; i < cs.size(); i++) { const ar = cv.contourArea(cs.get(i)); if (ar > ba) { ba = ar; bi = i; } } sh.setTo(new cv.Scalar(0)); cv.drawContours(sh, cs, bi, new cv.Scalar(255), -1); }
        const k7 = keep(cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(7, 7))); cv.erode(sh, sh, k7);
        // paint outside the sheet with the sheet itself, continued outward (each row repeats its nearest sheet pixel), so
        // the surface model sees the paper's real shading at the photo border instead of a flat colour it would split on
        const sdd = sh.data, pd = sm.data, fill = new Uint8ClampedArray(w * h * 3), has = new Int32Array(h).fill(-1);
        for (let y = 0; y < h; y++) {
          let first = -1; for (let x = 0; x < w; x++) if (sdd[y * w + x]) { first = x; break; }
          if (first < 0) continue; has[y] = y; let last = first;
          for (let x = 0; x < w; x++) { const i = y * w + x; if (sdd[i]) last = x; const j = y * w + (sdd[i] ? x : (x < first ? first : last)); fill[i * 3] = pd[j * 3]; fill[i * 3 + 1] = pd[j * 3 + 1]; fill[i * 3 + 2] = pd[j * 3 + 2]; }
        }
        { let lastY = -1; for (let y = 0; y < h; y++) { if (has[y] >= 0) lastY = y; else if (lastY >= 0) has[y] = lastY; }
          let nextY = -1; for (let y = h - 1; y >= 0; y--) { if (has[y] === y) nextY = y; else if (has[y] < 0 && nextY >= 0) has[y] = nextY; }
          for (let y = 0; y < h; y++) if (has[y] >= 0 && has[y] !== y) fill.copyWithin(y * w * 3, has[y] * w * 3, (has[y] + 1) * w * 3); }
        const data = new Uint8ClampedArray(img.data), IW = img.width, IH = img.height, fx = w / IW, fy = h / IH;
        for (let y = 0; y < IH; y++) { const yy = Math.min(h - 1, Math.floor(y * fy)) * w; for (let x = 0; x < IW; x++) { const q = yy + Math.min(w - 1, Math.floor(x * fx)); if (sdd[q]) continue; const p = (y * IW + x) * 4; data[p] = fill[q * 3]; data[p + 1] = fill[q * 3 + 1]; data[p + 2] = fill[q * 3 + 2]; } }
        out.paper = { data, width: IW, height: IH };
      }
    }
    // 2. foreground as the mask, at working size; the biggest piece re-cut in a close crop
    const up = keep(new cv.Mat()); cv.resize(fg, up, new cv.Size(W, H), 0, 0, cv.INTER_NEAREST);
    const mask = new Uint8Array(up.data);
    const main = comps.find((c) => c.x > 0 && c.y > 0 && c.x + c.w < w && c.y + c.h < h);
    if (main) {
      const pad = 0.18, bx = Math.max(0, Math.floor((main.x - main.w * pad) / g)), by = Math.max(0, Math.floor((main.y - main.h * pad) / g));
      const bx2 = Math.min(W, Math.ceil((main.x + main.w * (1 + pad)) / g)), by2 = Math.min(H, Math.ceil((main.y + main.h * (1 + pad)) / g));
      const cw = bx2 - bx, ch = by2 - by, k = Math.min(1, 640 / Math.max(cw, ch));
      const crop = keep(rgbW.roi(new cv.Rect(bx, by, cw, ch))), cs2 = keep(new cv.Mat()); cv.resize(crop, cs2, new cv.Size(Math.round(cw * k), Math.round(ch * k)), 0, 0, cv.INTER_AREA);
      const in0 = 0.5 * pad / (1 + 2 * pad), rx = Math.round(cs2.cols * in0), ry = Math.round(cs2.rows * in0);
      const g2 = keep(new cv.Mat()), b2 = keep(new cv.Mat()), f2 = keep(new cv.Mat());
      seedRng(cv); cv.grabCut(cs2, g2, new cv.Rect(rx, ry, cs2.cols - 2 * rx, cs2.rows - 2 * ry), b2, f2, 5, cv.GC_INIT_WITH_RECT);
      const m2 = keep(new cv.Mat(cs2.rows, cs2.cols, cv.CV_8UC1)); { const a = g2.data, b = m2.data; for (let i = 0; i < a.length; i++) b[i] = a[i] === 1 || a[i] === 3 ? 255 : 0; }
      cv.morphologyEx(m2, m2, cv.MORPH_OPEN, k3);
      const mu = keep(new cv.Mat()); cv.resize(m2, mu, new cv.Size(cw, ch), 0, 0, cv.INTER_LINEAR);
      const md = mu.data; const old = up.data, ld = lb.data32S;
      // inside the crop, the close cut replaces the coarse one for the main piece only (other pieces, e.g. the coin, stay)
      for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { const i = (by + y) * W + bx + x, li = ld[Math.min(h - 1, Math.floor((by + y) * g)) * w + Math.min(w - 1, Math.floor((bx + x) * g))];
        if (li === main.l || !old[i]) mask[i] = md[y * cw + x] > 127 ? 255 : 0; }
      // the coin is small: whatever the close cut found inside the crop that the coarse pass also had stays
    }
    out.mask = mask; out.ms = Date.now() - t0;
    return out;
  } finally { for (const m of mats) { try { m.delete(); } catch (_) { /* freed */ } } }
}
export { surfaceSplit as _surfaceSplit, measureCore as _measureCore };   // for tests and tools

// ---- The seller marked it (drag handles): a box around the item, the coin circle, maybe a tap on the item ----
// The item is cut out inside the box by a colour model (GrabCut) whose background is learned right around the box, so a
// busy print next to the item is background. The coin is where the seller put the circle. Then the normal pipeline runs.
function measureInBox(cv, img, opts) {
  const t0 = Date.now(), mats = []; const keep = (m) => (mats.push(m), m);
  let mask = null;
  try {
    const IW = img.width, IH = img.height, s = Math.min(1, MAX_SIDE / Math.max(IW, IH)), W = Math.round(IW * s), H = Math.round(IH * s);
    const src = keep(cv.matFromImageData(img)), work = keep(new cv.Mat()); if (s < 1) cv.resize(src, work, new cv.Size(W, H), 0, 0, cv.INTER_AREA); else src.copyTo(work);
    const rgb = keep(new cv.Mat()); cv.cvtColor(work, rgb, cv.COLOR_RGBA2RGB);
    const b = opts.box, x0 = Math.max(0, Math.min(b.x0, b.x1) * s), y0 = Math.max(0, Math.min(b.y0, b.y1) * s), x1 = Math.min(W, Math.max(b.x0, b.x1) * s), y1 = Math.min(H, Math.max(b.y0, b.y1) * s);
    const bw = x1 - x0, bh = y1 - y0; if (bw < 8 || bh < 8) return { ok: false, gate: 'box', reason: 'Draw the box around the whole item.' };
    // a box drawn tight cuts the item: grow it a little; the crop around it gives the background model
    const gx0 = Math.max(0, x0 - bw * 0.05), gy0 = Math.max(0, y0 - bh * 0.05), gx1 = Math.min(W, x1 + bw * 0.05), gy1 = Math.min(H, y1 + bh * 0.05);
    const p = 0.3, cx0 = Math.max(0, Math.floor(gx0 - bw * p)), cy0 = Math.max(0, Math.floor(gy0 - bh * p)), cx1 = Math.min(W, Math.ceil(gx1 + bw * p)), cy1 = Math.min(H, Math.ceil(gy1 + bh * p));
    const cw = cx1 - cx0, ch = cy1 - cy0, k = Math.min(1, 640 / Math.max(cw, ch));
    const cs = keep(new cv.Mat()); cv.resize(keep(rgb.roi(new cv.Rect(cx0, cy0, cw, ch))), cs, new cv.Size(Math.max(1, Math.round(cw * k)), Math.max(1, Math.round(ch * k))), 0, 0, cv.INTER_AREA);
    const rx = Math.max(1, Math.round((gx0 - cx0) * k)), ry = Math.max(1, Math.round((gy0 - cy0) * k));
    const rect = new cv.Rect(rx, ry, Math.min(cs.cols - rx - 1, Math.round((gx1 - gx0) * k)), Math.min(cs.rows - ry - 1, Math.round((gy1 - gy0) * k)));
    const gm = keep(new cv.Mat()), bg = keep(new cv.Mat()), fg = keep(new cv.Mat());
    const full = rect.x <= 1 && rect.y <= 1 && rect.width >= cs.cols - 3 && rect.height >= cs.rows - 3;
    if (opts.tap || full) {
      // a tap on the item: that spot is surely the item. Init by mask: outside the box surely background.
      gm.create(cs.rows, cs.cols, cv.CV_8UC1); gm.setTo(new cv.Scalar(cv.GC_BGD));
      const inner = keep(gm.roi(rect)); inner.setTo(new cv.Scalar(cv.GC_PR_FGD));
      if (full) { // the box is the whole photo: no ring of background to learn from, so take the photo border as background
        const e = Math.max(2, Math.round(0.03 * Math.max(cs.cols, cs.rows))); const ri = keep(gm.roi(new cv.Rect(e, e, cs.cols - 2 * e, cs.rows - 2 * e))); gm.setTo(new cv.Scalar(cv.GC_BGD)); ri.setTo(new cv.Scalar(cv.GC_PR_FGD)); }
      if (opts.tap) { const tx = (opts.tap.x * s - cx0) * k, ty = (opts.tap.y * s - cy0) * k; cv.circle(gm, new cv.Point(Math.round(tx), Math.round(ty)), Math.max(3, Math.round(0.04 * Math.min(rect.width, rect.height))), new cv.Scalar(cv.GC_FGD), -1); }
      seedRng(cv); cv.grabCut(cs, gm, rect, bg, fg, 5, cv.GC_INIT_WITH_MASK);
    } else seedRng(cv); cv.grabCut(cs, gm, rect, bg, fg, 5, cv.GC_INIT_WITH_RECT);
    const m2 = keep(new cv.Mat(cs.rows, cs.cols, cv.CV_8UC1)); { const a = gm.data, d = m2.data; for (let i = 0; i < a.length; i++) d[i] = a[i] === 1 || a[i] === 3 ? 255 : 0; }
    const k3 = keep(cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(3, 3))); cv.morphologyEx(m2, m2, cv.MORPH_OPEN, k3);
    // keep the biggest piece (or the tapped one)
    const lb = keep(new cv.Mat()), st = keep(new cv.Mat()), ce = keep(new cv.Mat()), n = cv.connectedComponentsWithStats(m2, lb, st, ce, 8, cv.CV_32S);
    let pick = 0, pa = 0; for (let l = 1; l < n; l++) { const a = st.intAt(l, cv.CC_STAT_AREA); if (a > pa) { pa = a; pick = l; } }
    if (opts.tap) { const tx = Math.round((opts.tap.x * s - cx0) * k), ty = Math.round((opts.tap.y * s - cy0) * k); if (tx >= 0 && ty >= 0 && tx < cs.cols && ty < cs.rows) { const l = lb.data32S[ty * cs.cols + tx]; if (l) pick = l; } }
    if (!pick) return { ok: false, gate: 'box', reason: 'Nothing stands out inside the box. Draw it around the item.' };
    { const ld = lb.data32S, d = m2.data; for (let i = 0; i < d.length; i++) d[i] = ld[i] === pick ? 255 : 0; }
    const mu = keep(new cv.Mat()); cv.resize(m2, mu, new cv.Size(cw, ch), 0, 0, cv.INTER_LINEAR);
    mask = new Uint8Array(W * H); { const md = mu.data; for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) if (md[y * cw + x] > 127) mask[(cy0 + y) * W + cx0 + x] = 255; }
    // the coin, where the seller put the circle (its rim is then re-found by the pipeline)
    let hint = null;
    if (opts.coin) { const c = opts.coin, ccx = c.cx * s, ccy = c.cy * s, r = c.r * s; hint = { x: c.cx, y: c.cy };
      for (let y = Math.max(0, Math.floor(ccy - r)); y <= Math.min(H - 1, Math.ceil(ccy + r)); y++) for (let x = Math.max(0, Math.floor(ccx - r)); x <= Math.min(W - 1, Math.ceil(ccx + r)); x++) if ((x - ccx) ** 2 + (y - ccy) ** 2 <= r * r) mask[y * W + x] = 255; }
    const r = measureCore(cv, img, { ...opts, box: null, _mask: mask, ...(hint ? { coinHint: hint } : {}), softMax: 1 });
    if (r.ok) { r.surface = 'marked'; r.ms += Date.now() - t0; r.flags = (r.flags || []).filter((f) => f.id !== 'tilt_unverified'); }
    // the seller's own circle wins if the rim search wandered off to something else
    if (r.ok && opts.coin) { const c = r.overlay.coin, d = Math.hypot(c.cx - opts.coin.cx * s, c.cy - opts.coin.cy * s), rr = (c.w + c.h) / 4; if (d > 0.35 * opts.coin.r * s || Math.abs(rr / (opts.coin.r * s) - 1) > 0.25) r.coin_moved = true; }
    return r;
  } catch (e) { return { ok: false, gate: 'box', reason: 'Could not read the marked area. Draw the box again.' }; }
  finally { for (const m of mats) { try { m.delete(); } catch (_) { /* freed */ } } }
}

// GrabCut starts its colour clusters from random picks: a fixed seed makes every run on the same photo give the same answer
function seedRng(cv) { try { cv.setRNGSeed(20261129); } catch (_) { /* older builds */ } }

// Indian coin diameters in mm (both series): ₹1 20 / 21.93, ₹2 23 / 25, ₹5 23 / 25, ₹10 27, ₹20 27
const COIN_MM = [20, 21.93, 23, 25, 27];
function coinCrossCheck(others, coin, coinMm) {
  const dMain = Math.max(coin.ell.size.width, coin.ell.size.height);
  const near = (mm) => COIN_MM.reduce((b, c) => (Math.abs(c / mm - 1) < Math.abs(b / mm - 1) ? c : b), COIN_MM[0]);
  // coin-sized round things only: between a ₹1 and a ₹10 relative to the reference, whatever the reference is
  const cand = others.filter((b) => b.ell && b.score > 0.85).map((b) => Math.max(b.ell.size.width, b.ell.size.height) / dMain).filter((r) => r > 0.68 && r < 1.42);
  if (!cand.length) return null;
  const r = cand[0], mm = +(r * coinMm).toFixed(1), fit = near(mm);
  // tilt and rim noise: ~1.5% per coin; real coin sizes are 4-9% apart
  if (Math.abs(fit / mm - 1) < 0.025) return { status: 'ok', other_mm: mm, matches_mm: fit };
  // which reference size would make both coins real coins?
  const fits = []; for (const ref of COIN_MM) { const o = r * ref, f = near(o); const e = Math.abs(f / o - 1); if (e < 0.02 && ref !== coinMm) fits.push({ ref, e }); }
  // more than one size can fit (₹10 with a ₹5, or a ₹1 with a ₹1): the common ₹10 first, then by closeness
  fits.sort((a, b) => (b.ref === 27) - (a.ref === 27) || a.e - b.e);
  if (fits.length) return { status: 'mismatch', other_mm: mm, suggest_mm: fits[0].ref, fits_mm: fits.slice(0, 2).map((f) => f.ref) };
  return { status: 'unclear', other_mm: mm };
}
const coinName = (mm) => ({ 27: 'a ₹10 (27 mm)', 25: 'a ₹5 of 2019 or ₹2 of 2011 (25 mm)', 23: 'a ₹5 of 2011 or ₹2 of 2019 (23 mm)', 21.93: 'a ₹1 of 2011 (21.9 mm)', 20: 'a ₹1 of 2019 (20 mm)' })[mm] || `${mm} mm`;

// ---- Burst: the camera grabs a few viewfinder frames around the shutter. Each is measured; the numbers shown are the
// median over the photo and the frames (one shaky frame cannot move the median), and their spread joins the error. ----
const med = (a) => { const s = [...a].sort((x, y) => x - y), n = s.length; return n % 2 ? s[n >> 1] : (s[n / 2 - 1] + s[n / 2]) / 2; };
export function combineBurst(main, frames) {
  const same = (frames || []).filter((f) => f && f.ok && (f.kind || null) === (main.kind || null));
  if (!main?.ok || !same.length) return main;
  const all = [main, ...same], r1 = (x) => +x.toFixed(1), out = { ...main };
  for (const k of ['length_cm', 'width_cm', 'body_width_cm', 'garment_length_cm']) if (typeof main[k] === 'number') out[k] = r1(med(all.map((m) => m[k]).filter((v) => typeof v === 'number')));
  if (main.measures) { out.measures = { ...main.measures }; for (const k of Object.keys(main.measures)) { const v = all.map((m) => m.measures?.[k]).filter((x) => typeof x === 'number'); if (v.length) out.measures[k] = r1(med(v)); } }
  if (main.box_cm) out.box_cm = [0, 1].map((i) => r1(med(all.filter((m) => m.box_cm).map((m) => m.box_cm[i]))));
  if (main.overlay?.lines && out.measures) out.overlay = { ...main.overlay, lines: main.overlay.lines.map((l) => ({ ...l, cm: out.measures[`${l.name}_cm`] ?? l.cm })) };
  // spread: the largest relative difference of length or width from the median, over the readings
  const spread = Math.max(...['length_cm', 'width_cm'].map((k) => Math.max(...all.map((m) => Math.abs(m[k] / out[k] - 1))))) * 100;
  out.burst = { n: all.length, spread: r1(spread) };
  out.err_pct = r1(Math.max(main.err_pct, spread));
  return out;
}

// ---- Thick items: two photos from two heights ----
// The coin lies on the table, but a box's top face is closer to the camera, so the coin's scale makes it look bigger by
// D / (D - t) (camera height D, item height t). Two photos from different heights see that by different amounts. For each
// photo, the coin's size in the image gives the camera height up to one unknown factor (the lens), and that factor
// cancels out of the true size: S = S_i * (1 - t' / d_i), with d_i the inverse of the coin's scale and t' from both photos.
export function thicknessFix(m1, m2) {
  if (!m1?.ok || !m2?.ok) return { ok: false, reason: 'Both photos need a measurement.' };
  const q = (m) => m.px_per_mm / Math.max(m.overlay.W, m.overlay.H), d1 = 1 / q(m1), d2 = 1 / q(m2);
  const ratio = Math.max(d1, d2) / Math.min(d1, d2);
  if (ratio < 1.2) return { ok: false, reason: 'Take the second photo from clearly higher up (about one and a half times as high).', ratio: +ratio.toFixed(2) };
  const dims = (m) => [Math.max(m.length_cm, m.width_cm), Math.min(m.length_cm, m.width_cm)];
  const [a, b] = [dims(m1), dims(m2)];
  // t' per dimension, then one value for the item (weighted by size: the longer side carries more signal)
  const tp = [0, 1].map((k) => d2 * (a[k] - b[k]) / (a[k] * d2 / d1 - b[k]));
  const w = [a[0], a[1]], tP = (tp[0] * w[0] + tp[1] * w[1]) / (w[0] + w[1]);
  if (!(tP >= 0) || tP > 0.6 * Math.min(d1, d2)) return { ok: false, reason: 'The two photos do not agree on the height. Keep the item and coin still and retake both.' };
  const fix = (m, d) => dims(m).map((x) => x * (1 - tP / d));
  const s1 = fix(m1, d1), s2 = fix(m2, d2), S = [0, 1].map((k) => (s1[k] + s2[k]) / 2);
  const disagree = Math.max(...[0, 1].map((k) => Math.abs(s1[k] - s2[k]) / S[k])) * 100;
  return { ok: true, length_cm: +S[0].toFixed(1), width_cm: +S[1].toFixed(1), height_cm: +(0.75 * tP / 10).toFixed(1),
    err_pct: +(Math.max(m1.err_pct, m2.err_pct) + disagree + 1).toFixed(1), ratio: +ratio.toFixed(2) };
}

// Share of 72 rays on which the strongest edge near the ellipse sits on the ellipse (within 6 %) and stands out from the
// surface just outside it. A coin: ~0.9. A printed heart (a notch, a point, soft print edges) or a stain: well under 0.6.
function rimCoverage(G, W, H, ell) {
  const cx = ell.center.x, cy = ell.center.y, a = ell.size.width / 2, b = ell.size.height / 2, phi = ell.angle * Math.PI / 180;
  if (!(a > 3 && b > 3)) return 0;
  const at = (x, y) => { x = Math.round(x); y = Math.round(y); return x < 0 || y < 0 || x >= W || y >= H ? 0 : G[y * W + x]; };
  let ok = 0, n = 0;
  for (let k = 0; k < 72; k++) {
    const t = k / 72 * 2 * Math.PI, c = Math.cos(t - phi), s = Math.sin(t - phi), r = a * b / Math.sqrt((b * c) ** 2 + (a * s) ** 2);
    const dx = Math.cos(t), dy = Math.sin(t); let best = 0, br = 0;
    for (let q = 0.8 * r; q <= 1.2 * r; q += 0.5) { const v = at(cx + dx * q, cy + dy * q); if (v > best) { best = v; br = q; } }
    let out = 0; for (let q = 1.3 * r; q <= 1.6 * r; q += 1) out = Math.max(out, at(cx + dx * q, cy + dy * q));
    n++; if (best > 30 && Math.abs(br / r - 1) < 0.06 && best > 1.4 * out) ok++;
  }
  return ok / Math.max(1, n);
}
// Circles found by their edges alone, ranked by rim coverage. Repeated look-alikes (a polka-dot print) are dropped
// unless the seller tapped one.
function houghCoins(cv, gray, G, W, H, hint) {
  const k = Math.min(1, 1000 / Math.max(W, H)), sm = new cv.Mat(), cs = new cv.Mat();
  try {
    cv.resize(gray, sm, new cv.Size(Math.round(W * k), Math.round(H * k)), 0, 0, cv.INTER_AREA); cv.GaussianBlur(sm, sm, new cv.Size(5, 5), 1.2);
    const mx = Math.max(sm.cols, sm.rows);
    cv.HoughCircles(sm, cs, cv.HOUGH_GRADIENT, 1.2, mx * 0.03, 110, 26, Math.round(mx * 0.007), Math.round(mx * 0.07));
    const out = [];
    for (let i = 0; i < cs.cols && i < 60; i++) {
      const x = cs.data32F[i * 3] / k, y = cs.data32F[i * 3 + 1] / k, r = cs.data32F[i * 3 + 2] / k;
      if (x - r < 2 || y - r < 2 || x + r > W - 2 || y + r > H - 2) continue;
      // the Hough radius is rough: try a few and keep the best rim
      let bestE = null, bestC = 0;
      for (const f of [0.9, 0.95, 1, 1.05, 1.1]) { const e = { center: { x, y }, size: { width: 2 * r * f, height: 2 * r * f }, angle: 0 }, c = rimCoverage(G, W, H, e); if (c > bestC) { bestC = c; bestE = e; } }
      if (bestC < 0.6) continue;
      const rr = bestE.size.width / 2;
      out.push({ ell: bestE, cov: bestC, area: Math.PI * rr * rr, solidity: 1, fill: 1, touches: false, score: bestC, fromRim: true,
        rect: { x: Math.round(x - rr), y: Math.round(y - rr), width: Math.round(2 * rr), height: Math.round(2 * rr) } });
    }
    let pool = out;
    if (hint) pool = out.filter((c) => Math.hypot(c.ell.center.x - hint.x, c.ell.center.y - hint.y) < 0.05 * Math.max(W, H) + c.ell.size.width / 2);
    else {
      const twins = (c) => out.filter((o) => o !== c && Math.abs(o.ell.size.width / c.ell.size.width - 1) < 0.15).length;
      pool = out.filter((c) => twins(c) < 3);
    }
    return pool.sort((a, b) => b.cov - a.cov);
  } finally { sm.delete(); cs.delete(); }
}
