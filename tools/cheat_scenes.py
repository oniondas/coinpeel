"""Cheat / edge cases for the same-plane and level checks -> samples/cheat (truth.json lists what should happen)."""
import os, sys, json
sys.path.insert(0, os.path.dirname(__file__))
from synth_persp import render
OUT = os.path.join(os.path.dirname(__file__), '..', 'samples', 'cheat'); os.makedirs(OUT, exist_ok=True)
rows = []
def add(expect, name, **kw):
    t = render(**kw, out=OUT); old = os.path.join(OUT, t['file']); t['file'] = name; os.replace(old, os.path.join(OUT, name)); t['expect'] = expect; rows.append(t)
# a sloping surface, honest coin: should still measure right (the coin sits on the same slope); level sensor disagrees -> note only
add('ok_sloped', 'sloped_surface_book.jpg', i=300, kind='book', tilt=12, surface_tilt=15, azim=0.3)
# coin propped up at 35 deg next to a flat book, phone flat: corners stop being square -> plane_mismatch
add('plane_mismatch', 'propped_coin_book.jpg', i=301, kind='book', tilt=0, coin_prop=35)
# coin propped next to a kurta, phone flat: no straight edges, but the level sensor disagrees with the coin -> not_level
add('not_level', 'propped_coin_kurta.jpg', i=302, kind='kurta', tilt=0, coin_prop=35)
# coin raised 10% closer to the camera (on a hidden stand): one photo can't see depth -> documented limit
add('undetectable', 'raised_coin_book.jpg', i=303, kind='book', tilt=0, coin_raise=1.1)
json.dump(rows, open(os.path.join(OUT, 'truth.json'), 'w'), indent=1); print('wrote', len(rows))
