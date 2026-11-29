// CoinPeel v2 app: Sell (4 picture steps) · Fit Twin · Doorstep. Everything runs in the browser.
import { orKey, orSignIn, orSignOut, orFinish, AGENT, agentConf, setAgentConf, demoReplies, agentLook, agentCheck, agentPlan, checkPlan, addCost, smallJpeg, overlayJpeg, toN, MODELS } from './agent.js';
import { measure, COINS, combineBurst, thicknessFix } from './measure.js';
import { parseClaims } from './claims.js';
import { verify, applyFixes, colourFamily, COLOUR_HI, sizeFromWidth, SIZE_CHART } from './verify.js';
import { loadPeel, peel, peelState, cloudPeel, warmPeel } from './peel.js';
import { loadTiny, classifyTiny, tinyState, prefetchTiny } from './tiny.js';
import { buildListing, makeReceipt, encodeReceipt, decodeReceipt, codeOf, sha256, toCSV, compareToReceipt } from './listing.js';
import { LANGS, t, getLang, setLang, say, cue, icon, verdictHTML, setVoice, voiceEnabled, calm, replay } from './ui.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const toast = (msg) => { const el = $('#toast'); el.textContent = msg; el.hidden = true; void el.offsetWidth; el.hidden = false; clearTimeout(toast._t); toast._t = setTimeout(() => (el.hidden = true), 2600); };
const clamp = (x, a, b) => Math.min(Math.max(x, a), b);
const f1 = (x) => +(+x).toFixed(1);
const now = () => performance.now();

const SAMPLES = [
  { file: 'samples/demo/tee_floor.jpg', label: 'Real: tee', say: 'Cotton T-shirt, size M, Rs 349' },
  { file: 'samples/demo/boxers_floor.jpg', label: 'Real: boxers', say: 'Cotton boxer shorts, size M, Rs 199' },
  { file: 'samples/demo/busy_sheet.jpg', label: 'Real: busy sheet', say: 'Raspberry Pi case, black, 10 by 7 cm, Rs 499' },
  { file: 'samples/demo/tshirt_marble.jpg', label: 'Real: T-shirt', say: 'Cotton polo T-shirt, size M, Rs 399' },
  { file: 'samples/demo/pibox_paper_b.jpg', label: 'Real: Pi case', say: 'Raspberry Pi case, black, 10 by 7 cm, Rs 499' },
  { file: 'samples/demo/scarf_trap.jpg', label: 'Stole', say: { en: 'Pure silk dupatta, 2 metres long, size XL, red, Rs 450', hi: 'यह शुद्ध रेशम का दुपट्टा है, दो मीटर लंबा, साइज़ XL, लाल रंग, 450 रुपये', bn: 'খাঁটি সিল্ক ওড়না, দুই মিটার লম্বা, সাইজ XL, লাল, ৪৫০ টাকা' } },
  { file: 'samples/demo/kurta_indigo.jpg', label: 'Kurta', say: 'Indigo cotton kurta, size L, 3 pieces, Rs 699' },
  { file: 'samples/demo/book.jpg', label: 'Book', say: 'Hardcover book, 24 by 16 cm, ₹350' },
];
const SAYINGS = {
  hi: ['यह शुद्ध रेशम का दुपट्टा है, दो मीटर लंबा, साइज़ XL, लाल रंग, 450 रुपये', 'नीला सूती कुर्ता, साइज़ L, 699 रुपये'],
  en: ['Pure silk dupatta, 2 metres long, size XL, red, Rs 450', 'Indigo cotton kurta, size L, 3 pieces, Rs 699'],
  bn: ['খাঁটি সিল্ক ওড়না, লাল, ৪৫০ টাকা', 'নীল সুতি কুর্তা, সাইজ L, ৬৯৯ টাকা'],
};
const BUYER_SAMPLES = {
  fit: [{ file: 'samples/demo/my_tshirt.jpg', label: 'My t-shirt' }],
  door: [{ file: 'samples/demo/kurta_delivered_ok.jpg', label: 'Right one' }, { file: 'samples/demo/kurta_delivered_small.jpg', label: 'Smaller one' }],
};

// ---------------- static text + icons ----------------
function paint() {
  $$('[data-icon]').forEach((e) => { e.innerHTML = icon(e.dataset.icon); });
  $$('[data-t]').forEach((e) => { e.textContent = t(e.dataset.t); });
  $$('.say').forEach((e) => { e.innerHTML = icon('sound'); });
  $('#voiceBtn').innerHTML = icon(voiceEnabled() ? 'sound' : 'mute'); $('#voiceBtn').setAttribute('aria-pressed', voiceEnabled());
  $('#langs').innerHTML = Object.entries(LANGS).map(([k, l]) => `<button type="button" data-l="${k}" aria-pressed="${k === getLang()}" aria-label="${l.name}">${l.glyph}</button>`).join('');
  $$('#langs button').forEach((b) => (b.onclick = () => { setLang(b.dataset.l); paint(); renderSayings(); relabel(); say(t(curSayKey()), true); }));
  $('#said').placeholder = SAYINGS[getLang()][0];
  $('#micLbl').textContent = t('speak');
  renderTokens();
}
// Language changed: redraw everything that carries words, without re-measuring and without replaying the animations.
function relabel() {
  if (S.m?.ok && S.photo) { drawShot(1, S.photo, S.m, false); showChips($('#mChips'), S.m, false); renderKinds(); }
  if (S.v) renderAll();
  if (!$('#view-buyer').hidden) { $('#bH').textContent = t(B.mode === 'door' ? 'door' : 'fit'); if (B.receipt) renderProduct(B.receipt); if (B.last) renderBuyerResult(false); }
}
function curSayKey() { return location.hash.startsWith('#door') ? 'doorsay' : location.hash.startsWith('#fit') ? 'fitsay' : `s${S.step}say`; }

// ---------------- OpenCV.js (vendored, cached) ----------------
let cvReady = null;
function getCv() {
  if (cvReady) return cvReady;
  cvReady = new Promise((resolve, reject) => {
    const t0 = now(); const s = document.createElement('script'); s.src = 'vendor/opencv.js'; s.async = true;
    const done = () => { S.t.cvLoad = Math.round(now() - t0); resolve({ cv: window.cv }); }; // wrapped: the Module is a thenable
    s.onload = () => (window.cv.Mat ? done() : (window.cv.onRuntimeInitialized = done));
    s.onerror = reject; document.head.append(s);
  });
  return cvReady;
}

// ---------------- image helpers ----------------
async function loadPhoto(src) {
  let blob = src; if (typeof src === 'string') blob = await (await fetch(src)).blob();
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  const s = Math.min(1, 2000 / Math.max(bmp.width, bmp.height)); // same cap as measure.js, so overlay pixels = photo pixels
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  // Full-resolution copy (up to ~12 MP) for the measurement: the coin rim is re-found there, so a small coin in a far shot
  // (a t-shirt) still gives a sharp scale. The 2000 px canvas stays for drawing.
  let full = null; const s2 = Math.min(1, 4032 / Math.max(bmp.width, bmp.height));
  if (s2 * Math.max(bmp.width, bmp.height) > 2000 * 1.05) { try { const f = document.createElement('canvas'); f.width = Math.round(bmp.width * s2); f.height = Math.round(bmp.height * s2);
    f.getContext('2d').drawImage(bmp, 0, 0, f.width, f.height); full = f.getContext('2d').getImageData(0, 0, f.width, f.height); } catch (_) { full = null; } }
  bmp.close?.();
  return { canvas: c, imageData: c.getContext('2d').getImageData(0, 0, c.width, c.height), full, hash: await sha256(bytes) };
}
function bbox(m) { const p = m.overlay.product; let x0 = Infinity, y0 = Infinity, x1 = 0, y1 = 0; for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); } return { x0, y0, x1, y1 }; }
function cropCanvas(src, m, mode, size = 448) {
  let { x0, y0, x1, y1 } = bbox(m); let w = x1 - x0, h = y1 - y0;
  if (mode === 'patch') { const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, r = Math.min(w, h) * 0.22; x0 = cx - r; y0 = cy - r; w = h = 2 * r; }
  else { const pad = Math.max(w, h) * 0.06; x0 -= pad; y0 -= pad; w += 2 * pad; h += 2 * pad; }
  const k = size / Math.max(w, h); const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
  c.getContext('2d').drawImage(src, x0, y0, w, h, 0, 0, c.width, c.height); return c;
}
// The item alone on white (the look the tiny model was trained on): everything outside the measured outline is blanked.
function cropMasked(src, m, size = 320) {
  const { x0, y0, x1, y1 } = bbox(m); const pad = Math.max(x1 - x0, y1 - y0) * 0.04;
  const X0 = x0 - pad, Y0 = y0 - pad, w = x1 - x0 + 2 * pad, h = y1 - y0 + 2 * pad, k = size / Math.max(w, h);
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  const p = m.overlay.product; g.save(); g.beginPath();
  for (let i = 0; i < p.length; i += 2) { const x = (p[i] - X0) * k, y = (p[i + 1] - Y0) * k; i ? g.lineTo(x, y) : g.moveTo(x, y); }
  g.closePath(); g.clip(); g.drawImage(src, X0, Y0, w, h, 0, 0, c.width, c.height); g.restore(); return c;
}
function jpegDataUrl(src, max = 768) { const k = Math.min(1, max / Math.max(src.width, src.height)); const c = document.createElement('canvas'); c.width = Math.round(src.width * k); c.height = Math.round(src.height * k); c.getContext('2d').drawImage(src, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.85); }

