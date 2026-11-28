// CoinPeel v2 app: Sell (4 picture steps) · Fit Twin · Doorstep. Everything runs in the browser.
import { measure, COINS } from './measure.js';
import { parseClaims } from './claims.js';
import { verify, applyFixes, colourFamily, COLOUR_HI, sizeFromWidth, SIZE_CHART } from './verify.js';
import { loadPeel, peel, peelState, cloudPeel } from './peel.js';
import { loadTiny, classifyTiny, tinyState, prefetchTiny } from './tiny.js';
import { buildListing, makeReceipt, encodeReceipt, decodeReceipt, codeOf, sha256, toCSV, compareToReceipt } from './listing.js';
import { LANGS, t, getLang, setLang, say, cue, icon, verdictHTML, setVoice, voiceEnabled } from './ui.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const toast = (msg) => { const el = $('#toast'); el.textContent = msg; el.hidden = false; clearTimeout(toast._t); toast._t = setTimeout(() => (el.hidden = true), 2400); };
const now = () => performance.now();

const SAMPLES = [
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
  $('#voiceBtn').innerHTML = icon(voiceEnabled() ? 'sound' : 'mute');
  $('#langs').innerHTML = Object.entries(LANGS).map(([k, l]) => `<button type="button" data-l="${k}" aria-pressed="${k === getLang()}" aria-label="${l.name}">${l.glyph}</button>`).join('');
  $$('#langs button').forEach((b) => (b.onclick = () => { setLang(b.dataset.l); paint(); renderSayings(); if (S.v) renderAll(); say(t(curSayKey()), true); }));
  $('#said').placeholder = SAYINGS[getLang()][0];
  $('#micLbl').textContent = t('speak');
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

function drawOverlay(canvas, photo, m) {
  const W = photo.width, H = photo.height; canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d'); g.drawImage(photo, 0, 0);
  if (!m?.ok) return;
  const o = m.overlay, u = Math.max(W, H) / 800;
  g.fillStyle = 'rgba(29,32,51,.35)'; g.fillRect(0, 0, W, H);
  const p = o.product; const path = () => { g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.closePath(); };
  g.save(); path(); g.clip(); g.drawImage(photo, 0, 0); g.restore();
  g.lineWidth = 4 * u; g.strokeStyle = '#ffb15a'; g.shadowColor = 'rgba(255,177,90,.9)'; g.shadowBlur = 16 * u; path(); g.stroke(); g.shadowBlur = 0;
  const c = o.coin; g.save(); g.translate(c.cx, c.cy); g.rotate(c.angle * Math.PI / 180); g.strokeStyle = '#ffd27a'; g.lineWidth = 4 * u;
  g.beginPath(); g.ellipse(0, 0, c.w / 2 + 6 * u, c.h / 2 + 6 * u, 0, 0, 2 * Math.PI); g.stroke(); g.restore();
  label(g, '₹10 = 27 mm', c.cx, c.cy - Math.max(c.w, c.h) / 2 - 18 * u, u, '#1d2033');
  // Garments: the measurements a size chart uses, drawn on the item itself (chest, length, waist...). Flat items: the box,
  // aligned with the item's own axis.
  if (o.lines && o.lines.length && m.kind !== 'flat') {
    for (const l of o.lines) {
      const pts = l.path ? l.path.map(toImgPt(o)) : [l.a, l.b];
      g.strokeStyle = '#fff'; g.lineWidth = 4 * u; g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 6 * u;
      g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); g.shadowBlur = 0;
      for (const [x, y] of [pts[0], pts[pts.length - 1]]) { g.fillStyle = '#ff7a5c'; g.beginPath(); g.arc(x, y, 7 * u, 0, 2 * Math.PI); g.fill(); }
      if (l.name === 'length' && !l.path && pts[0][1] < pts[1][1]) pts.reverse();   // label from the hem end, clear of chest and span
      const f = l.name === 'length' ? 0.28 : 0.5;
      const mid = l.path ? pts[Math.floor(pts.length * f)] : [pts[0][0] + (pts[1][0] - pts[0][0]) * f, pts[0][1] + (pts[1][1] - pts[0][1]) * f];
      label(g, `${t('m_' + l.name)} ${l.cm} cm`, mid[0], mid[1] - 24 * u, u, l.name === 'span' ? '#1d2033' : '#ff7a5c');
    }
    return;
  }
  const r = o.box || o.rect; g.setLineDash([10 * u, 7 * u]); g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = 2.5 * u; g.beginPath(); r.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.stroke(); g.setLineDash([]);
  const e01 = Math.hypot(r[1][0] - r[0][0], r[1][1] - r[0][1]), e12 = Math.hypot(r[2][0] - r[1][0], r[2][1] - r[1][1]);
  const [a, b] = e01 >= e12 ? [[r[0], r[1]], [r[1], r[2]]] : [[r[1], r[2]], [r[0], r[1]]];
  const [Lc, Wc] = m.box_cm && o.box ? m.box_cm : [m.length_cm, m.width_cm];
  label(g, `${Math.max(Lc, Wc)} cm`, (a[0][0] + a[1][0]) / 2, (a[0][1] + a[1][1]) / 2, u, '#ff7a5c');
  label(g, `${Math.min(Lc, Wc)} cm`, (b[0][0] + b[1][0]) / 2, (b[0][1] + b[1][1]) / 2, u, '#ff7a5c');
}
const toImgPt = () => (p) => p;   // overlay points already come in photo pixels
function label(g, text, x, y, u, bg) {
  g.font = `700 ${Math.round(19 * u)}px JetBrains Mono, monospace`; const w = g.measureText(text).width + 18 * u, h = 32 * u;
  x = Math.min(Math.max(x, w / 2 + 4), g.canvas.width - w / 2 - 4); y = Math.min(Math.max(y, h / 2 + 4), g.canvas.height - h / 2 - 4);
  g.fillStyle = bg; g.beginPath(); g.roundRect ? g.roundRect(x - w / 2, y - h / 2, w, h, 10 * u) : g.rect(x - w / 2, y - h / 2, w, h); g.fill();
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, x, y + u);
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
  return [['ruler', `${Math.max(L, W)} × ${Math.min(L, W)}`, 'cm']];
}
function chipsFor(m) {
  const fam = colourFamily(m.colour_lab);
  const items = [
    ...measureChips(m),
    [null, getLang() === 'hi' ? COLOUR_HI[fam] : fam, 'colour', rgbCss(m)],
    ['check', `±${m.err_pct}%`, `${m.tilt_deg}° tilt fixed`],
  ];
  return items.map(([ic, b, s, sw]) => `<div class="mchip">${sw ? `<span class="swatch" style="background:${sw}"></span>` : icon(ic)}<div><b>${esc(b)}</b><small>${esc(s)}</small></div></div>`).join('');
}

