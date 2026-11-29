// CoinPeel · agent mode (optional, off by default). A vision model looks at the photo first, the way a person would:
// where is the coin, where is the item, what kind of item, is our outline right. It never measures: it only steers
// our own geometry (the same box / coin / tap path as a hand fix), so every number stays deterministic and checkable.
// A short loop, at most 3 calls: LOOK (where are the coin and the item) -> our code MEASURES -> CHECK (the model sees
// our outline drawn on the photo: right, or what is off) -> FIX (measure again from its corrected box) -> CHECK.
// A photo that is already right stops after the first look. No key, offline, or any error: the on-device result stands.

// proxy: our serverless function that holds a key (api/agent.js on Vercel), so anyone can try agent mode without one.
// Same origin on coinpeel.bigdas.com; the GitHub/githack mirrors call it across origins (CORS allowlist).
const ONVERCEL = typeof location !== 'undefined' && /(^|\.)bigdas\.com$|\.vercel\.app$/.test(location.hostname);
export const AGENT = { model: 'gemini-3.1-flash-lite', check: false, inrPerUsd: 88, side: 768, proxy: ONVERCEL ? '/api/agent' : (typeof location !== 'undefined' && /^(raw\.githack\.com|oniondas\.github\.io|localhost)$/.test(location.hostname) ? 'https://coinpeel.bigdas.com/api/agent' : '') };
// Fast: 3.1 Flash-Lite (published prices; in a 29 Nov bench on real photos: 2.2 s, well-formed points every run,
// where 3.5 Flash-Lite often returned a point as a box). Precise: Google's embodied-reasoning model, built for pointing and boxes in
// 0-1000 image coordinates; its price is not in our table, so the app shows tokens instead of rupees for it.
export const MODELS = { 'google/gemma-4-31b-it:free': { free: true, or: true }, 'nvidia/nemotron-3.5-super-vl:free': { free: true, or: true }, 'gemini-3.1-flash-lite': { tag: 'fast', usdIn: 0.25, usdOut: 1.50 }, 'claude-haiku-5-5-think': { usdIn: 0.10, usdOut: 0.50, tag: 'default' }, 'claude-haiku-5-5': { usdIn: 0.10, usdOut: 0.50 }, 'claude-sonnet-5-5': { usdIn: 2, usdOut: 10 }, 'gemini-robotics-er-2-preview': { tag: 'precise' } };
// Recorded real answers for the bundled sample photos, keyed by the photo's SHA-256 (js/agent_demo.json).
let demo = null;
export async function demoReplies(hash) { try { demo = demo || await (await fetch(new URL('./agent_demo.json', import.meta.url))).json(); } catch (_) { demo = {}; } return demo[hash]?.replies || null; }
const KEY = 'cp_agent', TYPES = ['top', 'bottom', 'bent', 'flat', 'round', 'rect'];

