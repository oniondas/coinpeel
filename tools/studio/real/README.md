# Real garments in the virtual studio

Real photos of real garments, cut out, sized, and laid on the studio floor as cloth (Blender), so the garment
measurements (chest/length for tops, waist/leg/length for shorts, cuff-to-toe for socks) are tested on real outlines,
real prints and real wrinkles, under the studio's floors, lights and phone tilts.

Steps: `python fetch.py` → `python cutout.py` (QC sheets) → `python prep.py` → `python mkspec.py` →
`blender -b -P ../studio.py -- /tmp/cp/garm/spec.json OUT` → `node ../score_garments.mjs OUT /tmp/cp/garm/spec.json`.
`orient.mjs` checks that the lines land on the right landmarks on the clean cut-outs (the sorting-table photos all lie
waist/collar to the right).

Truth: the same landmark measurements taken on the clean cut-out at its known size. The score is what the photo costs.

## Sources and licences
- T-shirts, shorts: *Clothing Dataset for Second-Hand Fashion*, Wargön Innovation, CISUTAC project (HORIZON),
  CC BY 4.0, https://zenodo.org/records/13788681
- Socks: *Fashion Product Images* by Param Aggarwal (Kaggle), MIT, via
  https://huggingface.co/datasets/benitomartin/fashion-product-images-small-900x1200

The photos are not stored in this repository.

## Scorecard (29 Nov 2026, 79 renders, phone-like auto exposure, garment type given)
| garment | measured | measure | median error | within 2 cm |
|---|---|---|---|---|
| T-shirt (20) | 17/20 | chest / length / span | 3.2 / 4.5 / 1.6 cm (7.6 / 6.4 / 2.4 %) | 7 / 8 / 10 of 17 |
| Shorts (25) | 21/25 | waist / leg opening / length | 1.3 / 1.2 / 1.9 cm (4.0 / 6.0 / 4.5 %) | 11 / 13 / 11 of 21 |
| Socks (34) | 28/34 | cuff-to-toe / width | 1.7 / 0.5 cm (4.9 / 4.6 %) | 16 / 20 of 28 |

Refused 13/79 (glare 4, coin missing 4, busy print 3, item lost 2). Worst: dark garment on a dark floor (lines land on a
logo or a trim), and orientation flips on shorts whose legs lie together. The automatic type guess on photos is weak
(t-shirts 4/20, shorts 7/25, socks 6/34), which is why the app asks "what is it?".
