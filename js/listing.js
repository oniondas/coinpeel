// CoinPeel · listing + Proof of Measure receipt. Deterministic templates: no AI writes the words,
// so nothing gets "prettier" than the truth.
import { COLOUR_HI, SIZE_CHART } from './verify.js';

const CAT = { kurta: ['Kurta', 'कुर्ता'], tshirt: ['T-shirt', 'टी-शर्ट'], shirt: ['Shirt', 'शर्ट'], saree: ['Saree', 'साड़ी'], scarf: ['Scarf / Dupatta', 'दुपट्टा'],
  dress: ['Dress', 'ड्रेस'], shorts: ['Shorts', 'शॉर्ट्स'], trousers: ['Trousers', 'पैंट'], socks: ['Socks', 'मोज़े'], bag: ['Bag', 'बैग'], wallet: ['Wallet', 'बटुआ'], book: ['Book', 'किताब'], box: ['Box', 'डिब्बा'], towel: ['Towel', 'तौलिया'], bedsheet: ['Bedsheet', 'चादर'] };
const MAT_HI = { cotton: 'सूती', silk: 'रेशमी', polyester: 'पॉलिएस्टर', wool: 'ऊनी', leather: 'चमड़ा', linen: 'लिनन', denim: 'डेनिम', rayon: 'रेयॉन', satin: 'साटन',
  georgette: 'जॉर्जेट', khadi: 'खादी', jute: 'जूट', paper: 'कागज़', wood: 'लकड़ी', plastic: 'प्लास्टिक', steel: 'स्टील' };
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : '');

export function buildListing({ claims, m, v, peel }) {
  const cat = claims.category || v.category || 'item';
  const [catEn, catHi] = CAT[cat] || [cap(cat), cat];
  const colour = claims.colour || v.colour;
  const matRaw = claims.material || null;
  const blend = /blend/.test(matRaw || '') || claims.material_blend;
  const mat = matRaw ? matRaw.replace(' blend', '') : null;
  const matEn = mat ? `${claims.material_pure ? 'Pure ' : ''}${cap(mat)}${blend ? '-blend' : ''}` : '';
  const look = /-look$/.test(mat || ''); const base = look ? mat.replace(/-look$/, '') : mat;
  const matHi = mat ? `${claims.material_pure ? 'शुद्ध ' : ''}${MAT_HI[base] || base}${look ? ' जैसा' : ''}${blend ? '-मिश्रित' : ''}` : '';
  const size = claims.size && claims.size !== 'FREE' ? claims.size : v.sizeFit?.size;
  const pattern = peel?.pattern?.score > 0.45 && peel.pattern.label !== 'solid' ? peel.pattern.label : null;
  const sized = size && (v.isGarment || v.isBottom);   // a size letter is only shown on clothes
  const titleEn = [cap(colour), pattern && cap(pattern), matEn, catEn].filter(Boolean).join(' ') + (sized ? ` · Size ${size}` : '');
  const titleHi = [COLOUR_HI[colour], matHi, catHi].filter(Boolean).join(' ') + (sized ? ` · साइज़ ${size}` : '');
  const bullets = [];
  if (m?.ok) {
    if (v.isGarment) bullets.push([`Measured flat: chest ${m.body_width_cm} cm (${v.sizeFit.chest_in_measured}" round), length ${m.garment_length_cm} cm`, `नाप (फ्लैट): छाती ${m.body_width_cm} सेमी, लंबाई ${m.garment_length_cm} सेमी`]);
    else bullets.push([`Measured: ${m.length_cm} × ${m.width_cm} cm`, `नाप: ${m.length_cm} × ${m.width_cm} सेमी`]);
    bullets.push([`Colour taken from the photo: ${colour}`, `रंग फोटो से: ${COLOUR_HI[colour] || colour}`]);
  }
  if (mat) bullets.push([`Material: ${matEn}`, `कपड़ा: ${matHi}`]);
  if (claims.stock) bullets.push([`${claims.stock} in stock`, `${claims.stock} पीस उपलब्ध`]);
  bullets.push([`Measured with a ₹10 coin · ±${m?.err_pct ?? '—'}% · Proof of Measure on the page`, `₹10 के सिक्के से नापा गया · ±${m?.err_pct ?? '—'}%`]);
  return { cat, catEn, catHi, titleEn, titleHi, bullets, price: claims.price || null, size: sized ? size : null, colour, material: matEn || null, garment: !!v.isGarment,
    sizeChart: v.isGarment ? SIZE_CHART.map((s) => ({ ...s, you: s.size === size })) : null };
}

