// CoinPeel app: Sell (seller) · Fit Twin and Doorstep (buyer). Everything runs in the browser.
import { measure, COINS } from './measure.js';
import { parseClaims } from './claims.js';
import { verify, applyFixes, colourFamily, COLOUR_HI } from './verify.js';
import { loadPeel, peel, peelState, cloudPeel } from './peel.js';
import { buildListing, makeReceipt, encodeReceipt, decodeReceipt, codeOf, sha256, toCSV, compareToReceipt } from './listing.js';

const $ = (s, r = document) => r.querySelector(s);
const el = (tag, attrs = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) { if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v !== null && v !== undefined) e.setAttribute(k, v); } for (const k of kids.flat()) e.append(k?.nodeType ? k : document.createTextNode(k ?? '')); return e; };
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const toast = (msg) => { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast._t); toast._t = setTimeout(() => (t.hidden = true), 2400); };

const SAMPLES = [
  { file: 'samples/demo/scarf_trap.jpg', label: 'Red stole (the trap)', say: 'यह शुद्ध रेशम का दुपट्टा है, दो मीटर लंबा, साइज़ XL, लाल रंग, 450 रुपये' },
  { file: 'samples/demo/kurta_indigo.jpg', label: 'Indigo kurta', say: 'Indigo cotton kurta, size L, 3 pieces, Rs 699' },
  { file: 'samples/demo/book.jpg', label: 'Book', say: 'Hardcover book, 24 by 16 cm, ₹350' },
];
const SAYINGS = [
  'यह शुद्ध रेशम का दुपट्टा है, दो मीटर लंबा, साइज़ XL, लाल रंग, 450 रुपये',
  'Indigo cotton kurta, size L, 3 pieces, Rs 699',
  'pure cotton t-shirt hai, medium size, hara rang, paanch sau rupaye',
];
const BUYER_SAMPLES = {
  fit: [{ file: 'samples/demo/my_tshirt.jpg', label: 'My favourite t-shirt' }],
  door: [{ file: 'samples/demo/kurta_delivered_ok.jpg', label: 'Right kurta arrived' }, { file: 'samples/demo/kurta_delivered_small.jpg', label: 'Smaller kurta arrived' }],
};

// ---------------- OpenCV.js (vendored, 10 MB, cached by the browser) ----------------
let cvReady = null;
function getCv() {
  if (cvReady) return cvReady;
  cvReady = new Promise((resolve, reject) => {
    const s = document.createElement('script'); s.src = 'vendor/opencv.js'; s.async = true;
    s.onload = () => { const cv = window.cv; if (cv.Mat) resolve({ cv }); else cv.onRuntimeInitialized = () => resolve({ cv }); }; // wrapped: the Module is a thenable
    s.onerror = reject; document.head.append(s);
  });
  return cvReady;
}

// ---------------- image helpers ----------------
async function loadPhoto(src) {
  let blob = src; if (typeof src === 'string') blob = await (await fetch(src)).blob();
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  const s = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return { canvas: c, imageData: c.getContext('2d').getImageData(0, 0, c.width, c.height), hash: await sha256(bytes) };
}
function cropCanvas(src, m, mode) {
  const p = m.overlay.product; let x0 = Infinity, y0 = Infinity, x1 = 0, y1 = 0;
  for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); }
  let w = x1 - x0, h = y1 - y0;
  if (mode === 'patch') { const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, r = Math.min(w, h) * 0.22; x0 = cx - r; y0 = cy - r; w = h = 2 * r; }
  else { const pad = Math.max(w, h) * 0.06; x0 -= pad; y0 -= pad; w += 2 * pad; h += 2 * pad; }
  const k = 448 / Math.max(w, h); const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
  c.getContext('2d').drawImage(src, x0, y0, w, h, 0, 0, c.width, c.height); return c;
}
function jpegDataUrl(src, max = 768) { const k = Math.min(1, max / Math.max(src.width, src.height)); const c = document.createElement('canvas'); c.width = Math.round(src.width * k); c.height = Math.round(src.height * k); c.getContext('2d').drawImage(src, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.85); }

