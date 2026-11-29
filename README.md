# CoinPeel · the ₹10 coin that stops returns

**One photo with a ₹10 coin + one sentence in the seller's language → a measured, claim-checked listing.
Then the buyer uses the same coin to check fit before buying and the parcel at the doorstep.**

Team **OnionCore** · Code to Cart: AI × E-commerce (KartAI × CodeXcelerate), buildathon 28–29 Nov 2026

### ▶ Watch the demo (2 min, no GitHub needed)
**Video:** https://coinpeel.bigdas.com/media/CoinPeel_demo.mp4 <!-- YOUTUBE_LINK: replace with the unlisted YouTube link -->

### How it works

```mermaid
flowchart LR
  A["📷 One photo<br/>item + ₹10 coin"] --> B["Coin detection<br/>(OpenCV.js, on the phone)"]
  B --> C["Perspective correction<br/>coin ellipse + gyro tilt"]
  C --> D["Measure<br/>outline → cm<br/>chest · length · waist"]
  D --> E{"Agent check<br/>Gemini 3.1 Flash-Lite<br/>(Haiku 5.5 backup / OpenRouter free)"}
  E -- agrees --> F["Proof of Measure<br/>signed receipt + QR"]
  E -- "coin / outline off" --> D
  D -. "Android + ARCore" .-> G["AR second ruler<br/>fused with coin"]
  G -.-> F
  H["🗣 Seller sentence<br/>Hindi · English · Bengali"] --> I["Claim check<br/>size, length, fabric vs photo"]
  D --> I --> F
  F --> J["Buyer: Fit check<br/>(own garment + coin)"]
  F --> K["Buyer: Doorstep check<br/>(delivered item + coin)"]
```

### Real phone photos, measured

| T-shirt on a floor | Boxers | Pi case on a busy bedsheet |
|---|---|---|
| ![T-shirt: chest 57.5 cm, length 72.2 cm](docs/img/result_tee.jpg) | ![Boxers: waist 43 cm, length 44.2 cm](docs/img/result_boxers.jpg) | ![Pi case: 10.5 × 7.3 cm](docs/img/result_busy_sheet.jpg) |
| Chest 57.5 cm · length 72.2 cm | Waist 43 cm · length 44.2 cm | 10.5 × 7.3 cm (agent fixed the outline) |

### Try it in 30 seconds (no coin, no camera, no key needed)
1. Open **https://coinpeel.bigdas.com** on any phone or laptop (backup: https://coinpeel.vercel.app or https://raw.githack.com/oniondas/coinpeel/main/index.html).
2. Under **Or try a sample**, tap a photo: it is measured in a few seconds, lines drawn on the photo.
3. Tap **Next**, say or pick a sentence ("XL cotton kurta, 40 inch chest"): the Peel checks each claim against the photo.
4. Publish, then open **Doorstep**: the smaller kurta that was delivered is caught (−2.9 cm), the right one passes.

- **Live prototype:** https://coinpeel.bigdas.com · https://coinpeel.vercel.app · mirror above
- **Demo video:** https://coinpeel.bigdas.com/media/CoinPeel_demo.mp4 · **Deck:** https://coinpeel.bigdas.com/media/CoinPeel_deck.pdf
- **Agent mode (Look → Measure → Check → Fix):** Gemini 3.1 Flash-Lite finds the coin and the item, our code measures,
  then Gemini checks our outline drawn on the photo and our code fixes it if needed (at most 3 calls, about ₹0.05–0.15).
  **Judges, no key needed:** the samples open instantly from a saved, agent-checked run of the same code, and the agent
  then checks them again live. On coinpeel.bigdas.com the agent runs **live on any photo** with no key (our rate-limited
  proxy, api/agent.js), or tap **Sign in with OpenRouter** to use free models on your own account.
- **Cost:** ₹0.00 per listing on the phone without the agent; the photo never leaves it.
- **Two rulers:** on Android phones with ARCore, AR measures the same sides and is fused with the coin.

---

## The problem