// ---------------- SELL: state + steps ----------------
const S = { kind: null, step: 1, photo: null, m: null, hash: null, claims: null, peel: null, v: null, listing: null, receipt: null, t: {} };

function openStep(n, speak = true) {
  S.step = n;
  $$('#view-sell .step').forEach((st) => { const k = +st.dataset.s; st.classList.toggle('open', k === n); st.classList.toggle('locked', k > maxStep()); });
  $$('#dots li').forEach((d) => { const k = +d.dataset.s; d.classList.toggle('on', k === n); d.classList.toggle('ok', k < maxStep() && k !== n); });
  $(`#st${n}`).scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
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
function markDone() {
  const mx = maxStep();
  $$('#view-sell .step').forEach((st) => { const k = +st.dataset.s; st.classList.toggle('ok', k < mx || (k === 4 && !!S.receipt)); st.classList.toggle('locked', k > mx); });
  $$('#dots li').forEach((d) => { const k = +d.dataset.s; d.classList.toggle('ok', (k < mx || (k === 4 && !!S.receipt)) && k !== S.step); });
}

function initSell() {
  const coinSel = $('#coinSel');
  for (const [k, c] of Object.entries(COINS)) coinSel.append(new Option(`${c.label} · ${c.mm} mm`, k));
  const coinSel2 = $('#coinSel2'); if (coinSel2) for (const [k, c] of Object.entries(COINS)) coinSel2.append(new Option(`${c.label} · ${c.mm} mm`, k));
  $('#photoIn').addEventListener('change', (e) => { if (e.target.files[0]) { S.sampleSay = null; runMeasure(e.target.files[0]); } });
  coinSel.addEventListener('change', () => S.photo && runMeasure(null));
  $('#samples').innerHTML = SAMPLES.map((s, i) => `<button type="button" data-i="${i}"><img src="${s.file.replace('samples/demo/', 'samples/demo/thumbs/')}" alt="" loading="lazy"><span class="play"></span>${s.label}</button>`).join('');
  $$('#samples button').forEach((b) => (b.onclick = () => { const s = SAMPLES[+b.dataset.i]; S.sampleSay = typeof s.say === 'string' ? s.say : (s.say[getLang()] || s.say.en); runMeasure(s.file); }));
  $('#next1').onclick = () => { openStep(2); prefetchAI(); };
  $$('#view-sell .head').forEach((h) => (h.onclick = (e) => { const n = +h.closest('.step').dataset.s; if (e.target.closest('.say')) { say(t(`s${n}say`), true); return; } if (n <= maxStep()) openStep(n, false); }));
  $('#said').addEventListener('input', () => { $('#peelBtn').disabled = !S.m?.ok; prefetchAI(); });
  $('#peelBtn').onclick = runPeel;
  $('#fixAll').onclick = () => { S.claims = applyFixes(S.claims, S.v.flags); reverify(true); };
  $('#next3').onclick = () => openStep(4);
  $('#cloudBtn').onclick = runCloud;
  try { $('#apiKey').value = localStorage.getItem('cp_key') || ''; } catch (_) { /* storage off */ }
  renderSayings(); initMic(); initCamera(); ledger();
}
function renderSayings() {
  const list = S.sampleSay ? [S.sampleSay, ...SAYINGS[getLang()].filter((x) => x !== S.sampleSay)] : SAYINGS[getLang()];
  $('#sayings').innerHTML = list.slice(0, 3).map((s, i) => `<button type="button" data-i="${i}">${icon('play')}<span>${esc(s)}</span></button>`).join('');
  $$('#sayings button').forEach((b) => (b.onclick = () => { $('#said').value = list[+b.dataset.i]; $('#peelBtn').disabled = !S.m?.ok; prefetchAI(); }));
}

// What is it? The outline guesses, the seller can say. Real flat-lay photos showed why: shorts with the legs touching
// and a pair of socks side by side look like other things from the outline alone.
const KINDS = [['', 'k_auto'], ['top', 'k_top'], ['bottom', 'k_bottom'], ['bent', 'k_socks'], ['flat', 'k_flat']];
function renderKinds() {
  const el = $('#kinds'); el.hidden = false;
  el.innerHTML = KINDS.map(([k, l]) => `<button type="button" data-k="${k}" class="${(S.kind || '') === k ? 'on' : ''}">${t(l)}${!S.kind && k && S.m?.kind === k ? ' ✓' : ''}</button>`).join('');
  $$('#kinds button').forEach((b) => (b.onclick = () => { S.kind = b.dataset.k || null; runMeasure(null, S.gravity); }));
}
async function runMeasure(src, gravity = null) {
  $('#stage1').hidden = false; $('#gate1').innerHTML = ''; $('#mChips').innerHTML = `<div class="mchip"><div><b>…</b><small>measuring</small></div></div>`;
  if (src) { const ph = await loadPhoto(src); S.photo = ph.canvas; S.img = ph.imageData; S.imgFull = ph.full; S.coinHint = null; S.hash = ph.hash; S.receipt = null; S.v = null; S.gravity = gravity || await sampleSensor(src); }
  const { cv } = await getCv();
  const im = S.imgFull || S.img, k = im.width / S.img.width;
  S.m = measure(cv, im, { coinMm: COINS[$('#coinSel').value].mm, ...(S.kind ? { kind: S.kind } : {}), ...(S.gravity ? { gravity: S.gravity } : {}), ...(S.coinHint ? { coinHint: { x: S.coinHint.x * k, y: S.coinHint.y * k } } : {}) });
  drawOverlay($('#ov1'), S.photo, S.m);
  const ov = $('#ov1'); ov.classList.toggle('tapcoin', !S.m.ok && /coin_missing|busy_background/.test(S.m.gate));
  if (!S.m.ok) {
    const tap = ov.classList.contains('tapcoin');
    $('#mChips').innerHTML = ''; $('#gate1').innerHTML = verdictHTML('bad', tap ? t('tapcoin') : t('retake'), esc(S.m.reason)); cue('bad'); say((tap ? t('tapcoin') : t('retake')) + '. ' + S.m.reason);
    $('#next1').disabled = true; $('#peelBtn').disabled = true; openStep(1, false); markDone(); ledger(); return;
  }
  $('#mChips').innerHTML = chipsFor(S.m); cue('ok'); renderKinds();
  S.t.measure = S.m.ms; $('#next1').disabled = false; $('#peelBtn').disabled = false;
  if (S.sampleSay) { renderSayings(); if (src) $('#said').value = S.sampleSay; }
  markDone(); ledger();
  say(`${t('measured')}: ` + measureChips(S.m).map(([, v, l]) => `${l.replace(' cm', '')} ${v} cm`).join(', '));
}

const WEAR = new Set(['kurta', 'tshirt', 'shirt', 'dress', 'top', 'saree', 'scarf', 'bag', 'wallet', 'trousers']);
async function runPeel() {
  if (!S.m?.ok) return;
  if (!$('#said').value.trim() && S.sampleSay) $('#said').value = S.sampleSay;
  S.claims = parseClaims($('#said').value);
  openStep(3, false); $('#peelBtn').disabled = true; $('#peelProg').hidden = false; $('#peelOut').hidden = true;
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
      await Promise.race([loadPeel((p) => { $('#peelProg i').style.width = Math.round(p * 100) + '%'; }), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 45000))]);
      S.t.aiLoad = Math.round(now() - t0);
    }
    $('#peelStatus').textContent = '…'; $('#peelProg i').style.width = '100%';
    const whole = await peel(cropCanvas(S.photo, S.m, 'whole'));
    const patch = await peel(cropCanvas(S.photo, S.m, 'patch'));
    const cat = tiny && tiny.score >= 0.6 ? tiny : whole.category;
    S.peel = { category: cat, pattern: whole.pattern, material: patch.material, ms: whole.ms + patch.ms + (tiny?.ms || 0), engine: cat === tiny ? 'tiny+clip' : 'clip' };
  } catch (e) {
    console.warn('CLIP step failed:', e?.message || e); peelState.status = 'idle';
    if (tiny) S.peel = { category: tiny, pattern: { label: null, score: 0, top: [] }, material: { label: null, score: 0, top: [] }, ms: tiny.ms, engine: 'tiny' };
    else { aiOk = false; S.peel = { category: { label: S.claims.category || 'item', score: 0, top: [] }, pattern: { label: 'solid', score: 0, top: [] }, material: { label: null, score: 0, top: [] }, ms: 0, engine: 'unavailable' }; }
  }
  $('#peelProg').hidden = true; $('#peelBtn').disabled = false; $('#peelOut').hidden = false;
  S.t.peel = S.peel.ms;
  const catTxt = S.peel.category.label === 'other' ? 'not clothing' : S.peel.category.label;
  const parts = S.peel.category.score ? [`${catTxt} ${pc(S.peel.category.score)}`] : [`${catTxt} (not a garment: category taken as said)`]; if (S.peel.material.label) parts.push(`${S.peel.material.label}-look ${pc(S.peel.material.score)}`); if (S.peel.pattern.label) parts.push(S.peel.pattern.label);
  const eng = S.peel.engine === 'tiny' ? 'our tiny garment model' : S.peel.engine === 'tiny+clip' ? 'our tiny garment model + CLIP for fabric' : 'CLIP ViT-B/32';
  $('#aiLine').textContent = aiOk ? `On-device AI (${eng}) saw: ${parts.join(' · ')} · ${S.peel.ms} ms` : 'The AI model could not load here, so only the code checks ran.';
  reverify(true);
}
const pc = (x) => `${Math.round(x * 100)}%`;

