// CoinPeel · The Peel — AI that looks at the photo so code can check the words.
// Default: open-source CLIP running ON THE PHONE (transformers.js + WebAssembly) = ₹0 per listing,
// photo never leaves the device. Optional: any cloud VLM with the seller's own key (Gemini / Claude),
// used only when on-device confidence is low. Model-agnostic by design.

const TF_URL = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.5';
const MODEL = 'Xenova/clip-vit-base-patch32';

export const GROUPS = {
  category: {
    kurta: 'a photo of a kurta laid flat', tshirt: 'a photo of a t-shirt laid flat', shirt: 'a photo of a collared shirt laid flat',
    saree: 'a photo of a folded saree', scarf: 'a photo of a scarf or dupatta laid flat', dress: 'a photo of a dress laid flat',
    bag: 'a photo of a bag', wallet: 'a photo of a wallet', book: 'a photo of a book', box: 'a photo of a cardboard box',
    towel: 'a photo of a towel', bedsheet: 'a photo of a bedsheet',
  },
  material: {
    silk: 'a photo of shiny pure silk fabric', satin: 'a photo of glossy satin fabric', polyester: 'a photo of synthetic polyester fabric',
    cotton: 'a photo of matte cotton fabric', linen: 'a photo of textured linen fabric', wool: 'a photo of knitted wool',
    denim: 'a photo of denim fabric', leather: 'a photo of leather', jute: 'a photo of rough jute', paper: 'a photo of paper or cardboard',
  },
  pattern: {
    solid: 'a photo of plain solid colour cloth', printed: 'a photo of printed patterned cloth', embroidered: 'a photo of embroidered cloth',
    striped: 'a photo of striped cloth', checked: 'a photo of checked plaid cloth', floral: 'a photo of floral print cloth',
  },
};

let tf = null, proc = null, vision = null, textEmb = null, head = null;
export const peelState = { status: 'idle', progress: 0, ms: null, backend: null };

// Download the model files in the background, without starting the model, into the same cache that
// transformers.js reads ('transformers-cache', keyed by the hub URL). The first fabric check then loads from the
// phone, and so does every later visit. Low priority, one file at a time, skipped if already there.
const HUB = `https://huggingface.co/${MODEL}/resolve/main/`;
const WARM = ['preprocessor_config.json', 'config.json', 'onnx/vision_model_quantized.onnx'];
let warming = null;
export function warmPeel() {
  if (typeof caches === 'undefined' || peelState.status !== 'idle') return Promise.resolve(false);
  warming = warming || (async () => {
    const c = await caches.open('transformers-cache');
    for (const f of WARM) {
      const url = HUB + f; if (await c.match(url)) continue;
      const r = await fetch(url, { priority: 'low' }); if (!r.ok) throw new Error('warm ' + f);
      await c.put(url, r);
    }
    // the runtime code too (the service worker keeps these): small next to the weights
    const dist = `${TF_URL}/dist/ort-wasm-simd-threaded.jsep`;
    await Promise.all([TF_URL, dist + '.mjs', dist + '.wasm'].map((u) => fetch(u, { priority: 'low' }).then((r) => r.arrayBuffer()).catch(() => {})));
    return true;
  })().catch((e) => { warming = null; console.warn('warm', e); return false; });
  return warming;
}

// One shared load: the app prefetches while the seller is speaking, and Check simply joins it.
let loading = null; const listeners = new Set();
export function loadPeel(onProgress) {
  if (onProgress) listeners.add(onProgress);
  if (peelState.status === 'ready') return Promise.resolve(true); // not just `vision`: labels and head load after it
  loading = loading || doLoad((p, f) => listeners.forEach((fn) => fn(p, f))).catch((e) => { loading = null; peelState.status = 'idle'; throw e; });
  return loading;
}
async function doLoad(onProgress) {
  peelState.status = 'loading';
  tf = await import(/* @vite-ignore */ TF_URL);
  tf.env.allowLocalModels = false;
  const progress_callback = (p) => { if (p.status === 'progress' && p.total) { peelState.progress = p.loaded / p.total; onProgress(peelState.progress, p.file); } };
  const device = (typeof navigator !== 'undefined' && navigator.gpu) ? 'webgpu' : 'wasm';
  peelState.backend = device;
  proc = await tf.AutoProcessor.from_pretrained(MODEL);
  try { vision = await tf.CLIPVisionModelWithProjection.from_pretrained(MODEL, { dtype: 'q8', device: device === 'webgpu' ? 'wasm' : device, progress_callback }); }
  catch (e) { vision = await tf.CLIPVisionModelWithProjection.from_pretrained(MODEL, { dtype: 'q8', device: 'wasm', progress_callback }); }
  textEmb = await loadLabelEmbeddings(progress_callback);
  head = await loadHead();
  peelState.status = 'ready';
  return true;
}

// Trained head (tools/train): a 10-class garment classifier on top of the same CLIP features, trained on
// Indian catalogue photos. It only takes over when zero-shot CLIP already says "fashion item".
async function loadHead() {
  try { const r = await fetch(new URL('./head.json', import.meta.url)); if (r.ok) { const j = await r.json(); if (j.model === MODEL) return j; } } catch (_) { /* optional */ }
  return null;
}
const FASHION = new Set(['kurta', 'tshirt', 'shirt', 'saree', 'scarf', 'dress', 'bag', 'wallet']);
function applyHead(v, zeroShot) {
  const zsTop = zeroShot.all; const pF = zsTop.filter((p) => FASHION.has(p.label)).reduce((a, p) => a + p.score, 0);
  if (!head || pF < 0.5) return null;
  const z = v.map((x, i) => (x - head.mu[i]) * head.scale);
  const logits = head.W.map((row, k) => row.reduce((s, w, i) => s + w * z[i], head.b[k]));
  const mx = Math.max(...logits); const ex = logits.map((l) => Math.exp(l - mx)); const sum = ex.reduce((a, b) => a + b, 0);
  const probs = head.classes.map((k, i) => ({ label: k, score: ex[i] / sum })).sort((a, b) => b.score - a.score);
  if (probs[0].score < 0.6) return null; // unsure (e.g. a flat-lay unlike catalogue photos): keep plain CLIP
  return { label: probs[0].label, score: +probs[0].score.toFixed(3), top: probs.slice(0, 3), by: 'trained head' };
}