Returns eat small sellers' margins. In Indian online fashion, **20–25 %** of orders come back
(about 8–10 % across all categories). The top reasons are **size & fit** and **"not as described"**
(Unicommerce index via ClickPost, 2026; Statista clothing return reasons). Both start in the
listing: no real measurements, a vague material, and claims the photo doesn't support.

## What CoinPeel does

| Most teams build | CoinPeel |
|---|---|
| A chatbot or recommender for buyers | A seller tool that fixes the listing, where returns start |
| AI-written descriptions (prettier words) | **Measured** size from a coin: a number, not an adjective |
| Trusts whatever the seller types | **The Peel** checks every spoken claim against the photo |
| An LLM call for everything | Code first, on-device AI second: **₹0 per listing** |
| Robotic text-to-speech | Spoken guidance in Hindi, English or Bengali, using the phone's most natural voice and numbers said the way people say them |
| Stops at "publish" | **Same coin at both ends**: Fit Twin before buying, Doorstep check on delivery |

### 1 · The Coin (deterministic, `js/measure.js`)
A ₹10 coin is exactly 27 mm, so it turns any top-down photo into a ruler.
- Background model from the photo border (with a lighting-gradient fit), so it works on a floor, bedsheet or table.
- Cast-shadow suppression (darker, same hue = shadow, not object).
- **Sub-pixel coin rim**: 180 rays find the sharpest metal edge, then a robust ellipse refit.
- **Full perspective correction (0–45° phone tilt)**: a circle seen at an angle is an ellipse, so the coin's ellipse gives the
  surface plane's 3D orientation (conic → two candidate normals). The phone's gravity sensor picks the right one and, when the
  two agree, sharpens it. The photo is then un-warped with a homography (H = K·R·K⁻¹), not just stretched along one axis.
- **Camera that helps**: live tilt hint, and it auto-shoots when the phone has been level within 3° for 0.7 s.
- **Anti-cheat**: the coin measures the surface, the sensor measures gravity. If they disagree by more than 10° the surface is sloped
  (flag `not_level`). Straight-edged items must have right-angle corners after correction, else the coin is not on the same plane
  (`plane_mismatch`, e.g. a propped coin). The tilt, method and flags are hashed into the Proof of Measure.
- **Honest error bar**: rim noise + focal-length uncertainty + ambiguity + direction noise, computed per photo.
- Minimum-area rectangle → length × width; a width profile along the garment → **flat chest width** away from the sleeves → size.
- Colour from the pixels (median CIE-Lab of the eroded item mask), plus a shine measure.
- **Quality gate** in under 1 s: no coin, blurry, tilted > 50°, busy background, item cut off → a plain retake instruction.

### 2 · One sentence (`js/claims.js`)
Speak or type in **Hindi, English, Hinglish or Bengali** ("यह शुद्ध रेशम का दुपट्टा है, दो मीटर, साइज़ XL, 450 रुपये").
A deterministic parser pulls out category, material (+ "pure"/"blend"), size, colour, dimensions
(including "दो मीटर", "paanch sau"), price and stock.

### 3 · The Peel (AI looks, code checks: `js/peel.js`, `js/verify.js`)
- **Tiny garment model (ours):** MobileNetV3-Small fine-tuned on 6,900 Indian catalogue photos, 3.1 MB, ~35 ms per photo, run by the
  OpenCV.js already loaded for measuring. 91.5 % on held-out photos vs 87.7 % for CLIP + head and 62 % for zero-shot CLIP.
- **On-device AI for fabric:** open-source CLIP ViT-B/32 running in the browser (transformers.js, WebAssembly), fetched only when the seller claims a fabric.
  The label embeddings are precomputed (`js/labels.json`), so the phone only needs the image encoder.
  It reads category and pattern from the item crop and the fabric look from a centre close-up (~0.2 s per crop on a cloud CPU).
- **Code verifier:** size label vs measured chest width (size chart), spoken dimensions vs measured,
  colour said vs colour in the pixels, "pure silk" vs a synthetic look, category vs photo, required fields.