function reverify(announce) {
  S.v = verify({ claims: S.claims, m: S.m, peel: S.peel });
  S.listing = buildListing({ claims: S.claims, m: S.m, v: S.v, peel: S.peel });
  renderAll();
  if (announce) {
    const lv = S.v.block ? 'bad' : S.v.flags.some((f) => f.sev >= 2) ? 'warn' : 'ok'; cue(lv);
    say(lv === 'ok' ? t('ok') : lv === 'warn' ? t('warn') : t('bad'));
    if (lv === 'ok' && S.step === 3) setTimeout(() => openStep(4), 900);
  }
  markDone(); ledger();
}
function renderAll() { renderClaims(); renderListing(); }

function renderClaims() {
  const v = S.v, c = S.claims, m = S.m;
  const lv = v.block ? 'bad' : v.flags.some((f) => f.sev >= 2) ? 'warn' : 'ok';
  $('#verdict3').innerHTML = verdictHTML(lv, lv === 'ok' ? t('ok') : lv === 'warn' ? t('warn') : t('bad'), `Return-Risk ${v.score}/100 · ${v.level}`);
  $('#meter .needle').style.left = `calc(${v.score}% - 3px)`;
  const flagBy = Object.fromEntries(v.flags.map((f) => [f.id, f]));
  const rows = [];
  const row = (ic, said, found, f, swatch) => rows.push({ ic, said, found, f, swatch });
  row('item', c.category || '—', S.peel?.category.score ? `AI: ${S.peel.category.label} ${pc(S.peel.category.score)}` : '', flagBy.category || flagBy.category_missing);
  if (c.material || flagBy.material_missing) row('fabric', `${c.material_pure ? 'pure ' : ''}${c.material || '—'}`, `${S.peel.material.label ? `AI: ${S.peel.material.label}-look · ` : ''}${Math.round((m.sheen || 0) * 100)}% shine`, flagBy.material || flagBy.purity || flagBy.material_missing);
  if (c.size || v.sizeFit) row('shirt', `size ${c.size || '—'}`, v.isGarment ? `${m.body_width_cm} cm chest → ${v.sizeFit.size}` : `${m.length_cm} × ${m.width_cm} cm`, flagBy.size || flagBy.size_missing || flagBy.size_label);
  if (c.dims_cm) row('ruler', `${c.dims_cm.join(' × ')} cm`, `${m.length_cm} × ${m.width_cm} cm`, flagBy.dim0 || flagBy.dim1);
  row('palette', c.colour || '—', `${v.colour}`, flagBy.colour, rgbCss(m));
  row('rupee', c.price ? `₹${c.price}` : '—', '', flagBy.price);
  for (const f of v.flags.filter((x) => x.id.startsWith('m_'))) row('photo', t('photocheck'), `${m.tilt_deg}° · ${m.correction || 'coin'}`, f);
  $('#claimRows').innerHTML = rows.map((r, i) => {
    const s = r.f ? `s${r.f.sev}` : 'ok', glyph = r.f ? (r.f.sev >= 3 ? '✕' : '!') : '✓';
    return `<li class="${s}"><span class="ci">${r.swatch ? `<span class="swatch" style="background:${r.swatch};width:34px;height:34px"></span>` : icon(r.ic)}</span>
      <div><div class="cs">${r.f && r.f.sev >= 2 ? `<s>${esc(r.said)}</s>` : esc(r.said)}</div><div class="cf">${esc(r.found)}</div>${r.f ? `<div class="cw">${esc(r.f.why)}</div>` : ''}</div>
      <div class="st"><span class="dot ${s}">${glyph}</span>${r.f?.fix ? `<button class="fix" type="button" data-i="${i}" aria-label="Fix">${icon('wand')}</button>` : ''}</div></li>`;
  }).join('');
  $$('#claimRows .fix').forEach((b) => (b.onclick = () => { S.claims = applyFixes(S.claims, [rows[+b.dataset.i].f]); reverify(true); }));
  $('#fixAll').disabled = !v.flags.some((f) => f.fix);
  $('#next3').disabled = v.block;
}

