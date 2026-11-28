"""Fine-tune a tiny on-phone garment classifier (MobileNetV3-Small, ImageNet weights) on CPU.
Test set = the exact held-out photos used for the CLIP head (train.py), so the numbers compare 1:1.
Usage: python tools/train/train_tiny.py [epochs] [size]"""
import json, sys, os, time, random, numpy as np, torch, torch.nn as nn, torchvision as tv
from torchvision.transforms import v2 as T
from PIL import Image
torch.set_num_threads(os.cpu_count()); torch.manual_seed(0); random.seed(0)
D = '/tmp/cp/train/'; EPOCHS = int(sys.argv[1]) if len(sys.argv) > 1 else 10; S = int(sys.argv[2]) if len(sys.argv) > 2 else 160
# --- the CLIP head's test split, rebuilt exactly as train.py builds it ---
emb = {r['f']: r for r in json.load(open(D + 'emb.json')) if 'e' in r}
m320 = [m for m in json.load(open(D + 'meta320.json')) if m['file'] in emb]
c0 = sorted({m['cls'] for m in m320}); ci0 = {c: i for i, c in enumerate(c0)}
y0 = np.array([ci0[m['cls']] for m in m320]); rng = np.random.default_rng(7); split = np.empty(len(y0), dtype='<U5')
for c in range(len(c0)):
    idx = rng.permutation(np.where(y0 == c)[0]); n = len(idx); a, b = int(.7 * n), int(.85 * n)
    split[idx[:a]] = 'train'; split[idx[a:b]] = 'val'; split[idx[b:]] = 'test'
classes = sorted(c0 + ['other']); ci = {c: i for i, c in enumerate(classes)}
test_files = {m['file'] for m, s in zip(m320, split) if s == 'test'}
meta = [m for f in ('meta.json', 'meta_other.json') for m in json.load(open(D + f)) if os.path.exists(D + m['file'])]
test = [m for m in m320 if m['file'] in test_files]
rest = [m for m in meta if m['file'] not in test_files]; random.shuffle(rest)
nval = len(rest) // 10; val, train = rest[:nval], rest[nval:]
print('train', len(train), 'val', len(val), 'test', len(test), flush=True)
def load(p):
    im = Image.open(D + p).convert('RGB'); w, h = im.size; s = max(w, h)   # pad to square on white (catalogue bg)
    c = Image.new('RGB', (s, s), (255, 255, 255)); c.paste(im, ((s - w) // 2, (s - h) // 2)); return c
aug = T.Compose([T.RandomResizedCrop(S, scale=(0.5, 1), ratio=(0.75, 1.33)), T.RandomHorizontalFlip(), T.RandomRotation(15, fill=255),
                 T.ColorJitter(0.3, 0.3, 0.3, 0.05), T.RandomGrayscale(0.05), T.ToImage(), T.ToDtype(torch.float32, scale=True)])
plain = T.Compose([T.Resize((S, S)), T.ToImage(), T.ToDtype(torch.float32, scale=True)])
class DS(torch.utils.data.Dataset):
    def __init__(s, rows, tf): s.rows, s.tf = rows, tf; s.cache = {}
    def __len__(s): return len(s.rows)
    def __getitem__(s, i):
        r = s.rows[i]; return s.tf(load(r['file'])), ci[r['cls']]
dl = lambda rows, tf, sh: torch.utils.data.DataLoader(DS(rows, tf), batch_size=64, shuffle=sh, num_workers=3, persistent_workers=True)
class Net(nn.Module):                       # input: RGB in 0..1; ImageNet normalisation is baked in
    def __init__(s):
        super().__init__(); m = tv.models.mobilenet_v3_small(weights='DEFAULT'); m.classifier[3] = nn.Linear(1024, len(classes)); s.m = m
        s.register_buffer('mu', torch.tensor([0.485, 0.456, 0.406]).view(1, 3, 1, 1)); s.register_buffer('sd', torch.tensor([0.229, 0.224, 0.225]).view(1, 3, 1, 1))
    def forward(s, x): return s.m((x - s.mu) / s.sd)
net = Net(); tr, va, te = dl(train, aug, True), dl(val, plain, False), dl(test, plain, False)
opt = torch.optim.AdamW(net.parameters(), lr=1.5e-3, weight_decay=0.02)
steps = EPOCHS * len(tr); sched = torch.optim.lr_scheduler.OneCycleLR(opt, 1.5e-3, total_steps=steps, pct_start=0.15)
lossf = nn.CrossEntropyLoss(label_smoothing=0.1)
def evaluate(loader):
    net.eval(); P, Y = [], []
    with torch.no_grad():
        for x, y in loader: P.append(net(x).argmax(1)); Y.append(y)
    net.train(); P, Y = torch.cat(P), torch.cat(Y); return (P == Y).float().mean().item(), P, Y
best = 0; t0 = time.time()
for ep in range(EPOCHS):
    for x, y in tr: opt.zero_grad(); lossf(net(x), y).backward(); opt.step(); sched.step()
    acc = evaluate(va)[0]; print(f'epoch {ep + 1} val {acc:.3f} {time.time() - t0:.0f}s', flush=True)
    if acc >= best: best = acc; torch.save(net.state_dict(), D + 'tiny.pt')
net.load_state_dict(torch.load(D + 'tiny.pt')); net.eval()
acc, P, Y = evaluate(te)
per = {c: round(((P == Y) & (Y == i)).sum().item() / max(1, (Y == i).sum().item()), 2) for i, c in enumerate(classes)}
shared = [ci[c] for c in ['bag', 'dress', 'kurta', 'saree', 'scarf', 'shirt', 'tshirt', 'wallet']]; sh = torch.isin(Y, torch.tensor(shared))
print(f'TEST 8 shared classes {(P[sh] == Y[sh]).float().mean().item():.3f} (n={sh.sum().item()})', flush=True)
print(f'TEST {acc:.3f} (n={len(test)}) per class {per}', flush=True)
torch.onnx.export(net, torch.zeros(1, 3, S, S), D + 'tiny.onnx', opset_version=13, input_names=['x'], output_names=['y'], dynamo=False)
json.dump({'classes': classes, 'size': S, 'test_acc': round(acc, 3), 'n_test': len(test), 'per_class': per, 'n_train': len(train)}, open(D + 'tiny.json', 'w'))
print('saved', os.path.getsize(D + 'tiny.onnx'))
