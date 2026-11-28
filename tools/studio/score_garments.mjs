// Garment scorecard over virtual-studio renders of REAL garment photos: node tools/studio/score_garments.mjs DIR
// Truth = the same landmark measurements taken on the clean cut-out at its known size, so this isolates what the photo
// (coin, floor, light, tilt, segmentation) costs. Also reports the automatic garment-type guess.
import fs from 'fs'; import path from 'path';
import { loadCv, readImage } from '../bench.mjs';
import { measure, garmentMeasure } from '../../js/measure.js';
const dir = process.argv[2];   // optional argv[3]: the spec.json, to retake truth with the current landmark code
const truth = fs.readdirSync(dir).filter((f) => /^truth.*\.json$/.test(f)).flatMap((f) => JSON.parse(fs.readFileSync(path.join(dir, f)))).filter((t) => t.truth);
const { cv } = await loadCv(); const rows = [];
if (process.argv[3]) { const spec = Object.fromEntries(JSON.parse(fs.readFileSync(process.argv[3])).map((s) => [s.name, s]));
  for (const t of truth) { const sp = spec[t.name]; if (sp) { t.truth = garmentMeasure(cv, sp.pts, sp.hint).measures; t.auto_kind = garmentMeasure(cv, sp.pts).kind; } } }
for (const t of truth) {
  const img = readImage(path.join(dir, t.file)); const r = measure(cv, img, { coinMm: 27, gravity: t.sensor, kind: t.hint });
  const a = measure(cv, img, { coinMm: 27, gravity: t.sensor });
  const row = { file: t.file, cat: t.cat, surface: t.surface, light: t.light, tilt: t.tilt_deg, ok: r.ok, gate: r.gate, auto: a.ok ? a.kind : null, auto_clean: t.auto_kind, errs: {} };
  if (r.ok) for (const [k, v] of Object.entries(t.truth)) if (typeof v === 'number' && r.measures?.[k] != null) row.errs[k] = { truth: v, got: r.measures[k], cm: +(r.measures[k] - v).toFixed(1), pct: +(100 * (r.measures[k] / v - 1)).toFixed(1) };
  rows.push(row); if (process.env.VERBOSE) console.log(t.file, r.ok ? JSON.stringify(row.errs) : 'REFUSED ' + r.gate);
}
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : NaN; };
const want = { tshirt: 'top', shorts: 'bottom', socks: 'bent' };
console.log('garment  measured  measure        median|cm|  median|%|  p90|%|   within 1 cm   within 2 cm');
for (const cat of ['tshirt', 'shorts', 'socks']) {
  const g = rows.filter((r) => r.cat === cat), ok = g.filter((r) => r.ok); const keys = [...new Set(ok.flatMap((r) => Object.keys(r.errs)))];
  for (const k of keys) { const e = ok.map((r) => r.errs[k]).filter(Boolean); const cm = e.map((x) => Math.abs(x.cm)), pc = e.map((x) => Math.abs(x.pct)).sort((a, b) => a - b);
    console.log(`${cat.padEnd(8)} ${(ok.length + '/' + g.length).padEnd(9)} ${k.padEnd(14)} ${med(cm).toFixed(1).padStart(9)}  ${med(pc).toFixed(1).padStart(8)}  ${(pc[Math.floor(pc.length * 0.9)] ?? NaN).toFixed(1).padStart(6)}   ${(cm.filter((x) => x <= 1).length + '/' + cm.length).padStart(10)}   ${(cm.filter((x) => x <= 2).length + '/' + cm.length).padStart(10)}`); }
  const ref = {}; g.filter((r) => !r.ok).forEach((r) => (ref[r.gate] = (ref[r.gate] || 0) + 1)); if (Object.keys(ref).length) console.log(`${cat.padEnd(8)} refused: ${JSON.stringify(ref)}`);
  console.log(`${cat.padEnd(8)} auto type right: photo ${g.filter((r) => r.auto === want[cat]).length}/${g.length}, clean outline ${g.filter((r) => r.auto_clean === want[cat]).length}/${g.length}`);
}
console.log('\nworst:'); rows.filter((r) => r.ok).map((r) => ({ r, w: Math.max(0, ...Object.values(r.errs).map((x) => Math.abs(x.cm))) })).sort((a, b) => b.w - a.w).slice(0, 8)
  .forEach(({ r }) => console.log(' ', r.file, Object.entries(r.errs).map(([k, x]) => `${k} ${x.truth}->${x.got}`).join(', ')));
fs.writeFileSync(path.join(dir, 'score_garments.json'), JSON.stringify(rows, null, 1));