// On by default: with the seller's own key, else through our proxy, else (bundled sample photos only) a replay of
// real recorded Gemini answers. Turning it off is remembered.
export function agentConf() {
  let c = {}; try { c = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (_) { /* private mode */ }
  // Claude runs only through our proxy; a seller's own Gemini key switches the model to Gemini
  // Signed in with OpenRouter: the seller's own OpenRouter key (free models), straight from the phone
  const or = orKey(); if (or) { const m = MODELS[c.model]?.or ? c.model : OR_DEFAULT; return { on: c.on !== false, key: '', orKey: or, via: 'openrouter', proxy: '', model: m }; }
  let model = MODELS[c.model] && !MODELS[c.model].or ? c.model : AGENT.model; if (c.key && model.startsWith('claude-')) model = 'gemini-3.1-flash-lite';
  const key = model.startsWith('claude-') ? '' : c.key || '', via = key ? 'own' : AGENT.proxy ? 'shared' : 'replay';
  return { on: c.on !== false, key, via, proxy: key ? '' : AGENT.proxy, model };
}
export function setAgentConf(c) { try { localStorage.setItem(KEY, JSON.stringify(c)); } catch (_) { /* private mode */ } }

const CHECK = `You check a measuring app's work. On this photo the app drew its outline of the item in thick ORANGE and the coin it used as the scale in CYAN.
Coordinates: [ymin, xmin, ymax, xmax] or [y, x], integers normalised to 0-1000 of the image.
Return only JSON:
{"outline_ok": true only if the orange line follows the item's real edge all round (no part of the item left out, no background, shadow or print included),
 "coin_ok": true only if the cyan circle sits on the real metal coin,
 "problem": null, or a few words on what is wrong (e.g. "left sleeve cut off", "heart print included"),
 "coin_box_2d":[..] tight box around the real coin,
 "item_box_2d":[..] tight box around the whole item,
 "item_point":[y,x] a point on the item's own surface, away from edges and print,
 "item_type": one of "top","bottom","bent","rect","round","flat",
 "retake": null}`;
export const PROMPT = (ours) => `You check a photo for a measuring app. The photo shows one item lying flat (clothing, a box, a device, a book...) and one Indian coin next to it used as the scale.
Coordinates: [ymin, xmin, ymax, xmax] or [y, x], integers normalised to 0-1000 of the image.
${ours ? `The app's own reading: coin box ${JSON.stringify(ours.coin_box_2d)}, item box ${JSON.stringify(ours.item_box_2d)}, item type "${ours.kind}".` : 'Find the coin and the item yourself.'}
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
  if (Array.isArray(j)) j = j[0];   // seen from 3.1 Flash-Lite: the object wrapped in an array
  if (!j || typeof j !== 'object') return null;
  // a point given as a small box ([y0,x0,y1,x1], seen from Flash-Lite) becomes its centre
  const ip = Array.isArray(j.item_point) && j.item_point.length === 4 ? [(j.item_point[0] + j.item_point[2]) / 2, (j.item_point[1] + j.item_point[3]) / 2] : j.item_point;
  const pt = Array.isArray(ip) && ip.length === 2 && ip.every((v) => Number.isFinite(v) && v >= 0 && v <= 1000) ? ip : null;
  return { coin: okBox(j.coin_box_2d) ? j.coin_box_2d : null, item: okBox(j.item_box_2d) ? j.item_box_2d : null, point: pt,
    type: TYPES.includes(j.item_type) ? j.item_type : null, coin_ok: j.coin_ok === true, outline_ok: j.outline_ok === true, laid_ok: j.laid_ok !== false,
    retake: typeof j.retake === 'string' && j.retake.trim() ? j.retake.trim().slice(0, 200) : null,
    problem: typeof j.problem === 'string' && j.problem.trim() ? j.problem.trim().slice(0, 120) : null };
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
  // top vs bottom is the phone's call (garment shape + on-device model): seen from Haiku, a long kurta read as "bottom"
  const garments = ['top', 'bottom'], keepGarment = garments.includes(m?.kind) && garments.includes(look.type);
  const kind = look.type && look.type !== m?.kind && !keepGarment && !(['rect', 'round'].includes(look.type) && m?.kind === 'flat') ? look.type : null;
  const coinOff = !ours || Math.hypot(ours.coin.cx - coin.cx, ours.coin.cy - coin.cy) > Math.max(ours.coin.r, coin.r);
  const boxOff = !ours || iou(toN(ours.box, W, H), toN(box, W, H)) < 0.8;
  const why = [];
  if (!m?.ok) why.push('our_fail'); if (coinOff) why.push('coin'); if (boxOff) why.push('outline'); if (kind) why.push('type');
  if (!why.length) return { action: 'keep', why: 'agrees', laid_ok: look.laid_ok };
  return { action: 'remeasure', why: why.join(','), box, coin, tap, kind, laid_ok: look.laid_ok };
}

