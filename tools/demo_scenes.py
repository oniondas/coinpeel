"""Demo scenes for the app's 'Try a sample' buttons and the demo video (synthetic, labelled as such).
Known truth for each is written to samples/demo/truth.json."""
import json, os, sys
sys.path.insert(0, os.path.dirname(__file__))
import synth
OUT = os.path.join(os.path.dirname(__file__), '..', 'samples', 'demo')
specs = [
  # The trap: seller says "pure silk, 2 metre, XL"; it's a 62 x 21 cm shiny synthetic stole
  dict(name='scarf_trap.jpg', kind='scarf', L=620, W=210, surface='wood', rgb=[178, 34, 52], sheen=True, tilt=6, angle=-12),
  # Honest kurta that measures as M (body 49.5 cm), said "L"
  dict(name='kurta_indigo.jpg', kind='kurta', L=1040, W=495, surface='sheet', rgb=[42, 58, 128], tilt=4, angle=5),
  # Doorstep: the kurta that actually arrived is a size smaller
  dict(name='kurta_delivered_small.jpg', kind='kurta', L=1010, W=462, surface='floor', rgb=[44, 60, 126], tilt=8, angle=-7),
  # Doorstep: the right kurta arrived
  dict(name='kurta_delivered_ok.jpg', kind='kurta', L=1040, W=497, surface='floor', rgb=[40, 57, 130], tilt=5, angle=6),
  # Fit Twin: buyer's own favourite t-shirt
  dict(name='my_tshirt.jpg', kind='tshirt', L=700, W=505, surface='sheet', rgb=[30, 110, 70], tilt=3, angle=-6),
  # Non-garment: a book
  dict(name='book.jpg', kind='book', L=234, W=153, surface='wood', rgb=[230, 200, 60], tilt=10, angle=18),
]
truth = []
for i, sp in enumerate(specs):
    sp['out'] = OUT; t = synth.scene(100 + i, dict(sp)); truth.append(t)
json.dump(truth, open(os.path.join(OUT, 'truth.json'), 'w'), indent=1)
print('\n'.join(f"{t['file']}: {t['length_cm']} x {t['width_cm']} body {t['body_width_cm']}" for t in truth))