// ---------- Proof of Measure: a tamper-evident receipt that travels in the link ----------
// receipt = measured numbers + simplified outline (mm) + photo SHA-256 + listing fields; code = first 8 bytes of SHA-256(receipt)
export async function makeReceipt({ m, listing, photoHash, coinLabel }) {
  const outline = simplifyOutline(m);
  const r = { v: 1, t: Math.floor(Date.now() / 1000), c: coinLabel || '₹10', L: m.length_cm, W: m.width_cm, B: m.body_width_cm, GL: m.garment_length_cm, g: (listing.garment ?? !!listing.sizeChart) ? 1 : 0,
    e: m.err_pct, col: m.colour_lab.map((x) => Math.round(x)), cat: listing.cat, ti: listing.titleEn, th: listing.titleHi, p: listing.price, s: listing.size || null,
    mat: listing.material, ph: photoHash.slice(0, 16), o: outline,
    // how the photo was corrected, and the anti-cheat checks, are part of what the code signs
    q: { tilt: m.tilt_deg, how: m.correction || 'coin', plane: m.same_plane || 'n/a', level: m.level_gap_deg ?? null, flags: (m.flags || []).map((f) => f.id) } };
  r.code = await codeOf(r);
  return r;
}
export async function codeOf(r) { const { code, ...rest } = r; const h = await sha256(JSON.stringify(rest)); return `CP-${h.slice(0, 4)}-${h.slice(4, 8)}`.toUpperCase(); }
export async function sha256(input) {
  const buf = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  const d = await crypto.subtle.digest('SHA-256', buf); return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
export function encodeReceipt(r) { const s = JSON.stringify(r); return btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
export function decodeReceipt(s) { const b = s.replace(/-/g, '+').replace(/_/g, '/'); return JSON.parse(decodeURIComponent(escape(atob(b)))); }

// outline in mm relative to its own min corner, ~48 points (enough to draw the measured silhouette)
function simplifyOutline(m) {
  let pts = [];
  if (m.outline_mm) { const step = Math.max(1, Math.floor(m.outline_mm.length / 28)); pts = m.outline_mm.filter((_, i) => i % step === 0); }
  else { const p = m.overlay.product, s = m.px_per_mm; const step = Math.max(1, Math.floor(p.length / 2 / 28)); for (let i = 0; i < p.length; i += 2 * step) pts.push([p[i] / s, p[i + 1] / s]); }
  const mx = Math.min(...pts.map((q) => q[0])), my = Math.min(...pts.map((q) => q[1]));
  return pts.map(([x, y]) => [Math.round(x - mx), Math.round(y - my)]);
}

export function toCSV(listing, receipt) {
  const row = { title_en: listing.titleEn, title_hi: listing.titleHi, category: listing.cat, price_inr: listing.price ?? '', size: listing.size ?? '', colour: listing.colour ?? '',
    material: listing.material ?? '', length_cm: receipt?.L, width_cm: receipt?.W, chest_flat_cm: receipt?.B, proof_code: receipt?.code ?? '' };
  const q = (x) => `"${String(x ?? '').replace(/"/g, '""')}"`;
  return Object.keys(row).join(',') + '\n' + Object.values(row).map(q).join(',') + '\n';
}

// ---------- Buyer side: compare a second coin-measured photo with the receipt ----------
export function compareToReceipt(r, m2, mode) {
  const garment = !!r.g;
  const pairs = garment ? [['Chest (flat)', r.B, m2.body_width_cm], ['Length', r.GL, m2.garment_length_cm]] : [['Length', r.L, m2.length_cm], ['Width', r.W, m2.width_cm]];
  // Combined uncertainty of two independent coin measurements. err_pct is already a summed, worst-case bound for each
  // photo, so their root-sum-square is the bound for the difference; the old extra x1.4 let a 3 cm narrower kurta pass.
  const tol = Math.max(3, Math.hypot(r.e, m2.err_pct)) / 100;
  const rows = pairs.map(([k, a, b]) => ({ k, listed: a, now: b, diff: +(b - a).toFixed(1), pct: +(100 * (b - a) / a).toFixed(1), ok: Math.abs(b - a) / a <= tol }));
  const dE = Math.hypot(...r.col.map((x, i) => x - m2.colour_lab[i]));
  const colourOk = dE < 18;
  if (mode === 'doorstep') {
    const ok = rows.every((x) => x.ok) && colourOk;
    return { rows, dE: +dE.toFixed(1), colourOk, ok, tol: +(tol * 100).toFixed(1),
      verdict: ok ? 'Matches the listing. Size and colour are what was promised.' : `Does not match the listing: ${rows.filter((x) => !x.ok).map((x) => `${x.k.toLowerCase()} ${x.diff > 0 ? '+' : ''}${x.diff} cm`).concat(colourOk ? [] : ['colour differs']).join(', ')}. Return is justified.` };
  }
  // fit twin: buyer's own best-fitting garment vs listing
  const chest = rows[0]; const d = -chest.diff; // listing minus buyer's garment
  if (!garment) { const big = Math.abs(d) <= 1.5 ? 'the same size as yours' : d > 0 ? 'bigger than yours' : 'smaller than yours';
    return { rows, d: +d.toFixed(1), feel: big, verdict: `This one is ${Math.abs(d).toFixed(1)} cm ${d >= 0 ? 'longer' : 'shorter'} than the one you measured: ${big}.` }; }
  const feel = Math.abs(d) <= 1.5 ? 'fits like your own' : d > 0 ? (d <= 4 ? 'a little looser than yours' : 'much looser than yours') : (d >= -4 ? 'a little tighter than yours' : 'much tighter than yours');
  return { rows, d: +d.toFixed(1), feel, verdict: `This one is ${Math.abs(d).toFixed(1)} cm ${d >= 0 ? 'wider' : 'narrower'} across the chest than your garment: ${feel}.` };
}