function renderListing() {
  const L = S.listing, m = S.m, v = S.v;
  const crop = cropCanvas(S.photo, m, 'whole', 900).toDataURL('image/jpeg', 0.85);
  const facts = [
    ['ruler', v.isGarment ? `<b>${m.body_width_cm}</b> cm chest · <b>${m.garment_length_cm}</b> cm long` : `<b>${m.length_cm} × ${m.width_cm}</b> cm`],
    [null, `${L.colour || ''}`, rgbCss(m)],
    ...(L.material ? [['fabric', esc(L.material)]] : []),
  ];
  const sizes = L.sizeChart ? `<div class="sizes">${L.sizeChart.map((s) => `<span class="${s.you ? 'you' : ''}">${s.size}<small>${s.flat_cm}</small></span>`).join('')}</div>` : '';
  $('#listingOut').innerHTML = `<div class="pcard"><div class="pimg"><img src="${crop}" alt="">${S.receipt ? `<div class="stamp"><div>MEASURED<b>${S.receipt.code}</b>${esc(COINS[$('#coinSel').value].label.replace(/ \(.*\)/, '').toUpperCase())}</div></div>` : ''}</div>
    <div class="pbody"><h3>${esc(L.titleEn)}</h3>${getLang() === 'hi' ? `<div class="hi">${esc(L.titleHi)}</div>` : ''}<div class="price">${L.price ? '₹' + L.price : ''}</div>
    <div class="facts">${facts.map(([ic, txt, sw]) => `<div class="fact">${sw ? `<span class="swatch" style="background:${sw}"></span>` : icon(ic)}<span>${txt}</span></div>`).join('')}</div>${sizes}
    ${S.receipt ? `<div class="proof"><div class="qr" id="qr"></div><div><div class="muted small">PROOF OF MEASURE</div><div class="code">${S.receipt.code}</div><div class="small"><a href="${productLink()}" target="_blank" rel="noopener">Buyer page ↗</a></div></div></div>` : ''}
    <div class="listing-actions"><button class="btn sun xl" id="pubBtn" type="button" ${v.block ? 'disabled' : ''}>${icon('seal')}<span>${S.receipt ? '✓' : t('publish')}</span></button><button class="btn" id="csvBtn" type="button">CSV</button><button class="btn" id="jsonBtn" type="button">JSON</button></div></div></div>`;
  if (S.receipt) qrInto($('#qr'), productLink());
  $('#pubBtn').onclick = publish;
  $('#csvBtn').onclick = () => download('coinpeel_listing.csv', toCSV(L, S.receipt), 'text/csv');
  $('#jsonBtn').onclick = () => download('coinpeel_listing.json', JSON.stringify({ listing: L, measurement: { ...m, overlay: undefined }, claims: S.claims, peel: S.peel, receipt: S.receipt }, null, 2), 'application/json');
}
const productLink = () => `${location.origin}${location.pathname}#p-${encodeReceipt(S.receipt)}`;
async function publish() {
  if (S.receipt) return;
  S.receipt = await makeReceipt({ m: S.m, listing: S.listing, photoHash: S.hash, coinLabel: COINS[$('#coinSel').value].label });
  try { localStorage.setItem('cp_last', encodeReceipt(S.receipt)); } catch (_) { /* fine */ }
  renderListing(); markDone(); cue('ok'); say(t('s4say')); toast(`✓ ${S.receipt.code}`); ledger();
}
function qrInto(node, text) {
  if (!window.qrcode) return;
  const q = window.qrcode(0, 'L'); q.addData(text); q.make(); node.innerHTML = q.createSvgTag({ cellSize: 3, margin: 1, scalable: true });
}
function download(name, text, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.append(a); a.click(); a.remove(); }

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
    rec.onresult = (e) => { let s = ''; for (const r of e.results) s += r[0].transcript; $('#said').value = s; $('#peelBtn').disabled = !S.m?.ok; };
    rec.onend = () => { rec = null; b.setAttribute('aria-pressed', 'false'); $('#micLbl').textContent = t('speak'); if ($('#said').value.trim() && S.m?.ok) runPeel(); };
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
    const r = c.getBoundingClientRect(); S.coinHint = { x: (e.clientX - r.left) * c.width / r.width, y: (e.clientY - r.top) * c.height / r.height };
    runMeasure(null, S.gravity);
  });
  $('#camBtn').onclick = () => openCamera((blob, g) => runMeasure(blob, g), 'camBtn');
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
  let blob = null;
  try { const tr = stream?.getVideoTracks()[0]; if (tr && 'ImageCapture' in window) { const ic = new ImageCapture(tr); const caps = await ic.getPhotoCapabilities().catch(() => null);
    blob = await ic.takePhoto(caps?.imageWidth?.max ? { imageWidth: caps.imageWidth.max, imageHeight: caps.imageHeight.max } : {}); } } catch (e) { console.warn('still photo unavailable, using the video frame', e); blob = null; }
  if (!blob) { const v = $('#camV'); const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight; c.getContext('2d').drawImage(v, 0, 0);
    blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.92)); }
  const cb = camTarget; closeCamera(); shooting = false; cb?.(blob, g);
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
  camTarget = cb; ori = null; levelSince = 0; $('#cam').hidden = false; const v = $('#camV'); v.srcObject = stream; await v.play();
  $('#camHint').textContent = t('s1'); say(t('s1say'));
  window.addEventListener('deviceorientation', onTilt);
}
// Level bubble + auto-shoot: hold the phone flat (within 3°) for 0.7 s and the photo takes itself.
function onTilt(e) {
  ori = { beta: e.beta, gamma: e.gamma };
  const bx = Math.max(-15, Math.min(15, e.gamma || 0)), by = Math.max(-15, Math.min(15, e.beta || 0));
  const tilt = Math.hypot(e.beta || 0, e.gamma || 0), flat = tilt < 3;
  const d = $('#tiltDot'); d.style.setProperty('--tx', `${bx}px`); d.style.setProperty('--ty', `${by}px`); d.style.setProperty('--tc', flat ? '#5f5' : tilt < 10 ? '#ffd27a' : '#ff7a5c');
  $('#camHint').textContent = flat ? t('level') : tilt < 10 ? t('almost') : t('s1');
  const now2 = performance.now();
  if (!flat) { levelSince = 0; return; }
  if (!levelSince) levelSince = now2;
  else if (now2 - levelSince > 700 && !shooting && stream) { cue('ok'); shoot(); }
}
function closeCamera() { stream?.getTracks().forEach((tr) => tr.stop()); stream = null; $('#cam').hidden = true; window.removeEventListener('deviceorientation', onTilt); }

