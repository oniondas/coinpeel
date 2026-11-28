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
