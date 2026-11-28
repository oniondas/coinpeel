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

def camera_shot(img, ppm, ext_mm, tilt, azim, f_rel=0.75, pad=60):
    """Photograph the flat world image (ppm px per mm) with a pinhole camera that looks at the scene centre,
    tilted `tilt` deg from the surface normal towards azimuth `azim`. Returns (image, gravity in camera coords)."""
    Hp, Wp = img.shape[:2]
    x0, y0 = ext_mm.min(0) - pad; x1, y1 = ext_mm.max(0) + pad
    OW, OH = (2000, 1500) if (x1 - x0) >= (y1 - y0) else (1500, 2000)
    f = f_rel * max(OW, OH)
    target = np.array([(x0 + x1) / 2, (y0 + y1) / 2, 0.0])
    d = np.array([math.sin(math.radians(tilt)) * math.cos(azim), math.sin(math.radians(tilt)) * math.sin(azim), math.cos(math.radians(tilt))])
    def cam(D):
        C = target + D * d; z = target - C; z /= np.linalg.norm(z)
        xr = np.cross(z, [0, 1, 0]) if abs(z[1]) < 0.99 else np.array([1.0, 0, 0]); xr /= np.linalg.norm(xr)
        if xr[0] < 0: xr = -xr
        return np.stack([xr, np.cross(z, xr), z]), C
    def proj(Rm, C, P): Xc = (P - C) @ Rm.T; return np.stack([f * Xc[:, 0] / Xc[:, 2] + OW / 2, f * Xc[:, 1] / Xc[:, 2] + OH / 2], 1)
    corners = np.array([[x0, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0]])
    lo, hi = 50.0, 50000.0
    for _ in range(50):
        D = (lo + hi) / 2; Rm, C = cam(D); q = proj(Rm, C, corners)
        if q[:, 0].min() < 8 or q[:, 1].min() < 8 or q[:, 0].max() > OW - 8 or q[:, 1].max() > OH - 8: lo = D
        else: hi = D
    Rm, C = cam(hi)
    src = np.float32([[0, 0], [Wp, 0], [Wp, Hp], [0, Hp]])
    dst = np.float32(proj(Rm, C, np.array([[0, 0, 0], [Wp / ppm, 0, 0], [Wp / ppm, Hp / ppm, 0], [0, Hp / ppm, 0]])))
    out = cv2.warpPerspective(img, cv2.getPerspectiveTransform(src, dst), (OW, OH), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    sensor = [round(float(x), 4) for x in Rm @ np.array([0, 0, -1.0])]
    return out, sensor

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
    m0 = max(pw, ph) * 0.22 + 60                      # gap between item and coin
    margin = max(pw, ph) * 0.6 + 150                  # plenty of floor around, so tilted views never see the edge
    world_w, world_h = pw + 2 * margin + 80, ph + 2 * margin
    ppm = 2600 / (max(pw, ph) + 2 * m0 + 80) * rng.uniform(0.95, 1.0)  # ~ 12 MP phone, downscaled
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
    cx, cy = (margin + pw + m0 + 35) * ppm, (margin - m0 + rng.uniform(0.2, 0.8) * (ph + 2 * m0)) * ppm
    r = 13.5 * ppm
    if not spec.get('nocoin'): cv2.circle(shade, (int(round((cx + 2) * 16)), int(round((cy + 2) * 16))), int(round(r * 16)), 1.0, -1, cv2.LINE_AA, SH)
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
    if not spec.get('nocoin'):
        cv2.circle(img, C16, int(round(r * 16)), (200, 165, 95), -1, cv2.LINE_AA, SH)        # brass outer ring
        cv2.circle(img, C16, int(round(r * 0.68 * 16)), (190, 192, 196), -1, cv2.LINE_AA, SH)  # steel centre
    img = np.clip(img, 0, 255).astype(np.uint8)
    # phone camera: a real pinhole camera (near parts look bigger), optical axis tilted `tilt` deg from straight down
    tilt = spec.get('tilt', rng.uniform(0, 14))
    ext = np.vstack([pts / ppm, [[cx / ppm + d, cy / ppm + e] for d, e in ((20, 0), (-20, 0), (0, 20), (0, -20))]])
    out, sensor = camera_shot(img, ppm, ext, tilt, rng.uniform(0, 2 * math.pi), spec.get('f_rel', 0.75))
    out = cv2.GaussianBlur(out, (3, 3), 0.8)
    name = spec.get('name') or f'synth_{i:02d}_{kind}.jpg'
    out_dir = spec.get('out') or OUT; os.makedirs(out_dir, exist_ok=True)
    cv2.imwrite(os.path.join(out_dir, name), cv2.cvtColor(out, cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, 88])
    truth = dict(file=name, kind=kind, surface=surf, length_cm=round(L / 10, 1), width_cm=round(Wd / 10, 1), tilt_deg=round(tilt, 1), sensor=sensor,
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