- **Return-Risk 0–100** with a reason for every point; red flags **block publishing**; each flag has a one-tap fix.
- **Optional cloud escalation** (Gemini Flash-Lite or Claude Haiku with the seller's own key) only for low-confidence checks. It is model-agnostic.

### 4 · Honest listing + Proof of Measure (`js/listing.js`)
Bilingual title and bullets from templates (no AI makes the words prettier than the truth), a size chart
with this piece highlighted, CSV/JSON export, and a **Proof of Measure** receipt: the measured numbers,
the outline in mm and the photo's SHA-256, hashed into a short code (e.g. `CP-3C18-075A`) and carried in the
product link and QR. Editing any number breaks the code.

### 5 · The twist: the same coin on the buyer's side
- **Fit Twin:** the buyer lays their best-fitting shirt flat with a coin → "This kurta is 0.7 cm wider across the chest than yours: fits like your own."
- **Doorstep check:** the buyer photographs the delivered item with a coin → compared with the seller's receipt within the two
  measurements' combined error → "Matches the listing" or "chest −3.4 cm: return justified". Wrong items are caught, and false
  "not as described" claims against honest sellers stop too.

## Results (honest numbers)

| Test | Result |
|---|---|
| Synthetic bench, 24 scenes (books, wallets, boxes, scarves, t-shirts, kurtas; 3 surfaces; 0–14° tilt; pinhole camera; soft shadows) | **24/24 measured, median error 0.68 %, p90 1.58 %, max 2.10 %** |
| Tilt bench, 60 true-perspective scenes, phone tilted 0–45° (table below) | **with gyro: median 0.55–1.06 % at every tilt, max 2.55 %** |
| Robustness scorecard: 11 surfaces and lights × 12 photos (`tools/scorecard.py`) | 157/162 measured, median error < 1 % on plain surfaces, printed bedsheet 2.4 % (details in ANALYSIS.md) |
| Virtual studio: 96 Blender scenes, 6 surfaces × 8 lights, 0–30° tilt (`tools/studio/`) | garments: median error 31.9 % → 3.1 % after the fixes it drove; thick items shot close up still weak |
| Cheap-phone profile (6× slower CPU, 4G 4 Mbit/s) | on screen 0.9 s, measure 6.1 s, check 0.7 s; 7.4 MB first visit, ≈ 0 after |
| Demo scenes (6) | 6/6, median 1.15 %, max 1.63 % |
| Cheat scenes (sloped table, propped coin ×2, raised coin) | 3/4 caught (`not_level` / `plane_mismatch`); a coin raised flat on a stack is not detectable from one photo |
| Quality gate (tilted 60°, blurred, no coin, busy background) | 4/4 rejected with the right retake message |
| Tiny garment model (MobileNetV3-Small, ours, 3.1 MB) on 480 held-out catalogue photos | **91.5 %** vs CLIP + trained head 87.7 % vs zero-shot CLIP 62.2 % (8 shared classes); 35 ms per photo (150–190 ms on a 4× slower CPU) |
| Automated tests (`npm test`) | 49/49 pass (parser, verifier, size chart, doorstep compare, measurement, tilt, cheat, gate, tiny model, scorecard regressions) |
| Measure time | ~0.8–1.4 s for a 2000 px photo (one cloud CPU core) |
| On-device Peel | tiny model ~35 ms after a 3 MB download; CLIP ~0.35 s per crop after a one-time ~90 MB download, only for fabric claims |
| Category sanity check on 32 small (60×80 px) catalogue photos | bags 4/4, wallets 3/4, t-shirts 3/4, shirts 3/4, dresses 3/4, scarves 3/4, dupattas 1/4 (read as dress), kurtas read as "dress" (same garment family, accepted) |

**Error by phone tilt** (60 pinhole-camera scenes, 6 item types per tilt; "before" = the earlier one-axis un-squash):

| Tilt | Before: measured / median / max | After, with gyro | After, no gyro (laptop upload) |
|---|---|---|---|
| 0° | 6/6 · 1.16 % · 2.34 % | 6/6 · 1.00 % · 2.11 % | 6/6 · 1.02 % · 2.69 % |
| 10° | 4/6 · 7.37 % · 17.4 % | 6/6 · 0.65 % · 2.55 % | 6/6 · 0.20 % · 4.68 % |
| 20° | 1/6 · 17.9 % | 5/6 · 0.64 % · 1.47 % | 5/6 · 1.47 % · 20.1 % (inside its error bar) |
| 30° | 0/6 | 6/6 · 0.73 % · 2.26 % | 6/6 · 0.99 % · 4.93 % |
| 40° | 0/6 | 5/6 · 0.83 % · 1.60 % | 5/6 · 14.4 % (wide bar) |
| 45° | 0/6 | 4/6 · 0.55 % · 1.15 % | 4/6 · 1.15 % · 26.4 % (wide bar) |

Without the gyro a single ellipse has two mirror-image solutions; past ~30° the app can't always tell them apart, so it says so
with a wider error bar and a `tilt_ambiguous` flag instead of guessing. Every 5° step is in `tools/bench_tilt.mjs`.

The test photos are synthetic scenes rendered with known sizes (`tools/synth.py`). A real-photo check
with a tape measure is the next step; `tools/bench.mjs` runs on any folder with a `truth.json`.

**Known limits:** it is for flat-lay items (3D items such as shoes and bottles are next, with two photos). From a photo, fabric
purity can't be proven, only contradicted, so "pure silk" asks for a Silk Mark close-up instead of being trusted. The Proof of Measure
is tamper-evident (a hash). The phone's sensor axes are standard W3C DeviceOrientation; the app only trusts them when they agree with the coin, but a real-phone check is still to do. The garment-model training photos come from Kaggle's Fashion Product Images (Small), listed under the MIT licence. Server-side signing is the production step.

## Cost per listing

Full architecture, measured latency, cost model and market numbers with sources: [ANALYSIS.md](ANALYSIS.md).

| Step | Where | Cost |
|---|---|---|
| Measure, verify, listing, receipt | phone (code) | ₹0 |
| Tiny garment model (ours) | phone (OpenCV.js) | ₹0 |
| Peel (CLIP ViT-B/32), fabric claims only | phone (WebAssembly) | ₹0 |
| Speech | browser speech recognition, or type | ₹0 |
| Optional cloud check | Gemini 2.5 Flash-Lite / Claude Haiku, seller's key, only when unsure | ≈ ₹0.01–0.02 per check at list prices (see ANALYSIS.md) |

## Run it

```bash
python3 -m http.server 8080        # then open http://localhost:8080
npm install && npm test            # 49 tests (Node 20+)
node tools/bench.mjs samples/synth # accuracy bench
python3 tools/synth.py 24          # regenerate synthetic scenes (opencv-python, numpy)
python3 tools/scorecard.py /tmp/sc # lighting/background sweep, then: node tools/bench.mjs /tmp/sc/<condition>
python3 tools/train/train_tiny.py   # retrain the 3 MB garment model on CPU (data: tools/train/fetch.py)
```
There's no build step: plain ES modules. Vendored: OpenCV.js 4.10 (`vendor/opencv.js`) and qrcode-generator.
CLIP loads from the Hugging Face hub through transformers.js 3.7.5. A service worker caches everything for weak networks.

## Structure
```
index.html, css/app.css     mobile-first UI (Sell · Fit Twin · Doorstep)
js/measure.js               The Coin: OpenCV.js measurement + quality gate
js/claims.js                multilingual claim parser
js/peel.js                  on-device CLIP Peel + optional cloud escalation
js/verify.js                verifier, size chart, Return-Risk
js/listing.js               bilingual listing, Proof of Measure, buyer compare
tools/                      synthetic scenes, bench, label embeddings, demo-video recorder
tests/                      node:test suites
```

## License
MIT © 2026 Shounak Das (Team OnionCore)
