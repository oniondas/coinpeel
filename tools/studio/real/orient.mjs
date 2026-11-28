// Real flat-lay photos (Wargön sorting table): garments lie with the waist / collar at the right. Check the lines land there.
import fs from 'fs'; import { loadCv } from '/home/user/coinpeel/tools/bench.mjs'; import { garmentMeasure } from '/home/user/coinpeel/js/measure.js';
const { cv } = await loadCv(); const items = JSON.parse(fs.readFileSync('/tmp/cp/garm/items.json'));
const K = { tshirt: 'top', shorts: 'bottom', socks: 'bent' }; const res = { tshirt: [0, 0], shorts: [0, 0], auto: {} }; const bad = [];
for (const it of items) {
  const a = garmentMeasure(cv, it.pts); res.auto[it.cat] = res.auto[it.cat] || [0, 0]; res.auto[it.cat][1]++; if (a.kind === K[it.cat]) res.auto[it.cat][0]++;
  if (it.cat === 'socks') continue;
  const g = garmentMeasure(cv, it.pts, K[it.cat]); const xs = it.pts.map((p) => p[0]); const cx = (Math.min(...xs) + Math.max(...xs)) / 2, W = Math.max(...xs) - Math.min(...xs);
  const L = Object.fromEntries(g.lines.map((l) => [l.name, l])); const vert = (l) => Math.abs(l.a[0] - l.b[0]) < Math.abs(l.a[1] - l.b[1]); const mx = (l) => (l.a[0] + l.b[0]) / 2;
  let ok;
  if (it.cat === 'shorts') ok = vert(L.waist) && mx(L.waist) > cx + 0.3 * W && !vert(L.length) && vert(L.leg) && mx(L.leg) < cx;
  else ok = vert(L.chest) && !vert(L.length) && mx(L.chest) > cx - 0.2 * W;
  res[it.cat][1]++; if (ok) res[it.cat][0]++; else bad.push(it.name);
}
console.log(JSON.stringify(res)); console.log('wrong:', bad.join(' '));