// The photo goes on the canvas once. Everything measured (outline, coin, lines, labels) is an SVG layer on top, sized in
// screen pixels so labels stay readable on any photo, and drawn on with CSS (no canvas redraws, so it stays smooth).
let tagCtx = null;
function tagWidth(text, fs) { tagCtx = tagCtx || document.createElement('canvas').getContext('2d'); tagCtx.font = `700 ${fs}px JetBrains Mono, monospace`; return tagCtx.measureText(text).width; }
function fitScale(c) { const cw = c.clientWidth || 340, ch = c.clientHeight || cw * c.height / c.width; return Math.min(cw / c.width, ch / c.height); }
function drawShot(n, photo, m, animate = true) {
  const canvas = $(`#ov${n}`), svg = $(`#ovs${n}`), W = photo.width, H = photo.height;
  if (canvas._src !== photo) { canvas.width = W; canvas.height = H; canvas.getContext('2d').drawImage(photo, 0, 0); canvas._src = photo; if (animate) replay(canvas.parentNode, 'flashin'); }
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.classList.remove('go'); svg.innerHTML = '';
  if (!m?.ok) return;
  const o = m.overlay, u = 1 / fitScale(canvas);   // one unit = one screen pixel
  const boxes = [], tags = [];
  const tag = (text, x, y, cls, d) => { const fs = 11.5 * u, w = tagWidth(text, fs) + 12 * u, h = 20 * u;
    x = clamp(x, w / 2 + 3 * u, W - w / 2 - 3 * u); y = clamp(y, h / 2 + 3 * u, H - h / 2 - 3 * u);
    // labels never sit on each other: a later one steps down (or up, at the bottom edge) until it is clear
    const hits = () => boxes.some((q) => Math.abs(q.x - x) < (q.w + w) / 2 + 2 * u && Math.abs(q.y - y) < (q.h + h) / 2 + 2 * u);
    for (let i = 0, dir = y + 3 * h > H ? -1 : 1; i < 8 && hits(); i++) y = clamp(y + dir * (h + 3 * u), h / 2 + 3 * u, H - h / 2 - 3 * u);
    boxes.push({ x, y, w, h });
    tags.push(`<g transform="translate(${f1(x)} ${f1(y)})"><g class="tag ${cls}" style="--d:${d}s"><rect x="${f1(-w / 2)}" y="${f1(-h / 2)}" width="${f1(w)}" height="${f1(h)}" rx="${f1(4 * u)}"/><text font-size="${f1(fs)}">${esc(text)}</text></g></g>`); return ''; };
  const p = o.product; let d = `M${f1(p[0])} ${f1(p[1])}`; for (let i = 2; i < p.length; i += 2) d += `L${f1(p[i])} ${f1(p[i + 1])}`; d += 'Z';
  let h = `<path class="dimmer" fill-rule="evenodd" d="M0 0H${W}V${H}H0Z${d}"/><path class="ol0" d="${d}" stroke-width="${f1(5 * u)}"/><path class="ol" pathLength="1" d="${d}" stroke-width="${f1(2.5 * u)}"/>`;
  const c = o.coin, coin = COINS[$(n === 1 ? '#coinSel' : '#coinSel2')?.value] || COINS.inr10;
  h += `<g transform="rotate(${f1(c.angle)} ${f1(c.cx)} ${f1(c.cy)})"><ellipse class="cring" cx="${f1(c.cx)}" cy="${f1(c.cy)}" rx="${f1(c.w / 2)}" ry="${f1(c.h / 2)}" stroke-width="${f1(2 * u)}"/></g>`;
  h += tag(`${coin.label.replace(/ coin.*/, '')} = ${coin.mm} mm`, c.cx, c.cy - Math.max(c.w, c.h) / 2 - 20 * u, 'k', 0.35);
  // Garments: the measurements a size chart uses, drawn on the item itself (chest, length, waist...). Flat items: the box,
  // aligned with the item's own axis.
  if (o.lines && o.lines.length && m.kind !== 'flat') {
    o.lines.forEach((l, i) => {
      const pts = (l.path ? l.path : [l.a, l.b]).slice(), dl = +(0.6 + i * 0.16).toFixed(2);
      const ld = pts.map(([x, y], j) => `${j ? 'L' : 'M'}${f1(x)} ${f1(y)}`).join('');
      h += `<path class="ml0" d="${ld}" stroke-width="${f1(4.5 * u)}" style="--d:${dl}s"/><path class="ml" pathLength="1" d="${ld}" stroke-width="${f1(2.2 * u)}" style="--d:${dl}s"/>`;
      for (const [x, y] of [pts[0], pts[pts.length - 1]]) h += `<circle class="end" cx="${f1(x)}" cy="${f1(y)}" r="${f1(4 * u)}" stroke-width="${f1(1.3 * u)}" style="--d:${dl}s"/>`;
      if (l.name === 'length' && !l.path && pts[0][1] < pts[1][1]) pts.reverse();   // label from the hem end, clear of chest and span
      const fr = l.name === 'length' ? 0.28 : 0.5;
      const mid = l.path ? pts[Math.floor(pts.length * fr)] : [pts[0][0] + (pts[1][0] - pts[0][0]) * fr, pts[0][1] + (pts[1][1] - pts[0][1]) * fr];
      h += tag(`${t('m_' + l.name).replace(/\s*\(.*\)/, '')} ${l.cm} cm`, mid[0], mid[1] - 15 * u, l.name === 'span' ? 'k' : '', dl + 0.25);
    });
  } else if (m.shape === 'round') {
    // round: one circle through the outline's extent, one diameter
    const r = o.box || o.rect, cx = r.reduce((t, q) => t + q[0], 0) / 4, cy = r.reduce((t, q) => t + q[1], 0) / 4;
    const e01 = Math.hypot(r[1][0] - r[0][0], r[1][1] - r[0][1]), e12 = Math.hypot(r[2][0] - r[1][0], r[2][1] - r[1][1]), rad = (e01 + e12) / 4;
    const [Lc, Wc] = m.box_cm && o.box ? m.box_cm : [m.length_cm, m.width_cm];
    h += `<circle class="bx" cx="${f1(cx)}" cy="${f1(cy)}" r="${f1(rad)}" fill="none" stroke-width="${f1(1.6 * u)}" stroke-dasharray="${f1(6 * u)} ${f1(4 * u)}" style="--d:.6s"/>`;
    h += `<path class="ml" pathLength="1" d="M${f1(cx - rad)} ${f1(cy)}H${f1(cx + rad)}" stroke-width="${f1(2.2 * u)}" style="--d:.6s"/>`;
    h += tag(`⌀ ${((Lc + Wc) / 2).toFixed(1)} cm`, cx, cy - 15 * u, '', 0.75);
  } else {
    const r = o.box || o.rect;
    h += `<polygon class="bx" points="${r.map(([x, y]) => `${f1(x)},${f1(y)}`).join(' ')}" stroke-width="${f1(1.6 * u)}" stroke-dasharray="${f1(6 * u)} ${f1(4 * u)}" style="--d:.6s"/>`;
    const e01 = Math.hypot(r[1][0] - r[0][0], r[1][1] - r[0][1]), e12 = Math.hypot(r[2][0] - r[1][0], r[2][1] - r[1][1]);
    const [a, b] = e01 >= e12 ? [[r[0], r[1]], [r[1], r[2]]] : [[r[1], r[2]], [r[0], r[1]]];
    const [Lc, Wc] = m.box_cm && o.box ? m.box_cm : [m.length_cm, m.width_cm];
    h += tag(`${Math.max(Lc, Wc)} cm`, (a[0][0] + a[1][0]) / 2, (a[0][1] + a[1][1]) / 2, '', 0.75);
    h += tag(`${Math.min(Lc, Wc)} cm`, (b[0][0] + b[1][0]) / 2, (b[0][1] + b[1][1]) / 2, '', 0.88);
  }
  svg.innerHTML = h + tags.join(''); if (animate) replay(svg);
}
const rgbCss = (m) => `rgb(${m.colour_rgb.join(',')})`;
function measureChips(m) {
  const q = m.measures || {};
  if (m.kind === 'top') { const sz = sizeFromWidth(q.chest_cm);
    // between two sizes (within 0.6 cm of the midpoint): say both, a single letter would be a coin toss
    const nx = SIZE_CHART.filter((s) => s !== SIZE_CHART.find((z) => z.size === sz.size)).sort((a, b) => Math.abs(a.flat_cm - q.chest_cm) - Math.abs(b.flat_cm - q.chest_cm))[0];
    const tie = nx && Math.abs(Math.abs(nx.flat_cm - q.chest_cm) - Math.abs(sz.flat_cm - q.chest_cm)) < 0.6;
    const label = sz.out_of_chart ? '—' : tie ? [sz, nx].sort((a, b) => a.flat_cm - b.flat_cm).map((s) => s.size).join('–') : sz.size;
    return [['shirt', `${q.chest_cm}`, t('m_chest') + ' cm'], ['ruler', `${q.length_cm}`, t('m_length') + ' cm'], ['shirt', label, `${sz.chest_in_measured}" ` + t('m_chest')]]; }
  if (m.kind === 'bottom') return [['ruler', `${q.waist_cm}`, t('m_waist') + ' cm'], ['ruler', `${q.length_cm}`, t('m_length') + ' cm'], ['ruler', `${q.leg_cm}`, t('m_leg') + ' cm']];
  if (m.kind === 'bent') return q.foot_cm ? [['ruler', `${q.foot_cm}`, t('m_foot') + ' cm'], ['ruler', `${q.leg_cm}`, t('m_cuff') + ' cm'], ['ruler', `${q.width_cm}`, t('m_width') + ' cm']]
    : [['ruler', `${q.along_cm}`, t('m_along') + ' cm'], ['ruler', `${q.width_cm}`, t('m_width') + ' cm']];
  const [L, W] = m.box_cm || [m.length_cm, m.width_cm];
  if (m.shape === 'round') return [['ruler', `${((L + W) / 2).toFixed(1)}`, t('diam') + ' cm']];
  return [['ruler', `${Math.max(L, W)} × ${Math.min(L, W)}`, 'cm']];
}
// The readout: one cell per measurement, then the colour and how sure we are.
function chipsFor(m) {
  const fam = colourFamily(m.colour_lab), cells = measureChips(m);
  const cell = ([, v, l], i) => { const inch = l.includes('"'), lab = inch ? t('size') : (l.replace(/ ?cm$/, '').replace(/\s*\(.*\)/, '') || t('measured'));
    return `<div class="cell" style="--d:${(i * 0.07).toFixed(2)}s"><span class="lbl">${esc(lab)}</span><b>${esc(v)}</b><small>${inch ? esc(l.split(' ')[0]) : 'cm'}</small></div>`; };
  return cells.map(cell).join('') + `<div class="foot"><span class="swatch" style="background:${rgbCss(m)}"></span><span>${esc(getLang() === 'hi' ? COLOUR_HI[fam] : fam)}</span><span>·</span><span>${m.tilt_deg}° ${esc(t('tiltfixed'))}</span><span>·</span><span class="ok">±${m.err_pct}%</span>${m.thick ? `<span>·</span><span>${esc(t('height'))} ≈ ${m.thick.height_cm} cm</span>` : ''}${m.burst ? `<span>·</span><span>${m.burst.n} ${esc(t('frames'))}</span>` : ''}${m.coin_check?.status === 'ok' ? `<span>·</span><span class="ok">✓ ${esc(t('coinok'))}</span>` : ''}</div>`;
}
function showChips(el, m, animate = true, footOnly = false) {
  el.style.setProperty('--n', measureChips(m).length); el.innerHTML = chipsFor(m);
  if (footOnly) $$('.cell', el).forEach((c) => c.remove());   // buyer side: the comparison rows already carry the numbers
  if (animate) replay(el);
}

// ---------------- SELL: state + steps ----------------
const S = { kind: null, step: 1, photo: null, m: null, hash: null, claims: null, peel: null, v: null, listing: null, receipt: null, t: {} };

let booted = false;
function openStep(n, speak = true) {
  const prev = S.step; S.step = n;
  $$('#view-sell .step').forEach((st) => { const on = +st.dataset.s === n, was = st.classList.contains('open'); st.classList.toggle('open', on);
    if (on && !was && booted) { st.classList.toggle('back', n < prev); replay(st, 'enter'); } });
  markDone();
  if (booted) { const y = $('#dots').getBoundingClientRect().top; if (y < 56 || y > innerHeight * 0.45) window.scrollTo({ top: Math.max(0, scrollY + y - 64), behavior: calm() ? 'auto' : 'smooth' }); }
  if (speak) say(t(`s${n}say`));
}
// Warm the on-device AI while the seller talks, unless the phone asked to save data or is on 2G/3G.
function prefetchAI() {
  getCv().then(({ cv }) => loadTiny(cv)).catch(() => {}); // a few MB: always worth it
  const c = navigator.connection; if (c && (c.saveData || /2g|3g/.test(c.effectiveType || ''))) return;
  // CLIP (~90 MB) is only warmed when the sentence makes a fabric claim it must check.
  if (peelState.status === 'idle' && parseClaims($('#said').value || '').material) { const t0 = now(); loadPeel().then(() => { S.t.aiLoad = Math.round(now() - t0); }).catch(() => {}); }
}
function maxStep() { return !S.m?.ok ? 1 : !S.v ? 2 : !S.v.block ? 4 : 3; }
// The tape: where the coin sits, which stations are done, which are still locked.
function markDone() {
  const mx = maxStep(), rail = $('#dots'); rail.style.setProperty('--i', S.step - 1);
  $$('li', rail).forEach((d) => { const k = +d.dataset.s; d.classList.toggle('on', k === S.step); d.classList.toggle('ok', k < mx || (k === 4 && !!S.receipt)); d.classList.toggle('locked', k > mx);
    const b = d.firstElementChild; b.setAttribute('aria-current', k === S.step ? 'step' : 'false'); b.setAttribute('aria-disabled', k > mx); });
}

function initSell() {
  const coinSel = $('#coinSel');
  for (const [k, c] of Object.entries(COINS)) coinSel.append(new Option(`${c.label} · ${c.mm} mm`, k));
  const coinSel2 = $('#coinSel2'); if (coinSel2) for (const [k, c] of Object.entries(COINS)) coinSel2.append(new Option(`${c.label} · ${c.mm} mm`, k));
  $('#photoIn').addEventListener('change', (e) => { if (e.target.files[0]) { S.sampleSay = null; runMeasure(e.target.files[0]); } e.target.value = ''; });
  coinSel.addEventListener('change', () => S.photo && runMeasure(null, S.gravity));
  $('#samples').innerHTML = SAMPLES.map((s, i) => `<button type="button" data-i="${i}"><img src="${s.file.replace('samples/demo/', 'samples/demo/thumbs/')}" alt="" loading="lazy"><span class="play"></span>${s.label}</button>`).join('');
  $$('#samples button').forEach((b) => (b.onclick = () => { const s = SAMPLES[+b.dataset.i]; S.sampleSay = typeof s.say === 'string' ? s.say : (s.say[getLang()] || s.say.en); runMeasure(s.file); }));
  $('#next1').onclick = () => { openStep(2); prefetchAI(); };
  $$('#dots button').forEach((b) => (b.onclick = () => { const n = +b.parentNode.dataset.s; if (n <= maxStep()) openStep(n, false); }));
  $$('#view-sell .say').forEach((b) => (b.onclick = () => say(t(b.dataset.say), true)));
  // A changed sentence is a new set of claims: the old check and the old proof no longer stand.
  $('#said').addEventListener('input', () => { stale(); $('#peelBtn').disabled = !S.m?.ok; renderTokens(); prefetchAI(); });
  $('#peelBtn').onclick = runPeel;
  $('#fixAll').onclick = () => { S.claims = applyFixes(S.claims, S.v.flags); reverify(true); };
  $('#next3').onclick = () => openStep(4);
  $('#cloudBtn').onclick = runCloud;
  try { $('#apiKey').value = localStorage.getItem('cp_key') || ''; } catch (_) { /* storage off */ }
  renderSayings(); initMic(); initCamera(); initAdjust(); ledger();
}
function stale() { if (!S.v && !S.receipt) return; S.v = null; S.receipt = null; S.listing = null; $('#peelOut').hidden = true; markDone(); ledger(); }
// The five things a listing needs light up as the sentence mentions them (same parser the check uses).
function renderTokens() {
  const c = parseClaims($('#said').value || '');
  const items = [['c_what', c.category], ['c_fabric', c.material && `${c.material_pure ? 'pure ' : ''}${c.material}`], ['c_size', c.size || (c.dims_cm && `${c.dims_cm[0]} cm`)], ['c_colour', c.colour], ['c_price', c.price && `₹${c.price}`]];
  const el = $('#tokens'), old = [...el.children].map((x) => x.dataset.v || '');
  el.innerHTML = items.map(([k, v]) => `<span data-v="${esc(v || '')}" class="${v ? 'hit' : ''}">${esc(t(k))}${v ? ` <b>${esc(v)}</b>` : ''}</span>`).join('');
  [...el.children].forEach((x, i) => { if (old.length && old[i] === x.dataset.v) x.style.animation = 'none'; });
}
function newListing() {
  measTok++; Object.assign(S, { kind: null, photo: null, img: null, imgFull: null, m: null, hash: null, claims: null, peel: null, v: null, listing: null, receipt: null, sampleSay: null, coinHint: null, cropUrl: null });
  $('#st1').classList.remove('has-photo'); $('#stage1').hidden = true; $('#said').value = ''; $('#peelBtn').disabled = true; $('#peelOut').hidden = true; $('#listingOut').innerHTML = '';
  renderSayings(); renderTokens(); openStep(1); ledger();
}
function renderSayings() {
  const list = S.sampleSay ? [S.sampleSay, ...SAYINGS[getLang()].filter((x) => x !== S.sampleSay)] : SAYINGS[getLang()];
  $('#sayings').innerHTML = list.slice(0, 3).map((s, i) => `<button type="button" data-i="${i}">${icon('play')}<span>${esc(s)}</span></button>`).join('');
  $$('#sayings button').forEach((b) => (b.onclick = () => { $('#said').value = list[+b.dataset.i]; stale(); $('#peelBtn').disabled = !S.m?.ok; renderTokens(); prefetchAI(); }));
}