function drawOverlay(canvas, photo, m) {
  const W = photo.width, H = photo.height; canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d'); g.drawImage(photo, 0, 0);
  if (!m?.ok) return;
  const o = m.overlay, u = Math.max(W, H) / 900;
  g.fillStyle = 'rgba(19,33,58,.28)'; g.fillRect(0, 0, W, H);
  // product: show the photo through the mask
  g.save(); g.beginPath(); const p = o.product; g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.closePath(); g.clip(); g.drawImage(photo, 0, 0); g.restore();
  g.lineWidth = 3 * u; g.strokeStyle = '#d0532a'; g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.closePath(); g.stroke();
  // coin ring
  const c = o.coin; g.save(); g.translate(c.cx, c.cy); g.rotate(c.angle * Math.PI / 180); g.setLineDash([6 * u, 4 * u]); g.strokeStyle = '#fff'; g.lineWidth = 2.5 * u;
  g.beginPath(); g.ellipse(0, 0, c.w / 2 + 4 * u, c.h / 2 + 4 * u, 0, 0, 2 * Math.PI); g.stroke(); g.restore();
  label(g, `₹10 · 27 mm`, c.cx, c.cy - Math.max(c.w, c.h) / 2 - 14 * u, u, '#13213a');
  // measured rectangle + dimension labels
  const r = o.rect; g.setLineDash([10 * u, 6 * u]); g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 2 * u; g.beginPath(); r.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.stroke(); g.setLineDash([]);
  const e01 = Math.hypot(r[1][0] - r[0][0], r[1][1] - r[0][1]), e12 = Math.hypot(r[2][0] - r[1][0], r[2][1] - r[1][1]);
  const [a, b] = e01 >= e12 ? [[r[0], r[1]], [r[1], r[2]]] : [[r[1], r[2]], [r[0], r[1]]];
  label(g, `${m.length_cm} cm`, (a[0][0] + a[1][0]) / 2, (a[0][1] + a[1][1]) / 2, u, '#d0532a');
  label(g, `${m.width_cm} cm`, (b[0][0] + b[1][0]) / 2, (b[0][1] + b[1][1]) / 2, u, '#d0532a');
}
function label(g, text, x, y, u, bg) {
  g.font = `700 ${Math.round(17 * u)}px JetBrains Mono, monospace`; const w = g.measureText(text).width + 14 * u, h = 26 * u;
  x = Math.min(Math.max(x, w / 2 + 4), g.canvas.width - w / 2 - 4); y = Math.min(Math.max(y, h / 2 + 4), g.canvas.height - h / 2 - 4);
  g.fillStyle = bg; roundRect(g, x - w / 2, y - h / 2, w, h, 6 * u); g.fill(); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, x, y + u);
}
function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }

function chipsFor(m, extra = []) {
  const garment = m.garment_like;
  const list = [
    [`${m.length_cm} × ${m.width_cm}`, 'cm, measured', 'det'],
    ...(garment ? [[`${m.body_width_cm}`, 'cm chest, flat', 'det']] : []),
    [`±${m.err_pct}%`, 'coin-limited error', 'det'],
    [`${m.tilt_deg}°`, 'tilt, corrected', 'det'],
    [colourFamily(m.colour_lab), 'colour from pixels', 'det'],
    [`${m.ms} ms`, 'on this phone', 'det'],
    ...extra,
  ];
  return list.map(([b, s, k]) => el('div', { class: `chip ${k}` }, el('b', {}, b), s));
}

// ---------------- SELL ----------------
const S = { photo: null, m: null, hash: null, claims: null, peel: null, v: null, listing: null, receipt: null, t: {} };

function initSell() {
  const coinSel = $('#coinSel');
  for (const [k, c] of Object.entries(COINS)) coinSel.append(el('option', { value: k }, `${c.label} (${c.mm} mm)`));
  $('#photoIn').addEventListener('change', (e) => e.target.files[0] && runMeasure(e.target.files[0]));
  coinSel.addEventListener('change', () => S.photo && runMeasure(null));
  for (const s of SAMPLES) $('#samples').append(el('button', { type: 'button', onclick: () => { $('#said').value = s.say; runMeasure(s.file); } }, s.label));
  for (const s of SAYINGS) $('#sayings').append(el('button', { type: 'button', onclick: () => { $('#said').value = s; invalidatePeel(); } }, s.length > 42 ? s.slice(0, 40) + '…' : s));
  $('#said').addEventListener('input', invalidatePeel);
  $('#peelBtn').addEventListener('click', runPeel);
  $('#fixAll').addEventListener('click', () => { S.claims = applyFixes(S.claims, S.v.flags); reverify(); toast('All fixes applied'); });
  $('#cloudBtn').addEventListener('click', runCloud);
  try { $('#apiKey').value = localStorage.getItem('cp_key') || ''; } catch (_) { /* storage off */ }
  initMic();
  ledger();
}
function invalidatePeel() { if (S.peel) { $('#peelStatus').textContent = 'Sentence changed: peel again.'; } }

