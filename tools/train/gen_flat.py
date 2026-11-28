"""Flat-lay renders for the tiny garment model: each garment's real outline shape, filled with real fabric cut from a
catalogue photo of the same class, laid flat on white (what the app feeds the model after masking out the floor).
Fabric for the test renders comes only from the held-out catalogue photos, so the flat-lay test is honest.
Usage: python tools/train/gen_flat.py PER_CLASS"""
import json, os, sys, math, random, numpy as np, cv2
D = '/tmp/cp/train/'; OUT = D + 'flat/'; N = int(sys.argv[1]) if len(sys.argv) > 1 else 300; S = 320

def tee(L, W, sl, sleeve_len, neck=0.12, flare=0.0):          # t-shirt / shirt / top / kurta family, origin top-left
    s = W * sl
    return [[s, 0], [s + W * .36, 0], [s + W * .5, W * neck], [s + W * .64, 0], [s + W, 0], [2 * s + W, L * sleeve_len],
            [2 * s + W - s * .35, L * (sleeve_len + .1)], [s + W, L * .26], [s + W * (1 + flare), L], [s - W * flare, L], [s, L * .26],
            [s * .35, L * (sleeve_len + .1)], [0, L * sleeve_len]]
def dress(L, W):
    return [[W * .3, 0], [W * .42, 0], [W * .5, W * .1], [W * .58, 0], [W * .7, 0], [W * .78, L * .08], [W * .7, L * .35], [W, L], [0, L], [W * .3, L * .35], [W * .22, L * .08]]
def trousers(L, W):
    return [[0, 0], [W, 0], [W * 1.05, L], [W * .56, L], [W * .5, L * .3], [W * .44, L], [-W * .05, L]]
def bag(L, W):
    h = [[W * (.25 + .5 * t), -L * .35 * math.sin(math.pi * t)] for t in np.linspace(0, 1, 12)]
    return [[0, 0]] + [[W * .25, 0]] + h + [[W * .75, 0], [W, 0], [W * 1.05, L], [-W * .05, L]]
def rect(L, W): return [[0, 0], [W, 0], [W, L], [0, L]]

def shape(cls, r):
    if cls == 'tshirt': return tee(1, r.uniform(.62, .8), r.uniform(.3, .42), r.uniform(.2, .26))
    if cls == 'shirt': return tee(1, r.uniform(.6, .72), r.uniform(.55, .8), r.uniform(.55, .75), neck=.08)   # long sleeves laid out
    if cls == 'top': return tee(1, r.uniform(.7, .95), r.uniform(.05, .2), r.uniform(.15, .22), flare=r.uniform(0, .1))
    if cls == 'kurta': return tee(1, r.uniform(.45, .56), r.uniform(.4, .6), r.uniform(.14, .2), flare=r.uniform(.02, .08))
    if cls == 'dress': return dress(1, r.uniform(.6, .85))
    if cls == 'trousers': return trousers(1, r.uniform(.42, .55))
    if cls == 'bag': return bag(1, r.uniform(1.1, 1.6))
    if cls == 'wallet': return rect(1, r.uniform(1.15, 1.45))
    if cls == 'scarf': return rect(1, r.uniform(.2, .4))
    if cls == 'saree': return rect(1, r.uniform(.55, .8))   # folded saree: a stack of fabric with its border
    return rect(1, r.uniform(.55, 1.0))                     # other: books, boxes, tins

def fabric(img, r):
    """A fabric patch from the middle of a catalogue photo (skips the white margin and most of the model)."""
    h, w = img.shape[:2]; fg = np.where((img < 235).any(2))
    if len(fg[0]) < 50: return None
    y0, y1, x0, x1 = np.percentile(fg[0], 30), np.percentile(fg[0], 70), np.percentile(fg[1], 35), np.percentile(fg[1], 65)
    p = img[int(y0):int(y1) + 1, int(x0):int(x1) + 1]
    return p if p.shape[0] > 6 and p.shape[1] > 6 else None