// What is it? The outline guesses, the seller can say. Real flat-lay photos showed why: shorts with the legs touching
// and a pair of socks side by side look like other things from the outline alone.
// "What is it?" as outlines a seller can tap without reading: three garment shapes and three plain shapes.
const SIL = {
  '': '<rect class="auto" x="9" y="9" width="30" height="30" rx="6"/><path class="sil" d="M24 15l2.6 6.4L33 24l-6.4 2.6L24 33l-2.6-6.4L15 24l6.4-2.6z"/>',
  top: '<path class="sil" d="M18 7l-11 6 4 9 5-2.5V41h16V19.5l5 2.5 4-9-11-6c-1 3-3.5 4.5-6 4.5S19 10 18 7z"/>',
  bottom: '<path class="sil" d="M12 8h24l4 31-12 1.5-4-18-4 18L8 39z"/>',
  bent: '<path class="sil" d="M17 6h11v20l9 6c3 2 3 7-1 9-2 1-4 1-6 0L19 34c-2-1-2-3-2-5z"/>',
  rect: '<rect class="sil" x="10" y="8" width="28" height="32" rx="2"/>',
  round: '<circle class="sil" cx="24" cy="24" r="15"/>',
  flat: '<path class="sil" d="M12 13c6-6 14-1 20-4 6-2 9 4 7 10-2 5 2 9-2 14-4 6-12 3-18 5-6 1-10-4-9-10 1-5-4-9 2-15z"/>',
};
const KINDS = [['', 'k_auto'], ['top', 'k_top'], ['bottom', 'k_bottom'], ['bent', 'k_socks'], ['rect', 'k_rect'], ['round', 'k_round'], ['flat', 'k_flat']];
// rectangle and round are plain shapes to the measurement; round reads as one diameter
const measKind = (k) => (k === 'rect' || k === 'round' ? 'flat' : k);
function renderKinds() {
  const el = $('#kinds'); el.hidden = false;
  const seen = !S.kind && S.m?.ok ? (S.m.kind === 'flat' ? 'flat' : S.m.kind) : null;
  el.innerHTML = `<span class="lbl">${esc(t('whatis'))}</span>` + KINDS.map(([k, l]) => `<button type="button" data-k="${k}" class="${(S.kind || '') === k ? 'on' : ''}" aria-pressed="${(S.kind || '') === k}"><svg viewBox="0 0 48 48" aria-hidden="true">${SIL[k]}</svg><span>${t(l)}</span>${seen && k === seen ? `<i class="seen" title="${esc(t('k_auto'))}"></i>` : ''}</button>`).join('');
  $$('#kinds button').forEach((b) => (b.onclick = () => { S.kind = b.dataset.k || null; S.adj?.on ? remeasureMarked() : runMeasure(null, S.gravity); }));
}