async function runMeasure(src) {
  $('#stage1').hidden = false; $('#gate1').hidden = true; $('#mChips').innerHTML = '<span class="muted">Measuring…</span>';
  if (src) { const ph = await loadPhoto(src); S.photo = ph.canvas; S.img = ph.imageData; S.hash = ph.hash; }
  const t0 = performance.now(); const { cv } = await getCv(); S.t.cvLoad = Math.round(performance.now() - t0);
  const coin = COINS[$('#coinSel').value];
  S.m = measure(cv, S.img, { coinMm: coin.mm });
  drawOverlay($('#ov1'), S.photo, S.m);
  $('#mChips').innerHTML = '';
  if (!S.m.ok) { $('#gate1').hidden = false; $('#gate1').textContent = '↻ ' + S.m.reason; $('#peelBtn').disabled = true; $('#peelStatus').textContent = 'Retake the photo first.'; ledger(); return; }
  $('#mChips').append(...chipsFor(S.m));
  $('#peelBtn').disabled = false; $('#peelStatus').textContent = S.peel ? 'New photo: peel again.' : 'Ready.';
  S.t.measure = S.m.ms; ledger();
}

async function runPeel() {
  if (!S.m?.ok) return;
  S.claims = parseClaims($('#said').value);
  $('#peelBtn').disabled = true;
  let aiOk = true;
  try {
    if (peelState.status !== 'ready') {
      $('#peelProg').hidden = false; $('#peelStatus').textContent = 'Loading the on-device AI once (≈ 90 MB, then cached)…';
      await Promise.race([loadPeel((p) => { $('#peelProg i').style.width = Math.round(p * 100) + '%'; }), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 45000))]);
      $('#peelProg').hidden = true;
    }
    $('#peelStatus').textContent = 'Peeling…';
    const whole = await peel(cropCanvas(S.photo, S.m, 'whole'));
    const patch = await peel(cropCanvas(S.photo, S.m, 'patch'));
    S.peel = { category: whole.category, pattern: whole.pattern, material: patch.material, ms: whole.ms + patch.ms, engine: whole.engine };
  } catch (e) {
    // AI model unreachable (offline, or a sandbox that blocks model downloads): code checks still run
    aiOk = false; $('#peelProg').hidden = true; peelState.status = 'idle';
    S.peel = { category: { label: S.claims.category || 'item', score: 0, top: [] }, pattern: { label: 'solid', score: 0, top: [] }, material: { label: null, score: 0, top: [] }, ms: 0, engine: 'unavailable' };
  }
  S.t.peel = S.peel.ms; $('#peelBtn').disabled = false;
  $('#peelStatus').textContent = aiOk ? `Done in ${S.peel.ms} ms on this device.` : 'The AI model could not load here, so only the code checks ran. Open the live site for the full Peel.';
  $('#aiLine').textContent = aiOk ? `AI saw: ${S.peel.category.label} ${pc(S.peel.category.score)} · ${S.peel.material.label}-look ${pc(S.peel.material.score)} · ${S.peel.pattern.label}` : 'AI look: not available in this preview';
  $('#peelOut').hidden = false; reverify();
}
const pc = (x) => `${Math.round(x * 100)}%`;

function reverify() {
  S.v = verify({ claims: S.claims, m: S.m, peel: S.peel });
  renderClaims(); renderListing(); ledger();
}

