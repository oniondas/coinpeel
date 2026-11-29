// CoinPeel · agent mode (optional, off by default). A vision model looks at the photo first, the way a person would:
// where is the coin, where is the item, what kind of item, is our outline right. It never measures: it only steers
// our own geometry (the same box / coin / tap path as a hand fix), so every number stays deterministic and checkable.
// One small call per photo (768 px JPEG ≈ 260 image tokens). No key, offline, or any error: the on-device result stands.

export const AGENT = { model: 'gemini-3.1-flash-lite', inrPerUsd: 88, side: 768 };
// Fast: 3.1 Flash-Lite (published prices; in a 29 Nov bench on real photos: 2.2 s, well-formed points every run,
// where 3.5 Flash-Lite often returned a point as a box). Precise: Google's embodied-reasoning model, built for pointing and boxes in
// 0-1000 image coordinates; its price is not in our table, so the app shows tokens instead of rupees for it.
export const MODELS = { 'gemini-3.1-flash-lite': { tag: 'fast', usdIn: 0.25, usdOut: 1.50 }, 'gemini-robotics-er-2-preview': { tag: 'precise' } };
const KEY = 'cp_agent', TYPES = ['top', 'bottom', 'bent', 'flat', 'round', 'rect'];

export function agentConf() {
  try { const c = JSON.parse(localStorage.getItem(KEY) || '{}'); return { on: !!c.on && !!c.key, key: c.key || '', model: MODELS[c.model] ? c.model : AGENT.model }; } catch (_) { return { on: false, key: '', model: AGENT.model }; }
}
export function setAgentConf(c) { try { localStorage.setItem(KEY, JSON.stringify(c)); } catch (_) { /* private mode */ } }