// ---------------- Adjust: the seller drags a box around the item and a circle onto the coin ----------------
// Real-phone finding (29 Nov): on a busy bedsheet the outline merged with the print, and "retake" did not help. Now the
// seller can mark it: the box and circle drive the measurement (the item is cut out inside the box), numbers update live.
function adjInit(m) {
  const W = S.img.width, H = S.img.height, o = m?.overlay;
  let box, coin;
  if (o?.product?.length) { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (let i = 0; i < o.product.length; i += 2) { x0 = Math.min(x0, o.product[i]); x1 = Math.max(x1, o.product[i]); y0 = Math.min(y0, o.product[i + 1]); y1 = Math.max(y1, o.product[i + 1]); }
    const p = 0.03 * Math.max(x1 - x0, y1 - y0); box = { x0: x0 - p, y0: y0 - p, x1: x1 + p, y1: y1 + p }; }
  else box = { x0: W * 0.3, y0: H * 0.3, x1: W * 0.75, y1: H * 0.75 };
  if (o?.coin) coin = { cx: o.coin.cx, cy: o.coin.cy, r: (o.coin.w + o.coin.h) / 4 };
  else coin = { cx: W * 0.16, cy: H * 0.16, r: Math.min(W, H) * 0.045 };
  const cl = (b) => ({ x0: clamp(b.x0, 0, W), y0: clamp(b.y0, 0, H), x1: clamp(b.x1, 0, W), y1: clamp(b.y1, 0, H) });
  return { on: true, box: cl(box), coin, tap: null };
}
function adjDraw() {
  const svg = $('#adj1'), a = S.adj; if (!a?.on || a.agent || !S.img) { svg.setAttribute('hidden', ''); return; }
  const W = S.img.width, H = S.img.height, u = 1 / fitScale($('#ov1')), b = a.box, c = a.coin, hr = 9 * u, hit = 24 * u;
  svg.removeAttribute('hidden'); svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const x0 = Math.min(b.x0, b.x1), x1 = Math.max(b.x0, b.x1), y0 = Math.min(b.y0, b.y1), y1 = Math.max(b.y0, b.y1);
  let h = `<rect class="abox" data-h="move" x="${f1(x0)}" y="${f1(y0)}" width="${f1(x1 - x0)}" height="${f1(y1 - y0)}" stroke-width="${f1(2 * u)}"/>`;
  h += `<circle class="acoin" data-h="cmove" cx="${f1(c.cx)}" cy="${f1(c.cy)}" r="${f1(c.r)}" stroke-width="${f1(2 * u)}"/>`;
  for (const [k, x, y] of [['tl', x0, y0], ['tr', x1, y0], ['bl', x0, y1], ['br', x1, y1]]) h += `<circle class="hit" data-h="${k}" cx="${f1(x)}" cy="${f1(y)}" r="${f1(hit)}"/><circle class="h" data-h="${k}" cx="${f1(x)}" cy="${f1(y)}" r="${f1(hr)}" stroke-width="${f1(1.5 * u)}"/>`;
  h += `<circle class="hit" data-h="cr" cx="${f1(c.cx + c.r)}" cy="${f1(c.cy)}" r="${f1(hit)}"/><circle class="h c" data-h="cr" cx="${f1(c.cx + c.r)}" cy="${f1(c.cy)}" r="${f1(hr * 0.8)}" stroke-width="${f1(1.5 * u)}"/>`;
  if (a.tap) h += `<circle class="tapdot" cx="${f1(a.tap.x)}" cy="${f1(a.tap.y)}" r="${f1(6 * u)}" stroke-width="${f1(1.5 * u)}"/>`;
  svg.innerHTML = h;
}
// while dragging: the box itself, read with the coin circle (straight down, so an estimate until the cut-out lands)
function adjLive() {
  const a = S.adj, b = a.box, mm = COINS[$('#coinSel').value].mm, px = (2 * a.coin.r) / mm;
  const w = Math.abs(b.x1 - b.x0) / px / 10, h = Math.abs(b.y1 - b.y0) / px / 10, L = Math.max(w, h), Wd = Math.min(w, h);
  const v = S.kind === 'round' ? `${((L + Wd) / 2).toFixed(1)}` : `${L.toFixed(1)} × ${Wd.toFixed(1)}`;
  $('#mChips').innerHTML = `<div class="cell"><span class="lbl">≈ ${esc(S.kind === 'round' ? t('diam') : t('measured'))}</span><b>${v}</b><small>cm</small></div>`;
}
function adjSet(on, why) {
  if (on && !S.adj?.on) S.adj = adjInit(S.m);
  if (!on && S.adj) S.adj.on = false;
  $('#adjBtn').setAttribute('aria-pressed', String(!!on)); $('#adjLbl').textContent = on ? t('done') : t('adjust');
  $('#adjHint').hidden = !on; if (on) $('#adjHint').textContent = why || t('adjusting');
  $('#adjRow').hidden = false; adjDraw();
}
let adjTimer = 0, adjTok = 0;
function remeasureMarked() { clearTimeout(adjTimer); adjTimer = setTimeout(runMarked, 260); }
async function runMarked() {
  if (!S.adj?.on || !S.img) return;
  const tok = ++adjTok, shot = $('#shot1'), quiet = !!S.adj.agent; shot.classList.add(quiet ? 'refine' : 'busy'); await paintTick();
  const { cv } = await getCv(); if (tok !== adjTok) return;
  const im = S.imgFull || S.img, k = im.width / S.img.width, a = S.adj, b = a.box;
  let m;
  try {
    m = measure(cv, im, { coinMm: COINS[$('#coinSel').value].mm, ...(S.kind ? { kind: measKind(S.kind) } : {}), ...(S.gravity ? { gravity: S.gravity } : {}),
      box: { x0: Math.min(b.x0, b.x1) * k, y0: Math.min(b.y0, b.y1) * k, x1: Math.max(b.x0, b.x1) * k, y1: Math.max(b.y0, b.y1) * k },
      coin: { cx: a.coin.cx * k, cy: a.coin.cy * k, r: a.coin.r * k }, ...(a.tap ? { tap: { x: a.tap.x * k, y: a.tap.y * k } } : {}) });
  } catch (e) { m = { ok: false, gate: 'box', reason: 'Could not read the marked area. Draw the box again.' }; }
  if (tok !== adjTok) return;
  shot.classList.remove('busy', 'refine'); afterMeasure(m, true);
  if (m.ok && S.adj.touched && !S.adj.learned) { S.adj.learned = true; learnFix(m); }
  // the circle follows the rim the measurement found, so the seller sees where the coin really is
  if (m.ok && !m.coin_moved) { const c = m.overlay.coin, s = 1 / k; S.adj.coin = { cx: c.cx / m.overlay.scale * s, cy: c.cy / m.overlay.scale * s, r: (c.w + c.h) / 4 / m.overlay.scale * s }; }
  adjDraw();
}
// Learning from fixes, on this phone only: each time the seller corrects a photo by hand, the surface's colour is kept
// (no photo, no numbers). On a surface where they had to fix it twice before, Adjust opens by itself. Deterministic:
// the same history and the same photo always give the same behaviour.
const FIXKEY = 'cp_fixes';
function readFixes() { try { const a = JSON.parse(localStorage.getItem(FIXKEY) || '[]'); return Array.isArray(a) ? a.filter((f) => Array.isArray(f?.lab) && f.lab.length === 3) : []; } catch (_) { return []; } }
function learnFix(m) { const lab = m.surface_lab; if (!lab) return; try { localStorage.setItem(FIXKEY, JSON.stringify([...readFixes(), { lab, kind: S.kind || null }].slice(-30))); } catch (_) { /* private mode */ } }
function fixesHere(m) { const lab = m?.surface_lab; if (!lab) return 0; return readFixes().filter((f) => Math.hypot(f.lab[0] - lab[0], f.lab[1] - lab[1], f.lab[2] - lab[2]) < 8).length; }
// Thick item: a second photo from higher up. Both are measured the same way; thicknessFix takes the top face's closeness
// to the camera out of the size. Off the main path: only offered for plain shapes, and a failed second photo changes nothing.
async function addThickPhoto(file) {
  const m1 = S.m; if (!m1?.ok) return;
  const shot = $('#shot1'); shot.classList.add('busy'); await paintTick();
  let r = null;
  try { const { cv } = await getCv(); const ph = await loadPhoto(file); const m2 = measure(cv, ph.full || ph.imageData, { coinMm: COINS[$('#coinSel').value].mm, kind: 'flat' });
    r = m2.ok ? thicknessFix(m1.base || m1, m2) : { ok: false, reason: m2.reason }; } catch (e) { r = { ok: false, reason: t('badphoto') }; }
  shot.classList.remove('busy'); if (S.m !== m1) return;
  if (!r.ok) { toast(r.reason); cue('bad'); return; }
  const L = r.length_cm, W = r.width_cm;
  S.m = { ...m1, base: m1.base || m1, length_cm: L, width_cm: W, box_cm: [L, W], measures: { ...(m1.measures || {}), length_cm: L, width_cm: W }, err_pct: r.err_pct, thick: r };
  S.v = null; S.receipt = null; S.listing = null;
  drawShot(1, S.photo, S.m, false); showChips($('#mChips'), S.m, true); $('#thickBtn').hidden = true; cue('ok');
  say(`${t('measured')}: ${Math.max(L, W)} × ${Math.min(L, W)} cm, ${t('height')} ${r.height_cm} cm`);
}
// Top view: the photo as our perspective fix sees it. The same homography that turns the coin's ellipse back into a
// circle straightens the whole surface; drawn with a 1 cm grid, so anyone can count the centimetres themselves.
export function topViewMap(o, photoW) {
  if (!o?.Hm || !o.px_per_mm) return null;
  const H = o.Hm, ppm = o.px_per_mm, k = o.W / photoW;
  const mm = (x, y) => { const w = H[6] * x + H[7] * y + H[8]; return [(H[0] * x + H[1] * y + H[2]) / w / ppm, (H[3] * x + H[4] * y + H[5]) / w / ppm]; };
  const prod = []; for (let i = 0; i < o.product.length; i += 2) prod.push(mm(o.product[i], o.product[i + 1]));
  const c = o.coin, a = c.angle * Math.PI / 180, rim = [];
  for (let i = 0; i < 48; i++) { const t = i / 48 * 2 * Math.PI, ex = c.w / 2 * Math.cos(t), ey = c.h / 2 * Math.sin(t); rim.push(mm(c.cx + ex * Math.cos(a) - ey * Math.sin(a), c.cy + ex * Math.sin(a) + ey * Math.cos(a))); }
  const all = [...prod, ...rim], pad = 12;
  const x0 = Math.min(...all.map((p) => p[0])) - pad, y0 = Math.min(...all.map((p) => p[1])) - pad, x1 = Math.max(...all.map((p) => p[0])) + pad, y1 = Math.max(...all.map((p) => p[1])) + pad;
  const d = Math.min(1100 / (x1 - x0), 1400 / (y1 - y0));   // output pixels per mm
  // photo px -> working px (k) -> straightened px (Hm) -> mm (1/ppm) -> output px (d, shifted)
  const A = [d / ppm, 0, -x0 * d, 0, d / ppm, -y0 * d, 0, 0, 1], B = [H[0] * k, H[1] * k, H[2], H[3] * k, H[4] * k, H[5], H[6] * k, H[7] * k, H[8]];
  const M = [0, 1, 2].flatMap((i) => [0, 1, 2].map((j) => A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j]));
  const px = ([x, y]) => [(x - x0) * d, (y - y0) * d];
  return { M, w: Math.round((x1 - x0) * d), h: Math.round((y1 - y0) * d), d, prod: prod.map(px), rim: rim.map(px), x0, y0 };
}
async function drawTop() {
  const m = S.m, map = m?.ok && topViewMap(m.overlay, S.photo.width), fig = $('#topFig'); if (!map) { fig.hidden = true; return; }
  const { cv } = await getCv(), cnv = $('#top1'); cnv.width = map.w; cnv.height = map.h;
  const src = cv.imread(S.photo), dst = new cv.Mat(), M = cv.matFromArray(3, 3, cv.CV_64F, map.M);
  try { cv.warpPerspective(src, dst, M, new cv.Size(map.w, map.h), cv.INTER_LINEAR, cv.BORDER_CONSTANT, new cv.Scalar(255, 255, 255, 255)); cv.imshow(cnv, dst); } finally { src.delete(); dst.delete(); M.delete(); }
  const g = cnv.getContext('2d'), d = map.d, u = Math.max(1, map.w / 380);
  // 1 cm grid, aligned to whole centimetres of the surface; every 5 cm a stronger line
  for (let cmX = Math.ceil(map.x0 / 10); cmX * 10 <= map.x0 + map.w / d; cmX++) { const x = (cmX * 10 - map.x0) * d; g.strokeStyle = cmX % 5 ? 'rgba(20,22,26,.16)' : 'rgba(20,22,26,.45)'; g.lineWidth = cmX % 5 ? u * 0.6 : u * 1.2; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, map.h); g.stroke(); }
  for (let cmY = Math.ceil(map.y0 / 10); cmY * 10 <= map.y0 + map.h / d; cmY++) { const y = (cmY * 10 - map.y0) * d; g.strokeStyle = cmY % 5 ? 'rgba(20,22,26,.16)' : 'rgba(20,22,26,.45)'; g.lineWidth = cmY % 5 ? u * 0.6 : u * 1.2; g.beginPath(); g.moveTo(0, y); g.lineTo(map.w, y); g.stroke(); }
  const path = (pts) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); };
  g.strokeStyle = '#a07a26'; g.lineWidth = 2.5 * u; path(map.prod); g.stroke();
  g.strokeStyle = '#fff'; g.lineWidth = 2 * u; path(map.rim); g.stroke();
  const [L, W] = m.box_cm || [m.length_cm, m.width_cm];
  $('#topCap').textContent = `${t('topcap')} ${Math.max(L, W)} × ${Math.min(L, W)} cm · ${m.tilt_deg}°`;
  fig.hidden = false;
}
// Agent mode (off by default; see agent.js). After our own reading, a vision model looks once and, where it sees a
// different coin, outline or item type, our math measures again from its box, coin and tap point (the hand-fix path).
let agentFor = -1;
const OR_OPTS = [['google/gemma-4-31b-it:free', 'Gemma 4 31B (free, OpenRouter)'], ['nvidia/nemotron-3.5-super-vl:free', 'Nemotron 3.5 Super VL (free, OpenRouter)']];
function agentPaint() {
  const c = agentConf(), or = !!orKey(); $('#agBtn').setAttribute('aria-pressed', String(c.on)); $('#agVia').textContent = t(`ag_via_${c.via}`);
  $('#orBtn').textContent = or ? t('ag_or_out') : t('ag_or_in'); $('#agKeyRow').hidden = or;
  let later = false; try { later = localStorage.getItem('cp_or_later') === '1'; } catch (_) { /* private mode */ }
  $('#orNudge').hidden = or || later;
  const sel = $('#agModel'); sel.querySelectorAll('option[data-or]').forEach((o) => o.remove());
  sel.querySelectorAll('option').forEach((o) => (o.hidden = or));
  if (or) for (const [v, l] of OR_OPTS) { const o = document.createElement('option'); o.value = v; o.textContent = l; o.dataset.or = '1'; sel.append(o); }
}
function initAgent() {
  const panel = $('#agPanel'), c0 = agentConf(); agentPaint();
  $('#orNudgeGo').onclick = () => orSignIn().catch(() => toast('OpenRouter sign-in failed'));
  $('#orNudgeX').onclick = () => { try { localStorage.setItem('cp_or_later', '1'); } catch (_) { /* private mode */ }
    const n = $('#orNudge'); if (calm()) { n.hidden = true; return; }   // peel the sticker off into the Agent button
    n.classList.add('peel'); setTimeout(() => { n.hidden = true; n.classList.remove('peel'); }, 460); };
  // first visit only: dim the page and point at the button; a tap anywhere clears it (the button stays)
  let seen = false; try { seen = localStorage.getItem('cp_or_seen') === '1'; } catch (_) { /* private mode */ }
  if (!orKey() && !seen) {
    const dim = $('#orDim'), n = $('#orNudge'); dim.hidden = false; n.classList.add('spot'); requestAnimationFrame(() => dim.classList.add('on'));
    const clear = (e) => { if (e && n.contains(e.target)) return; try { localStorage.setItem('cp_or_seen', '1'); } catch (_) { /* private mode */ }
      document.removeEventListener('pointerdown', clear, true); n.classList.remove('spot'); dim.classList.remove('on'); setTimeout(() => { dim.hidden = true; }, calm() ? 0 : 300); };
    document.addEventListener('pointerdown', clear, true);
  }
  $('#orBtn').onclick = () => { if (orKey()) { orSignOut(); agentPaint(); $('#agModel').value = agentConf().model; toast(t('ag_or_bye')); } else orSignIn().catch(() => toast('OpenRouter sign-in failed')); };
  // back from openrouter.ai with ?code=...: swap it for the seller's key, then show the panel signed in
  orFinish().then((ok) => { if (!ok) return; agentPaint(); toast(t('ag_or_ok')); panel.hidden = false; $('#agOn').checked = true; $('#agModel').value = agentConf().model; }).catch(() => toast('OpenRouter sign-in failed'));
  $('#agBtn').onclick = () => { const open = panel.hidden; panel.hidden = !open; $('#agBtn').setAttribute('aria-expanded', String(open));
    if (open) { const c = agentConf(); $('#agOn').checked = c.on; $('#agKey').value = c.key; $('#agModel').value = c.model; } };
  $('#agSave').onclick = () => { const key = $('#agKey').value.trim(); setAgentConf({ on: $('#agOn').checked, key, model: $('#agModel').value.trim() || c0.model });
    panel.hidden = true; $('#agBtn').setAttribute('aria-expanded', 'false'); agentPaint(); if (agentConf().on && S.m && !S.m.agent) { agentFor = -1; agentSteer(S.m); } };
}
// LOOK starts the moment the photo is in, while OpenCV measures: the network wait hides behind the on-device work.
let early = null;
async function startLook(tok) {
  const conf = agentConf(); if (!conf.on || !S.photo) return null;
  conf.replay = await demoReplies(S.hash); if (conf.via === 'replay' && !conf.replay) return null;
  if (tok !== measTok) return null;
  return { conf, res: agentLook(smallJpeg(S.photo), null, conf) };
}
const DEMO_HASH = '5600013e386e6ede0fb5e08f2bb85a9e6e55cebff8a25a01a0a8d25645f873c8';   // the sample with recorded agent answers
const agentWill = () => agentConf().on && !(agentConf().via === 'replay' && S.hash !== DEMO_HASH);
async function agentSteer(m0, quietFallback = () => {}) {
  const e = early && early.tok === measTok ? await early.p : null; early = null;
  let conf = e?.conf || agentConf(); if (!conf.on || !S.photo || !S.img || agentFor === measTok) return quietFallback();
  if (!e) { conf.replay = await demoReplies(S.hash); if (conf.via === 'replay' && !conf.replay) return quietFallback(); }   // keyless: only the samples with recorded answers
  if (agentFor === measTok) return;
  const tok = measTok, t0 = performance.now(), stale = () => tok !== measTok; agentFor = tok;
  const W = S.img.width, H = S.img.height, oursOf = (m) => { const a = m?.ok ? adjInit(m) : null; return a ? { box: a.box, coin: a.coin } : null; };
  // the live trace: Look → Measure → Check (→ Fix → Check), each step marked as it finishes
  const steps = [], head = { html: '' };
  const trace = () => { $('#gate1').innerHTML = head.html + `<ol class="agtrace" aria-live="polite">${steps.map((x) => `<li class="${x.st}">${esc(x.txt)}</li>`).join('')}</ol>`; };
  const step = (txt) => { const x = { txt, st: 'run' }; steps.push(x); trace(); return x; };
  const fin = (x, st, txt) => { x.st = st; if (txt) x.txt = txt; trace(); };
  let cost = null, calls = 0, fixed = new Set(), lastOk = null, laid = true;
  const tail = () => `${conf.used_replay ? t('ag_replay') + ' · ' : ''}${calls} ${t('ag_calls')} · ${cost?.inr != null ? `₹${cost.inr}` : `${(cost?.tokens_in || 0) + (cost?.tokens_out || 0)} tokens`} · ${((performance.now() - t0) / 1000).toFixed(1)} s`;
  const record = (why) => ({ model: conf.model, via: conf.used_replay ? 'replay' : conf.via, why, calls, steps: steps.map((x) => `${x.txt}:${x.st}`), ms: Math.round(performance.now() - t0), ...cost });

  let x = step(t('ag_look')), ours = oursOf(m0);
  const res = e ? await e.res : await agentLook(smallJpeg(S.photo), ours && { coin_box_2d: toN({ x0: ours.coin.cx - ours.coin.r, y0: ours.coin.cy - ours.coin.r, x1: ours.coin.cx + ours.coin.r, y1: ours.coin.cy + ours.coin.r }, W, H), item_box_2d: toN(ours.box, W, H), kind: m0.kind }, conf);
  if (stale() || S.m !== m0) return;
  if (res.error || !res.look) { steps.length = 0; $('#gate1').innerHTML = ''; console.warn('agent off', res.error); quietFallback(); return; }   // on-device result stands, said once   // on-device result stands, quietly
  calls++; cost = addCost(cost, res.cost); fin(x, 'ok'); laid = res.look.laid_ok; if (res.replay) conf.used_replay = true;
  let plan = agentPlan(res.look, ours, m0, W, H);
  if (plan.action === 'retake') { S.m = { ...m0, agent: record(plan.why) }; ledger(); head.html = verdictHTML('warn', t('retake'), esc(`${plan.why} · ${tail()}`)); trace(); say(plan.why); return; }
  if (plan.action === 'keep') { S.m = { ...m0, agent: record('agrees') }; ledger(); head.html = verdictHTML('ok', t('ag_ok'), esc(tail())); trace(); say(`${t('ag_ok')}. ${spoken(S.m)}`); return; }
  // MEASURE from the agent's hints, CHECK the drawn outline, FIX at most once more
  for (let round = 0; plan.action === 'remeasure' && round < 2; round++) {
    plan.why.split(',').forEach((w) => fixed.add(w));
    x = step(round ? t('ag_fix') : t('ag_measure'));
    if (plan.kind && !S.kind) S.kind = plan.kind;
    const before = S.m;
    S.adj = { on: true, box: plan.box, coin: plan.coin, tap: plan.tap, agent: true };
    await runMarked(); if (stale()) return; adjSet(false);
    if (!S.m?.ok) { fin(x, 'bad'); if (before?.ok) { afterMeasure(before, true); S.m = before; } trace(); break; }
    S.m = { ...S.m, surface: S.m.surface === 'marked' ? 'agent' : S.m.surface }; fin(x, 'ok'); lastOk = null;
    if (!AGENT.check) { lastOk = true; break; }   // one call is enough: the model's boxes already steered this measurement
    x = step(t('ag_check'));
    const c = await agentCheck(overlayJpeg(S.photo, S.m.overlay), conf); if (stale()) return;
    if (c.error || !c.look) { fin(x, 'bad'); break; }
    calls++; cost = addCost(cost, c.cost); if (c.replay) conf.used_replay = true;
    plan = checkPlan(c.look, oursOf(S.m), S.m, W, H);
    if (plan.action === 'done') { fin(x, 'ok'); lastOk = true; break; }
    fin(x, 'fix', `${t('ag_check')}: ${plan.problem || plan.why.split(',').map((w) => t(`ag_${w}`)).join(', ')}`); lastOk = false;
  }
  const m1 = S.m; if (!m1?.ok) return;
  S.m = { ...m1, agent: record([...fixed].join(',') + (lastOk ? ',checked' : '')) }; ledger(); showChips($('#mChips'), S.m, false); arShow();
  const what = [...fixed].map((w) => t(`ag_${w}`)).join(', '), spread = laid === false && /^(top|bottom)$/.test(m1.kind) ? ` ${t('ag_spread')}.` : '';
  if (lastOk === false) { head.html = verdictHTML('warn', t('ag_unsure'), esc(tail())); trace(); adjSet(true, t('checkol')); say(t('ag_unsure')); return; }
  head.html = verdictHTML('ok', `${t('ag_fixed')}: ${what}`, esc(tail() + spread)); trace();
  say(`${t('ag_fixed')}. ${spoken(S.m)}`);
}
// AR + coin (phones with ARCore): two independent rulers, fused by default. Where immersive AR is missing the coin
// stands alone. WebXR needs a tap to start, so after each measurement the main button becomes "Confirm with AR".
let arOk = false;
function arPlan(m) {
  if (!m?.ok) return null; const g = m.measures || {};
  if (m.kind === 'top' && g.chest_cm && g.length_cm) return [{ key: 'chest_cm', label: t('m_chest'), a: t('ar_c1'), b: t('ar_c2'), coin: g.chest_cm }, { key: 'length_cm', label: t('m_length'), a: t('ar_l1'), b: t('ar_l2'), coin: g.length_cm }];
  if (m.kind === 'bottom' && g.waist_cm && g.length_cm) return [{ key: 'waist_cm', label: t('m_waist'), a: t('ar_w1'), b: t('ar_w2'), coin: g.waist_cm }, { key: 'length_cm', label: t('m_length'), a: t('ar_t1'), b: t('ar_t2'), coin: g.length_cm }];
  if (m.kind === 'flat' && m.length_cm && m.width_cm) return [{ key: 'long', label: t('len'), a: t('ar_a1'), b: t('ar_a2'), coin: Math.max(m.length_cm, m.width_cm) }, { key: 'short', label: t('wid'), a: t('ar_b1'), b: t('ar_b2'), coin: Math.min(m.length_cm, m.width_cm) }];
  return null;   // socks and other bent items: a straight AR ruler can't follow the curve
}
function arShow() {
  const on = arOk && !!arPlan(S.m) && !S.m?.ar;
  $('#arBtn').hidden = !on; $('#arWhy').hidden = !on; $('#next1').classList.toggle('ghost', on); $('#next1').classList.toggle('primary', !on);
}
async function runAR() {
  const m0 = S.m, plan = arPlan(m0); if (!plan) return;
  try { const { arMeasure, arFuse, applyFused } = await import('./ar.js'); const ui = $('#arUi'); ui.hidden = false;
    let ar = null; try { ar = await arMeasure(ui, plan); } finally { ui.hidden = true; }
    if (!ar || S.m !== m0) return;
    const f = arFuse(plan.map((p) => ({ key: p.key, label: p.label, coin: p.coin, ar: ar[p.key] })), m0.err_pct);
    const txt = f.rows.map((r) => `${r.label} ${r.ok ? r.fused : `AR ${r.ar} / ${r.coin}`}`).join(' · ');
    const rec = { ok: f.ok, rows: f.rows.map(({ key, coin, ar: a, fused }) => ({ key, coin, ar: a, fused })) };
    const flags = (m0.flags || []).filter((x) => x.id !== 'ar_mismatch');
    S.m = f.ok ? { ...applyFused(m0, f), ar: rec, flags }
      : { ...m0, ar: rec, flags: [...flags, { id: 'ar_mismatch', sev: 2, why: `AR and the coin disagree (${txt} cm). One of them is off: retake with the coin flat and fully visible.` }] };
    S.v = null; S.receipt = null; S.listing = null;
    drawShot(1, S.photo, S.m, false); showChips($('#mChips'), S.m, true); arShow();
    $('#gate1').innerHTML = verdictHTML(f.ok ? 'ok' : 'warn', f.ok ? `${t('arfused')}: ±${S.m.err_pct}%` : t('ardis'), esc(f.ok ? `${txt} cm` : txt)); cue(f.ok ? 'ok' : 'bad');
    say(f.ok ? `${t('aragree')}. ${txt} cm` : t('ardis'));
  } catch (e) { console.warn('AR failed', e); $('#arUi').hidden = true;
    // AR is only a second ruler: the coin result above stays. Say why it did not start, and what to do.
    const denied = e?.name === 'NotAllowedError' || e?.name === 'SecurityError';
    if (!denied) { arOk = false; arShow(); }
    $('#gate1').innerHTML = verdictHTML('warn', t(denied ? 'ar_denied' : 'ar_fail'), esc(t(denied ? 'ar_denied_how' : 'ar_fail_how')));
  }
}
function initAdjust() {
  initAgent();
  $('#topBtn').onclick = () => { const on = $('#topBtn').getAttribute('aria-pressed') !== 'true'; $('#topBtn').setAttribute('aria-pressed', String(on)); if (on) drawTop(); else $('#topFig').hidden = true; };
  import('./ar.js').then((a) => a.arSupported()).then((ok) => { arOk = ok; arShow(); }).catch(() => {});
  $('#arBtn').onclick = runAR;
  const svg = $('#adj1'); let drag = null;
  const pt = (e) => { const p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY; return p.matrixTransform(svg.getScreenCTM().inverse()); };
  svg.addEventListener('pointerdown', (e) => {
    const h = e.target.dataset?.h; if (!h || !S.adj?.on) return;
    e.preventDefault(); svg.setPointerCapture(e.pointerId); const p = pt(e);
    drag = { h, p0: p, box: { ...S.adj.box }, coin: { ...S.adj.coin }, moved: false };
  });
  svg.addEventListener('pointermove', (e) => {
    if (!drag) return; const p = pt(e), dx = p.x - drag.p0.x, dy = p.y - drag.p0.y, a = S.adj, W = S.img.width, H = S.img.height;
    if (Math.hypot(dx, dy) > 3 / fitScale($('#ov1'))) drag.moved = true; if (!drag.moved) return;
    const b = { ...drag.box }, c = { ...drag.coin };
    if (drag.h === 'move') { b.x0 += dx; b.x1 += dx; b.y0 += dy; b.y1 += dy; }
    if (drag.h[0] === 't') b.y0 = drag.box.y0 + dy; if (drag.h[0] === 'b') b.y1 = drag.box.y1 + dy;
    if (drag.h[1] === 'l') b.x0 = drag.box.x0 + dx; if (drag.h[1] === 'r') b.x1 = drag.box.x1 + dx;
    if (drag.h === 'cmove') { c.cx += dx; c.cy += dy; }
    if (drag.h === 'cr') c.r = Math.max(6, Math.hypot(p.x - c.cx, p.y - c.cy));
    a.box = { x0: clamp(b.x0, 0, W), y0: clamp(b.y0, 0, H), x1: clamp(b.x1, 0, W), y1: clamp(b.y1, 0, H) }; a.coin = c; a.touched = true;
    adjDraw(); adjLive();
  });
  const up = (e) => {
    if (!drag) return; const d = drag; drag = null;
    // a tap (no drag) inside the box marks a spot on the item: the cut-out keeps what is connected to it
    if (!d.moved && d.h === 'move') { S.adj.tap = pt(e); S.adj.touched = true; }
    adjDraw(); remeasureMarked();
  };
  svg.addEventListener('pointerup', up); svg.addEventListener('pointercancel', up);
  $('#thickIn').addEventListener('change', (e) => { if (e.target.files[0]) addThickPhoto(e.target.files[0]); e.target.value = ''; });
  $('#adjBtn').onclick = () => { const on = !S.adj?.on; adjSet(on); if (on) adjLive(); else if (S.m?.ok) { showChips($('#mChips'), S.m, false); } };
  window.addEventListener('resize', () => S.adj?.on && adjDraw());
}

