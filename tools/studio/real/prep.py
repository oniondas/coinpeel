import cv2, json, glob, os, random, numpy as np
BAD = ['22_12_06_11','01_08_51_06','14_10_24_35','20_06_39_08','03_09_28_49','20_10_00_56','31_06_50_46','02_14_00_49']
SOCKS = '12392 14604 14605 17394 18579 24292 24293 24294 24295 24657 32011 32029 32162 32163 32164 32165 36333 36335 36392 36393 36394 36395 46870 46876 46878 46879 54346 58637 58639 30542 30545 58317 58321 29201'.split()
r = random.Random(7); items = []
for f in sorted(glob.glob('/tmp/cp/garm/cut/*.png')):
    n = os.path.basename(f)[:-4]; cat = n.split('_')[0]
    if any(b in n for b in BAD): continue
    if cat == 'socks' and n.split('_')[1] not in SOCKS: continue
    a = cv2.imread(f, cv2.IMREAD_UNCHANGED)[..., 3]; _, m = cv2.threshold(a, 127, 255, cv2.THRESH_BINARY)
    cs, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE); c = max(cs, key=cv2.contourArea)
    c = cv2.approxPolyDP(c, 1.0, True)[:, 0, :].astype(float); h, w = m.shape
    big = {'tshirt': (620, 780), 'shorts': (440, 600), 'socks': (280, 450)}[cat]
    s = r.uniform(*big) / max(w, h)                       # mm per texture pixel
    items.append(dict(name=n, cat=cat, tex=f, tw=w, th=h, mmpx=s, pts=[[round(x * s, 2), round(y * s, 2)] for x, y in c]))
json.dump(items, open('/tmp/cp/garm/items.json', 'w')); import collections; print(collections.Counter(i['cat'] for i in items), max(len(i['pts']) for i in items))
