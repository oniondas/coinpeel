# CoinPeel · architecture, latency, cost and market

Everything here was measured in this repo on 28 Nov 2026 unless a source is named. Numbers that are assumptions say so.

## 1 · Architecture

CoinPeel is a static web app. There is no server and no database, and nothing about a listing leaves the phone
unless the seller presses the optional cloud check.

```mermaid
flowchart LR
  subgraph Phone["Seller's phone (browser)"]
    CAM["Camera + coin guide<br/>tilt level"] --> M["Measure<br/>OpenCV.js · coin = ruler"]
    MIC["One sentence<br/>speech or typing"] --> C["Claim parser<br/>hi · en · Hinglish · bn"]
    M --> V["Verifier<br/>size chart · dims · colour · purity rules"]
    C --> V
    M --> T["Tiny garment model<br/>3 MB · runs in OpenCV.js"]
    T --> V
    M --> P["Peel (only for fabric claims)<br/>CLIP ViT-B/32 on device"]
    P --> V
    V --> L["Honest listing<br/>bilingual · CSV · JSON"]
    L --> R["Proof of Measure<br/>SHA-256 receipt · QR"]
  end
  R -- "link / QR (no server)" --> B
  subgraph Buyer["Buyer's phone"]
    B["Product page"] --> F["Fit Twin<br/>own shirt + coin"]
    B --> D["Doorstep check<br/>delivered item + coin"]
  end
  V -. "only if unsure, seller's own key" .-> X["Gemini Flash-Lite / Claude Haiku"]
```

| Layer | What it does | Why this choice |
|---|---|---|
| Measure (`js/measure.js`) | Border background model, shadow suppression, robust threshold, sub-pixel coin rim refit, tilt correction, min-area rectangle, garment width profile | Deterministic: the same photo always gives the same number, with an error bar. A ₹10 coin is a ruler every Indian seller already owns. |
| Claims (`js/claims.js`) | Pulls category, fabric, size, colour, price, dimensions and stock out of one sentence, word numbers included (दो मीटर, paanch sau) | Sellers talk, they don't fill 20-field forms. |
| Peel (`js/peel.js`) | CLIP looks at the whole item (category, pattern) and a centre patch (fabric look). Text labels are pre-embedded, so the phone downloads only the image half of CLIP. | AI where it is good (looking), code where it must be exact (sizes, rules). |
| Verifier (`js/verify.js`) | Turns contradictions into flags with a severity, a reason and a one-tap fix. Return-Risk 0–100. Severity 3 blocks publishing. | Stops the listing that will come back, before it goes live. |
| Receipt (`js/listing.js`) | Hash of the numbers, outline in mm and photo hash, shown as code `CP-XXXX-XXXX` and a QR | Tamper-evident and free to verify. Server-side signing is the production step. |
| Buyer side | Fit Twin and Doorstep compare a new coin photo with the receipt inside the two measurements' combined error | The same coin settles fit questions before purchase and return disputes after delivery. |
| UI (`js/ui.js`, `css/app.css`) | One step at a time, a picture for every step, spoken guidance in Hindi, English and Bengali, colour + glyph + sound for every verdict | Usable by a seller who cannot read. |

## 2 · Latency (measured)

Measured with Playwright + Chromium on a cloud CPU, 430 × 900 viewport. "4× slower CPU" uses Chrome's CPU throttling to stand in
for a mid-range Android phone. That is an approximation: a real-phone run is still to do.

| Stage | Cloud CPU | 4× slower CPU |
|---|---|---|
| Page ready (warm cache) | 0.5–0.6 s | n/a |
| Measure one 2000 px photo | 0.7–1.1 s | 3.0–4.7 s |
| Tiny garment model (category), load + 1 crop | 0.05 s + 0.03–0.05 s | 0.15–0.2 s + 0.15–0.19 s |
| CLIP, 2 crops (only when a fabric claim needs it) | 0.7–1.2 s | 2.2–2.4 s |
| Verify, listing, receipt | < 20 ms | < 0.1 s |
| Synthetic bench, per photo (Node) | 0.7–1.3 s | n/a |

### Download budget

| Asset | Raw | Over the wire | When |
|---|---|---|---|
| App code (7 modules), CSS, HTML | 121 KB | ≈ 40 KB gzip | first visit |
| Tiny garment model (fp16 weights) | 3.1 MB | ≈ 2.8 MB gzip | first Check, then cached offline |
| Label embeddings | 122 KB | ≈ 35 KB gzip | first fabric check |
| OpenCV.js | 10.4 MB | ≈ 3.4 MB gzip | first photo, then cached |
| CLIP image model (q8) + ONNX runtime | ≈ 100 MB | ≈ 100 MB | only when the seller claims a fabric; once, then cached |