// Let the browser paint (the photo and the scan line) before the measurement takes the main thread. The scan line is a
// transform animation, so it keeps moving on the compositor while OpenCV works.
const paintTick = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 40)));
let measTok = 0, sampleCacheP = null;
const sampleCache = () => (sampleCacheP = sampleCacheP || fetch('js/sample_cache.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({})));
async function runMeasure(src, gravity = null, frames = null) {
  const tok = ++measTok, shot = $('#shot1');
  if (src) {
    let ph; try { ph = await loadPhoto(src); } catch (e) { console.warn('photo not readable', e); if (tok === measTok) { toast(t('badphoto')); cue('bad'); } return; }
    const g = gravity || await sampleSensor(src); if (tok !== measTok) return;
    S.frames = frames; S.photo = ph.canvas; S.img = ph.imageData; S.imgFull = ph.full; S.coinHint = null; S.hash = ph.hash; S.gravity = g; S.kind = null; S.cropUrl = null;
  }
  if (!S.photo) return;
  // a new measurement makes the old check and the old proof stale
  S.v = null; S.receipt = null; S.listing = null; S.m = null; $('#peelOut').hidden = true;
  $('#st1').classList.add('has-photo'); $('#stage1').hidden = false; $('#gate1').innerHTML = ''; $('#mChips').innerHTML = ''; $('#kinds').hidden = true; $('#topFig').hidden = true;
  $('#next1').disabled = true; $('#next1').hidden = true; $('#peelBtn').disabled = true; $('#ov1').classList.remove('tapcoin');
  if (src) { S.adj = null; } if (S.adj) S.adj.on = false; adjDraw(); $('#adjHint').hidden = true; $('#adjRow').hidden = true;
  drawShot(1, S.photo, null); shot.classList.add('busy'); shot.style.setProperty('--h', `${Math.max(40, $('#ov1').clientHeight - 2)}px`); markDone();
  if (src && booted) { const y = $('#dots').getBoundingClientRect().top; window.scrollTo({ top: Math.max(0, scrollY + y - 64), behavior: calm() ? 'auto' : 'smooth' }); }
  early = src && agentWill() ? { tok, p: startLook(tok) } : null;
  let m;
  // Sample photos: the result this exact code gave on this exact photo (matched by its SHA-256) is shown at once and
  // labelled "saved run"; the agent still runs live. Any photo of the seller's own is always measured on the phone.
  const saved = src && typeof src === 'string' ? (await sampleCache())[S.hash] : null;
  if (saved && !S.coinHint && !S.kind) { await paintTick(); if (tok !== measTok) return; shot.classList.remove('busy'); afterMeasure({ ...structuredClone(saved), cached: true }, false, src); return; }
  try {
    const { cv } = await getCv(); await paintTick(); if (tok !== measTok) return;
    const im = S.imgFull || S.img, k = im.width / S.img.width;
    m = measure(cv, im, { coinMm: COINS[$('#coinSel').value].mm, ...(S.kind ? { kind: measKind(S.kind) } : {}), ...(S.gravity ? { gravity: S.gravity } : {}), ...(S.coinHint ? { coinHint: { x: S.coinHint.x * k, y: S.coinHint.y * k } } : {}) });
  } catch (e) { console.warn('measure failed', e); m = { ok: false, gate: 'error', reason: 'This photo could not be measured. Lay the item flat with the coin beside it and try again.' }; }
  if (tok !== measTok) return;
  shot.classList.remove('busy');
  afterMeasure(m, false, src);
  if (m.ok && S.frames?.length) burstRefine(m, tok);
}
// The viewfinder frames grabbed around the shutter are measured after the first answer is on screen; the numbers then
// settle to the median of photo and frames (see combineBurst). A frame that fails or reads another type is ignored.
async function burstRefine(m0, tok) {
  const { cv } = await getCv(); const res = [];
  for (const f of S.frames) {
    await paintTick(); if (tok !== measTok || S.m !== m0 || S.adj?.on) return;
    try { res.push(measure(cv, f, { coinMm: COINS[$('#coinSel').value].mm, kind: measKind(S.kind) || m0.kind, ...(S.gravity ? { gravity: S.gravity } : {}), noFallback: true })); } catch (_) { /* skip */ }
  }
  if (tok !== measTok || S.m !== m0 || S.adj?.on) return;
  const m = combineBurst(m0, res); if (m === m0) return;
  m.shape = m0.shape; S.m = m; drawShot(1, S.photo, S.m, false); showChips($('#mChips'), S.m, false); renderKinds();
}
// After any measurement, automatic or marked by hand: draw, read out, and decide what the seller sees next.
function afterMeasure(m, marked, src = null) {
  if (m.ok) m.shape = S.kind === 'round' ? 'round' : null;
  S.m = m; S.v = null; S.receipt = null; S.listing = null;
  drawShot(1, S.photo, S.m, !marked);
  $('#st1').classList.toggle('failed', !S.m.ok); $('#next1').hidden = !S.m.ok; $('#next1').disabled = !S.m.ok; $('#peelBtn').disabled = !S.m.ok;
  const hard = !S.m.ok && /^(blur|tilt|coin_small)$/.test(S.m.gate);
  if (!S.m.ok) {
    $('#gate1').innerHTML = verdictHTML('bad', hard || marked ? t('retake') : t('markit'), esc(S.m.reason)); cue('bad');
    const rescue = () => { if (!marked) say((hard ? t('retake') : t('markit')) + '. ' + S.m.reason);
      // anything but a blurred or steep photo can be rescued by marking it: open the handles right away
      if (!hard && !S.adj?.on) { adjSet(true, t('markit')); adjLive(); } };
    arShow(); if (!marked && !hard && agentWill()) { $('#gate1').innerHTML = ''; agentSteer(m, rescue); } else rescue();
    $('#adjRow').hidden = hard; $('#mChips').innerHTML = marked ? $('#mChips').innerHTML : '';
    if (S.step !== 1) openStep(1, false); markDone(); ledger(); return;
  }
  const cm = S.m.flags?.find((f) => f.id === 'coin_mismatch');
  $('#gate1').innerHTML = cm ? verdictHTML('warn', t('coinwrong'), esc(cm.why)) : '';
  showChips($('#mChips'), S.m, !marked); cue('ok'); renderKinds(); $('#adjRow').hidden = false; $('#thickBtn').hidden = S.m.kind !== 'flat' || !!S.m.thick; arShow(); if ($('#topBtn').getAttribute('aria-pressed') === 'true') drawTop();
  const check = S.m.flags?.some((f) => f.id === 'check_outline'), steer = !marked && agentWill();
  const handles = () => { if (check && !S.adj?.on) adjSet(true, t('checkol')); else if (!marked && !S.adj?.on && fixesHere(S.m) >= 2) adjSet(true, t('learned')); };
  if (!steer) handles();
  S.t.measure = S.m.ms;
  if (S.sampleSay) { renderSayings(); if (src) { $('#said').value = S.sampleSay; renderTokens(); } }
  markDone(); ledger();
  const talk = () => say(`${t('measured')}. ${spoken(S.m)}` + (check ? '. ' + t('checkol') : ''));
  if (steer) agentSteer(m, () => { handles(); talk(); }); else if (!marked) talk();
}

// what the voice says about a measurement: short, the way a person reads it out
function spoken(m) { return measureChips(m).slice(0, 3).map(([, v, l]) => (l.includes('"') ? `${t('size')} ${v}` : `${l.replace(/ ?cm$/, '')} ${v} cm`)).join(', '); }
const WEAR = new Set(['kurta', 'tshirt', 'shirt', 'dress', 'top', 'saree', 'scarf', 'bag', 'wallet', 'trousers']);
async function runPeel() {
  if (!S.m?.ok) return;
  if (!$('#said').value.trim() && S.sampleSay) $('#said').value = S.sampleSay;
  S.claims = parseClaims($('#said').value);
  openStep(3, false); $('#peelBtn').disabled = true; $('#peelProg').hidden = false; $('#peelOut').hidden = true; $('#peelStatus').textContent = '…'; $('#peelProg i').style.setProperty('--p', 0.04);
  const m0 = S.m; await paintTick();
  let aiOk = true, tiny = null;
  // 1 · Tiny garment model (a few MB, ~30 ms, runs in the OpenCV we already loaded).
  try { const { cv } = await getCv(); await loadTiny(cv); tiny = classifyTiny(cv, cropMasked(S.photo, S.m)); } catch (_) { tiny = null; }
  // 2 · CLIP (~90 MB once) only when a check needs it: a fabric claim, or the tiny model is unsure.
  // The tiny model knows clothing and bags only, so for a book or a box it has no say on the category.
  if (tiny && S.claims.category && !WEAR.has(S.claims.category)) tiny = { ...tiny, label: S.claims.category, score: 0, top: [], by: null };
  const needClip = !tiny || (tiny.score < 0.6 && WEAR.has(S.claims.category || 'kurta')) || !!S.claims.material;
  if (!needClip) {
    S.peel = { category: tiny, pattern: { label: null, score: 0, top: [] }, material: { label: null, score: 0, top: [] }, ms: tiny.ms, engine: 'tiny' };
  } else try {
    if (peelState.status !== 'ready') {
      $('#peelStatus').textContent = 'AI loading once · ~90 MB · then offline';
      const t0 = now();
      await Promise.race([loadPeel((p) => { $('#peelProg i').style.setProperty('--p', Math.max(0.04, p)); }), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 45000))]);
      S.t.aiLoad = Math.round(now() - t0);
    }
    $('#peelStatus').textContent = 'Checking the photo…'; $('#peelProg i').style.setProperty('--p', 1);
    const whole = await peel(cropCanvas(S.photo, S.m, 'whole'));
    const patch = await peel(cropCanvas(S.photo, S.m, 'patch'));
    const cat = tiny && tiny.score >= 0.6 ? tiny : whole.category;
    S.peel = { category: cat, pattern: whole.pattern, material: patch.material, ms: whole.ms + patch.ms + (tiny?.ms || 0), engine: cat === tiny ? 'tiny+clip' : 'clip' };
  } catch (e) {
    console.warn('CLIP step failed:', e?.message || e); peelState.status = 'idle';
    if (tiny) S.peel = { category: tiny, pattern: { label: null, score: 0, top: [] }, material: { label: null, score: 0, top: [] }, ms: tiny.ms, engine: 'tiny' };
    else { aiOk = false; S.peel = { category: { label: S.claims.category || 'item', score: 0, top: [] }, pattern: { label: 'solid', score: 0, top: [] }, material: { label: null, score: 0, top: [] }, ms: 0, engine: 'unavailable' }; }
  }
  $('#peelProg').hidden = true; $('#peelBtn').disabled = !S.m?.ok;
  if (S.m !== m0 || !S.m?.ok) return;   // the photo was changed while the AI was loading
  $('#peelOut').hidden = false;
  S.t.peel = S.peel.ms;
  const catTxt = S.peel.category.label === 'other' ? 'not clothing' : S.peel.category.label;
  const parts = S.peel.category.score ? [`${catTxt} ${pc(S.peel.category.score)}`] : [`${catTxt} (not a garment: category taken as said)`]; if (S.peel.material.label) parts.push(`${S.peel.material.label}-look ${pc(S.peel.material.score)}`); if (S.peel.pattern.label) parts.push(S.peel.pattern.label);
  const eng = S.peel.engine === 'tiny' ? 'our tiny garment model' : S.peel.engine === 'tiny+clip' ? 'our tiny garment model + CLIP for fabric' : 'CLIP ViT-B/32';
  $('#aiLine').textContent = aiOk ? `On-device AI (${eng}) saw: ${parts.join(' · ')} · ${S.peel.ms} ms` : 'The AI model could not load here, so only the code checks ran.';
  reverify(true);
}
const pc = (x) => `${Math.round(x * 100)}%`;