def render(cls, tex, r):
    P = np.array(shape(cls, r), np.float32); P -= P.min(0); P /= P.max()
    ang = r.uniform(-30, 30) if cls not in ('scarf',) else r.uniform(-90, 90); a = math.radians(ang)
    P = (P - P.mean(0)) @ np.array([[math.cos(a), -math.sin(a)], [math.sin(a), math.cos(a)]]).T
    P = P / np.abs(P).max() * S * r.uniform(.40, .47) + S / 2
    canvas = np.full((S, S, 3), 255, np.uint8)
    k = r.uniform(1.5, 4.0); t = cv2.resize(tex, None, fx=k, fy=k, interpolation=cv2.INTER_LINEAR)
    reps = (S // t.shape[0] + 2, S // t.shape[1] + 2); big = np.tile(t, (reps[0], reps[1], 1))
    oy, ox = r.randrange(0, t.shape[0]), r.randrange(0, t.shape[1]); big = big[oy:oy + S, ox:ox + S]
    if r.random() < .25: big = cv2.flip(big, 1)
    mask = np.zeros((S, S), np.uint8); cv2.fillPoly(mask, [np.round(P).astype(np.int32)], 255, cv2.LINE_AA)
    if cls == 'saree':                                        # zari border along one long edge of the fold
        bc = np.array(r.choice([[200, 160, 60], [180, 40, 40], [30, 30, 30], [230, 210, 120]]), np.uint8)
        e = np.zeros_like(mask); cv2.polylines(e, [np.round(P[[0, 3]]).astype(np.int32)], False, 255, max(3, int(S * .03))); big[(e > 0)] = bc
    shade = cv2.GaussianBlur((np.random.default_rng(r.randrange(1 << 30)).random((12, 12)) * 0.25 + 0.85).astype(np.float32), (0, 0), 1.5)
    shade = cv2.resize(shade, (S, S)); big = np.clip(big.astype(np.float32) * shade[..., None], 0, 255).astype(np.uint8)
    m = cv2.GaussianBlur(mask, (3, 3), 0).astype(np.float32)[..., None] / 255
    out = (big * m + canvas * (1 - m)).astype(np.uint8)
    return out

if __name__ == '__main__':
    emb = {x['f'] for x in json.load(open(D + 'emb.json')) if 'e' in x}
    m320 = [m for m in json.load(open(D + 'meta320.json')) if m['file'] in emb]
    c0 = sorted({m['cls'] for m in m320}); ci0 = {c: i for i, c in enumerate(c0)}
    y0 = np.array([ci0[m['cls']] for m in m320]); rng = np.random.default_rng(7); split = np.empty(len(y0), dtype='<U5')
    for c in range(len(c0)):
        idx = rng.permutation(np.where(y0 == c)[0]); n = len(idx); a, b = int(.7 * n), int(.85 * n)
        split[idx[:a]] = 'train'; split[idx[a:b]] = 'val'; split[idx[b:]] = 'test'
    test_files = {m['file'] for m, s in zip(m320, split) if s == 'test'}
    meta = [m for f in ('meta.json', 'meta_other.json') for m in json.load(open(D + f))]
    by = {}
    for m in meta: by.setdefault((m['cls'], m['file'] in test_files), []).append(m['file'])
    rows = []; r = random.Random(11)
    for cls in sorted({m['cls'] for m in meta}):
        for part, n in (('train', N), ('test', max(30, N // 6))):
            pool = by.get((cls, part == 'test'), [])
            if cls == 'other' and part == 'test': pool = by[('other', False)][-150:]       # 'other' has no held-out photos
            elif cls == 'other': pool = by[('other', False)][:-150]
            os.makedirs(f'{OUT}{part}/{cls}', exist_ok=True); made = 0; tries = 0
            while made < n and tries < n * 5:
                tries += 1; img = cv2.imread(D + r.choice(pool))
                if img is None: continue
                if cls == 'other' and r.random() < .6:                                    # books / boxes / tins: flat colours and print
                    tex = np.full((40, 40, 3), [r.randrange(256) for _ in range(3)], np.uint8)
                    if r.random() < .5: cv2.putText(tex, 'ab', (2, 30), cv2.FONT_HERSHEY_SIMPLEX, 1, [r.randrange(256) for _ in range(3)], 2)
                else: tex = fabric(img, r)
                if tex is None: continue
                f = f'flat/{part}/{cls}/{made:04d}.jpg'; cv2.imwrite(D + f, render(cls, tex, r), [cv2.IMWRITE_JPEG_QUALITY, 90])
                rows.append({'file': f, 'cls': cls, 'part': part}); made += 1
        print(cls, sum(1 for x in rows if x['cls'] == cls), flush=True)
    json.dump(rows, open(D + 'meta_flat.json', 'w')); print('total', len(rows))