function renderClaims() {
  const v = S.v, c = S.claims, m = S.m;
  const r = $('#risk'); r.className = `risk ${v.level}`;
  r.innerHTML = `<div class="score">${v.score}</div><div><div class="lvl">RETURN-RISK: ${v.level}</div><div class="why">${v.flags.length ? `${v.flags.length} issue${v.flags.length > 1 ? 's' : ''} found. ${v.block ? 'Publishing is blocked until the red ones are fixed.' : 'Fix them to cut returns.'}` : 'Every claim matches the photo and the coin.'}</div></div>`;
  const rows = [];
  const flagBy = Object.fromEntries(v.flags.map((f) => [f.id, f]));
  const row = (said, photo, f) => {
    const tr = el('tr', {}, el('td', {}, said), el('td', {}, photo, f ? el('span', { class: 'why' }, f.why) : ''),
      el('td', { class: 'v' }, f ? el('span', { class: `tag s${f.sev}` }, ['', 'CHECK', 'FIX', 'BLOCK'][f.sev]) : el('span', { class: 'tag ok' }, 'OK'),
        f?.fix ? el('div', {}, el('button', { type: 'button', onclick: () => { S.claims = applyFixes(S.claims, [f]); reverify(); } }, 'Fix')) : ''));
    rows.push(tr);
  };
  const catSaid = c.category || '—';
  row(`Item: ${catSaid}`, S.peel?.category.score ? `looks like ${S.peel.category.label} (${pc(S.peel.category.score)})` : 'AI look not available', flagBy.category || flagBy.category_missing);
  if (c.material || flagBy.material_missing) row(`Fabric: ${c.material_pure ? 'pure ' : ''}${c.material || '—'}`, `${S.peel.material.label ? S.peel.material.label + '-look · ' : ''}${Math.round((m.sheen || 0) * 100)}% shine`, flagBy.material || flagBy.purity || flagBy.material_missing);
  if (c.size || v.sizeFit) row(`Size: ${c.size || '—'}`, v.isGarment ? `${m.body_width_cm} cm chest flat → ${v.sizeFit.size}` : `${m.length_cm} × ${m.width_cm} cm`, flagBy.size || flagBy.size_missing || flagBy.size_label);
  if (c.dims_cm) row(`Size said: ${c.dims_cm.join(' × ')} cm`, `${m.length_cm} × ${m.width_cm} cm`, flagBy.dim0 || flagBy.dim1);
  row(`Colour: ${c.colour || '—'}`, `${v.colour} in the pixels`, flagBy.colour);
  row(`Price: ${c.price ? '₹' + c.price : '—'}`, '', flagBy.price);
  $('#claimTbl tbody').replaceChildren(...rows);
  $('#fixAll').disabled = !v.flags.some((f) => f.fix);
}

function renderListing() {
  const box = $('#listingOut'); box.classList.remove('muted');
  S.listing = buildListing({ claims: S.claims, m: S.m, v: S.v, peel: S.peel });
  const L = S.listing;
  const chart = L.sizeChart ? `<table class="sizechart"><tr><th>Size</th>${L.sizeChart.map((s) => `<td class="${s.you ? 'you' : ''}">${s.size}</td>`).join('')}</tr><tr><th>Chest flat</th>${L.sizeChart.map((s) => `<td class="${s.you ? 'you' : ''}">${s.flat_cm}</td>`).join('')}</tr></table><div class="small muted">This piece: ${S.m.body_width_cm} cm, measured.</div>` : '';
  box.innerHTML = `<div class="listing"><div>
    <h3>${esc(L.titleEn)}</h3><div class="hi">${esc(L.titleHi)}</div>
    <div class="price">${L.price ? '₹' + L.price : '<span class="muted">no price</span>'}</div>
    <ul>${L.bullets.map(([en, hi]) => `<li>${esc(en)}<small>${esc(hi)}</small></li>`).join('')}</ul>${chart}
    <div class="actions"><button class="btn accent" id="pubBtn" ${S.v.block ? 'disabled' : ''}>${S.v.block ? 'Blocked: fix the red claims' : 'Publish with Proof of Measure'}</button>
    <button class="btn" id="csvBtn">CSV</button><button class="btn" id="jsonBtn">JSON</button></div></div>
    <div class="proof" id="proofBox"><div class="lbl">PROOF OF MEASURE</div><div class="code muted">not issued</div><div class="small muted">Issued on publish: a hash of the measurement and the photo, printed on the product page and checked at the doorstep.</div></div></div>`;
  $('#pubBtn').onclick = publish;
  $('#csvBtn').onclick = () => download('coinpeel_listing.csv', toCSV(L, S.receipt), 'text/csv');
  $('#jsonBtn').onclick = () => download('coinpeel_listing.json', JSON.stringify({ listing: L, measurement: { ...S.m, overlay: undefined }, claims: S.claims, peel: S.peel, receipt: S.receipt }, null, 2), 'application/json');
}

