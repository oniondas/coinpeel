// Accuracy bench: runs the exact browser measurement code (js/measure.js) under Node on a folder
// of photos with a truth.json, and prints per-item and median errors.
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
import jpeg from 'jpeg-js';
import { measure } from '../js/measure.js';
const require = createRequire(import.meta.url);
export async function loadCv() {
  const cv = require('../vendor/opencv.js');
  // Emscripten module is a self-resolving thenable: never `await` it directly
  if (!cv.Mat) await new Promise((r) => { cv.onRuntimeInitialized = r; });
  return { cv };
}
export function readImage(file) {
  const raw = jpeg.decode(fs.readFileSync(file), { useTArray: true, formatAsRGBA: true, maxMemoryUsageInMB: 1024 });
  return { data: new Uint8ClampedArray(raw.data.buffer), width: raw.width, height: raw.height };
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const dir = process.argv[2] || 'samples/synth'; const useSensor = process.argv[3] !== 'nosensor';
  const { cv } = await loadCv();
  const truth = JSON.parse(fs.readFileSync(path.join(dir, 'truth.json'), 'utf8'));
  const errs = [], rows = [];
  for (const t of truth) {
    const r = measure(cv, readImage(path.join(dir, t.file)), { coinMm: t.coin_mm || 27, ...(useSensor && t.sensor ? { gravity: t.sensor } : {}) });
    if (!r.ok) { rows.push(`${t.file.padEnd(26)} FAIL ${r.gate}: ${r.reason}`); continue; }
    const eL = 100 * (r.length_cm - t.length_cm) / t.length_cm, eW = 100 * (r.width_cm - t.width_cm) / t.width_cm;
    errs.push(Math.abs(eL), Math.abs(eW));
    let extra = '';
    if (t.body_width_cm) extra = ` body ${r.body_width_cm}/${t.body_width_cm} len ${r.garment_length_cm}`;
    rows.push(`${t.file.padEnd(26)} L ${r.length_cm}/${t.length_cm} (${eL.toFixed(1)}%)  W ${r.width_cm}/${t.width_cm} (${eW.toFixed(1)}%)  tilt ${r.tilt_deg}/${t.tilt_deg}${extra}  ±${r.err_pct}%  ${r.ms}ms`);
  }
  errs.sort((a, b) => a - b);
  console.log(rows.join('\n'));
  const med = errs[errs.length >> 1], p90 = errs[Math.floor(errs.length * 0.9)];
  console.log(`\nmeasured ${errs.length / 2}/${truth.length}  median |error| ${med?.toFixed(2)}%  p90 ${p90?.toFixed(2)}%  max ${errs.at(-1)?.toFixed(2)}%`);
}