function ledger() {
  const s = S.t; const parts = [];
  parts.push(`<span>measure <b>${s.measure ?? '—'} ms</b></span>`);
  parts.push(`<span>AI <b>${s.peel ?? '—'} ms</b> on phone</span>`);
  parts.push(`<span>server calls <b>0</b></span>`);
  parts.push(`<span class="z">cost <b>₹0.00</b></span>`);
  if (S.receipt) parts.push(`<span>proof <b>${S.receipt.code}</b></span>`);
  $('#ledger').innerHTML = parts.join('');
}

// ---------------- BUYER: product, Fit Twin, Doorstep ----------------
const B = { receipt: null, mode: 'fit' };
async function demoReceipt() {
  const { cv } = await getCv(); const ph = await loadPhoto('samples/demo/kurta_indigo.jpg'); const g = await sampleSensor('samples/demo/kurta_indigo.jpg');
  const m = measure(cv, ph.imageData, { coinMm: 27, ...(g ? { gravity: g } : {}) });
  const claims = parseClaims('Indigo cotton kurta, size M, 3 pieces, Rs 699');
  const v = verify({ claims, m, peel: null }); const listing = buildListing({ claims, m, v, peel: null });
  return makeReceipt({ m, listing, photoHash: ph.hash, coinLabel: '₹10 coin' });
}
async function showBuyer(mode, enc) {
  B.mode = mode; B.receipt = null;
  if (enc) { try { B.receipt = decodeReceipt(enc); } catch (_) { B.receipt = null; } }
  if (!B.receipt) { try { const last = localStorage.getItem('cp_last'); if (last) B.receipt = decodeReceipt(last); } catch (_) { /* fine */ } }
  if (!B.receipt) B.receipt = await demoReceipt();
  await renderProduct(B.receipt);
  $('#bIcon').innerHTML = icon(mode === 'door' ? 'door' : 'shirt'); $('#bH').textContent = t(mode === 'door' ? 'door' : 'fit');
  $('#bSay').innerHTML = icon('sound'); $('#bSay').onclick = () => say(t(mode === 'door' ? 'doorsay' : 'fitsay'), true);
  const list = BUYER_SAMPLES[mode === 'door' ? 'door' : 'fit'];
  $('#bSamples').innerHTML = list.map((s, i) => `<button type="button" data-i="${i}"><img src="${s.file.replace('samples/demo/', 'samples/demo/thumbs/')}" alt="" loading="lazy"><span class="play"></span>${s.label}</button>`).join('');
  $$('#bSamples button').forEach((b) => (b.onclick = () => runBuyer(list[+b.dataset.i].file)));
  $('#stage2').hidden = true; $('#bResult').innerHTML = '';
  say(t(mode === 'door' ? 'doorsay' : 'fitsay'));
}
async function renderProduct(r) {
  const ok = (await codeOf(r)) === r.code;
  const svg = silhouetteSVG([{ o: r.o, colour: '#1d2033', fill: `lab(${r.col[0]}% ${r.col[1]} ${r.col[2]})` }]);
  $('#productCard').innerHTML = `<div class="pcard"><div class="pimg" style="padding:14px">${svg}<div class="stamp"><div>MEASURED<b>${r.code}</b>₹10 COIN</div></div></div>
    <div class="pbody"><h3>${esc(r.ti)}</h3>${getLang() === 'hi' && r.th ? `<div class="hi">${esc(r.th)}</div>` : ''}<div class="price">${r.p ? '₹' + r.p : ''}</div>
    <div class="facts"><div class="fact">${icon('ruler')}<span>${r.g ? `<b>${r.B}</b> cm chest · <b>${r.GL}</b> cm` : `<b>${r.L} × ${r.W}</b> cm`}</span></div>${r.s ? `<div class="fact">${icon('shirt')}<span>Size <b>${r.s}</b></span></div>` : ''}${r.mat ? `<div class="fact">${icon('fabric')}<span>${esc(r.mat)}</span></div>` : ''}</div>
    <span class="verify ${ok ? 'ok' : 'bad'}">${ok ? '✓ Proof of Measure intact' : '✕ numbers were changed after measuring'}</span></div></div>`;
}
function silhouetteSVG(items) {
  const aligned = items.map((it) => ({ ...it, pts: alignOutline(it.o) }));
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const a of aligned) for (const [x, y] of a.pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const pad = 20, coinR = 13.5; const W = x1 - x0 + 2 * pad + 60, H = y1 - y0 + 2 * pad;
  const polys = aligned.map((a, i) => `<polygon points="${a.pts.map(([x, y]) => `${(x - x0 + pad).toFixed(1)},${(y - y0 + pad).toFixed(1)}`).join(' ')}" fill="${a.fill || 'none'}" fill-opacity="${a.fill ? 0.85 : 0}" stroke="${a.colour}" stroke-width="${Math.max(W, H) / 150}" stroke-linejoin="round" ${i ? `stroke-dasharray="${Math.max(W, H) / 55}"` : ''}/>`).join('');
  return `<svg class="silhouette" viewBox="0 0 ${W.toFixed(0)} ${H.toFixed(0)}" role="img" aria-label="measured outline">${polys}<circle cx="${(W - 30).toFixed(0)}" cy="${(H - pad - coinR).toFixed(0)}" r="${coinR}" fill="#c9a253"/><circle cx="${(W - 30).toFixed(0)}" cy="${(H - pad - coinR).toFixed(0)}" r="${coinR * 0.68}" fill="#c9cbd2"/></svg>`;
}
function alignOutline(o) {
  const n = o.length; const mx = o.reduce((s, p) => s + p[0], 0) / n, my = o.reduce((s, p) => s + p[1], 0) / n;
  let sxx = 0, syy = 0, sxy = 0; for (const [x, y] of o) { sxx += (x - mx) ** 2; syy += (y - my) ** 2; sxy += (x - mx) * (y - my); }
  const th = 0.5 * Math.atan2(2 * sxy, sxx - syy); const c = Math.cos(-th + Math.PI / 2), s = Math.sin(-th + Math.PI / 2);
  let pts = o.map(([x, y]) => [(x - mx) * c - (y - my) * s, (x - mx) * s + (y - my) * c]);
  const top = pts.filter((p) => p[1] < 0), bot = pts.filter((p) => p[1] >= 0);
  const spread = (a) => (a.length ? Math.max(...a.map((p) => p[0])) - Math.min(...a.map((p) => p[0])) : 0);
  if (spread(bot) > spread(top)) pts = pts.map(([x, y]) => [x, -y]);
  return pts;
}
async function runBuyer(src, gravity = null) {
  $('#stage2').hidden = false; $('#gate2').innerHTML = ''; $('#bChips').innerHTML = `<div class="mchip"><div><b>…</b><small>measuring</small></div></div>`; $('#bResult').innerHTML = '';
  const ph = await loadPhoto(src); const { cv } = await getCv();
  const g = gravity || await sampleSensor(src);
  const m = measure(cv, ph.imageData, { coinMm: COINS[$('#coinSel2')?.value || 'inr10'].mm, ...(g ? { gravity: g } : {}) }); drawOverlay($('#ov2'), ph.canvas, m);
  if (!m.ok) { $('#bChips').innerHTML = ''; $('#gate2').innerHTML = verdictHTML('bad', t('retake'), esc(m.reason)); cue('bad'); say(t('retake')); return; }
  $('#bChips').innerHTML = chipsFor(m);
  const r = B.receipt; const door = B.mode === 'door'; const cmp = compareToReceipt(r, m, door ? 'doorstep' : 'fit');
  const svg = silhouetteSVG([{ o: r.o, colour: '#1d2033' }, { o: outlineMm(m), colour: '#ff7a5c' }]);
  const lv = door ? (cmp.ok ? 'ok' : 'bad') : (Math.abs(cmp.d) <= 1.5 ? 'ok' : Math.abs(cmp.d) <= 4 ? 'warn' : 'bad');
  const head = door ? t(cmp.ok ? 'doorok' : 'doorbad') : cmp.feel;
  $('#bResult').innerHTML = `${verdictHTML(lv, esc(head), esc(cmp.verdict))}
    <div class="cmp">${cmp.rows.map((x) => `<div class="${x.ok === false ? 'bad' : 'ok'}"><small>${x.k}</small><b>${x.diff > 0 ? '+' : ''}${x.diff} cm</b><small>${x.listed} → ${x.now}</small></div>`).join('')}</div>
    <p class="muted small">navy = listing · orange = ${door ? 'delivered' : 'yours'} · tolerance ±${cmp.tol ?? '—'}%</p>${svg}`;
  cue(lv); say(head);
}
function outlineMm(m) { if (m.outline_mm) return m.outline_mm; const p = m.overlay.product, s = m.px_per_mm, pts = []; const step = Math.max(1, Math.floor(p.length / 2 / 48)); for (let i = 0; i < p.length; i += 2 * step) pts.push([p[i] / s, p[i + 1] / s]); return pts; }
$('#buyerIn').addEventListener('change', (e) => e.target.files[0] && runBuyer(e.target.files[0]));

