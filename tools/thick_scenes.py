# Two top-down photos of the same box (100 x 70 x 30 mm) and a ₹10 coin, from 300 mm and 430 mm above the table:
# a pinhole render with known truth, for the two-height thickness correction (tests/thick.test.mjs).
import json, random
from PIL import Image, ImageDraw, ImageFilter
random.seed(7)
W, H, F = 3000, 4000, 2900.0           # px, focal length in px
BOX = (100.0, 70.0, 30.0)               # length, width, height (mm)
def render(Dmm, name):
    im = Image.new('RGB', (W, H), (218, 214, 206)); d = ImageDraw.Draw(im)
    for _ in range(9000):                # mild paper grain
        x, y = random.randrange(W), random.randrange(H); g = random.randint(-6, 6); d.point((x, y), fill=(218 + g, 214 + g, 206 + g))
    P = lambda X, Y, Z: (W / 2 + F * X / (Dmm - Z), H / 2 + F * Y / (Dmm - Z))   # Z up from the table, camera at height D
    L, Wd, T = BOX; cx, cy = 6.0, 18.0
    top = [P(cx + sx * L / 2, cy + sy * Wd / 2, T) for sx, sy in [(-1, -1), (1, -1), (1, 1), (-1, 1)]]
    bot = [P(cx + sx * L / 2, cy + sy * Wd / 2, 0) for sx, sy in [(-1, -1), (1, -1), (1, 1), (-1, 1)]]
    for i in range(4):                    # side walls, then the top face
        j = (i + 1) % 4; d.polygon([bot[i], bot[j], top[j], top[i]], fill=(40, 42, 50))
    d.polygon(top, fill=(28, 30, 38))
    # ₹10 coin on the table: brass ring, steel core
    ccx, ccy = -30.0, -75.0
    for r, col in [(13.5, (176, 140, 60)), (9.5, (190, 192, 196))]:
        a, b = P(ccx - r, ccy - r, 0), P(ccx + r, ccy + r, 0); d.ellipse([a, b], fill=col)
    im = im.filter(ImageFilter.GaussianBlur(1.1)); im.save(f'samples/thick/{name}', quality=92)
    return {'file': name, 'height_mm': Dmm}
truth = {'box_mm': BOX, 'shots': [render(300.0, 'box_low.jpg'), render(430.0, 'box_high.jpg')]}
json.dump(truth, open('samples/thick/truth.json', 'w'), indent=1)