function reverify(announce) {
  const before = new Set((S.v?.flags || []).map((f) => f.id));
  S.receipt = null;   // the proof signs the listing: changed claims need a new one
  S.v = verify({ claims: S.claims, m: S.m, peel: S.peel });
  S.listing = buildListing({ claims: S.claims, m: S.m, v: S.v, peel: S.peel });
  renderClaims(before.size ? before : null, announce); renderListing();
  if (announce) {
    const lv = S.v.block ? 'bad' : S.v.flags.some((f) => f.sev >= 2) ? 'warn' : 'ok'; cue(lv);
    say(lv === 'ok' ? t('ok') : lv === 'warn' ? t('warn') : t('bad'));
    if (lv === 'ok') { const v = S.v; setTimeout(() => { if (S.v === v && S.step === 3 && !$('#view-sell').hidden) openStep(4); }, 1100); }
  }
  markDone(); ledger();
}
function renderAll() { renderClaims(null, false); renderListing(); }

// before: flag ids of the last check (rows whose flag just went away flash green). first: play the entrance.
function renderClaims(before, first) {
  const v = S.v, c = S.claims, m = S.m;
  const lv = v.block ? 'bad' : v.flags.some((f) => f.sev >= 2) ? 'warn' : 'ok';
  const nBad = v.flags.filter((f) => f.sev >= 2).length;
  $('#verdict3').innerHTML = verdictHTML(lv, lv === 'ok' ? t('ok') : lv === 'warn' ? t('warn') : t('bad'), nBad ? `${nBad} claim${nBad > 1 ? 's' : ''} ${nBad > 1 ? 'do' : 'does'} not match the photo` : 'Every claim matches the photo');
  if (!first) $('#verdict3 .verdict').classList.remove('stampin');
  const meter = $('#meter'); meter.dataset.lv = v.level; $('#meter .needle').style.setProperty('--p', `${v.score}%`);
  $('#riskNum').textContent = v.score; $('#riskLvl').textContent = v.level.toLowerCase();
  const flagBy = Object.fromEntries(v.flags.map((f) => [f.id, f]));
  const rows = [];
  const row = (ic, said, found, f, swatch, ids) => rows.push({ ic, said, found, f, swatch, ids });
  row('item', c.category || '—', S.peel?.category.score ? `AI: ${S.peel.category.label} ${pc(S.peel.category.score)}` : '', flagBy.category || flagBy.category_missing, null, ['category', 'category_missing']);
  if (c.material || flagBy.material_missing) row('fabric', `${c.material_pure ? 'pure ' : ''}${c.material || '—'}`, `${S.peel.material.label ? `AI: ${S.peel.material.label}-look · ` : ''}${Math.round((m.sheen || 0) * 100)}% shine`, flagBy.material || flagBy.purity || flagBy.material_missing, null, ['material', 'purity', 'material_missing']);
  if (c.size || v.sizeFit) row('shirt', `size ${c.size || '—'}`, v.isGarment ? `${m.body_width_cm} cm chest → ${v.sizeFit.size}` : `${m.length_cm} × ${m.width_cm} cm`, flagBy.size || flagBy.size_missing || flagBy.size_label, null, ['size', 'size_missing', 'size_label']);
  if (c.dims_cm) row('ruler', `${c.dims_cm.join(' × ')} cm`, `${m.length_cm} × ${m.width_cm} cm`, flagBy.dim0 || flagBy.dim1, null, ['dim0', 'dim1']);
  row('palette', c.colour || '—', `${v.colour}`, flagBy.colour, rgbCss(m), ['colour']);
  row('rupee', c.price ? `₹${c.price}` : '—', '', flagBy.price, null, ['price']);
  for (const f of v.flags.filter((x) => x.id.startsWith('m_'))) row('photo', t('photocheck'), `${m.tilt_deg}° · ${m.correction || 'coin'}`, f, null, []);
  $('#claimRows').innerHTML = rows.map((r, i) => {
    const s = r.f ? `s${r.f.sev}` : 'ok', glyph = r.f ? (r.f.sev >= 3 ? '✕' : '!') : '✓';
    const fixed = !r.f && before && r.ids.some((id) => before.has(id));
    return `<li class="${s}${fixed ? ' flash' : ''}" style="--d:${(0.12 + i * 0.07).toFixed(2)}s"><span class="ci">${r.swatch ? `<span class="swatch" style="background:${r.swatch}"></span>` : icon(r.ic)}</span>
      <div><div class="cs">${r.f && r.f.sev >= 2 ? `<s>${esc(r.said)}</s>` : esc(r.said)}</div>${r.found ? `<div class="cf">${esc(r.found)}</div>` : ''}${r.f ? `<div class="cw">${esc(r.f.why)}</div>` : ''}</div>
      <div class="st"><span class="dot ${s}">${glyph}</span>${r.f?.fix ? `<button class="fix" type="button" data-i="${i}">${icon('wand')}${esc(t('fix'))}</button>` : ''}</div></li>`;
  }).join('');
  $('#claimRows').classList.toggle('go', !!first && !before);
  $$('#claimRows .fix').forEach((b) => (b.onclick = () => { S.claims = applyFixes(S.claims, [rows[+b.dataset.i].f]); reverify(true); }));
  $('#fixAll').disabled = !v.flags.some((f) => f.fix); $('#fixAll').hidden = !v.flags.some((f) => f.fix);
  $('#next3').disabled = v.block;
}