// ---------------- router (plain #names: #sell, #fit, #door, #p-<receipt>) ----------------
async function route() {
  const h = location.hash.replace(/^#\/?/, '') || 'sell';
  const view = h.startsWith('p-') || h.startsWith('p/') ? 'p' : h.split('/')[0];
  const tab = view === 'p' ? 'door' : view;
  $$('.modes a').forEach((a) => a.classList.toggle('on', a.dataset.tab === tab));
  const sell = tab === 'sell' || !['fit', 'door'].includes(tab);
  $('#view-sell').hidden = !sell; $('#view-buyer').hidden = sell; $('.dots').hidden = !sell;
  if (!sell) await showBuyer(tab, view === 'p' ? h.slice(2) : null);
  else openStep(maxStep() > 1 ? S.step : 1, false);
}
window.addEventListener('hashchange', route);
$('#voiceBtn').onclick = () => { setVoice(!voiceEnabled()); paint(); };
document.documentElement.lang = getLang();
paint(); initSell(); route();
// Warm up OpenCV while the seller frames the shot, then the 3 MB garment model (skipped when the phone asks to save data).
getCv().catch(() => {});
if (!(navigator.connection && navigator.connection.saveData)) prefetchTiny().catch(() => {});
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
window.CoinPeel = { S, B };