The measured cold first run moved 106 MB (uncompressed local server); a warm run moved 17 MB, which was mostly
OpenCV again, because the local test server sends no cache headers.

**What this means for a seller on mobile data.** Measuring plus the garment check need about 6.5 MB, a few seconds on 4G.
CLIP is the heavy part, so it is only fetched when a check really needs it (a fabric claim like "pure silk"):

- it loads only when needed, and starts in the background while the seller is speaking (skipped when the phone asks to save data or is on 2G/3G);
- if it can't load within 45 s, every code check still runs and the listing is still honest ("only the code checks ran");
- once cached, it works offline.

### The tiny garment model (trained by us, `tools/train/train_tiny.py`)
MobileNetV3-Small, ImageNet start, fine-tuned for 12 epochs on 6,900 Indian catalogue photos (10 garment classes plus "not clothing")
on 4 CPU cores in 9 minutes: no GPU rented, ₹0. Weights stored as fp16 (3.1 MB). It runs through `cv.dnn` in the OpenCV.js the app
already loads for measuring, so there is no extra runtime to download.

Same 480 held-out photos for all three:

| Model | Accuracy | Download | Time per photo (cloud CPU / 4× slower) |
|---|---|---|---|
| CLIP ViT-B/32 zero-shot (8 shared classes) | 62.2 % | ≈ 100 MB | ≈ 0.35–0.55 s / 1.1–1.2 s |
| CLIP + our logistic head | 87.7 % | ≈ 100 MB | same |
| **Tiny model (fp16, in OpenCV.js)** | **91.5 %** (8 shared classes: 91.4 %) | **3.1 MB** | **0.03–0.05 s / 0.15–0.19 s** |

Per class: saree 98 %, wallet 98 %, trousers 100 %, shirt 94 %, bag 92 %, scarf 90 %, dress 88 %, t-shirt 88 %, kurta 85 %, top 83 %.
The fp16 copy run inside OpenCV.js scores exactly the same as the PyTorch original (91.5 %). An int8 copy (1.7 MB) does not load in
OpenCV.js 4.10, so fp16 is the smallest working size. The model is only trusted at ≥ 60 % confidence; below that CLIP decides.
It only judges garment claims: for a book or a box the category is taken as said. Limit: it learned from catalogue photos, and
on our drawn synthetic flat-lays it is unsure (≈ 40 %), so it correctly hands over to CLIP there. Real flat-lay photos are the next test.

### Accuracy vs speed: a choice we tested and rejected

Capping photos at 1600 px instead of 2000 px made measuring about 35 % faster with the same bench accuracy (median 1.04 % vs 1.24 %).
But the error bar grows when the coin covers fewer pixels, and the doorstep check then missed a kurta that was 3 cm too narrow
(tolerance went from ±4.8 % to ±6 %). We kept 2000 px. Catching the wrong item matters more than one second.