// After a CHECK: done when the model calls both right; otherwise a fix plan from its corrected boxes. Pure.
export function checkPlan(look, ours, m, W, H) {
  if (!look) return { action: 'done', why: 'no_answer' };
  if (look.outline_ok && look.coin_ok) return { action: 'done', why: 'checked' };
  const p = agentPlan(look, ours, m, W, H);
  // its own boxes match what we measured: the boxes are the objective part of the answer, so a "not ok" without a
  // different box is taken as done (seen from Haiku: strict about a few pixels of ring or print it cannot point to)
  if (p.action === 'keep') return { action: 'done', why: 'checked', note: look.problem };
  if (p.action !== 'remeasure') return p.action === 'retake' ? p : { action: 'unsure', why: look.problem || 'outline' };
  const why = new Set(p.why.split(',')); if (!look.outline_ok) why.add('outline'); if (!look.coin_ok) why.add('coin');
  return { ...p, why: [...why].join(','), problem: look.problem };
}
export function addCost(a, b) {
  if (!a) return b; if (!b) return a;
  const sum = (k, d) => (a[k] == null || b[k] == null ? null : +(a[k] + b[k]).toFixed(d));
  return { tokens_in: a.tokens_in + b.tokens_in, tokens_out: a.tokens_out + b.tokens_out, usd: sum('usd', 5), inr: sum('inr', 2) };
}

export function costOf(usage, model = AGENT.model) {
  const i = usage?.promptTokenCount || 0, o = (usage?.candidatesTokenCount || 0) + (usage?.thoughtsTokenCount || 0), p = MODELS[model];
  if (p?.free) return { tokens_in: i, tokens_out: o, usd: 0, inr: 0 };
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

// The photo with our outline (orange) and coin (cyan) drawn on it, for the CHECK call.
export function overlayJpeg(canvas, o, side = AGENT.side) {
  const k = Math.min(1, side / Math.max(canvas.width, canvas.height)), c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = Math.round(canvas.width * k); c.height = Math.round(canvas.height * k); g.drawImage(canvas, 0, 0, c.width, c.height);
  const q = c.width / o.W, lw = Math.max(3, c.width / 160);
  g.lineWidth = lw; g.lineJoin = 'round'; g.strokeStyle = '#ff7a00'; g.beginPath();
  for (let i = 0; i < o.product.length; i += 2) (i ? g.lineTo : g.moveTo).call(g, o.product[i] * q, o.product[i + 1] * q);
  g.closePath(); g.stroke();
  const cc = o.coin; g.strokeStyle = '#00e5ff'; g.beginPath(); g.ellipse(cc.cx * q, cc.cy * q, cc.w / 2 * q, cc.h / 2 * q, cc.angle * Math.PI / 180, 0, 2 * Math.PI); g.stroke();
  return c.toDataURL('image/jpeg', 0.85).split(',')[1];
}
export const agentCheck = (b64, conf, fetchFn = fetch) => callGemini(b64, CHECK, conf, fetchFn);
// LOOK: one call to Gemini (REST generateContent, key in a header, straight from the phone: no server of ours in between).
export const agentLook = (b64, ours, conf, fetchFn = fetch) => callGemini(b64, PROMPT(ours), conf, fetchFn);
// A recorded real answer (bundled sample photos), used when there is no key and no proxy, or the proxy is down/capped.
async function replay(conf, t0) {
  const r = conf.replay?.[conf._n - 1]; if (!r) return null;   // the recorded answer for this step (look, check, ...)
  await new Promise((ok) => setTimeout(ok, Math.max(0, (r.ms || 2000) - (performance.now() - t0))));   // the recorded wait, counted from the call
  const text = r.body?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
  return { look: parseLook(text), cost: costOf(r.body?.usageMetadata, conf.model), ms: Math.round(performance.now() - t0), replay: true };
}
async function callGemini(b64, prompt, conf, fetchFn) {
  const t0 = performance.now(), ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 15000); conf._n = (conf._n || 0) + 1;
  if (conf.orKey) { try { return await callOpenRouter(b64, prompt, conf, fetchFn, ctl, t0); } catch (e) { return { error: e.name === 'AbortError' ? 'timeout' : 'offline', ms: Math.round(performance.now() - t0) }; } finally { clearTimeout(timer); } }
  if (!conf.key && !conf.proxy) { clearTimeout(timer); return (await replay(conf, t0)) || { error: 'no key', ms: 0 }; }
  try {
    const url = conf.key ? `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(conf.model)}:generateContent` : `${conf.proxy}?model=${encodeURIComponent(conf.model)}`;
    const call = () => fetchFn(url, {
      method: 'POST', signal: ctl.signal, headers: { 'content-type': 'application/json', ...(conf.key ? { 'x-goog-api-key': conf.key } : {}) },
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ inline_data: { mime_type: 'image/jpeg', data: b64 } }, { text: prompt }] }],
        generationConfig: { temperature: 0, responseMimeType: 'application/json' } }) });
    let r = await call();   // a busy model (503/429/500) gets one more try after a short pause
    if (conf.key && [429, 500, 503].includes(r.status)) {   // the proxy already retries across keys and models
      await new Promise((ok) => setTimeout(ok, 700)); r = await call(); }
    if (!r.ok) return (!conf.key && (await replay(conf, t0))) || { error: `HTTP ${r.status}`, ms: Math.round(performance.now() - t0) };
    const j = await r.json(), text = j?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
    return { look: parseLook(text), cost: costOf(j?.usageMetadata, conf.model), ms: Math.round(performance.now() - t0) };
  } catch (e) { return (!conf.key && (await replay(conf, t0))) || { error: e.name === 'AbortError' ? 'timeout' : 'offline', ms: Math.round(performance.now() - t0) }; } finally { clearTimeout(timer); }
}

