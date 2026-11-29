// CoinPeel agent proxy (Vercel Edge Function at /api/agent). Holds the Gemini key (env GEMINI_KEY) so judges can try
// agent mode without a key. It forwards ONLY CoinPeel's own generateContent call (one image + one short prompt) to an
// allowed model, from our pages, with a per-IP hourly limit and a daily cap (best effort per instance; the key's own
// quota in Google Cloud is the hard cap). Nothing is stored or logged except counters.
export const config = { runtime: 'edge' };
const MODELS = ['gemini-3.1-flash-lite', 'gemini-robotics-er-2-preview', 'claude-haiku-5-5', 'claude-haiku-5-5-think', 'claude-sonnet-5-5'];
// Claude settings per menu entry: Haiku fast (thinking off, low effort), Haiku with thinking, Sonnet at low effort
const CLAUDE = { 'claude-haiku-5-5': { model: 'claude-haiku-5-5', thinking: { type: 'disabled' }, effort: 'low' },
  'claude-haiku-5-5-think': { model: 'claude-haiku-5-5', effort: 'medium' }, 'claude-sonnet-5-5': { model: 'claude-sonnet-5-5', effort: 'low' } };
const ORIGINS = [/^https:\/\/coinpeel\.bigdas\.com$/, /^https:\/\/[a-z0-9-]+\.vercel\.app$/, /^https:\/\/oniondas\.github\.io$/, /^https:\/\/raw\.githack\.com$/, /^http:\/\/localhost(:\d+)?$/];
const PER_IP_HOUR = 40, PER_DAY = 1500, MAX_BYTES = 600000;
const hits = new Map(), dead = new Map(); let day = '', dayCount = 0, next = 0;
// when the asked model is overloaded (503), try a sibling; the whole call stays under the app's own 15 s timeout
const ALT = { 'gemini-3.1-flash-lite': ['gemini-3.5-flash-lite', 'gemini-robotics-er-2-preview'], 'gemini-robotics-er-2-preview': ['gemini-3.1-flash-lite'] };
const BUDGET_MS = 7000, PER_TRY_MS = 5000;   // Gemini gets 7 s, then Claude Haiku answers (about 3 s)

