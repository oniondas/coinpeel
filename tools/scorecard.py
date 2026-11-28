"""Robustness scorecard scenes: the same items under different backgrounds and lighting (true-perspective camera, 0-20 deg tilt).
Usage: python tools/scorecard.py OUTDIR   -> OUTDIR/<condition>/{*.jpg,truth.json}; then node tools/bench.mjs OUTDIR/<condition>"""
import sys, os, json, random, numpy as np, cv2
sys.path.insert(0, os.path.dirname(__file__))
import synth, synth_persp

def surface(w, h, kind):
    yy, xx = np.mgrid[0:h, 0:w]; rng = np.random.default_rng(2)
    if kind == 'tile':                                   # grey floor tiles with grout lines
        img = np.ones((h, w, 3), np.float32) * [196, 190, 182]; g = max(8, w // 9)
        img[(xx % g < 3) | (yy % g < 3)] = [150, 146, 140]
    elif kind == 'dark':                                 # black cloth / dark floor
        img = np.ones((h, w, 3), np.float32) * [38, 38, 42]
    elif kind == 'print':                                # printed bedsheet: small soft pattern
        img = np.ones((h, w, 3), np.float32) * [228, 220, 205]
        dots = ((np.sin(xx / 14.0) * np.sin(yy / 14.0)) > 0.75)
        img[dots] = [200, 170, 150]
    else: return synth.surface(w, h, kind)
    img *= (0.9 + 0.12 * (xx / w) + 0.05 * (yy / h))[..., None]
    return img + rng.normal(0, 3, img.shape)
synth_persp.surface = surface

def light(img, how, r):
    f = img.astype(np.float32); h, w = f.shape[:2]
    if how == 'dim': f = f * 0.45 + np.random.default_rng(r.randrange(1 << 30)).normal(0, 7, f.shape)          # low light, ISO noise
    if how == 'warm': f = f * [1.08, 0.95, 0.72]                                                                 # tungsten bulb (RGB)
    if how == 'window': f = f * (0.5 + 0.55 * np.linspace(0, 1, w))[None, :, None]                              # strong side light
    if how == 'shadow':                                                                                         # a hard shadow band (a person)
        m = np.zeros((h, w), np.float32); x0 = r.randrange(w // 5, w // 2)
        cv2.fillPoly(m, [np.array([[x0, 0], [x0 + w // 6, 0], [x0 + w // 3, h], [x0 + w // 6, h]], np.int32)], 1.0)
        f = f * (1 - 0.45 * cv2.GaussianBlur(m, (0, 0), 6))[..., None]
    out = np.clip(f, 0, 255).astype(np.uint8)
    if how == 'whatsapp':                                                                                       # resent through a chat app
        out = cv2.resize(out, None, fx=0.6, fy=0.6, interpolation=cv2.INTER_AREA)
        out = cv2.imdecode(cv2.imencode('.jpg', out, [cv2.IMWRITE_JPEG_QUALITY, 45])[1], cv2.IMREAD_UNCHANGED)
    return out

CONDS = [('sheet', 'normal'), ('wood', 'normal'), ('floor', 'normal'), ('tile', 'normal'), ('dark', 'normal'), ('print', 'normal'),
         ('sheet', 'dim'), ('sheet', 'warm'), ('wood', 'window'), ('sheet', 'shadow'), ('floor', 'whatsapp')]
if __name__ == '__main__':
    out = sys.argv[1]; kinds = ['book', 'wallet', 'scarf', 'tshirt', 'kurta', 'box']
    for ci, (surf, how) in enumerate(CONDS):
        d = os.path.join(out, f'{surf}_{how}'); os.makedirs(d, exist_ok=True); rows = []; r = random.Random(ci)
        for j in range(12):
            k = kinds[j % 6]; tilt = r.uniform(0, 20)
            t = synth_persp.render(900 + ci * 20 + j, k, tilt, d, surf=surf, seed=ci * 100)
            p = os.path.join(d, t['file']); im = cv2.imread(p)
            cv2.imwrite(p, light(im[..., ::-1], how, r)[..., ::-1], [cv2.IMWRITE_JPEG_QUALITY, 90]); rows.append(t)
        json.dump(rows, open(os.path.join(d, 'truth.json'), 'w')); print(surf, how, len(rows), flush=True)
