// CoinPeel agent proxy (Cloudflare Worker, free tier). Holds the Gemini key as a secret so judges can try agent mode
// without a key of their own. It forwards ONLY CoinPeel's generateContent call to an allowed model, from allowed
// pages, small bodies only, with a per-IP limit and a daily cap. Nothing is stored except counters.
// Setup: Workers & Pages -> Create -> Worker -> paste this file -> Deploy; Settings -> Variables -> add secret GEMINI_KEY.
// Optional daily cap across all visitors: bind a KV namespace as CAP (otherwise the cap is per worker instance).
const MODELS = ['gemini-3.1-flash-lite', 'gemini-robotics-er-2-preview'];
const ORIGINS = [/^https:\/\/oniondas\.github\.io$/, /^https:\/\/raw\.githack\.com$/, /^https:\/\/[a-z0-9-]+\.claudeusercontent\.com$/, /^http:\/\/localhost(:\d+)?$/];
const PER_IP_HOUR = 40, PER_DAY = 1500, MAX_BYTES = 600000;
const hits = new Map(); let day = '', dayCount = 0;

export default {
  async fetch(req, env) {
    const origin = req.headers.get('origin') || '', okOrigin = ORIGINS.some((r) => r.test(origin));
    const cors = { 'access-control-allow-origin': okOrigin ? origin : 'null', 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'content-type', 'vary': 'origin' };
    const no = (status, msg) => new Response(JSON.stringify({ error: msg }), { status, headers: { ...cors, 'content-type': 'application/json' } });
    if (req.method === 'OPTIONS') return new Response(null, { status: okOrigin ? 204 : 403, headers: cors });
    if (req.method !== 'POST' || !okOrigin) return no(403, 'not allowed');
    const model = new URL(req.url).searchParams.get('model');
    if (!MODELS.includes(model)) return no(400, 'model not allowed');
    const body = await req.text(); if (body.length > MAX_BYTES) return no(413, 'too large');
    let j; try { j = JSON.parse(body); } catch (_) { return no(400, 'bad json'); }
    const parts = j?.contents?.[0]?.parts;   // exactly one image and one short text, as the app sends
    if (!Array.isArray(parts) || parts.length !== 2 || !parts[0]?.inline_data?.data || typeof parts[1]?.text !== 'string' || parts[1].text.length > 4000) return no(400, 'unexpected request');
    // limits: per IP per hour, and per day (KV if bound, else per instance)
    const ip = req.headers.get('cf-connecting-ip') || 'x', hour = Math.floor(Date.now() / 3.6e6), k = `${ip}:${hour}`;
    const n = (hits.get(k) || 0) + 1; hits.set(k, n); if (hits.size > 5000) hits.clear();
    if (n > PER_IP_HOUR) return no(429, 'hourly limit');
    const today = new Date().toISOString().slice(0, 10);
    if (env.CAP) { const c = +(await env.CAP.get(today) || 0); if (c >= PER_DAY) return no(429, 'daily cap'); await env.CAP.put(today, String(c + 1), { expirationTtl: 172800 }); }
    else { if (day !== today) { day = today; dayCount = 0; } if (++dayCount > PER_DAY) return no(429, 'daily cap'); }
    const clean = { contents: [{ role: 'user', parts: [{ inline_data: { mime_type: 'image/jpeg', data: parts[0].inline_data.data } }, { text: parts[1].text }] }], generationConfig: { temperature: 0, responseMimeType: 'application/json' } };
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_KEY }, body: JSON.stringify(clean) });
    return new Response(r.body, { status: r.status, headers: { ...cors, 'content-type': 'application/json' } });
  },
};