function renderListing(fresh = false) {
  const L = S.listing, m = S.m, v = S.v, R = S.receipt;
  S.cropUrl = S.cropUrl || cropCanvas(S.photo, m, 'whole', 900).toDataURL('image/jpeg', 0.85);
  const facts = [
    ['ruler', v.isGarment ? `<b>${m.body_width_cm}</b> cm chest · <b>${m.garment_length_cm}</b> cm long` : `<b>${m.length_cm} × ${m.width_cm}</b> cm`],
    [null, esc(L.colour || ''), rgbCss(m)],
    ...(L.material ? [['fabric', esc(L.material)]] : []),
  ];
  const sizes = L.sizeChart ? `<div class="sizes">${L.sizeChart.map((s) => `<span class="${s.you ? 'you' : ''}">${s.size}<small>${s.flat_cm}</small></span>`).join('')}</div>` : '';
  $('#listingOut').innerHTML = `<div class="pcard"><div class="pimg"><img src="${S.cropUrl}" alt="">${R ? `<div class="stamp${fresh ? ' thunk' : ''}">Measured <b>${esc(R.code)}</b></div>` : ''}</div>
    <div class="pbody"><h3>${esc(L.titleEn)}</h3>${getLang() === 'hi' ? `<div class="hi">${esc(L.titleHi)}</div>` : ''}${L.price ? `<div class="price">₹${esc(L.price)}</div>` : ''}
    <div class="facts">${facts.map(([ic, txt, sw]) => `<div class="fact">${sw ? `<span class="swatch" style="background:${sw}"></span>` : icon(ic)}<span>${txt}</span></div>`).join('')}</div>${sizes}</div></div>
    ${R ? `<div class="proof${fresh ? ' unroll' : ''}"><div class="qr" id="qr"></div><div class="pt"><span class="lbl">Proof of Measure</span><div class="code">${esc(R.code)}</div><a href="${productLink()}" target="_blank" rel="noopener">Buyer page ↗</a></div></div>` : ''}
    <div class="listing-actions">${R ? `<button class="btn primary xl" id="shareBtn" type="button">${icon('send')}<span>${esc(t('share'))}</span></button>`
      : `<button class="btn sun xl" id="pubBtn" type="button" ${v.block ? 'disabled' : ''}>${icon('seal')}<span>${esc(t('pub'))}</span></button>`}<button class="btn" id="csvBtn" type="button">${icon('down')}CSV</button><button class="btn" id="jsonBtn" type="button">${icon('down')}JSON</button></div>
    ${R ? `<div class="after-pub"><button class="btn link" id="newBtn" type="button">${esc(t('newl'))}</button></div>` : ''}`;
  if (R) { qrInto($('#qr'), productLink()); $('#shareBtn').onclick = shareProof; $('#newBtn').onclick = newListing; } else $('#pubBtn').onclick = publish;
  $('#csvBtn').onclick = () => download('coinpeel_listing.csv', toCSV(L, R), 'text/csv');
  $('#jsonBtn').onclick = () => download('coinpeel_listing.json', JSON.stringify({ listing: L, measurement: { ...m, overlay: undefined }, claims: S.claims, peel: S.peel, receipt: R }, null, 2), 'application/json');
}
const productLink = () => `${location.origin}${location.pathname}#p-${encodeReceipt(S.receipt)}`;
let publishing = false;
async function publish() {
  if (S.receipt || publishing || !S.v || S.v.block) return; publishing = true;
  try {
    const v = S.v, r = await makeReceipt({ m: S.m, listing: S.listing, photoHash: S.hash, coinLabel: COINS[$('#coinSel').value].label });
    if (S.v !== v) return;   // the claims changed while the proof was being signed
    S.receipt = r;
    try { localStorage.setItem('cp_last', encodeReceipt(S.receipt)); } catch (_) { /* fine */ }
    renderListing(true); markDone(); cue('ok'); say(t('s4say')); ledger();
  } finally { publishing = false; }
}
// Hand the buyer page (with the proof inside the link) to WhatsApp or any other app; copy the link where sharing is missing.
async function shareProof() {
  const url = productLink(), title = S.listing.titleEn;
  if (navigator.share) { try { await navigator.share({ title, text: `${title} · Proof of Measure ${S.receipt.code}`, url }); return; } catch (e) { if (e?.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(url); toast(`✓ ${t('copied')}`); } catch (_) { toast(S.receipt.code); }
}
function qrInto(node, text) {
  if (!window.qrcode) return;
  const q = window.qrcode(0, 'L'); q.addData(text); q.make(); node.innerHTML = q.createSvgTag({ cellSize: 3, margin: 1, scalable: true });
}
function download(name, text, type) { const a = document.createElement('a'), u = URL.createObjectURL(new Blob([text], { type })); a.href = u; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000); }

async function runCloud() {
  const key = $('#apiKey').value.trim(); if (!key) { toast('Add your API key first'); return; }
  try { localStorage.setItem('cp_key', key); } catch (_) { /* fine */ }
  const out = $('#cloudOut'); out.hidden = false; out.textContent = '…';
  try {
    const t0 = now(); const r = await cloudPeel({ provider: $('#prov').value, key, jpegDataUrl: jpegDataUrl(S.photo), said: $('#said').value });
    S.t.cloud = Math.round(now() - t0); out.textContent = JSON.stringify(r, null, 2);
    if (r.material_look && r.material_look !== 'unknown') { S.peel.material = { label: r.material_look, score: Math.max(0.6, r.confidence || 0.6), top: [], cloud: r.engine }; reverify(true); }
  } catch (e) { out.textContent = 'Cloud check failed: ' + e.message; }
}

function initMic() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition; const b = $('#micBtn');
  if (!SR) { b.onclick = () => { $('#said').focus(); toast('Type instead: speech input is not available in this browser'); }; return; }
  let rec = null;
  b.onclick = () => {
    if (rec) { rec.stop(); return; }
    speechSynthesis?.cancel();
    rec = new SR(); rec.lang = LANGS[getLang()].speech; rec.interimResults = true; rec.continuous = false;
    b.setAttribute('aria-pressed', 'true'); $('#micLbl').textContent = t('listening');
    rec.onresult = (e) => { let s = ''; for (const r of e.results) s += r[0].transcript; $('#said').value = s; stale(); $('#peelBtn').disabled = !S.m?.ok; renderTokens(); };
    rec.onend = () => { rec = null; b.setAttribute('aria-pressed', 'false'); $('#micLbl').textContent = t('speak'); if ($('#said').value.trim() && S.m?.ok && S.step === 2 && !$('#view-sell').hidden) runPeel(); };
    rec.onerror = (e) => toast('Mic: ' + e.error);
    rec.start();
  };
}

// ---------------- live camera with a coin guide and a level ----------------
let camTarget = null, stream = null;
function initCamera() {
  // "Tap the coin": when the coin was not found, a tap on the photo tells the measurement where to look.
  $('#ov1').addEventListener('click', (e) => {
    const c = e.currentTarget; if (!c.classList.contains('tapcoin') || !S.img) return;
    const r = c.getBoundingClientRect(), k = Math.min(r.width / c.width, r.height / c.height);
    S.coinHint = { x: clamp((e.clientX - r.left - (r.width - c.width * k) / 2) / k, 0, c.width), y: clamp((e.clientY - r.top - (r.height - c.height * k) / 2) / k, 0, c.height) };
    runMeasure(null, S.gravity);
  });
  $('#camBtn').onclick = () => openCamera((blob, g, fr) => runMeasure(blob, g, fr), 'camBtn');
  $('#camBtn2').onclick = () => openCamera((blob, g) => runBuyer(blob, g), 'camBtn2');
  $('#camIn').addEventListener('change', (e) => { if (e.target.files[0]) { S.sampleSay = null; runMeasure(e.target.files[0]); } e.target.value = ''; });
  $('#camIn2').addEventListener('change', (e) => { if (e.target.files[0]) runBuyer(e.target.files[0]); e.target.value = ''; });
  if (!liveCamOk()) nativeCamera();
  $('#camClose').onclick = closeCamera;
  $('#shutter').onclick = () => shoot();
}
// Sample photos are simulated camera shots: their truth.json carries the level-sensor reading the camera would record.
let sampleTruth = null;
async function sampleSensor(src) {
  if (typeof src !== 'string' || !src.startsWith('samples/demo/')) return null;
  try { sampleTruth = sampleTruth || await (await fetch('samples/demo/truth.json')).json(); } catch (_) { return null; }
  return sampleTruth.find((t) => src.endsWith(t.file))?.sensor || null;
}
// Phone level sensor -> which way is down, in the camera's own coordinates (x right, y down, z out of the back lens).
// W3C DeviceOrientation: beta = front-back tilt, gamma = left-right tilt. The measurement only uses this when it agrees
// with the coin, so a wrong reading can never make a size worse: it falls back to the coin.
let ori = null, levelSince = 0, shooting = false;
function gravityFromOri(o) {
  if (!o || o.beta == null || o.gamma == null) return null;
  const b = o.beta * Math.PI / 180, g = o.gamma * Math.PI / 180;
  let v = [Math.sin(g) * Math.cos(b), Math.sin(b), Math.cos(g) * Math.cos(b)];
  const a = ((screen.orientation?.angle ?? window.orientation ?? 0) * Math.PI) / 180; // landscape: rotate into the image frame
  if (a) v = [v[0] * Math.cos(a) + v[1] * Math.sin(a), -v[0] * Math.sin(a) + v[1] * Math.cos(a), v[2]];
  return v;
}
async function shoot() {
  if (shooting) return; shooting = true;
  const g = gravityFromOri(ori);
  // Real-phone finding: the video stream is often only 1280x720, so a coin at t-shirt distance was ~20 px and got lost.
  // Ask the camera for a real still photo (full sensor resolution) where the browser allows it; else grab the frame.
  // burst: two viewfinder frames just before the still (≤1600 px: enough for the coin, quick to measure)
  const frames = [];
  for (let i = 0; i < 2; i++) { try { const v = $('#camV'); if (!v.videoWidth) break; const k = Math.min(1, 1600 / Math.max(v.videoWidth, v.videoHeight)), c = document.createElement('canvas');
    c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k); const x = c.getContext('2d'); x.drawImage(v, 0, 0, c.width, c.height); frames.push(x.getImageData(0, 0, c.width, c.height)); } catch (_) { break; }
    await new Promise((r) => setTimeout(r, 140)); }
  let blob = null;
  try { const tr = stream?.getVideoTracks()[0]; if (tr && 'ImageCapture' in window) { const ic = new ImageCapture(tr); const caps = await ic.getPhotoCapabilities().catch(() => null);
    blob = await ic.takePhoto(caps?.imageWidth?.max ? { imageWidth: caps.imageWidth.max, imageHeight: caps.imageHeight.max } : {}); } } catch (e) { console.warn('still photo unavailable, using the video frame', e); blob = null; }
  if (!blob) { const v = $('#camV'); if (!v.videoWidth) { shooting = false; return; } const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight; c.getContext('2d').drawImage(v, 0, 0);
    blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.92)); }
  const cb = camTarget; closeCamera(); shooting = false; if (blob) cb?.(blob, g, frames);
}
// Live viewfinder (level bubble, auto-shoot) needs camera access in a top-level secure page. Inside an embed (the claude.ai
// preview) or without permission, the Camera button becomes the phone's own camera app instead: a file input with capture.
function liveCamOk() {
  try { const fp = document.permissionsPolicy || document.featurePolicy; if (fp && !fp.allowsFeature('camera')) return false; } catch (_) { /* old browser */ }
  let top = true; try { top = window.top === window.self; } catch (_) { top = false; }
  return !!(navigator.mediaDevices?.getUserMedia) && window.isSecureContext && top;
}
function nativeCamera() { for (const b of ['camBtn', 'camBtn2']) { $('#' + b).hidden = true; $('#' + b + 'L').hidden = false; } }
async function openCamera(cb, which) {
  if (!liveCamOk()) { nativeCamera(); $('#' + (which === 'camBtn2' ? 'camIn2' : 'camIn')).click(); return; }
  try { if (typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission) await DeviceOrientationEvent.requestPermission(); } catch (_) { /* level sensor optional */ }
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 4096 }, height: { ideal: 3072 } }, audio: false });
  } catch (e) { console.warn('live camera refused', e); nativeCamera(); toast?.(t('camRetry')); return; }
  camTarget = cb; ori = null; levelSince = 0; $('#cam').hidden = false; $('#cam').classList.remove('level'); $('#shutter').style.setProperty('--hold', 0); const v = $('#camV'); v.srcObject = stream; await v.play();
  const fitFrame = () => { if (!v.videoWidth) return; const f = $('#camFrame'); f.style.setProperty('--ar', `${v.videoWidth}/${v.videoHeight}`); f.style.setProperty('--arn', String(v.videoWidth / v.videoHeight)); };
  fitFrame(); v.onloadedmetadata = fitFrame; v.onresize = fitFrame;
  $('#camHint').textContent = t('s1'); say(t('s1say'));
  window.addEventListener('deviceorientation', onTilt);
}
// Level bubble + auto-shoot: hold the phone flat (within 3°) for 0.7 s and the photo takes itself.
function onTilt(e) {
  if (e.beta == null || e.gamma == null) return;   // laptops fire one empty reading: that is not "level"
  ori = { beta: e.beta, gamma: e.gamma };
  const bx = clamp(e.gamma, -15, 15), by = clamp(e.beta, -15, 15);
  const tilt = Math.hypot(e.beta, e.gamma), flat = tilt < 3;
  const d = $('#tiltDot'); d.style.setProperty('--tx', `${bx}px`); d.style.setProperty('--ty', `${by}px`); d.style.setProperty('--tc', flat ? '#7be3a4' : tilt < 10 ? '#eaa91f' : '#ff7a5c');
  $('#camHint').textContent = flat ? t('level') : tilt < 10 ? t('almost') : t('s1'); $('#cam').classList.toggle('level', flat);
  const now2 = performance.now(), sh = $('#shutter');
  if (!flat) { levelSince = 0; sh.style.setProperty('--hold', 0); return; }
  if (!levelSince) levelSince = now2;
  sh.style.setProperty('--hold', Math.min(1, (now2 - levelSince) / 700).toFixed(2));   // the ring fills while you hold steady
  if (now2 - levelSince > 700 && !shooting && stream) { cue('ok'); shoot(); }
}
function closeCamera() { stream?.getTracks().forEach((tr) => tr.stop()); stream = null; $('#cam').hidden = true; window.removeEventListener('deviceorientation', onTilt); }

function ledger() {
  const s = S.t, ms = (x) => (x == null ? '—' : `${x} ms`);
  const ag = S.m?.agent, saved = S.m?.cached ? ' (saved agent-checked run on this sample)' : '';
  $('#ledger').innerHTML = `<span>Measured in <b>${ms(s.measure)}</b>${saved}</span><span>AI check <b>${ms(s.peel)}</b> on this phone</span><span><b>${ag?.calls || 0}</b> server calls${ag ? ` (agent: ${esc(String(ag.model).split('/').pop().replace(':free', ''))})` : ''}</span><span><b>₹${(ag?.inr || 0).toFixed(2)}</b> per listing</span>`;
}

