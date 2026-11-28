// CoinPeel · Verifier — every claim checked by code against the measurement and the photo.
// Output: flags (each with a reason and a one-tap fix) and a Return-Risk score the seller can read.
import { GARMENTS } from './claims.js';

// Colour families as Lab hue/lightness regions (deterministic, explainable)
export function colourFamily(lab) {
  const [L, a, b] = lab; const C = Math.hypot(a, b); let h = Math.atan2(b, a) * 180 / Math.PI; if (h < 0) h += 360;
  if (C < 10) return L > 80 ? 'white' : L < 28 ? 'black' : 'grey';
  if (L < 22 && C < 18) return 'black';
  if (h < 20 || h >= 345) return C > 25 && L > 62 ? 'pink' : 'red';
  if (h < 45) return L > 70 ? 'pink' : 'red';
  if (h < 70) return L < 55 ? 'brown' : 'orange';
  if (h < 105) return L < 55 ? 'brown' : 'yellow';
  if (h < 190) return 'green';
  if (h < 300) return h > 280 && C < 30 ? 'purple' : 'blue';
  return L > 60 ? 'pink' : 'purple';
}
export const COLOUR_HI = { red: 'लाल', blue: 'नीला', green: 'हरा', yellow: 'पीला', black: 'काला', white: 'सफ़ेद', pink: 'गुलाबी', brown: 'भूरा', orange: 'नारंगी', purple: 'बैंगनी', grey: 'सलेटी' };
const NEAR = { red: ['pink', 'orange', 'purple', 'brown'], pink: ['red', 'purple'], orange: ['red', 'yellow', 'brown'], yellow: ['orange'], brown: ['orange', 'red', 'black'],
  green: [], blue: ['purple'], purple: ['blue', 'pink', 'red'], white: ['grey'], grey: ['white', 'black'], black: ['grey', 'brown'] };

// Flat body width (cm, chest/2 + ease) for common Indian unisex sizes. Source: typical brand size charts
// (chest inches 36/38/40/42/44/46). A seller can override with their own chart.
export const SIZE_CHART = [
  { size: 'XS', chest_in: 34, flat_cm: 44.5 }, { size: 'S', chest_in: 36, flat_cm: 47 }, { size: 'M', chest_in: 38, flat_cm: 49.5 },
  { size: 'L', chest_in: 40, flat_cm: 52 }, { size: 'XL', chest_in: 42, flat_cm: 54.5 }, { size: 'XXL', chest_in: 44, flat_cm: 57 },
];
export function sizeFromWidth(cm) {
  let best = SIZE_CHART[0]; for (const s of SIZE_CHART) if (Math.abs(s.flat_cm - cm) < Math.abs(best.flat_cm - cm)) best = s;
  const tooSmall = cm < SIZE_CHART[0].flat_cm - 4, tooBig = cm > SIZE_CHART.at(-1).flat_cm + 4;
  return { ...best, out_of_chart: tooSmall || tooBig, chest_in_measured: +(cm * 2 / 2.54).toFixed(1) };
}

// Material "look" families the photo can actually support or contradict
const SHEEN_MATS = new Set(['silk', 'satin', 'polyester', 'georgette', 'rayon']);
const MATTE_MATS = new Set(['cotton', 'khadi', 'linen', 'wool', 'jute', 'denim']);

