"""Pinhole-camera test scenes: the item and a 27 mm coin on a plain surface, photographed by a phone camera
tilted 0-45 deg (true perspective: near parts look bigger than far parts). Also cheat cases.
Usage: python tools/synth_persp.py OUTDIR
Each truth row also carries the phone's 'sensor' (gravity direction in camera coordinates) for that shot."""
import sys, json, math, os, random
import numpy as np, cv2
sys.path.insert(0, os.path.dirname(__file__))
from synth import surface, garment

def unit(v): v = np.asarray(v, float); return v / np.linalg.norm(v)

def render(i, kind, tilt, out, surf='sheet', azim=None, f_rel=0.75, surface_tilt=0.0, coin_prop=0.0, coin_raise=1.0, seed=0, L=None, Wd=None):
    rng = random.Random(1000 + i + seed)
    if L is None:
        L, Wd = {'book': (250, 170), 'wallet': (110, 90), 'box': (220, 150), 'scarf': (600, 200), 'tshirt': (700, 500), 'kurta': (1040, 520)}[kind]
        L *= rng.uniform(0.9, 1.1); Wd *= rng.uniform(0.9, 1.1)
    poly, body = garment(L, Wd, kind) if kind in ('tshirt', 'kurta') else garment(L, Wd, 'rect')
    pw, ph = poly[:, 0].max(), poly[:, 1].max()
    margin = max(pw, ph) * 0.35 + 80
    ww, wh = pw + 2 * margin + 60, ph + 2 * margin
    ppm = 3200 / max(ww, wh)                       # world texture resolution (px per mm)
    Wp, Hp = int(ww * ppm), int(wh * ppm)
    img = surface(Wp, Hp, surf)
    col = np.array(rng.choice([[40, 60, 140], [180, 40, 50], [30, 120, 70], [230, 200, 60], [200, 120, 160]]), np.float32)
    ang = rng.uniform(-20, 20) * math.pi / 180; R2 = np.array([[math.cos(ang), -math.sin(ang)], [math.sin(ang), math.cos(ang)]])
    pts = ((poly - poly.mean(0)) @ R2.T + [margin + pw / 2, margin + ph / 2]) * ppm
    SH = 4
    def fill(dst, P, c): cv2.fillPoly(dst, [np.round(P * 16).astype(np.int32)], c, lineType=cv2.LINE_AA, shift=SH)
    shade = np.zeros(img.shape[:2], np.float32); fill(shade, pts + 5, 1.0)
    cxm, cym = margin + pw + margin * 0.45, rng.uniform(0.3, 0.7) * wh
    cx, cy = cxm * ppm, cym * ppm
    r = 13.5 * ppm * coin_raise                    # a raised coin is closer to the camera: looks bigger
    def coin_poly(rr):                             # a propped coin is a tilted disc: an ellipse in the plane
        a = np.linspace(0, 2 * math.pi, 240, endpoint=False)
        return np.stack([cx + rr * np.cos(a) * math.cos(math.radians(coin_prop)), cy + rr * np.sin(a)], 1)
    fill(shade, coin_poly(r) + 2, 1.0)
    shade = cv2.GaussianBlur(shade, (0, 0), 3); img *= (1 - 0.22 * shade)[..., None]
    fill(img, pts, col.tolist())
    tex = np.random.default_rng(i).normal(0, 6, img.shape[:2]).astype(np.float32)
    m = np.zeros(img.shape[:2], np.uint8); cv2.fillPoly(m, [pts.astype(np.int32)], 255); img[m > 0] += tex[m > 0, None]
    fill(img, coin_poly(r), (200, 165, 95)); fill(img, coin_poly(r * 0.68), (190, 192, 196))
    img = np.clip(img, 0, 255).astype(np.uint8)

    # ---- camera: pinhole, looks at the item centre, optical axis tilted `tilt` deg from the surface normal ----
    pad = 60; ext = np.array([[x, y] for x, y in pts / ppm] + [[cxm + 20, cym], [cxm - 20, cym], [cxm, cym + 20], [cxm, cym - 20]])
    x0, y0 = ext.min(0) - pad; x1, y1 = ext.max(0) + pad
    corners = np.array([[x0, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0]])
    OW, OH = (2000, 1500) if (x1 - x0) >= (y1 - y0) else (1500, 2000)
    f = f_rel * max(OW, OH)
    azim = rng.uniform(0, 2 * math.pi) if azim is None else azim
    d = np.array([math.sin(math.radians(tilt)) * math.cos(azim), math.sin(math.radians(tilt)) * math.sin(azim), math.cos(math.radians(tilt))])
    target = np.array([(x0 + x1) / 2, (y0 + y1) / 2, 0.0])
    def project(D):
        C = target + D * d
        z = unit(target - C); xr = unit(np.cross(z, [0, 1, 0]) if abs(z[1]) < 0.99 else [1, 0, 0]); xr = -xr if xr[0] < 0 else xr
        y = np.cross(z, xr); Rm = np.stack([xr, y, z])
        return Rm, C
    def proj_pts(Rm, C, P): Xc = (P - C) @ Rm.T; return np.stack([f * Xc[:, 0] / Xc[:, 2] + OW / 2, f * Xc[:, 1] / Xc[:, 2] + OH / 2], 1)
    lo, hi = 100.0, 20000.0                              # distance so the scene just fits the frame
    for _ in range(40):
        D = (lo + hi) / 2; Rm, C = project(D); q = proj_pts(Rm, C, corners)
        if q[:, 0].min() < 8 or q[:, 1].min() < 8 or q[:, 0].max() > OW - 8 or q[:, 1].max() > OH - 8: lo = D
        else: hi = D
    Rm, C = project(hi)
    # surface tilted relative to gravity (a sloping table, or a cheat): the phone sensor sees gravity, not the surface
    g_world = np.array([math.sin(math.radians(surface_tilt)), 0, -math.cos(math.radians(surface_tilt))])
    sensor = (Rm @ g_world).tolist()                     # gravity direction in camera coordinates
    src = np.float32([[0, 0], [Wp, 0], [Wp, Hp], [0, Hp]])
    dst = np.float32(proj_pts(Rm, C, np.array([[0, 0, 0], [ww, 0, 0], [ww, wh, 0], [0, wh, 0]], float)))
    Hm = cv2.getPerspectiveTransform(src, dst)
    outimg = cv2.warpPerspective(img, Hm, (OW, OH), flags=cv2.INTER_AREA, borderMode=cv2.BORDER_REPLICATE)
    outimg = cv2.GaussianBlur(outimg, (3, 3), 0.7)
    name = f'p_{i:03d}_{kind}_t{int(round(tilt)):02d}.jpg'
    cv2.imwrite(os.path.join(out, name), cv2.cvtColor(outimg, cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, 90])
    t = dict(file=name, kind=kind, tilt_deg=tilt, f_rel=f_rel, sensor=[round(x, 4) for x in sensor], surface_tilt=surface_tilt, coin_prop=coin_prop, coin_raise=coin_raise,
             length_cm=round(L / 10, 1), width_cm=round(Wd / 10, 1), body_width_cm=round(float(body) / 10, 1) if kind in ('tshirt', 'kurta') else None)
    if kind in ('tshirt', 'kurta'): t['length_cm'] = round(float(max(pw, ph)) / 10, 1); t['width_cm'] = round(float(min(pw, ph)) / 10, 1)
    return t

if __name__ == '__main__':
    out = sys.argv[1]; small = len(sys.argv) > 2 and sys.argv[2] == 'small'; os.makedirs(out, exist_ok=True); rows = []; i = 0
    kinds = ['book', 'wallet', 'scarf', 'tshirt', 'kurta', 'box']
    for j, tilt in enumerate([0, 5, 10, 15, 20, 25, 30, 35, 40, 45]):
        for k in ([kinds[j % len(kinds)]] if small else kinds): rows.append(render(i + (500 if small else 0), k, tilt, out)); i += 1
    json.dump(rows, open(os.path.join(out, 'truth.json'), 'w'), indent=1); print('wrote', len(rows))
