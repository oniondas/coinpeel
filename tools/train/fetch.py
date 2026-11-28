import json, os, ssl, urllib.request, urllib.parse, time, random
ctx = ssl.create_default_context(cafile='/root/.ccr/ca-bundle.crt')
CLASSES_ALL = {'kurta': ['Kurtas', 'Kurtis'], 'saree': ['Sarees'], 'scarf': ['Dupatta', 'Stoles', 'Scarves'],
           'tshirt': ['Tshirts'], 'shirt': ['Shirts'], 'dress': ['Dresses'], 'top': ['Tops'],
           'bag': ['Handbags', 'Clutches'], 'wallet': ['Wallets'], 'trousers': ['Trousers', 'Jeans']}
CLASSES = {'other': ['Watches', 'Casual Shoes', 'Perfume and Body Mist', 'Belts', 'Sunglasses', 'Socks', 'Caps', 'Sports Shoes']} if os.environ.get('OTHER') else CLASSES_ALL
CAP = int(os.environ.get('CAP', 320))
base = 'https://datasets-server.huggingface.co/filter?dataset=ashraq/fashion-product-images-small&config=default&split=train'
def get(url):
    for i in range(5):
        try: return urllib.request.urlopen(url, context=ctx, timeout=60).read()
        except Exception as e: time.sleep(2 * (i + 1)); err = e
    raise err
meta = []
for cls, types in CLASSES.items():
    per = CAP // len(types) + 40; got = []
    for t in types:
        where = urllib.parse.quote(f'"articleType"=\'{t}\'')
        off = 0
        while off < per:
            j = json.loads(get(f'{base}&where={where}&offset={off}&length=100'))
            rows = j['rows']
            if not rows: break
            got += [(r['row']['id'], r['row']['image']['src'], t) for r in rows]
            off += 100
            if off >= j['num_rows_total']: break
    random.seed(7); random.shuffle(got); got = got[:CAP]
    os.makedirs(f'/tmp/cp/train/img/{cls}', exist_ok=True)
    def dl(item):
        id_, src, t = item; p = f'/tmp/cp/train/img/{cls}/{id_}.jpg'
        if not os.path.exists(p):
            try: open(p, 'wb').write(get(src))
            except Exception: return None
        return {'file': f'img/{cls}/{id_}.jpg', 'cls': cls, 'type': t}
    from concurrent.futures import ThreadPoolExecutor
    with ThreadPoolExecutor(16) as ex: meta += [m for m in ex.map(dl, got) if m]
    print(cls, len(got), flush=True)
json.dump(meta, open('/tmp/cp/train/meta_other.json' if os.environ.get('OTHER') else '/tmp/cp/train/meta.json', 'w'))
print('total', len(meta))
