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

function labOf(r, g, b) {
  // sRGB -> CIE Lab (D65). Small, exact enough for colour naming and background modelling.
  const f = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  const R = f(r), G = f(g), B = f(b);
  let x = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047;
  let y = (R * 0.2126 + G * 0.7152 + B * 0.0722);
  let z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
  const h = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  x = h(x); y = h(y); z = h(z);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
export { labOf };

function median(arr) { const a = Float64Array.from(arr).sort(); return a.length ? a[a.length >> 1] : 0; }
function quantile(arr, q) { const a = Float64Array.from(arr).sort(); return a.length ? a[Math.min(a.length - 1, Math.floor(q * a.length))] : 0; }

/**
 * measure(cv, {data,width,height}, opts) -> result
 * result.ok=false carries a `gate` code and a retake instruction the seller can act on in <1 s.
 */
export function measure(cv, img, opts = {}) {
  const coinMm = opts.coinMm || 27.0;
  const t0 = (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const mats = [];
  const keep = (m) => (mats.push(m), m);
  try {
    let src = keep(cv.matFromImageData(img));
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
    for (let i = 0, p = 0; i < N; i++, p += 3) { const l = labOf(px[p], px[p + 1], px[p + 2]); L[i] = l[0]; A[i] = l[1]; B[i] = l[2]; }
    const bw = Math.max(4, Math.round(Math.min(W, H) * 0.04));
    const bl = [], ba = [], bb = [], bidx = [];
    for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) {
      if (x < bw || y < bw || x >= W - bw || y >= H - bw) { const i = y * W + x; bl.push(L[i]); ba.push(A[i]); bb.push(B[i]); bidx.push(i); }
    }
    const mL = median(bl), mA = median(ba), mB = median(bb);
    // Background may have a lighting gradient: fit L = c0 + c1*x + c2*y on border pixels (least squares, 3x3).
    let sxx = 0, sxy = 0, syy = 0, sx = 0, sy = 0, n = 0, sl = 0, sxl = 0, syl = 0;
    for (const i of bidx) { const x = (i % W) / W, y = Math.floor(i / W) / H, l = L[i]; if (Math.abs(l - mL) > 25) continue; n++; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y; sl += l; sxl += x * l; syl += y * l; }
    const M = [[n, sx, sy], [sx, sxx, sxy], [sy, sxy, syy]], v = [sl, sxl, syl];
    const det = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
    const D = det(M); let c = [mL, 0, 0];
    if (Math.abs(D) > 1e-9) c = [0, 1, 2].map((k) => det(M.map((row, r) => row.map((val, j) => (j === k ? v[r] : val)))) / D);
    const bgL = (i) => c[0] + c[1] * ((i % W) / W) + c[2] * (Math.floor(i / W) / H);
    const dist = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const bl0 = bgL(i), da = A[i] - mA, db = B[i] - mB, chroma = Math.sqrt(da * da + db * db);
      // Shadow suppression: darker than the surface by 8-45% with the same hue = cast shadow, not object
      const ratio = L[i] / Math.max(1, bl0);
      const shadow = ratio > 0.55 && ratio < 0.92 && chroma < 5 + 10 * (1 - ratio);
      const dl = shadow ? 0 : (L[i] - bl0) * 0.6;
      dist[i] = Math.sqrt(dl * dl + da * da + db * db);
    }
    const bd = bidx.map((i) => dist[i]);
    // robust to an item touching the border: median + spread, not a high quantile
    const q50 = quantile(bd, 0.5), q75 = quantile(bd, 0.75);
    const thr = Math.max(10, q50 + 7 * (q75 - q50) + 4);
    const bgNoise = quantile(bd, 0.5);
    if (bgNoise > 14) return fail('busy_background', 'Background is too busy. Put the item and coin on a plain sheet, floor or table.', { blur });

    const mask = keep(new cv.Mat(H, W, cv.CV_8UC1));
    const md = mask.data; for (let i = 0; i < N; i++) md[i] = dist[i] > thr ? 255 : 0;
    const k5 = keep(cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(5, 5)));
    cv.morphologyEx(mask, mask, cv.MORPH_OPEN, k5);
    const k9 = keep(cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(9, 9)));
    cv.morphologyEx(mask, mask, cv.MORPH_CLOSE, k9);

    const contours = keep(new cv.MatVector()), hier = keep(new cv.Mat());
    cv.findContours(mask, contours, hier, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_NONE);
    const minA = N * 0.00012;
    const blobs = [];
    for (let i = 0; i < contours.size(); i++) {
      const ct = contours.get(i); const area = cv.contourArea(ct);
      if (area < minA) { ct.delete(); continue; }
      const hull = new cv.Mat(); cv.convexHull(ct, hull); const solidity = area / Math.max(1, cv.contourArea(hull)); hull.delete();
      const r = cv.boundingRect(ct);
      const touches = r.x <= 1 || r.y <= 1 || r.x + r.width >= W - 1 || r.y + r.height >= H - 1;
      let ell = null, fill = 0;
      if (ct.rows >= 20) { ell = cv.fitEllipse(ct); const ea = Math.PI * ell.size.width * ell.size.height / 4; fill = area / Math.max(1, ea); }
      blobs.push({ ct, area, solidity, ell, fill, touches, rect: r });
    }
    if (!blobs.length) return fail('nothing_found', 'Nothing found on the surface. Place the item and the coin on a plain background.', { blur });

    // ---- The Coin: the most ellipse-like, convex, solid blob that is smaller than the product ----
    let coin = null, best = -1;
    const largest = Math.max(...blobs.map((b) => b.area));
    for (const b of blobs) {
      if (!b.ell || b.touches) continue;
      const ax = [b.ell.size.width, b.ell.size.height]; const ratio = Math.min(...ax) / Math.max(...ax);
      if (ratio < 0.35) continue; // steep views are still coins; the tilt gate below decides
      const fillErr = Math.abs(1 - b.fill);
      if (fillErr > 0.06 + 1.5 / Math.sqrt(b.area) || b.solidity < 0.93) continue; // small coins: pixel steps
      if (b.area > largest * 0.6 && blobs.length > 1 && b.area === largest) continue;
      const score = (1 - fillErr) * b.solidity * ratio;
      if (score > best) { best = score; coin = b; }
    }
    if (!coin) return fail('coin_missing', 'Coin not found. Put a ₹10 coin flat next to the item, fully visible and not touching it.', { blur });
    const others = blobs.filter((b) => b !== coin).sort((a, b) => b.area - a.area);
    if (!others.length) return fail('product_missing', 'Only the coin was found. Put the item in the frame next to the coin.', { blur });
    const prod = others[0];
    if (prod.touches) return fail('product_cut', 'The item runs off the edge of the photo. Step back so the whole item is in frame.', { blur });

    // ---- Sub-pixel coin rim: 180 rays from the rough centre, strongest outward drop in the
    // background-distance map = true metal edge (ignores the soft cast shadow), ellipse refit ----
    let refined = refineCoin(cv, dist, W, H, coin.ell);
    if (refined) coin.ell = refined.ell;
    // Two-metal ₹10/₹20 coins: on a gold-ish surface (wood, warm light) the outer ring can melt into the floor and only the
    // silver core is found, so everything would read ~1.4x too big. Look for a uniform ring just outside the found rim.
    const ring = outerRing(cv, L, A, B, W, H, coin.ell);
    if (ring) { coin.ell = ring.ell; refined = ring; }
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
      const head = pr.slice(0, 12).reduce((a, b) => a + b, 0), tail = pr.slice(-12).reduce((a, b) => a + b, 0);
      if (tail > head) pr = pr.reverse();
      const band = pr.slice(Math.floor(bins * 0.45), Math.floor(bins * 0.7)).filter((x) => x > 0);
      const body = band.length ? median(band) : 0;
      return { pr, body, ratio: body / Math.max(...pr), len: (u1 - u0) / 10 };
    };
    const a0 = rr.angle * Math.PI / 180;
    const pa = profileAlong(a0), pb = profileAlong(a0 + Math.PI / 2);
    const pbest = pa.ratio <= pb.ratio ? pa : pb;
    const profile = pbest.pr, bodyWidthCm = pbest.body, garmentLenCm = pbest.len, garmentLike = pbest.ratio < 0.85;

    // ---- Colour from pixels: Lab median over the product mask (eroded to skip edges/shadows) ----
    const pmask = keep(cv.Mat.zeros(H, W, cv.CV_8UC1));
    const one = new cv.MatVector(); one.push_back(prod.ct); cv.drawContours(pmask, one, 0, new cv.Scalar(255), -1); one.delete();
    cv.erode(pmask, pmask, k9);
    const cl = [], ca = [], cb = [], rs = [], gs = [], bs = [];
    const pd = pmask.data;
    for (let i = 0; i < N; i += 3) if (pd[i]) { cl.push(L[i]); ca.push(A[i]); cb.push(B[i]); rs.push(px[i * 3]); gs.push(px[i * 3 + 1]); bs.push(px[i * 3 + 2]); }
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
    const ms = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
    return {
      ok: true,
      length_cm: +(lenMm / 10).toFixed(1), width_cm: +(widMm / 10).toFixed(1),
      body_width_cm: +bodyWidthCm.toFixed(1), garment_length_cm: +garmentLenCm.toFixed(1), garment_like: garmentLike, area_cm2: +(Math.abs(polyArea(P)) / 100).toFixed(0),
      tilt_deg: +tiltDeg.toFixed(1), stretch: +stretch.toFixed(3), px_per_mm: +pxPerMm.toFixed(3), correction: how,
      level_gap_deg: levelGap == null ? null : +levelGap.toFixed(1), same_plane: plane.status, flags,
      err_parts: { round: +roundErr.toFixed(1), rim: +rimErr.toFixed(2), focal: +focalErr.toFixed(2), angle: +dirErr.toFixed(2), ambiguity: +ambErr.toFixed(2) },
      outline_mm: P.filter((_, i) => i % Math.max(1, Math.floor(P.length / 48)) === 0).map(([x, y]) => [+x.toFixed(1), +y.toFixed(1)]),
      err_pct: +errPct.toFixed(1), blur: +blur.toFixed(0), colour_lab: colourLab.map((x) => +x.toFixed(1)), colour_rgb: colourRgb,
      sheen: +sheen.toFixed(3), profile_cm: profile.map((x) => +x.toFixed(1)), ms: Math.round(ms),
      overlay: { scale: s, W, H, coin: { cx: coin.ell.center.x, cy: coin.ell.center.y, w: coin.ell.size.width, h: coin.ell.size.height, angle: coin.ell.angle },
        product: Array.from(prod.ct.data32S), rect: rectPoints(rr, pxPerMm, S0.Hinv) },
    };
  } finally {
    for (const m of mats) { try { m.delete(); } catch (_) { /* already freed */ } }
  }

  function fail(gate, msg, extra = {}) { return { ok: false, gate, reason: msg, ...extra }; }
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
  if (sr[Math.floor(sr.length * 0.85)] - sr[Math.floor(sr.length * 0.15)] > 0.05 + 1.5 / Math.min(a, b)) return null; // must be a clean concentric ring
  const m = cv.matFromArray(pts.length / 2, 1, cv.CV_32FC2, pts); const e = cv.fitEllipse(m); m.delete();
  return { ell: e, pts };
}

// Map the corrected (mm) rectangle corners back to image pixels for drawing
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
  return { n, P, pxPerMm, coinPx, round, tilt, Hinv: [[Hinv[0][0] , Hinv[0][1], Hinv[0][2]], Hinv[1], Hinv[2]] };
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