### Tilt: accuracy we recovered instead of refusing
The old method refused most photos past 10° and was 5–18 % off when it didn't. Now the coin ellipse gives the surface plane
(two mirror solutions), the gyro picks one, and the whole photo is un-warped with a homography. With the gyro the median error
is 0.55–1.06 % at every tilt from 0° to 45° (60 scenes). The extra cost is one 3×3 eigen-solve and one warp of the outline: under 5 ms.
Cheat checks reuse the same numbers for free: coin plane vs gravity (sloped table) and right-angle corners after correction
(coin not on the item's plane).

### Robustness scorecard (`tools/scorecard.py`, 11 conditions × 12 photos, true-perspective camera, 0–20° tilt)

| Surface · light | Measured | Median error | Worst | Refused because |
|---|---|---|---|---|
| bedsheet · normal | 12/12 | 0.65 % | 2.0 % | |
| wood · normal | 12/12 | 0.85 % | 1.4 % | |
| grey floor · normal | 12/12 | 0.77 % | 4.2 % | |
| dark cloth · normal | 12/12 | 0.69 % | 2.3 % | |
| floor tiles · normal | 12/12 | 0.69 % | 3.1 % | |
| printed bedsheet | 11/12 | 2.4 % | 6.3 % | look-alike dots ×1 |
| bedsheet · dim light, noisy | 12/12 | 0.70 % | 4.9 % | |
| bedsheet · warm bulb | 12/12 | 0.85 % | 4.3 % | |
| bedsheet · hard shadow across | 12/12 | 0.88 % | 2.5 % | |
| wood · strong side light | 12/12 | 0.56 % | 1.3 % | |
| floor · resent via chat app (60 %, JPEG q45) | 8/12 | 1.4 % | 3.4 % | coin too small ×4 |

157/162 measured (was 141/162 before the virtual-studio fixes below, same median accuracy). Fixed because of this sweep: (1) in side
light on wood the ₹10 coin's gold ring melted into the floor and only the silver core was found, so items read **53 % too big**; the
app now looks for a uniform concentric ring and recovers the full coin. (2) Chat-app photos with a coin under 30 px read up to 17 %
off with a confident ±4 % bar; they are now refused with "move closer, or use the original photo". Both cases are regression tests.

### Virtual studio (`tools/studio/`, Blender 4.2 Cycles, free, CPU, ~35 s a scene)

A 3D room that renders the same items under real light transport: 6 surfaces (plain sheet, wood grain, floor tiles with grout,
marble, polka-dot print, dark cloth) × 8 lights (daylight, window, tube, warm bulb overhead, dim, hard side light, mixed, a person's
hard shadow), phone tilt 0–30°, height and roll varied, a metal two-part ₹10 coin with its own shadow, cloth folds, books and
wallets with real thickness. 96 scenes at 2000 px plus 12 at phone resolution (4000 px). Truth comes from the scene itself.
`python tools/studio/make_spec.py 96 spec.json`, `blender -b -P tools/studio/studio.py -- spec.json OUT`, `node tools/studio/score.mjs OUT`.

| Same 96 scenes | Measured | Median error | Within 5 % | Inside its error bar |
|---|---|---|---|---|
| Garments (t-shirt, kurta, scarf), before | 20/58 | 31.9 % | 7 | 7 |
| Garments, **after** | 27/58 | **3.1 %** | **20** | **17** |
| Books and wallets, before | 26/38 | 11.5 % | 4 | 3 |
| Books and wallets, after | 21/38 | 10.7 % | 2 | 3 |

What the studio found and what changed in `js/measure.js`:
- The coin's own shadow hid one side of the ₹10 ring, so only the core was found (items 50 % too big). Ring rays that disagree are now dropped instead of rejecting the ring.
- A coin on marble, wood grain, or under a bulb's hotspot is unlike the floor right around it but not unlike the floor's average. A second search compares each pixel with its own neighbourhood and accepts only a round, contrasted, one-of-a-kind blob.
- A grey ₹10 core on white looked like a shadow and was ignored; a small round "shadow" on its own is now kept.
- A grey item lit from the side: its far half fell under the threshold. Wide weak regions joined to the item are kept (never thin fringes, never areas running off the photo, which are shadows).
- Fine stripes (a striped kurta) were erased by speck removal; polka dots and tile grout stuck to outlines. Each is handled with a step that leaves clean outlines untouched (regression benches unchanged).
- A pool of lamp light next to the item joined its outline (40 % wrong with a ±1 % bar). If much of the outline is a soft edge, the app now refuses: "move the lamp or step out of the light".
- Phones shoot ~4000 px; the coin rim is now re-found on the full-resolution photo (12 phone-res scenes: median 3.4 % → 3.1 %).

**Still weak, said plainly:** thick items shot from close up (a 1 cm wallet from 20 cm reads 5–10 % big, because its top face sits
above the coin's plane: shoot from waist height); a hard side light or a person's shadow still causes refusals; half the studio
scenes are refused rather than measured, which is honest but annoying. Median time per photo 1.3 s on a laptop (was 1.1 s).

### Cheap-phone profile (Chromium, CPU slowed 6× and 4×, 4G at 4 Mbit/s down, 150 ms RTT, gzip)

| Step | 4× slower CPU | 6× slower CPU |
|---|---|---|
| App on screen (cold) | 0.86 s | 0.90 s |
| Measure a photo (after 20 s spent laying out the item) | 4.4 s | 6.1 s |
| Check (tiny garment model, no fabric claim) | 0.59 s | 0.70 s |
| Measure if the photo is taken in the first second (OpenCV still downloading) | 14.5 s | 22 s |
| Network, first visit | ≈ 7.4 MB (OpenCV 3.4, garment model 2.8, photos, fonts) | |
| Network, next visits | ≈ 0 (browser cache / offline service worker) | |

The garment model now downloads alongside OpenCV at page open, which cut the first Check from 6.4 s to 0.7 s. Sample thumbnails
are 240 px (32 KB total instead of 650 KB). **Still weak:** measuring takes 4–6 s on a slow phone; a half-resolution first pass is
the next speed-up. A real low-end phone run is still to do.

## 3 · Cost

Assumptions: ₹88 per US$ (rounded); provider list prices as of Nov 2026 (Gemini 2.5 Flash-Lite $0.10 / $0.40 per million input / output tokens;
Claude Haiku 5.5 $0.10 / $0.50). One cloud check sends a 768 px JPEG and one sentence and gets about 150 tokens of JSON back (Haiku also
spends some low-effort thinking tokens).

| Per listing | CoinPeel | Cloud-only design (same features on a server) |
|---|---|---|
| Measuring | ₹0 (phone) | server CPU ≈ 1 s per photo |
| AI look | ₹0 (phone) | one vision-model call ≈ ₹0.01–0.02 |
| Photo upload | none | 1–3 MB of the seller's data per photo |
| Hosting | static files | API server, queue, storage, monitoring |
| Optional cloud check | ≈ ₹0.01–0.02, seller's own key, only when unsure | included above |

| At scale | CoinPeel | Cloud-only |
|---|---|---|
| 1 listing | ₹0 | ≈ ₹0.01–0.02 + server share |
| 1 million listings | ₹0 compute. Static hosting on free tiers (GitHub Pages, Cloudflare Pages); the model is served by the Hugging Face CDN | ≈ ₹10,000–20,000 in model calls alone, plus servers and ops |

The honest reading: cloud vision is already cheap, so cost is not the main reason to run on the phone. The reasons are
that it **works on a bad connection and offline after the first load, keeps sellers' photos private, needs no API key and no ops**,
and the marginal cost of one more seller is zero. That is what lets CoinPeel stay free.

## 4 · Market

| Fact | Number | Source |
|---|---|---|
| Losses from inaccurate product data in Indian e-commerce | ≈ ₹1,900 crore a year from returns, inside ≈ ₹5,000 crore total | GS1 India + Kanvic study, 2026 (via SME Street, BW Retail World) |
| Fashion return rate, India | ≈ 17–25 % | ClickPost / Unicommerce |
| Cost of one return on a ₹500 item | ₹150–325 | Shipmozo |
| Reverse vs forward logistics cost | 1.5–2× | Shipmozo |
| Online fashion market, 2025 | ≈ $11–26 B (estimates vary by source) | Entrepreneur India ≈ $11 B; Credence $21.6 B; ECDB $25.6 B |
| Sellers | Flipkart 1.4 M+; Meesho ≈ 706 k annual transacting; Amazon India ≈ 218 k (undated) | Business Standard / YourStory 2025; Peak XV; GrabOn |

### Where the value lands (illustrative, not measured)

A listing that says the true size, fabric and colour removes the "not as described" and "size doesn't fit" returns at the source.
If verified listings avoid **one** return per 100 orders on ₹500 items, that is ₹150–325 saved per 100 orders, against ₹0 spent.
The buyer-side Doorstep check also protects honest sellers from false "wrong item" claims, which today they pay for.

### Who uses it and how it spreads

- **First users:** small fashion and home-textile sellers who list from a phone, in Hindi, Bengali or English, including sellers who can't read comfortably.
- **Distribution:** it is a link. It runs in any phone browser, exports CSV/JSON that fits catalogue uploads, and the QR receipt travels with the product.
- **Platforms:** the measure + verify core is plain JavaScript with no backend, so a marketplace seller app can embed it.
- **Free, open source (MIT):** zero marginal cost means there is nothing to charge for. Trust grows with every verified listing.

## 5 · What would make it better next

1. A real-phone benchmark with a tape measure (the tool is ready: `tools/bench.mjs` on any folder with `truth.json`).
2. Done: a 3 MB tiny garment model (91.5 %) replaces CLIP for the category check. Next: distil CLIP's fabric look into it too, so CLIP is never needed, and fine-tune on real flat-lay photos.
2b. Verify the phone sensor axes on real iOS and Android phones (the app falls back to the coin when they disagree).
3. Server-side signing of receipts, so a platform can trust a CP code without trusting the phone.
4. Two-photo mode for 3D items (shoes, bottles).