const PROMPT = (ours) => `You check a photo for a measuring app. The photo shows one item lying flat (clothing, a box, a device, a book...) and one Indian coin next to it used as the scale.
Coordinates: [ymin, xmin, ymax, xmax] or [y, x], integers normalised to 0-1000 of the image.
${ours ? `The app's own reading: coin box ${JSON.stringify(ours.coin_box_2d)}, item box ${JSON.stringify(ours.item_box_2d)}, item type "${ours.kind}".` : 'The app could not read this photo on its own.'}
Return only JSON with these keys:
{"coin_box_2d":[..] tight box around the real metal coin (not a printed circle, button or heart), or null if no coin,
 "item_box_2d":[..] tight box around the whole item, including sleeves, legs and straps, excluding the coin,
 "item_point":[y,x] a point clearly on the item's own fabric or surface, away from its edges and from any print,
 "item_type": one of "top" (t-shirt, shirt, kurta, top), "bottom" (shorts, pants), "bent" (socks or a curved item), "rect" (box, book, phone, tablet, case), "round", "flat" (anything else),
 "coin_ok": true if the app's coin box is on the real coin, "outline_ok": true if the app's item box hugs the whole item,
 "laid_ok": true if a garment is laid flat with sleeves or legs spread and not folded,
 "retake": null, or one short sentence telling the seller what to fix if the photo cannot be measured (blurred, coin missing or covered, item cut off by the frame)}`;

// Box helpers on 0-1000 [ymin,xmin,ymax,xmax].
const okBox = (b) => Array.isArray(b) && b.length === 4 && b.every((v) => Number.isFinite(v)) && b[2] > b[0] && b[3] > b[1];
export function iou(a, b) {
  const y0 = Math.max(a[0], b[0]), x0 = Math.max(a[1], b[1]), y1 = Math.min(a[2], b[2]), x1 = Math.min(a[3], b[3]);
  const i = Math.max(0, y1 - y0) * Math.max(0, x1 - x0), u = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - i;
  return u > 0 ? i / u : 0;
}
export const toN = (b, W, H) => [b.y0 / H, b.x0 / W, b.y1 / H, b.x1 / W].map((v) => Math.round(Math.min(1, Math.max(0, v)) * 1000));
export const fromN = (n, W, H) => ({ x0: n[1] / 1000 * W, y0: n[0] / 1000 * H, x1: n[3] / 1000 * W, y1: n[2] / 1000 * H });

// The model's text, made safe: anything malformed becomes null, nothing is trusted beyond shape.
export function parseLook(text) {
  let j; try { j = JSON.parse(String(text).replace(/^```(json)?|```$/gm, '').trim()); } catch (_) { return null; }
  if (!j || typeof j !== 'object') return null;
  // a point given as a small box ([y0,x0,y1,x1], seen from Flash-Lite) becomes its centre
  const ip = Array.isArray(j.item_point) && j.item_point.length === 4 ? [(j.item_point[0] + j.item_point[2]) / 2, (j.item_point[1] + j.item_point[3]) / 2] : j.item_point;
  const pt = Array.isArray(ip) && ip.length === 2 && ip.every((v) => Number.isFinite(v) && v >= 0 && v <= 1000) ? ip : null;
  return { coin: okBox(j.coin_box_2d) ? j.coin_box_2d : null, item: okBox(j.item_box_2d) ? j.item_box_2d : null, point: pt,
    type: TYPES.includes(j.item_type) ? j.item_type : null, coin_ok: j.coin_ok === true, outline_ok: j.outline_ok === true, laid_ok: j.laid_ok !== false,
    retake: typeof j.retake === 'string' && j.retake.trim() ? j.retake.trim().slice(0, 200) : null };
}

// Decide what to do with a look. Pure, so tests pin it down. `ours` is our reading in image pixels
// ({ box, coin: {cx,cy,r} } or null when we failed), `m` our measurement, W/H the image size.
export function agentPlan(look, ours, m, W, H) {
  if (!look) return { action: 'keep', why: 'no_answer' };
  if (look.retake && !look.item) return { action: 'retake', why: look.retake };
  if (!look.coin || !look.item) return look.retake ? { action: 'retake', why: look.retake } : { action: 'keep', why: 'unsure' };
  const c = fromN(look.coin, W, H), coin = { cx: (c.x0 + c.x1) / 2, cy: (c.y0 + c.y1) / 2, r: ((c.x1 - c.x0) + (c.y1 - c.y0)) / 4 };
  const item = fromN(look.item, W, H), pad = 0.03 * Math.max(item.x1 - item.x0, item.y1 - item.y0);
  const box = { x0: Math.max(0, item.x0 - pad), y0: Math.max(0, item.y0 - pad), x1: Math.min(W, item.x1 + pad), y1: Math.min(H, item.y1 + pad) };
  const tap = look.point ? { x: look.point[1] / 1000 * W, y: look.point[0] / 1000 * H } : null;
  const kind = look.type && look.type !== m?.kind && !(['rect', 'round'].includes(look.type) && m?.kind === 'flat') ? look.type : null;
  const coinOff = !ours || Math.hypot(ours.coin.cx - coin.cx, ours.coin.cy - coin.cy) > Math.max(ours.coin.r, coin.r);
  const boxOff = !ours || iou(toN(ours.box, W, H), toN(box, W, H)) < 0.8;
  const why = [];
  if (!m?.ok) why.push('our_fail'); if (coinOff) why.push('coin'); if (boxOff) why.push('outline'); if (kind) why.push('type');
  if (!why.length) return { action: 'keep', why: 'agrees', laid_ok: look.laid_ok };
  return { action: 'remeasure', why: why.join(','), box, coin, tap, kind, laid_ok: look.laid_ok };
}

export function costOf(usage, model = AGENT.model) {
  const i = usage?.promptTokenCount || 0, o = (usage?.candidatesTokenCount || 0) + (usage?.thoughtsTokenCount || 0), p = MODELS[model];
  if (!p?.usdIn) return { tokens_in: i, tokens_out: o, usd: null, inr: null };
  const usd = i * p.usdIn / 1e6 + o * p.usdOut / 1e6;
  return { tokens_in: i, tokens_out: o, usd: +usd.toFixed(5), inr: +(usd * AGENT.inrPerUsd).toFixed(2) };
}

// A small JPEG of the photo (the model only needs to see; our math uses the full image).
export function smallJpeg(canvas, side = AGENT.side) {
  const k = Math.min(1, side / Math.max(canvas.width, canvas.height)), c = document.createElement('canvas');
  c.width = Math.round(canvas.width * k); c.height = Math.round(canvas.height * k); c.getContext('2d').drawImage(canvas, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.85).split(',')[1];
}

// One call to Gemini (REST generateContent, key in a header, straight from the phone: no server of ours in between).
export async function agentLook(b64, ours, conf, fetchFn = fetch) {
  const t0 = performance.now(), ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 15000);
  try {
    const call = () => fetchFn(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(conf.model)}:generateContent`, {
      method: 'POST', signal: ctl.signal, headers: { 'content-type': 'application/json', 'x-goog-api-key': conf.key },
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ inline_data: { mime_type: 'image/jpeg', data: b64 } }, { text: PROMPT(ours) }] }],
        generationConfig: { temperature: 0, responseMimeType: 'application/json' } }) });
    let r = await call();   // a busy model (503/429/500) gets one more try after a short pause
    if ([429, 500, 503].includes(r.status)) { await new Promise((ok) => setTimeout(ok, 700)); r = await call(); }
    if (!r.ok) return { error: `HTTP ${r.status}`, ms: Math.round(performance.now() - t0) };
    const j = await r.json(), text = j?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
    return { look: parseLook(text), cost: costOf(j?.usageMetadata, conf.model), ms: Math.round(performance.now() - t0) };
  } catch (e) { return { error: e.name === 'AbortError' ? 'timeout' : 'offline', ms: Math.round(performance.now() - t0) }; } finally { clearTimeout(timer); }
}