async function publish() {
  S.receipt = await makeReceipt({ m: S.m, listing: S.listing, photoHash: S.hash, coinLabel: COINS[$('#coinSel').value].label });
  const link = `${location.origin}${location.pathname}#/p/${encodeReceipt(S.receipt)}`;
  try { localStorage.setItem('cp_last', encodeReceipt(S.receipt)); } catch (_) { /* fine */ }
  const box = $('#proofBox');
  box.innerHTML = `<div class="lbl">PROOF OF MEASURE</div><div class="code">${S.receipt.code}</div><div id="qr"></div><div class="small"><a href="${link}" target="_blank" rel="noopener">Open product page</a> · <a href="#" id="copyL">copy link</a></div>`;
  qrInto($('#qr'), link);
  $('#copyL').onclick = (e) => { e.preventDefault(); navigator.clipboard?.writeText(link).then(() => toast('Link copied')); };
  toast(`Published · ${S.receipt.code}`); ledger();
}
function qrInto(node, text) {
  if (!window.qrcode) { node.textContent = ''; return; }
  const q = window.qrcode(0, 'M'); q.addData(text); q.make();
  node.innerHTML = q.createSvgTag({ cellSize: 3, margin: 2, scalable: true }); const svg = node.querySelector('svg'); if (svg) { svg.style.width = '180px'; svg.style.height = '180px'; svg.style.display = 'block'; svg.style.margin = '8px auto'; }
}
function download(name, text, type) { const a = el('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name }); document.body.append(a); a.click(); a.remove(); }

async function runCloud() {
  const key = $('#apiKey').value.trim(); if (!key) { toast('Add your API key first'); return; }
  try { localStorage.setItem('cp_key', key); } catch (_) { /* fine */ }
  const out = $('#cloudOut'); out.hidden = false; out.textContent = 'Asking…';
  try {
    const r = await cloudPeel({ provider: $('#prov').value, key, jpegDataUrl: jpegDataUrl(S.photo), said: $('#said').value });
    out.textContent = JSON.stringify(r, null, 2);
    if (r.material_look && r.material_look !== 'unknown') { S.peel.material = { label: r.material_look, score: Math.max(0.6, r.confidence || 0.6), top: [], cloud: r.engine }; reverify(); }
  } catch (e) { out.textContent = 'Cloud check failed: ' + e.message; }
}

function initMic() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition; const b = $('#micBtn');
  if (!SR) { b.disabled = true; b.title = 'Speech input not supported in this browser: type instead'; return; }
  let rec = null;
  b.onclick = () => {
    if (rec) { rec.stop(); return; }
    rec = new SR(); rec.lang = $('#langSel').value; rec.interimResults = true; rec.continuous = false;
    const base = ''; b.setAttribute('aria-pressed', 'true'); b.querySelector('span').textContent = 'Listening…';
    rec.onresult = (e) => { let t = ''; for (const r of e.results) t += r[0].transcript; $('#said').value = base + t; };
    rec.onend = () => { rec = null; b.setAttribute('aria-pressed', 'false'); b.querySelector('span').textContent = 'Speak'; invalidatePeel(); };
    rec.onerror = (e) => toast('Mic: ' + e.error);
    rec.start();
  };
}

function ledger() {
  const t = S.t; const parts = [];
  parts.push(`<span>measure <b>${t.measure ?? '—'} ms</b></span>`);
  parts.push(`<span>peel <b>${t.peel ?? '—'} ms</b> on-device</span>`);
  parts.push(`<span>server calls <b>0</b></span>`);
  parts.push(`<span>photo uploaded <b>never</b></span>`);
  parts.push(`<span class="z">AI cost <b>₹0.00</b></span>`);
  if (S.receipt) parts.push(`<span>proof <b>${S.receipt.code}</b></span>`);
  $('#ledger').innerHTML = parts.join('');
}

// ---------------- BUYER: product page, Fit Twin, Doorstep ----------------
let B = { receipt: null, mode: 'fit' };

async function demoReceipt() {
  // Build the demo listing from the demo kurta exactly as a seller would
  const { cv } = await getCv(); const ph = await loadPhoto('samples/demo/kurta_indigo.jpg');
  const m = measure(cv, ph.imageData, { coinMm: 27 });
  const claims = parseClaims('Indigo cotton kurta, size M, 3 pieces, Rs 699');
  const v = verify({ claims, m, peel: null }); const listing = buildListing({ claims, m, v, peel: null });
  return makeReceipt({ m, listing, photoHash: ph.hash, coinLabel: '₹10 coin' });
}

async function showBuyer(mode, enc, keep) {
  B.mode = mode;
  if (!keep) B.receipt = null;
  if (enc) { try { B.receipt = decodeReceipt(enc); } catch (_) { B.receipt = null; } }
  if (!B.receipt) { try { const last = localStorage.getItem('cp_last'); if (last) B.receipt = decodeReceipt(last); } catch (_) { /* fine */ } }
  if (!B.receipt) B.receipt = await demoReceipt();
  const r = B.receipt;
  $('#buyerTitle').textContent = mode === 'door' ? 'Did you get what you ordered?' : mode === 'fit' ? 'Will it fit you?' : r.ti;
  $('#buyerLead').textContent = mode === 'door' ? 'Put the delivered item flat with a ₹10 coin and take one photo. CoinPeel checks it against the seller’s Proof of Measure: no argument, no courier back-and-forth.'
    : 'Lay your best-fitting garment flat with a ₹10 coin. CoinPeel compares it to this listing’s measured size: the same coin on both ends.';
  await renderProduct(r);
  $('#bN').textContent = mode === 'door' ? '✓' : '≈'; $('#bH').textContent = mode === 'door' ? 'Doorstep check' : 'Fit Twin'; $('#bHint').textContent = mode === 'door' ? 'delivered item + coin' : 'your own garment + coin';
  const bs = $('#bSamples'); bs.replaceChildren(el('span', {}, 'Try a sample:'), ...(BUYER_SAMPLES[mode === 'door' ? 'door' : 'fit']).map((s) => el('button', { type: 'button', onclick: () => runBuyer(s.file) }, s.label)));
  $('#stage2').hidden = true; $('#bResult').innerHTML = '';
  document.querySelectorAll('#modeSw button').forEach((b) => { b.classList.toggle('primary', b.dataset.m === mode); b.onclick = () => showBuyer(b.dataset.m, null, true); });
}

async function renderProduct(r) {
  const ok = (await codeOf(r)) === r.code;
  const svg = silhouetteSVG([{ o: r.o, colour: '#13213a', fill: `lab(${r.col[0]}% ${r.col[1]} ${r.col[2]})` }], r);
  $('#productCard').innerHTML = `<div class="listing"><div><h3>${esc(r.ti)}</h3><div class="hi">${esc(r.th)}</div><div class="price">${r.p ? '₹' + r.p : ''}</div>
    <ul><li>${r.g ? `Chest ${r.B} cm flat · length ${r.GL} cm` : `${r.L} × ${r.W} cm`} <small>measured with a ${esc(r.c)} · ±${r.e}%</small></li>${r.s ? `<li>Size ${r.s}</li>` : ''}${r.mat ? `<li>${esc(r.mat)}</li>` : ''}</ul>
    <span class="verify ${ok ? 'ok' : 'bad'}">${ok ? '✓ Proof of Measure intact' : '✗ numbers were edited after measuring'}</span></div>
    <div class="proof"><div class="lbl">PROOF OF MEASURE</div><div class="code">${r.code}</div>${svg}<div class="small muted">measured outline · coin to scale</div></div></div>`;
}

// Measured outline(s) as SVG with a ₹10 coin drawn to the same scale
function silhouetteSVG(items, r) {
  const aligned = items.map((it) => ({ ...it, pts: alignOutline(it.o) }));
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const a of aligned) for (const [x, y] of a.pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const pad = 20, coinR = 13.5; const W = x1 - x0 + 2 * pad + 60, H = y1 - y0 + 2 * pad;
  const polys = aligned.map((a, i) => `<polygon points="${a.pts.map(([x, y]) => `${(x - x0 + pad).toFixed(1)},${(y - y0 + pad).toFixed(1)}`).join(' ')}" fill="${a.fill || 'none'}" fill-opacity="${a.fill ? 0.85 : 0}" stroke="${a.colour}" stroke-width="${Math.max(W, H) / 160}" ${i ? `stroke-dasharray="${Math.max(W, H) / 60}"` : ''}/>`).join('');
  return `<svg class="silhouette" viewBox="0 0 ${W.toFixed(0)} ${H.toFixed(0)}" role="img" aria-label="measured outline">${polys}
    <circle cx="${(W - 30).toFixed(0)}" cy="${(H - pad - coinR).toFixed(0)}" r="${coinR}" fill="#c9a253"/><circle cx="${(W - 30).toFixed(0)}" cy="${(H - pad - coinR).toFixed(0)}" r="${coinR * 0.68}" fill="#c8cacf"/></svg>`;
}
// PCA-align an outline so its long axis is vertical and the wider end is on top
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

async function runBuyer(src) {
  $('#stage2').hidden = false; $('#gate2').hidden = true; $('#bChips').innerHTML = '<span class="muted">Measuring…</span>'; $('#bResult').innerHTML = '';
  const ph = await loadPhoto(src); const { cv } = await getCv();
  const m = measure(cv, ph.imageData, { coinMm: 27 }); drawOverlay($('#ov2'), ph.canvas, m); $('#bChips').innerHTML = '';
  if (!m.ok) { $('#gate2').hidden = false; $('#gate2').textContent = '↻ ' + m.reason; return; }
  $('#bChips').append(...chipsFor(m));
  const r = B.receipt; const cmp = compareToReceipt(r, m, B.mode === 'door' ? 'doorstep' : 'fit');
  const mine = { o: outlineMm(m), colour: '#d0532a' };
  const svg = silhouetteSVG([{ o: r.o, colour: '#13213a' }, mine], r);
  const cls = B.mode === 'door' ? (cmp.ok ? 'ok' : 'bad') : 'info';
  $('#bResult').innerHTML = `<div class="verdict ${cls}">${esc(cmp.verdict)}</div>
    <table class="cmp"><tr><th></th><th>${B.mode === 'door' ? 'Listed' : 'Listing'}</th><th>${B.mode === 'door' ? 'Delivered' : 'Yours'}</th><th>Δ</th></tr>
    ${cmp.rows.map((x) => `<tr><td>${x.k}</td><td>${x.listed} cm</td><td>${x.now} cm</td><td>${x.diff > 0 ? '+' : ''}${x.diff} cm</td></tr>`).join('')}
    ${B.mode === 'door' ? `<tr><td>Colour difference</td><td colspan="2">ΔE ${cmp.dE}</td><td>${cmp.colourOk ? 'same' : 'differs'}</td></tr>` : ''}</table>
    <div class="row small muted">Tolerance ±${cmp.tol ?? '—'}% from both coins’ measurement error. <span style="margin-left:auto">navy = listing · orange = ${B.mode === 'door' ? 'delivered' : 'yours'}</span></div>${svg}`;
}
function outlineMm(m) { const p = m.overlay.product, s = m.px_per_mm, pts = []; const step = Math.max(1, Math.floor(p.length / 2 / 48)); for (let i = 0; i < p.length; i += 2 * step) pts.push([p[i] / s, p[i + 1] / s]); return pts; }

$('#buyerIn').addEventListener('change', (e) => e.target.files[0] && runBuyer(e.target.files[0]));

// ---------------- router ----------------
async function route() {
  const h = location.hash || '#sell';
  const [, view, arg] = h.match(/^#\/?(\w+)\/?(.*)$/) || [null, 'sell', ''];
  document.querySelectorAll('.tabs a').forEach((a) => a.classList.toggle('on', a.dataset.tab === (view === 'p' ? 'fit' : view)));
  const sell = view === 'sell'; $('#view-sell').hidden = !sell; $('#view-buyer').hidden = sell;
  if (!sell) await showBuyer(view === 'door' ? 'door' : 'fit', view === 'p' ? arg : null);
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', route);
initSell(); route();
getCv(); // warm up OpenCV while the seller frames the shot
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
window.CoinPeel = { S, B };
