import json, numpy as np
emb = {r['f']: r for r in json.load(open('/tmp/cp/train/emb.json')) if 'e' in r}
meta = [m for m in json.load(open('/tmp/cp/train/meta.json')) if m['file'] in emb]
classes = sorted({m['cls'] for m in meta}); ci = {c: i for i, c in enumerate(classes)}
X = np.array([emb[m['file']]['e'] for m in meta], dtype=np.float64); y = np.array([ci[m['cls']] for m in meta])
zs = np.array([emb[m['file']]['zs'] for m in meta])
rng = np.random.default_rng(7); split = np.empty(len(y), dtype='<U5')
for c in range(len(classes)):
    idx = rng.permutation(np.where(y == c)[0]); n = len(idx); a, b = int(.7 * n), int(.85 * n)
    split[idx[:a]] = 'train'; split[idx[a:b]] = 'val'; split[idx[b:]] = 'test'
mu = X[split == 'train'].mean(0)
def fit(Xtr, ytr, lam, epochs=400, lr=0.5):
    K = len(classes); W = np.zeros((K, Xtr.shape[1])); b = np.zeros(K); Y = np.eye(K)[ytr]; Z = (Xtr - mu) * 10
    for _ in range(epochs):
        L = Z @ W.T + b; L -= L.max(1, keepdims=True); P = np.exp(L); P /= P.sum(1, keepdims=True)
        G = (P - Y) / len(ytr); W -= lr * (G.T @ Z + lam * W); b -= lr * G.sum(0)
    return W, b
def pred(W, b, Xs): return ((Xs - mu) * 10 @ W.T + b).argmax(1)
best = None
for lam in [1e-4, 1e-3, 3e-3, 1e-2, 3e-2]:
    W, b = fit(X[split == 'train'], y[split == 'train'], lam)
    acc = (pred(W, b, X[split == 'val']) == y[split == 'val']).mean(); print('lam', lam, 'val', round(acc, 3))
    if not best or acc > best[0]: best = (acc, lam, W, b)
_, lam, W, b = best
W, b = fit(X[split != 'test'], y[split != 'test'], lam)  # refit on train+val
te = split == 'test'; p = pred(W, b, X[te]); acc = (p == y[te]).mean()
shared = ['bag', 'dress', 'kurta', 'saree', 'scarf', 'shirt', 'tshirt', 'wallet']
sh = te & np.isin(np.array([classes[i] for i in y]), shared)
yc = np.array([classes[i] for i in y])
zs_acc = (zs[sh] == yc[sh]).mean(); head_sh = (np.array(classes)[pred(W, b, X[sh])] == yc[sh]).mean()
print(f'TEST all 10 classes: head {acc:.3f} (n={te.sum()})')
print(f'TEST 8 shared classes: zero-shot CLIP {zs_acc:.3f} vs trained head {head_sh:.3f} (n={sh.sum()})')
per = {c: (round(float((p[y[te] == ci[c]] == ci[c]).mean()), 2), round(float((zs[te & (y == ci[c])] == c).mean()), 2) if c in shared else None) for c in classes}
print('per class (head, zero-shot):', per)
json.dump({'model': 'Xenova/clip-vit-base-patch32', 'classes': classes, 'scale': 10, 'mu': [round(float(x), 5) for x in mu],
           'W': [[round(float(x), 4) for x in row] for row in W], 'b': [round(float(x), 4) for x in b],
           'eval': {'test_n': int(te.sum()), 'test_acc': round(float(acc), 3), 'shared_n': int(sh.sum()), 'zero_shot_acc': round(float(zs_acc), 3),
                    'head_acc_shared': round(float(head_sh), 3), 'per_class': per, 'lambda': lam,
                    'data': 'ashraq/fashion-product-images-small (Indian catalogue photos), 320 per class, 70/15/15 split, seed 7'}},
          open('/tmp/cp/train/head.json', 'w'))