// Bottoms and socks: clothing, but a chest size chart says nothing about them.
const NOT_CHEST = new Set(['shorts', 'trousers', 'socks']);
export function verify({ claims, m, peel }) {
  const flags = []; const add = (f) => flags.push(f);
  const cat = claims.category || (peel?.category?.label !== 'other' ? peel?.category?.label : null) || null;
  // A chest-sized garment: a top by name, or (nothing said) a top by its outline. When the measurement knows the outline is
  // shorts or socks, that wins over the old 'garment_like' guess.
  const outlineTop = m?.kind ? m.kind === 'top' : !!m?.garment_like;
  const isGarment = GARMENTS.has(cat) || (!cat && outlineTop);
  const isBottom = NOT_CHEST.has(cat) || (!cat && (m?.kind === 'bottom' || m?.kind === 'bent'));

  // 1. Size label vs measured body width (the #1 return reason)
  let sizeFit = null;
  if (m?.ok && isGarment) {
    sizeFit = sizeFromWidth(m.body_width_cm);
    if (claims.size && claims.size !== 'FREE') {
      const idx = (s) => SIZE_CHART.findIndex((x) => x.size === s);
      const gap = idx(claims.size) - idx(sizeFit.size);
      if (Math.abs(gap) >= 1) add({ id: 'size', sev: Math.abs(gap) >= 2 ? 3 : 2, claim: `Size ${claims.size}`, found: `${m.body_width_cm} cm flat chest = size ${sizeFit.size}`,
        why: `A ${claims.size} needs about ${SIZE_CHART[idx(claims.size)].flat_cm} cm across the chest. This one measures ${m.body_width_cm} cm.`, fix: { size: sizeFit.size } });
    } else if (!claims.size) add({ id: 'size_missing', sev: 1, claim: 'No size said', found: `Measures as ${sizeFit.size}`, why: 'Listing has no size; we filled it from the measurement.', fix: { size: sizeFit.size } });
  }
  // 1b. A garment size label on something that isn't a garment ("XL scarf") is a promise nobody can check
  // 1a. A round-chest claim ('40 inch chest') against the flat chest: flat ≈ round / 2 plus ~1 cm of ease
  if (m?.ok && isGarment && claims.chest_cm) {
    const want = claims.chest_cm / 2 + 1.2, gap = m.body_width_cm - want, tol = Math.max(2.5, m.body_width_cm * m.err_pct / 100 * 1.5);
    if (Math.abs(gap) > tol) add({ id: 'chest', sev: Math.abs(gap) > 2 * tol ? 3 : 2, claim: `${(claims.chest_cm / 2.54).toFixed(0)}" chest`, found: `fits a ${(2 * (m.body_width_cm - 1.2) / 2.54).toFixed(0)}" chest`,
      why: `A ${(claims.chest_cm / 2.54).toFixed(0)}" chest needs about ${want.toFixed(1)} cm across, laid flat. This one measures ${m.body_width_cm} cm.`, fix: { chest_cm: +(2 * (m.body_width_cm - 1.2)).toFixed(1) } });
  }
  if (m?.ok && !isGarment && !isBottom && claims.size && claims.size !== 'FREE')
    add({ id: 'size_label', sev: 2, claim: `Size ${claims.size}`, found: `${m.length_cm} × ${m.width_cm} cm`, why: `"${claims.size}" means nothing for a ${cat || 'this item'}. Buyers get the measured size instead.`, fix: { size: null } });
  // 2. Spoken dimensions vs measured (e.g. "2 metre dupatta", "30 by 20 cm")
  if (m?.ok && claims.dims_cm?.length) {
    const meas = [m.length_cm, m.width_cm];
    claims.dims_cm.slice(0, 2).forEach((d, i) => {
      const e = Math.abs(d - meas[i]) / meas[i];
      if (e > Math.max(0.06, m.err_pct / 100 * 2.5)) add({ id: 'dim' + i, sev: e > 0.2 ? 3 : 2, claim: `${d} cm`, found: `${meas[i]} cm`, why: d / meas[i] >= 1.5 ? `Said ${d} cm, but it is ${meas[i]} cm: ${(d / meas[i]).toFixed(1)}× shorter than promised.` : `Said ${d} cm, measured ${meas[i]} cm (${Math.round(e * 100)}% off).`, fix: { dims_cm: meas } });
    });
  }
  // 3. Colour said vs colour in the pixels
  let colour = null;
  if (m?.ok) {
    colour = colourFamily(m.colour_lab);
    if (claims.colour && claims.colour !== colour && !(NEAR[colour] || []).includes(claims.colour))
      add({ id: 'colour', sev: 2, claim: `Colour ${claims.colour}`, found: `photo is ${colour}`, why: `Photo pixels read as ${colour} (median Lab ${m.colour_lab.join(', ')}).`, fix: { colour } });
  }
  // 4. Material: "pure silk" on a matte photo, or "pure cotton" on a shiny one — the Peel's AI look + sheen measure
  if (claims.material) {
    const look = peel?.material?.label; const conf = peel?.material?.score || 0;
    const sheen = m?.sheen ?? null;
    const claimShiny = SHEEN_MATS.has(claims.material), claimMatte = MATTE_MATS.has(claims.material);
    const lookShiny = look ? SHEEN_MATS.has(look) : null;
    let contradict = false, evidence = [];
    if (look && conf >= 0.35 && look !== claims.material && lookShiny !== null && ((claimShiny && !lookShiny) || (claimMatte && lookShiny))) { contradict = true; evidence.push(`AI look: ${look} (${Math.round(conf * 100)}%)`); }
    if (claims.material_pure && look === 'polyester' && conf >= 0.4 && claims.material !== 'polyester') { contradict = true; evidence.push(`AI look: synthetic (${Math.round(conf * 100)}%)`); }
    if (sheen !== null && claimMatte && sheen > 0.06) { contradict = true; evidence.push(`${Math.round(sheen * 100)}% specular highlights`); }
    if (sheen !== null && claims.material === 'silk' && sheen < 0.005 && look && look !== 'silk') { contradict = true; evidence.push('no silk sheen in the photo'); }
    const PROOF_MATS = { silk: 'Silk Mark tag', wool: 'Woolmark tag', leather: 'leather tag', cotton: 'fabric label', khadi: 'Khadi Mark tag' };
    if (!contradict && claims.material_pure && PROOF_MATS[claims.material])
      add({ id: 'purity', sev: 1, claim: `Pure ${claims.material}`, found: look ? `AI look: ${look} (${Math.round(conf * 100)}%)` : 'not provable from a photo',
        why: `"Pure ${claims.material}" is the claim buyers return items over. Add a close-up of the ${PROOF_MATS[claims.material]}, or list it as "${claims.material}-look".`, fix: { material: `${claims.material}-look`, material_pure: false } });
    if (contradict) {
      const sev = claims.material_pure ? 3 : 2;
      const fixMat = look && conf >= 0.4 ? look : `${claims.material}-look`;
      add({ id: 'material', sev, claim: `${claims.material_pure ? 'Pure ' : ''}${claims.material}`, found: evidence.join(' · '), why: `The photo doesn't support "${claims.material_pure ? 'pure ' : ''}${claims.material}". Say "${fixMat}", or add a close-up of the fabric tag.`, fix: { material: fixMat, material_pure: false } });
    }
  }
  // 5. Category said vs what the AI sees
  if (claims.category && peel?.category?.label && peel.category.score > 0.5 && peel.category.label !== claims.category && !sameFamily(claims.category, peel.category.label))
    add({ id: 'category', sev: 2, claim: claims.category, found: peel.category.label === 'other' ? `doesn't look like clothing (${Math.round(peel.category.score * 100)}%)` : `looks like a ${peel.category.label} (${Math.round(peel.category.score * 100)}%)`, why: 'Category and photo disagree.', fix: peel.category.label === 'other' ? null : { category: peel.category.label } });
  // 6. Mandatory fields
  if (!claims.price) add({ id: 'price', sev: 1, claim: 'No price', found: '—', why: 'Marketplaces reject listings without a price.', fix: null });
  if (!cat) add({ id: 'category_missing', sev: 1, claim: 'No category', found: '—', why: 'Say what it is: kurta, scarf, bag…', fix: null });
  if (!claims.material && (isGarment || isBottom)) add({ id: 'material_missing', sev: 1, claim: 'No fabric', found: '—', why: '"Not as described" returns start with unknown fabric.', fix: null });

  // 7. Photo checks from the measurement (tilted photo, coin not flat, coin off the item's surface)
  for (const f of m?.flags || []) add({ id: `m_${f.id}`, sev: f.sev, claim: 'Photo', found: '', why: f.why, fix: null });

  // Return-Risk: 0–100. Base risk for the category, plus each unresolved flag. Every point has a reason.
  const base = isGarment || isBottom ? 18 : 6;
  const pts = flags.reduce((s, f) => s + [0, 6, 16, 30][f.sev], 0);
  const measuredBonus = m?.ok ? -6 : 0; // a real size chart lowers fit returns
  const score = Math.max(2, Math.min(98, base + pts + measuredBonus));
  const level = score >= 45 ? 'HIGH' : score >= 25 ? 'MEDIUM' : 'LOW';
  return { flags, score, level, sizeFit, colour, isGarment, isBottom, category: cat, block: flags.some((f) => f.sev >= 3) };
}
const WEAR = ['kurta', 'tshirt', 'shirt', 'dress', 'top', 'saree', 'scarf', 'bag', 'wallet', 'trousers', 'shorts', 'socks'];
// 'other' is the tiny model's "not one of our garment classes": it only disagrees with a garment claim.
function sameFamily(a, b) { if (a === 'other' || b === 'other') return !WEAR.includes(a === 'other' ? b : a); const tops = ['kurta', 'tshirt', 'shirt', 'dress', 'top']; const cloths = ['scarf', 'saree', 'towel', 'bedsheet']; const legs = ['shorts', 'trousers']; return (tops.includes(a) && tops.includes(b)) || (cloths.includes(a) && cloths.includes(b)) || (legs.includes(a) && legs.includes(b)); }

export function applyFixes(claims, flags, ids) {
  const out = { ...claims };
  for (const f of flags) if (f.fix && (!ids || ids.includes(f.id))) Object.assign(out, f.fix);
  return out;
}
