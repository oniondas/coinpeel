"""Synthetic test scenes for CoinPeel: known-size items + a 27 mm coin on plain surfaces,
photographed with a tilted virtual camera. Ground truth goes to samples/synth/truth.json.
Usage: python tools/synth.py [N]"""
import sys, json, math, os, random
import numpy as np, cv2

OUT = os.path.join(os.path.dirname(__file__), '..', 'samples', 'synth')
os.makedirs(OUT, exist_ok=True)
rng = random.Random(7)

def surface(w, h, kind):
    if kind == 'sheet':
        base = np.array([236, 234, 228], np.float32)
    elif kind == 'wood':
        base = np.array([150, 108, 72], np.float32)
    else:
        base = np.array([120, 122, 125], np.float32)
    img = np.ones((h, w, 3), np.float32) * base
    yy, xx = np.mgrid[0:h, 0:w]
    img *= (0.9 + 0.12 * (xx / w) + 0.05 * (yy / h))[..., None]
    if kind == 'wood':
        img *= (1 + 0.05 * np.sin(yy / 9.0 + 3 * np.sin(xx / 120.0)))[..., None]
    img += np.random.default_rng(1).normal(0, 3, img.shape)
    return img

def garment(L, Wd, kind):  # outline in mm, origin top-left of bbox
    if kind == 'tshirt':
        sl = Wd * 0.38
        return np.array([[sl, 0], [sl + Wd * .35, 0], [sl + Wd * .5, Wd * .1], [sl + Wd * .65, 0], [sl + Wd, 0], [sl * 2 + Wd, L * .22],
                         [sl * 1.6 + Wd, L * .33], [sl + Wd, L * .25], [sl + Wd, L], [sl, L], [sl, L * .25], [sl * .4, L * .33], [0, L * .22]], np.float32), Wd
    if kind == 'kurta':
        sl = Wd * 0.55
        return np.array([[sl, 0], [sl + Wd * .4, 0], [sl + Wd * .5, Wd * .15], [sl + Wd * .6, 0], [sl + Wd, 0], [sl * 2 + Wd, L * .18],
                         [sl * 1.85 + Wd, L * .26], [sl + Wd, L * .2], [sl + Wd * 1.04, L], [sl - Wd * .04, L], [sl, L * .2], [sl * .15, L * .26], [0, L * .18]], np.float32), Wd
    return np.array([[0, 0], [Wd, 0], [Wd, L], [0, L]], np.float32), Wd