// ---------------- OpenRouter: sign in (OAuth PKCE), no key to paste ----------------
// The seller taps "Sign in with OpenRouter", approves on openrouter.ai, and comes back with a key of their own (their
// account, their free-model quota). The key stays in this browser. Free vision models only, so the call costs nothing.
const ORK = 'cp_or_key', OR_DEFAULT = 'google/gemma-4-31b-it:free';
export function orKey() { try { return localStorage.getItem(ORK) || ''; } catch (_) { return ''; } }
export function orSignOut() { try { localStorage.removeItem(ORK); } catch (_) { /* fine */ } }
const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export async function orSignIn() {
  const v = b64url(crypto.getRandomValues(new Uint8Array(32))), ch = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v)));
  sessionStorage.setItem('cp_or_v', v);
  const back = location.origin + location.pathname;
  location.href = `https://openrouter.ai/auth?callback_url=${encodeURIComponent(back)}&code_challenge=${ch}&code_challenge_method=S256`;
}
// On the way back: ?code=... becomes a key, then the address bar is cleaned
export async function orFinish() {
  const u = new URL(location.href), code = u.searchParams.get('code'), v = sessionStorage.getItem('cp_or_v'); if (!code || !v) return false;
  u.searchParams.delete('code'); history.replaceState(null, '', u.pathname + u.search + u.hash); sessionStorage.removeItem('cp_or_v');
  const r = await fetch('https://openrouter.ai/api/v1/auth/keys', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code, code_verifier: v, code_challenge_method: 'S256' }) });
  const j = await r.json().catch(() => ({})); if (!r.ok || !j.key) return false;
  try { localStorage.setItem(ORK, j.key); } catch (_) { return false; } return true;
}
async function callOpenRouter(b64, prompt, conf, fetchFn, ctl, t0) {
  const r = await fetchFn('https://openrouter.ai/api/v1/chat/completions', { method: 'POST', signal: ctl.signal,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${conf.orKey}`, 'x-title': 'CoinPeel' },
    body: JSON.stringify({ model: conf.model, temperature: 0, messages: [{ role: 'user', content: [{ type: 'image_url', image_url: { url: `data:image/jpeg;base64,${b64}` } }, { type: 'text', text: prompt }] }] }) });
  if (!r.ok) return { error: `HTTP ${r.status}`, ms: Math.round(performance.now() - t0) };
  const j = await r.json(), text = j?.choices?.[0]?.message?.content || '';
  return { look: parseLook(String(text).replace(/^[^{[]*/, '').replace(/[^}\]]*$/, '')), cost: costOf({ promptTokenCount: j?.usage?.prompt_tokens, candidatesTokenCount: j?.usage?.completion_tokens }, conf.model), ms: Math.round(performance.now() - t0) };
}
