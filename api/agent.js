// CoinPeel agent proxy (Vercel Edge Function at /api/agent). Holds the Gemini key (env GEMINI_KEY) so judges can try
// agent mode without a key. It forwards ONLY CoinPeel's own generateContent call (one image + one short prompt) to an
// allowed model, from our pages, with a per-IP hourly limit and a daily cap (best effort per instance; the key's own
// quota in Google Cloud is the hard cap). Nothing is stored or logged except counters.
export const config = { runtime: 'edge' };
const MODELS = ['gemini-3.1-flash-lite', 'gemini-robotics-er-2-preview'];
const ORIGINS = [/^https:\/\/coinpeel\.bigdas\.com$/, /^https:\/\/[a-z0-9-]+\.vercel\.app$/, /^https:\/\/oniondas\.github\.io$/, /^https:\/\/raw\.githack\.com$/, /^http:\/\/localhost(:\d+)?$/];
const PER_IP_HOUR = 40, PER_DAY = 1500, MAX_BYTES = 600000;
const hits = new Map(); let day = '', dayCount = 0, next = 0;

export default async function handler(req) {
  const origin = req.headers.get('origin') || '', okOrigin = !origin || ORIGINS.some((r) => r.test(origin));
  const cors = okOrigin && origin ? { 'access-control-allow-origin': origin, 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'content-type', vary: 'origin' } : {};
  const no = (status, msg) => new Response(JSON.stringify({ error: msg }), { status, headers: { ...cors, 'content-type': 'application/json' } });
  if (req.method === 'OPTIONS') return new Response(null, { status: okOrigin ? 204 : 403, headers: cors });
  if (req.method !== 'POST' || !okOrigin) return no(403, 'not allowed');
  // one or more keys (GEMINI_KEY, GEMINI_KEY_1..3): a key that is out of credit, rate-limited or failing hands over to the next
  const keys = ['GEMINI_KEY', 'GEMINI_KEY_1', 'GEMINI_KEY_2', 'GEMINI_KEY_3'].map((k) => process.env[k]).filter(Boolean);
  if (!keys.length) return no(503, 'not configured');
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
  const payload = JSON.stringify(clean), start = next++ % keys.length; let r;
  for (let i = 0; i < keys.length; i++) {
    r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': keys[(start + i) % keys.length] }, body: payload });
    if (![401, 402, 403, 429, 500, 503].includes(r.status)) break;
  }
  return new Response(r.body, { status: r.status, headers: { ...cors, 'content-type': 'application/json' } });
}