def scene(i, spec=None):
    spec = spec or {}
    kind = spec.get('kind') or rng.choice(['book', 'wallet', 'tshirt', 'kurta', 'scarf', 'box'])
    surf = spec.get('surface') or rng.choice(['sheet', 'wood', 'floor'])
    if kind == 'book': L, Wd = rng.uniform(180, 300), rng.uniform(120, 210)
    elif kind == 'wallet': L, Wd = rng.uniform(95, 125), rng.uniform(75, 100)
    elif kind == 'box': L, Wd = rng.uniform(120, 260), rng.uniform(80, 200)
    elif kind == 'scarf': L, Wd = rng.uniform(450, 700), rng.uniform(140, 260)
    elif kind == 'tshirt': L, Wd = rng.uniform(640, 760), rng.uniform(440, 580)
    else: L, Wd = rng.uniform(950, 1150), rng.uniform(480, 600)
    if 'L' in spec: L, Wd = spec['L'], spec['W']
    if Wd > L: L, Wd = Wd, L
    poly, body = garment(L, Wd, kind) if kind in ('tshirt', 'kurta') else garment(L, Wd, 'rect')
    pw, ph = poly[:, 0].max(), poly[:, 1].max()
    margin = max(pw, ph) * 0.22 + 60
    world_w, world_h = pw + 2 * margin + 80, ph + 2 * margin
    ppm = 2600 / max(world_w, world_h) * rng.uniform(0.95, 1.0)  # ~ 12 MP phone, downscaled
    Wp, Hp = int(world_w * ppm), int(world_h * ppm)
    img = surface(Wp, Hp, surf)
    col = np.array(spec.get('rgb') or rng.choice([[40, 60, 140], [180, 40, 50], [30, 120, 70], [230, 200, 60], [25, 25, 30], [200, 120, 160], [240, 240, 240] if surf != 'sheet' else [70, 70, 160]]), np.float32)
    ang = spec.get('angle', rng.uniform(-25, 25)) * math.pi / 180
    R = np.array([[math.cos(ang), -math.sin(ang)], [math.sin(ang), math.cos(ang)]])
    c = poly.mean(0)
    pts = ((poly - c) @ R.T + [margin + pw / 2, margin + ph / 2]) * ppm
    SH = 4  # sub-pixel drawing (1/16 px)
    def poly_fill(dst, P, colr): cv2.fillPoly(dst, [np.round(P * 16).astype(np.int32)], colr, lineType=cv2.LINE_AA, shift=SH)
    # soft cast shadow: multiplicative darkening, blurred, offset a few px (desk lamp / window light)
    shade = np.zeros(img.shape[:2], np.float32); poly_fill(shade, pts + 5, 1.0)
    cx, cy = (world_w - 45) * ppm, rng.uniform(0.2, 0.8) * world_h * ppm
    r = 13.5 * ppm
    cv2.circle(shade, (int(round((cx + 2) * 16)), int(round((cy + 2) * 16))), int(round(r * 16)), 1.0, -1, cv2.LINE_AA, SH)
    shade = cv2.GaussianBlur(shade, (0, 0), 3)
    img *= (1 - 0.22 * shade)[..., None]
    poly_fill(img, pts, col.tolist())
    tex = np.random.default_rng(i).normal(0, 6, img.shape[:2]).astype(np.float32)
    m = np.zeros(img.shape[:2], np.uint8); cv2.fillPoly(m, [pts.astype(np.int32)], 255)
    img[m > 0] += tex[m > 0, None]
    if spec.get('sheen'):  # satin-like specular streaks (synthetic fabric look)
        yy, xx = np.mgrid[0:img.shape[0], 0:img.shape[1]]
        streak = np.clip(np.sin((xx * 0.8 + yy * 0.6) / (18 * ppm / 3)) ** 24, 0, 1).astype(np.float32) * 120
        img[m > 0] += streak[m > 0, None]
    # coin: bimetallic ₹10, 27 mm, beside the item
    C16 = (int(round(cx * 16)), int(round(cy * 16)))
    cv2.circle(img, C16, int(round(r * 16)), (200, 165, 95), -1, cv2.LINE_AA, SH)        # brass outer ring
    cv2.circle(img, C16, int(round(r * 0.68 * 16)), (190, 192, 196), -1, cv2.LINE_AA, SH)  # steel centre
    img = np.clip(img, 0, 255).astype(np.uint8)
    # tilted camera: homography that foreshortens one axis
    tilt = spec.get('tilt', rng.uniform(0, 14))
    t = math.radians(tilt); dirn = rng.uniform(0, math.pi)
    k = math.cos(t)
    src = np.float32([[0, 0], [Wp, 0], [Wp, Hp], [0, Hp]])
    C = np.array([Wp / 2, Hp / 2]); u = np.array([math.cos(dirn), math.sin(dirn)])
    dst = np.float32([C + (p - C) - u * (np.dot(p - C, u) * (1 - k)) for p in src])
    persp = rng.uniform(0, 0.03)
    dst += np.float32([[0, 0], [0, 0], [persp * Wp, 0], [-persp * Wp, 0]])
    Hm = cv2.getPerspectiveTransform(src, dst)
    out = cv2.warpPerspective(img, Hm, (Wp, Hp), borderMode=cv2.BORDER_REPLICATE)
    out = cv2.GaussianBlur(out, (3, 3), 0.8)
    name = spec.get('name') or f'synth_{i:02d}_{kind}.jpg'
    out_dir = spec.get('out') or OUT; os.makedirs(out_dir, exist_ok=True)
    cv2.imwrite(os.path.join(out_dir, name), cv2.cvtColor(out, cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, 88])
    truth = dict(file=name, kind=kind, surface=surf, length_cm=round(L / 10, 1), width_cm=round(Wd / 10, 1), tilt_deg=round(tilt, 1),
                 body_width_cm=round(float(body) / 10, 1) if kind in ('tshirt', 'kurta') else None, rgb=[int(x) for x in col])
    if kind in ('tshirt', 'kurta'):
        # bbox of the whole garment incl. sleeves
        truth['length_cm'] = round(float(max(pw, ph)) / 10, 1); truth['width_cm'] = round(float(min(pw, ph)) / 10, 1)
    return truth

if __name__ == '__main__':
    n = int(sys.argv[1]) if len(sys.argv) > 1 else 24
    truth = [scene(i) for i in range(n)]
    json.dump(truth, open(os.path.join(OUT, 'truth.json'), 'w'), indent=1)
    print('wrote', n, 'scenes to', OUT)
