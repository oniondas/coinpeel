// Tilt bench: per-tilt accuracy on pinhole-camera scenes (tools/synth_persp.py).
// Usage: node tools/bench_tilt.mjs DIR [nosensor]   -> table + JSON summary on the last line
import fs from 'node:fs'; import path from 'node:path';
import { measure } from '../js/measure.js';
import { loadCv, readImage } from './bench.mjs';
const dir = process.argv[2]; const useSensor = process.argv[3] !== 'nosensor';
const { cv } = await loadCv();
const truth = JSON.parse(fs.readFileSync(path.join(dir, 'truth.json'), 'utf8'));
const by = {}; const rows = [];
for (const t of truth) {
  const r = measure(cv, readImage(path.join(dir, t.file)), { coinMm: 27, ...(useSensor && t.sensor ? { gravity: t.sensor } : {}) });
  const k = t.tilt_deg; by[k] = by[k] || { n: 0, ok: 0, errs: [], within: 0, flags: 0 };
  const b = by[k]; b.n++;
  if (!r.ok) { rows.push({ file: t.file, gate: r.gate }); continue; }
  b.ok++;
  const garment = t.body_width_cm != null;
  const e = [Math.abs(r.length_cm / t.length_cm - 1), Math.abs((garment ? r.body_width_cm / t.body_width_cm : r.width_cm / t.width_cm) - 1)].map((x) => x * 100);
  b.errs.push(...e); if (Math.max(...e) <= r.err_pct) b.within++;
  if (r.flags?.length) b.flags++;
  rows.push({ file: t.file, e: e.map((x) => +x.toFixed(1)), bar: r.err_pct, tilt: r.tilt_deg, flags: r.flags || [] });
}
if (process.env.VERBOSE) for (const r of rows) console.log(JSON.stringify(r));
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : NaN; };
const out = {};
console.log('tilt  measured  median%  max%  inside-error-bar');
for (const k of Object.keys(by).map(Number).sort((a, b) => a - b)) {
  const b = by[k]; out[k] = { measured: `${b.ok}/${b.n}`, median: +med(b.errs).toFixed(2), max: b.errs.length ? +Math.max(...b.errs).toFixed(2) : null, inside: `${b.within}/${b.ok}` };
  console.log(`${String(k).padStart(3)}°   ${out[k].measured.padEnd(8)} ${String(out[k].median).padEnd(8)} ${String(out[k].max).padEnd(6)} ${out[k].inside}`);
}
console.log(JSON.stringify(out));
