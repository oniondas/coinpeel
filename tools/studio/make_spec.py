"""Scene list for the virtual studio: every surface under every light, items, phone tilt/height/focal varied.
Usage: python tools/studio/make_spec.py N OUT.json"""
import json, sys, random
N = int(sys.argv[1]); r = random.Random(42)
SURF = ['sheet', 'wood', 'tiles', 'marble', 'print', 'dark']
LIGHT = ['daylight', 'window', 'tube', 'bulb', 'dim', 'side', 'mixed', 'hardshadow']
KINDS = ['tshirt', 'kurta', 'scarf', 'book', 'wallet']
COLS = [[40, 60, 140], [180, 40, 50], [30, 120, 70], [230, 200, 60], [25, 25, 30], [200, 120, 160], [240, 240, 236], [140, 100, 70]]
out = []
for i in range(N):
    k = KINDS[i % 5]; sp = dict(id=i, kind=k, surface=SURF[i % 6], light=LIGHT[(i // 6) % 8], tilt=round(r.uniform(0, 30), 1), azim=round(r.uniform(0, 360)),
                                f_rel=round(r.uniform(0.70, 0.80), 3), roll=round(r.uniform(-8, 8), 1), seed=1000 + i, rgb=r.choice(COLS), samples=16,
                                pattern=r.choice(['solid', 'solid', 'stripes', 'print']))
    if k == 'tshirt': sp.update(L=r.uniform(640, 760), W=r.uniform(440, 580))
    elif k == 'kurta': sp.update(L=r.uniform(950, 1150), W=r.uniform(480, 600))
    elif k == 'scarf': sp.update(L=r.uniform(450, 700), W=r.uniform(140, 260))
    elif k == 'book': sp.update(L=r.uniform(200, 300), W=r.uniform(130, 210), thick=round(r.uniform(12, 30), 1))
    else: sp.update(L=r.uniform(95, 125), W=r.uniform(75, 100), thick=round(r.uniform(6, 14), 1))
    if sp['L'] < sp['W']: sp['L'], sp['W'] = sp['W'], sp['L']
    out.append(sp)
json.dump(out, open(sys.argv[2], 'w'), indent=0); print(len(out))
