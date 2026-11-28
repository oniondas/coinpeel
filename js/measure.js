// CoinPeel · The Coin — deterministic measurement from one top-down photo.
// A ₹10 coin (27 mm) is the ruler. No AI, no server: runs in the seller's browser.
// Pure function of (cv, RGBA pixels) so the same code runs in the app and in Node tests.

export const COINS = {
  inr10: { label: '₹10 coin', mm: 27.0 },
  inr5: { label: '₹5 coin', mm: 23.0 },
  inr2: { label: '₹2 coin', mm: 27.0 },
  inr1: { label: '₹1 coin', mm: 21.93 },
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
      if (ratio < 0.7) continue;
      const fillErr = Math.abs(1 - b.fill);
      if (fillErr > 0.06 || b.solidity < 0.95) continue;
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
    const refined = refineCoin(cv, dist, W, H, coin.ell);
    if (refined) coin.ell = refined;
    const major = Math.max(coin.ell.size.width, coin.ell.size.height);
    let minor = Math.min(coin.ell.size.width, coin.ell.size.height);
    if (minor / major > 0.992) minor = major; // below ~7° the ellipse is noise: treat as flat
    const tiltDeg = Math.acos(Math.min(1, minor / major)) * 180 / Math.PI;
    if (tiltDeg > 20) return fail('tilt', `Phone tilted about ${tiltDeg.toFixed(0)}°. Hold the phone flat above the item and retake.`, { blur, tiltDeg });
    if (major < 18) return fail('coin_small', 'Coin is too small in the photo. Move the phone closer.', { blur });
    // Blur measured on the coin itself (rim + embossing), not the plain background
    const cr = coin.rect, pad = Math.round(cr.width * 0.1);
    const roiR = new cv.Rect(Math.max(0, cr.x - pad), Math.max(0, cr.y - pad), Math.min(W - Math.max(0, cr.x - pad), cr.width + 2 * pad), Math.min(H - Math.max(0, cr.y - pad), cr.height + 2 * pad));
    const roi = keep(gray.roi(roiR)); const lap2 = keep(new cv.Mat()); cv.Laplacian(roi, lap2, cv.CV_64F);
    const mu2 = keep(new cv.Mat()), sd2 = keep(new cv.Mat()); cv.meanStdDev(lap2, mu2, sd2);
    blur = sd2.doubleAt(0, 0) ** 2;
    if (blur < (opts.blurMin ?? 8)) return fail('blur', 'Photo is blurry. Hold still, tap to focus and retake.', { blur });

    // ---- Tilt correction: undo the foreshortening the coin ellipse reveals ----
    const theta = coin.ell.angle * Math.PI / 180;
    // fitEllipse: size.width lies along `angle`. Minor-axis direction:
    const minorDir = coin.ell.size.width < coin.ell.size.height ? [Math.cos(theta), Math.sin(theta)] : [-Math.sin(theta), Math.cos(theta)];
    const stretch = major / minor;
    const pxPerMm = major / coinMm;
    const pts = prod.ct.data32S; const P = [];
    for (let i = 0; i < pts.length; i += 2) {
      const x = pts[i], y = pts[i + 1];
      const along = x * minorDir[0] + y * minorDir[1];
      const extra = along * (stretch - 1);
      P.push([(x + minorDir[0] * extra) / pxPerMm, (y + minorDir[1] * extra) / pxPerMm]); // now in mm
    }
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

    // error budget: ~0.75 px rim uncertainty after sub-pixel refit, + residual tilt/perspective
    const errPct = Math.max(1.2, 100 * 0.75 / major + Math.max(0, tiltDeg - 8) * 0.15);
    const ms = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
    return {
      ok: true,
      length_cm: +(lenMm / 10).toFixed(1), width_cm: +(widMm / 10).toFixed(1),
      body_width_cm: +bodyWidthCm.toFixed(1), garment_length_cm: +garmentLenCm.toFixed(1), garment_like: garmentLike, area_cm2: +(prod.area / (pxPerMm * pxPerMm) * stretch / 100).toFixed(0),
      tilt_deg: +tiltDeg.toFixed(1), stretch: +stretch.toFixed(3), px_per_mm: +pxPerMm.toFixed(3),
      err_pct: +errPct.toFixed(1), blur: +blur.toFixed(0), colour_lab: colourLab.map((x) => +x.toFixed(1)), colour_rgb: colourRgb,
      sheen: +sheen.toFixed(3), profile_cm: profile.map((x) => +x.toFixed(1)), ms: Math.round(ms),
      overlay: { scale: s, W, H, coin: { cx: coin.ell.center.x, cy: coin.ell.center.y, w: coin.ell.size.width, h: coin.ell.size.height, angle: coin.ell.angle },
        product: Array.from(prod.ct.data32S), rect: rectPoints(rr, pxPerMm, minorDir, stretch) },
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
  return e;
}

// Map the corrected (mm) rectangle corners back to image pixels for drawing
function rectPoints(rr, pxPerMm, d, stretch) {
  const a = rr.angle * Math.PI / 180, cx = rr.center.x, cy = rr.center.y, w = rr.size.width / 2, h = rr.size.height / 2;
  const ca = Math.cos(a), sa = Math.sin(a);
  return [[-w, -h], [w, -h], [w, h], [-w, h]].map(([x, y]) => {
    let X = (cx + x * ca - y * sa) * pxPerMm, Y = (cy + x * sa + y * ca) * pxPerMm;
    // inverse of the tilt stretch: x' = x + d*(along*(s-1))  =>  along' = along*s
    const along = X * d[0] + Y * d[1]; const back = along / stretch - along;
    return [X + d[0] * back, Y + d[1] * back];
  });
}