export default async function handler(req) {
  const origin = req.headers.get('origin') || '', okOrigin = !origin || ORIGINS.some((r) => r.test(origin));
  const cors = okOrigin && origin ? { 'access-control-allow-origin': origin, 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'content-type', vary: 'origin' } : {};
  const no = (status, msg) => new Response(JSON.stringify({ error: msg }), { status, headers: { ...cors, 'content-type': 'application/json' } });
  if (req.method === 'OPTIONS') return new Response(null, { status: okOrigin ? 204 : 403, headers: cors });
  if (req.method !== 'POST' || !okOrigin) return no(403, 'not allowed');
  // one or more keys (GEMINI_KEY, GEMINI_KEY_1..3): a key that is out of credit, rate-limited or failing hands over to the next
  const keys = ['GEMINI_KEY', 'GEMINI_KEY_1', 'GEMINI_KEY_2', 'GEMINI_KEY_3'].map((k) => process.env[k]).filter(Boolean);
  if (!keys.length && !process.env.ANTHROPIC_KEY) return no(503, 'not configured');
  const model = new URL(req.url).searchParams.get('model');
  if (!MODELS.includes(model)) return no(400, 'model not allowed');
  const body = await req.text(); if (body.length > MAX_BYTES) return no(413, 'too large');
  let j; try { j = JSON.parse(body); } catch (_) { return no(400, 'bad json'); }
  const parts = j?.contents?.[0]?.parts;   // exactly one image and one short text, as the app sends
  if (!Array.isArray(parts) || parts.length !== 2 || typeof parts[0]?.inline_data?.data !== 'string' || typeof parts[1]?.text !== 'string' || parts[1].text.length > 4000) return no(400, 'unexpected request');
  const ip = (req.headers.get('x-forwarded-for') || 'x').split(',')[0].trim(), k = `${ip}:${Math.floor(Date.now() / 3.6e6)}`;
  const n = (hits.get(k) || 0) + 1; hits.set(k, n); if (hits.size > 5000) hits.clear();
  if (n > PER_IP_HOUR) return no(429, 'hourly limit');
  const today = new Date().toISOString().slice(0, 10); if (day !== today) { day = today; dayCount = 0; }
  if (++dayCount > PER_DAY) return no(429, 'daily cap');
  const clean = { contents: [{ role: 'user', parts: [{ inline_data: { mime_type: 'image/jpeg', data: parts[0].inline_data.data } }, { text: parts[1].text }] }], generationConfig: { temperature: 0, responseMimeType: 'application/json' } };
  let model2 = model;
  if (model.startsWith('claude-')) {   // Claude first; only if it fails does the same request go to Gemini (when keys exist)
    const c = await claude(model, parts[0].inline_data.data, parts[1].text, cors, no);
    if (c.status === 200 || !keys.length) return c;
    model2 = 'gemini-3.1-flash-lite';
  }
  // Order of attempts: the asked model on each working key, then a sibling model when Google says the model is busy.
  // A key that answered "no credit / not allowed" is skipped for 10 minutes, so one dead key never costs every call a round trip.
  const payload = JSON.stringify(clean), start = next++ % keys.length, now = Date.now(), t0 = now;
  const live = keys.map((_, i) => keys[(start + i) % keys.length]).filter((key) => !(dead.get(key) > now));
  const order = []; for (const m of [model2, ...(ALT[model2] || [])]) for (const key of (live.length ? live : keys)) order.push([m, key]);
  let r = null, best = null; const gone = new Set();
  for (const [m, key] of order) {
    if (gone.has(m)) continue;
    const left = BUDGET_MS - (Date.now() - t0); if (left < 1500) break;
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), Math.min(PER_TRY_MS, left));
    try { r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, { method: 'POST', signal: ctl.signal, headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body: payload }); }
    catch (_) { r = null; continue; } finally { clearTimeout(timer); }
    if (r.ok) return new Response(r.body, { status: 200, headers: { ...cors, 'content-type': 'application/json', 'x-model': m } });
    if ([401, 402, 403].includes(r.status)) dead.set(key, Date.now() + 600000);
    if (r.status !== 404 && (!best || best.status === 402 || best.status === 403)) best = r;   // report "busy" over "no credit": it is the useful one
    if (r.status === 404) { gone.add(m); continue; }   // model not offered: try the next one
    if (![401, 402, 403, 429, 500, 503].includes(r.status)) break;
  }
  // Gemini busy, out of credit or too slow: the same request goes to Claude Haiku (thinking on: accurate boxes)
  if (process.env.ANTHROPIC_KEY && model2.startsWith('gemini-')) { const c = await claude('claude-haiku-5-5-think', parts[0].inline_data.data, parts[1].text, cors, no); if (c.status === 200) return c; }
  if (!best && !r) return no(504, 'gemini timeout');
  r = best || r;
  return new Response(r.body, { status: r.status, headers: { ...cors, 'content-type': 'application/json' } });
}

// Claude Haiku (env ANTHROPIC_KEY): same image and prompt, thinking off and low effort for speed. The answer is handed back
// in Gemini's response shape, so the app parses and prices it the same way.
async function claude(model, b64, prompt, cors, no) {
  const apiKey = process.env.ANTHROPIC_KEY; if (!apiKey) return no(503, 'claude not configured');
  const cfg = CLAUDE[model], ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 14000);
  try {
    // plain HTTP: the SDK package made the Edge build fail, and this is one request
    const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', signal: ctl.signal,
      headers: { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2026-10-21' },
      body: JSON.stringify({ model: cfg.model, max_tokens: 4096, ...(cfg.thinking ? { thinking: cfg.thinking } : {}), output_config: { effort: cfg.effort },
        messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: b64 } }, { type: 'text', text: prompt }] }] }) });
    const msg = await r.json().catch(() => ({}));
    if (!r.ok) return no(r.status, String(msg?.error?.message || 'claude error').slice(0, 200));
    const text = (msg.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('');
    const body = { candidates: [{ content: { parts: [{ text }] } }], usageMetadata: { promptTokenCount: msg.usage?.input_tokens, candidatesTokenCount: msg.usage?.output_tokens }, stop_reason: msg.stop_reason };
    return new Response(JSON.stringify(body), { status: 200, headers: { ...cors, 'content-type': 'application/json', 'x-model': model } });
  } catch (e) { return no(504, 'claude timeout'); } finally { clearTimeout(timer); }
}