// ---------------- BUYER: product, Fit Twin, Doorstep ----------------
const B = { receipt: null, mode: 'fit', linked: null, last: null };
let demoP = null;
function demoReceipt() {   // measured once, then reused: switching tabs must not re-measure the demo kurta
  return (demoP = demoP || (async () => {
    const { cv } = await getCv(); const ph = await loadPhoto('samples/demo/kurta_indigo.jpg'); const g = await sampleSensor('samples/demo/kurta_indigo.jpg');
    const m = measure(cv, ph.imageData, { coinMm: 27, ...(g ? { gravity: g } : {}) });
    const claims = parseClaims('Indigo cotton kurta, size M, 3 pieces, Rs 699');
    const v = verify({ claims, m, peel: null }); const listing = buildListing({ claims, m, v, peel: null });
    return makeReceipt({ m, listing, photoHash: ph.hash, coinLabel: '₹10 coin' });
  })().catch((e) => { demoP = null; throw e; }));
}
// A receipt arrives inside a link, so it is untrusted: check its shape before anything is drawn from it.
function cleanReceipt(r) {
  const num = (x) => typeof x === 'number' && Number.isFinite(x), numOrNull = (x) => x == null || num(x), strOrNull = (x) => x == null || typeof x === 'string';
  if (!r || typeof r !== 'object' || typeof r.code !== 'string' || !/^CP-[0-9A-F]{4}-[0-9A-F]{4}$/.test(r.code)) return null;
  if (![r.L, r.W, r.e].every(num) || ![r.B, r.GL, r.p].every(numOrNull) || ![r.ti, r.th, r.s, r.mat, r.cat, r.c].every(strOrNull)) return null;
  if (!Array.isArray(r.col) || r.col.length !== 3 || !r.col.every(num)) return null;
  if (!Array.isArray(r.o) || r.o.length < 3 || r.o.length > 400 || !r.o.every((q) => Array.isArray(q) && q.length === 2 && q.every(num))) return null;
  return r;
}
let buyerTok = 0;
async function showBuyer(mode, enc) {
  const tok = ++buyerTok; B.mode = mode; B.last = null; let r = null;
  if (enc) { try { r = cleanReceipt(decodeReceipt(enc)); } catch (_) { r = null; } if (r) B.linked = r; else toast('This proof link is damaged. Showing the demo item.'); }
  if (!r && B.linked) r = B.linked;   // opened from a seller's link: Fit and Doorstep both stay on that item
  if (!r) { try { const last = localStorage.getItem('cp_last'); if (last) r = cleanReceipt(decodeReceipt(last)); } catch (_) { /* fine */ } }
  $('#bIcon').innerHTML = icon(mode === 'door' ? 'door' : 'shirt'); $('#bH').textContent = t(mode === 'door' ? 'door' : 'fit');
  $('#bSay').innerHTML = icon('sound'); $('#bSay').onclick = () => say(t(mode === 'door' ? 'doorsay' : 'fitsay'), true);
  const list = BUYER_SAMPLES[mode === 'door' ? 'door' : 'fit'];
  $('#bSamples').innerHTML = list.map((s, i) => `<button type="button" data-i="${i}"><img src="${s.file.replace('samples/demo/', 'samples/demo/thumbs/')}" alt="" loading="lazy"><span class="play"></span>${s.label}</button>`).join('');
  $$('#bSamples button').forEach((b) => (b.onclick = () => runBuyer(list[+b.dataset.i].file)));
  $('#stage2').hidden = true; $('#buyerTool').classList.remove('has-photo'); $('#bResult').innerHTML = ''; $('#gate2').innerHTML = ''; $('#bChips').innerHTML = '';
  if (!r) { if (!B.receipt) $('#productCard').innerHTML = `<div class="pcard"><div class="pbody"><span class="lbl">${esc(t('measuring'))}…</span></div></div>`; try { r = await demoReceipt(); } catch (e) { console.warn(e); return; } }
  if (tok !== buyerTok) return;
  B.receipt = r; await renderProduct(r);
  if (tok === buyerTok) say(t(mode === 'door' ? 'doorsay' : 'fitsay'));
}
async function renderProduct(r) {
  const ok = (await codeOf(r)) === r.code;
  const svg = silhouetteSVG([{ o: r.o, colour: '#171a3d', fill: `lab(${+r.col[0]}% ${+r.col[1]} ${+r.col[2]})` }]);
  $('#productCard').innerHTML = `<div class="pcard"><div class="pimg">${svg}<div class="stamp">Measured <b>${esc(r.code)}</b></div></div>
    <div class="pbody"><h3>${esc(r.ti)}</h3>${getLang() === 'hi' && r.th ? `<div class="hi">${esc(r.th)}</div>` : ''}${r.p ? `<div class="price">₹${esc(r.p)}</div>` : ''}
    <div class="facts"><div class="fact">${icon('ruler')}<span>${r.g ? `<b>${esc(r.B)}</b> cm chest · <b>${esc(r.GL)}</b> cm` : `<b>${esc(r.L)} × ${esc(r.W)}</b> cm`}</span></div>${r.s ? `<div class="fact">${icon('shirt')}<span>Size <b>${esc(r.s)}</b></span></div>` : ''}${r.mat ? `<div class="fact">${icon('fabric')}<span>${esc(r.mat)}</span></div>` : ''}</div>
    <span class="verify ${ok ? 'ok' : 'bad'}">${ok ? '✓ Proof of Measure intact' : '✕ numbers were changed after measuring'}</span></div></div>`;
}
function silhouetteSVG(items) {
  const aligned = items.map((it) => ({ ...it, pts: alignOutline(it.o, it.axis) }));
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const a of aligned) for (const [x, y] of a.pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const pad = 20, coinR = 13.5; const W = x1 - x0 + 2 * pad + 60, H = y1 - y0 + 2 * pad;
  const polys = aligned.map((a, i) => `<polygon points="${a.pts.map(([x, y]) => `${(x - x0 + pad).toFixed(1)},${(y - y0 + pad).toFixed(1)}`).join(' ')}" fill="${a.fill || 'none'}" fill-opacity="${a.fill ? 0.85 : 0}" stroke="${a.colour}" stroke-width="${Math.max(W, H) / 150}" stroke-linejoin="round" ${i ? 'class="d2" pathLength="1"' : ''}/>`).join('');
  return `<svg class="silhouette" viewBox="0 0 ${W.toFixed(0)} ${H.toFixed(0)}" role="img" aria-label="measured outline">${polys}<circle cx="${(W - 30).toFixed(0)}" cy="${(H - pad - coinR).toFixed(0)}" r="${coinR}" fill="#b98a2e"/><circle cx="${(W - 30).toFixed(0)}" cy="${(H - pad - coinR).toFixed(0)}" r="${coinR * 0.68}" fill="#c6c9d1"/></svg>`;
}
function alignOutline(o, axis) {
  const n = o.length; const mx = o.reduce((s, p) => s + p[0], 0) / n, my = o.reduce((s, p) => s + p[1], 0) / n;
  let sxx = 0, syy = 0, sxy = 0; for (const [x, y] of o) { sxx += (x - mx) ** 2; syy += (y - my) ** 2; sxy += (x - mx) * (y - my); }
  const th = axis ? Math.atan2(axis[1], axis[0]) : 0.5 * Math.atan2(2 * sxy, sxx - syy); const c = Math.cos(-th + Math.PI / 2), s = Math.sin(-th + Math.PI / 2);
  let pts = o.map(([x, y]) => [(x - mx) * c - (y - my) * s, (x - mx) * s + (y - my) * c]);
  const top = pts.filter((p) => p[1] < 0), bot = pts.filter((p) => p[1] >= 0);
  const spread = (a) => (a.length ? Math.max(...a.map((p) => p[0])) - Math.min(...a.map((p) => p[0])) : 0);
  if (spread(bot) > spread(top)) pts = pts.map(([x, y]) => [x, -y]);
  return pts;
}
async function runBuyer(src, gravity = null) {
  const tok = ++buyerTok, shot = $('#shot2'); if (!B.receipt) return;
  let ph; try { ph = await loadPhoto(src); } catch (e) { console.warn('photo not readable', e); toast(t('badphoto')); cue('bad'); return; }
  const g = gravity || await sampleSensor(src); if (tok !== buyerTok) return;
  $('#buyerTool').classList.add('has-photo'); $('#stage2').hidden = false; $('#gate2').innerHTML = ''; $('#bChips').innerHTML = ''; $('#bResult').innerHTML = ''; B.last = null;
  drawShot(2, ph.canvas, null); shot.classList.add('busy'); shot.style.setProperty('--h', `${Math.max(40, $('#ov2').clientHeight - 2)}px`);
  { const y = $('#buyerTool').getBoundingClientRect().top; window.scrollTo({ top: Math.max(0, scrollY + y - 64), behavior: calm() ? 'auto' : 'smooth' }); }
  let m;
  try { const { cv } = await getCv(); await paintTick(); if (tok !== buyerTok) return;
    // the listing says what the item is, so the buyer's photo is measured the same way (a tee is not guessed to be shorts)
    m = measure(cv, ph.full || ph.imageData, { coinMm: COINS[$('#coinSel2')?.value || 'inr10'].mm, kind: B.receipt.g ? 'top' : 'flat', ...(g ? { gravity: g } : {}) });
  } catch (e) { console.warn('measure failed', e); m = { ok: false, gate: 'error', reason: 'This photo could not be measured. Lay the item flat with the coin beside it and try again.' }; }
  if (tok !== buyerTok) return;
  shot.classList.remove('busy'); drawShot(2, ph.canvas, m);
  if (!m.ok) { $('#gate2').innerHTML = verdictHTML('bad', t('retake'), esc(m.reason)); cue('bad'); say(t('retake')); return; }
  showChips($('#bChips'), m, true, true);
  B.last = { m }; renderBuyerResult(true);
}
function renderBuyerResult(first) {
  const r = B.receipt, m = B.last.m, door = B.mode === 'door', cmp = compareToReceipt(r, m, door ? 'doorstep' : 'fit');
  const ln = (m.overlay.lines || []).find((l) => l.name === 'length' && !l.path);   // the garment's own axis, when the engine found one
  const svg = silhouetteSVG([{ o: r.o, colour: '#171a3d' }, { o: outlineMm(m), colour: '#c4372b', axis: ln ? [ln.b[0] - ln.a[0], ln.b[1] - ln.a[1]] : null }]);
  const lv = door ? (cmp.ok ? 'ok' : 'bad') : (Math.abs(cmp.d) <= 1.5 ? 'ok' : Math.abs(cmp.d) <= 4 ? 'warn' : 'bad');
  const head = door ? t(cmp.ok ? 'doorok' : 'doorbad') : cmp.feel[0].toUpperCase() + cmp.feel.slice(1);
  // Doorstep judges every row against the tolerance. Fit only judges the chest: a kurta is meant to be longer than a tee.
  const rowCls = (x, i) => (door ? (x.ok === false ? 'bad' : 'ok') : i === 0 ? (lv === 'ok' ? 'ok' : lv === 'bad' ? 'bad' : '') : '');
  $('#bResult').innerHTML = `${verdictHTML(lv, esc(head), esc(cmp.verdict))}
    <div class="cmp go">${cmp.rows.map((x, i) => `<div class="${rowCls(x, i)}" style="--d:${(0.15 + i * 0.08).toFixed(2)}s"><span class="lbl">${esc(x.k)}</span><b>${x.diff > 0 ? '+' : ''}${x.diff} cm</b><small>${x.listed} → ${x.now}</small></div>`).join('')}</div>
    <div class="sil-wrap go" style="--d:.3s"><div class="legend"><span><i></i>${esc(t('listed'))}</span><span><i class="b"></i>${esc(t(door ? 'delivered' : 'yours'))}</span>${door ? `<span>tolerance ±${cmp.tol}%</span>` : ''}</div>${svg}</div>`;
  if (!first) { $('#bResult .verdict').classList.remove('stampin'); $$('#bResult .go').forEach((e) => e.classList.remove('go')); return; }
  cue(lv); say(head);
}
function outlineMm(m) { if (m.outline_mm) return m.outline_mm; const p = m.overlay.product, s = m.px_per_mm, pts = []; const step = Math.max(1, Math.floor(p.length / 2 / 48)); for (let i = 0; i < p.length; i += 2 * step) pts.push([p[i] / s, p[i + 1] / s]); return pts; }
$('#buyerIn').addEventListener('change', (e) => { if (e.target.files[0]) runBuyer(e.target.files[0]); e.target.value = ''; });

// ---------------- router (plain #names: #sell, #fit, #door, #p-<receipt>) ----------------
async function route() {
  const h = location.hash.replace(/^#\/?/, '') || 'sell';
  const view = h.startsWith('p-') || h.startsWith('p/') ? 'p' : h.split('/')[0];
  const tab = view === 'p' ? 'door' : ['fit', 'door'].includes(view) ? view : 'sell';
  $$('.modes a').forEach((a) => { const on = a.dataset.tab === tab; a.classList.toggle('on', on); a.setAttribute('aria-current', on ? 'page' : 'false'); });
  $('#modes').style.setProperty('--m', ['sell', 'fit', 'door'].indexOf(tab));
  const sell = tab === 'sell';
  $('#view-sell').hidden = !sell; $('#view-buyer').hidden = sell;
  speechSynthesis?.cancel?.();
  if (!sell) { if (booted) window.scrollTo({ top: 0 }); await showBuyer(tab, view === 'p' ? h.slice(2) : null); }
  else openStep(Math.min(S.step, maxStep()), false);
  booted = true;
}
window.addEventListener('hashchange', route);
$('#voiceBtn').onclick = () => { setVoice(!voiceEnabled()); paint(); };
document.documentElement.lang = getLang();
paint(); initSell(); route();
// Warm up OpenCV while the seller frames the shot, then the 3 MB garment model (skipped when the phone asks to save data).
// The garment model waits until OpenCV is in: both downloading at once made OpenCV (the thing a first photo needs) ~2 s later on 3G.
getCv().then(() => { if (!(navigator.connection && navigator.connection.saveData)) setTimeout(() => prefetchTiny().catch(() => {}), 1500); }).catch(() => {});
// The ~90 MB fabric model: downloaded quietly once the page is idle, kept on the phone for every later visit.
// Not on Data Saver or 2G/3G. It only downloads; nothing runs until a check needs it, so the page stays smooth.
(() => { const c = navigator.connection; if (c && (c.saveData || /2g|3g/.test(c.effectiveType || ''))) return;
  const go = () => { navigator.storage?.persist?.().catch(() => {}); warmPeel(); };
  setTimeout(() => (window.requestIdleCallback ? requestIdleCallback(go, { timeout: 5000 }) : go()), 6000); })();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
window.CoinPeel = { S, B };
