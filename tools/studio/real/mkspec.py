import json, random
it = json.load(open('/tmp/cp/garm/items.json')); r = random.Random(11)
SURF = ['sheet', 'wood', 'tiles', 'marble', 'print', 'dark']; LIGHT = ['daylight', 'window', 'tube', 'bulb', 'mixed', 'side', 'dim']
out = []
for i, x in enumerate(it):
    xs = [p[0] for p in x['pts']]; ys = [p[1] for p in x['pts']]; L, W = max(max(xs), max(ys)), min(max(xs), max(ys))
    out.append(dict(id=i, kind='r' + x['cat'], surface=SURF[i % 6], light=LIGHT[(i // 6) % 7], tilt=round(r.uniform(0, 25), 1), azim=round(r.uniform(0, 360)),
                    f_rel=round(r.uniform(0.70, 0.80), 3), roll=round(r.uniform(-6, 6), 1), seed=5000 + i, rgb=[0, 0, 0], samples=10, auto_exposure=True, L=L, W=W,
                    pts=x['pts'], tex=x['tex'], tw=x['tw'], th=x['th'], mmpx=x['mmpx'], name=x['name'], cat=x['cat'], hint=x['hint'], truth=x['truth'], auto_kind=x['auto_kind']))
json.dump(out, open('/tmp/cp/garm/spec.json', 'w')); print(len(out))
