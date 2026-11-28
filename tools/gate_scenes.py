"""Bad photos the quality gate must reject with a clear retake message (samples/gate)."""
import os, sys, json, cv2, numpy as np
sys.path.insert(0, os.path.dirname(__file__)); import synth
OUT = os.path.join(os.path.dirname(__file__), '..', 'samples', 'gate')
base = dict(kind='book', L=240, W=160, surface='sheet', rgb=[40, 60, 140], angle=10, out=OUT)
synth.scene(200, dict(base, name='tilt30.jpg', tilt=32))
synth.scene(201, dict(base, name='blurry.jpg', tilt=2))
im = cv2.imread(os.path.join(OUT, 'blurry.jpg')); cv2.imwrite(os.path.join(OUT, 'blurry.jpg'), cv2.GaussianBlur(im, (0, 0), 9))
synth.scene(202, dict(base, name='nocoin.jpg', tilt=2))
im = cv2.imread(os.path.join(OUT, 'nocoin.jpg')); h, w = im.shape[:2]
# paint over the coin with the surface colour sampled nearby
im[:, int(w * 0.93):] = np.median(im[:, int(w * 0.88):int(w * 0.9)].reshape(-1, 3), 0)
cv2.imwrite(os.path.join(OUT, 'nocoin.jpg'), im)
synth.scene(203, dict(base, name='busy.jpg', tilt=2))
im = cv2.imread(os.path.join(OUT, 'busy.jpg')).astype(np.float32)
rng = np.random.default_rng(3); noise = cv2.resize(rng.uniform(0, 255, (24, 24, 3)).astype(np.float32), (im.shape[1], im.shape[0]), interpolation=cv2.INTER_NEAREST)
cv2.imwrite(os.path.join(OUT, 'busy.jpg'), np.clip(im * 0.4 + noise * 0.6, 0, 255).astype(np.uint8))
json.dump({'tilt30.jpg': 'tilt', 'blurry.jpg': 'blur', 'nocoin.jpg': 'coin_missing', 'busy.jpg': 'busy_background'}, open(os.path.join(OUT, 'expect.json'), 'w'))
print('ok')