// Label embeddings are precomputed once (tools/labels.html) and shipped as JSON, so the phone downloads
// only the image half of CLIP. If the file is missing we compute them here with the text encoder.
async function loadLabelEmbeddings(progress_callback) {
  try { const r = await fetch(new URL('./labels.json', import.meta.url)); if (r.ok) { const j = await r.json(); if (j.model === MODEL) return j.groups; } } catch (_) { /* fall through */ }
  return computeLabelEmbeddings(progress_callback);
}
export async function computeLabelEmbeddings(progress_callback) {
  if (!tf) tf = await import(/* @vite-ignore */ TF_URL);
  const tok = await tf.AutoTokenizer.from_pretrained(MODEL);
  const text = await tf.CLIPTextModelWithProjection.from_pretrained(MODEL, { dtype: 'q8', device: 'wasm', progress_callback });
  const out = {};
  for (const [g, labels] of Object.entries(GROUPS)) {
    const keys = Object.keys(labels); const inputs = tok(Object.values(labels), { padding: true, truncation: true });
    const { text_embeds } = await text(inputs); const d = text_embeds.dims[1]; const arr = text_embeds.data;
    out[g] = keys.map((k, i) => ({ k, e: normalise(Array.from(arr.slice(i * d, (i + 1) * d))) }));
  }
  return out;
}
function normalise(v) { const n = Math.hypot(...v) || 1; return v.map((x) => x / n); }

/** peel(canvasOrImageData crop) -> { category:{label,score,top}, material:{…}, pattern:{…}, ms } */
export async function peel(canvas) {
  await loadPeel();
  const t0 = performance.now();
  const image = rawFromCanvas(canvas).rgb();
  const inputs = await proc(image);
  const { image_embeds } = await vision(inputs);
  const v = normalise(Array.from(image_embeds.data));
  const res = {};
  for (const [g, list] of Object.entries(textEmb)) {
    const logits = list.map(({ e }) => 100 * e.reduce((s, x, i) => s + x * v[i], 0));
    const mx = Math.max(...logits); const ex = logits.map((l) => Math.exp(l - mx)); const sum = ex.reduce((a, b) => a + b, 0);
    const probs = list.map(({ k }, i) => ({ label: k, score: ex[i] / sum })).sort((a, b) => b.score - a.score);
    res[g] = { label: probs[0].label, score: +probs[0].score.toFixed(3), top: probs.slice(0, 3), all: probs };
  }
  const h = applyHead(v, res.category); if (h) { res.categoryZeroShot = res.category; res.category = h; }
  res.embed = v; // kept for the trained head and for offline training (tools/train)
  res.ms = Math.round(performance.now() - t0); peelState.ms = res.ms; res.engine = 'CLIP ViT-B/32 · on-device';
  return res;
}
function rawFromCanvas(canvas) { const ctx = canvas.getContext('2d'); const d = ctx.getImageData(0, 0, canvas.width, canvas.height); return new tf.RawImage(d.data, canvas.width, canvas.height, 4); }

// ---------- Optional cloud Peel (bring your own key; used only on low confidence) ----------
const PROMPT = (said) => `You check e-commerce listings. Look at the product photo. The seller said: "${said}".
Return ONLY JSON: {"category": one of [kurta,tshirt,shirt,saree,scarf,dress,bag,wallet,book,box,towel,bedsheet,other],
"material_look": one of [silk,satin,polyester,cotton,linen,wool,denim,leather,jute,paper,unknown],
"pattern": one of [solid,printed,embroidered,striped,checked,floral], "confidence": 0..1,
"claims_not_supported_by_photo": [short strings]}`;

export async function cloudPeel({ provider, key, model, jpegDataUrl, said }) {
  const b64 = jpegDataUrl.split(',')[1];
  let txt;
  if (provider === 'gemini') {
    const m = model || 'gemini-2.5-flash-lite';
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ contents: [{ parts: [{ inline_data: { mime_type: 'image/jpeg', data: b64 } }, { text: PROMPT(said) }] }], generationConfig: { responseMimeType: 'application/json', temperature: 0 } }) });
    const j = await r.json(); txt = j.candidates?.[0]?.content?.parts?.[0]?.text; if (!txt) throw new Error(j.error?.message || 'no answer');
    return { ...JSON.parse(txt), engine: m, usage: j.usageMetadata };
  }
  if (provider === 'claude') {
    const m = model || 'claude-haiku-5-5';
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
      // Haiku 5.5 thinks by default and rejects sampling params: keep effort low, leave room for thinking, read the text block.
      body: JSON.stringify({ model: m, max_tokens: 2048, output_config: { effort: 'low' }, messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: b64 } }, { type: 'text', text: PROMPT(said) }] }] }) });
    const j = await r.json();
    if (j.stop_reason === 'refusal') throw new Error('model declined this photo');
    txt = j.content?.find((b) => b.type === 'text')?.text; if (!txt) throw new Error(j.error?.message || 'no answer');
    return { ...JSON.parse(txt.slice(txt.indexOf('{'), txt.lastIndexOf('}') + 1)), engine: m, usage: j.usage };
  }
  throw new Error('unknown provider');
}
