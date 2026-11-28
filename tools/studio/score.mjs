// Scorecard over virtual-studio renders: node tools/studio/score.mjs DIR [nosensor]
// Prints error by surface, by light, by item, plus refusals (with reasons) and "inside the error bar" counts.
import fs from 'fs'; import path from 'path';
import { loadCv, readImage } from '../bench.mjs';
import { measure } from '../../js/measure.js';
const dir = process.argv[2]; const useSensor = process.argv[3] !== 'nosensor';
const truth = fs.readdirSync(dir).filter((f) => /^truth.*\.json$/.test(f)).flatMap((f) => JSON.parse(fs.readFileSync(path.join(dir, f))));
const { cv } = await loadCv(); const rows = [];
for (const t of truth) {
  const t0 = Date.now(); const r = measure(cv, readImage(path.join(dir, t.file)), { coinMm: 27, ...(useSensor ? { gravity: t.sensor } : {}) });
  const row = { ...t, ok: r.ok, gate: r.gate, ms: Date.now() - t0 };
  if (r.ok) {
    const eL = 100 * (r.length_cm / t.length_cm - 1), eW = 100 * (r.width_cm / t.width_cm - 1);
    Object.assign(row, { eL, eW, err: Math.max(Math.abs(eL), Math.abs(eW)), bar: r.err_pct, flags: (r.flags || []).map((f) => f.id), got: [r.length_cm, r.width_cm] });
  }
  rows.push(row); if (process.env.VERBOSE) console.log(t.file, r.ok ? `${row.err.toFixed(1)}% ±${row.bar}` : 'FAIL ' + r.gate);
}
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : NaN; };
function table(key) {
  const groups = {}; for (const r of rows) (groups[r[key]] = groups[r[key]] || []).push(r);
  console.log(`\n${key.padEnd(12)} measured  median%  max%  inside-bar  refused`);
  for (const [k, g] of Object.entries(groups).sort()) {
    const ok = g.filter((r) => r.ok); const e = ok.map((r) => r.err); const inside = ok.filter((r) => r.err <= r.bar + 0.05).length;
    const ref = {}; g.filter((r) => !r.ok).forEach((r) => (ref[r.gate] = (ref[r.gate] || 0) + 1));
    console.log(`${String(k).padEnd(12)} ${String(ok.length + '/' + g.length).padEnd(9)} ${med(e).toFixed(2).padStart(6)}  ${(e.length ? Math.max(...e) : NaN).toFixed(1).padStart(5)}  ${String(inside + '/' + ok.length).padEnd(10)}  ${Object.entries(ref).map(([a, b]) => `${a}×${b}`).join(' ')}`);
  }
}
table('surface'); table('light'); table('kind');
const ok = rows.filter((r) => r.ok);
console.log(`\nALL measured ${ok.length}/${rows.length}  median ${med(ok.map((r) => r.err)).toFixed(2)}%  inside bar ${ok.filter((r) => r.err <= r.bar + 0.05).length}/${ok.length}  median time ${med(rows.map((r) => r.ms))} ms`);
console.log('\nworst:'); ok.sort((a, b) => b.err - a.err).slice(0, 8).forEach((r) => console.log(`  ${r.file}  ${r.eL.toFixed(1)}% / ${r.eW.toFixed(1)}%  ±${r.bar}  ${r.flags.join(',')}`));
fs.writeFileSync(path.join(dir, 'score.json'), JSON.stringify(rows, null, 1));
