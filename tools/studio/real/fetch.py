"""Download the real garment photos used by the garment studio benchmark (not stored in the repo).
- T-shirts and shorts: "Clothing Dataset for Second-Hand Fashion", Wargön Innovation / CISUTAC project, CC BY 4.0,
  https://zenodo.org/records/13788681 (26.8 GB zip; only the chosen files are range-read with remotezip).
  Index of garment types from https://huggingface.co/datasets/wargoninnovation/clothingdatasetsecondhand (CC BY 4.0).
- Socks: "Fashion Product Images" (Param Aggarwal, Kaggle, MIT), 900x1200 copy at
  https://huggingface.co/datasets/benitomartin/fashion-product-images-small-900x1200.
Needs: pip install remotezip pyarrow fsspec aiohttp. Writes to /tmp/cp/garm/{tshirt,shorts,socks}."""
import json, os, random, urllib.request
import pyarrow.parquet as pq, fsspec
from remotezip import RemoteZip
O = '/tmp/cp/garm'; [os.makedirs(f'{O}/{k}', exist_ok=True) for k in ('tshirt', 'shorts', 'socks')]
fs = fsspec.filesystem('http'); idx = []
for u in ['test-00000-of-00002', 'test-00001-of-00002']:
    f = pq.ParquetFile(fs.open(f'https://huggingface.co/datasets/wargoninnovation/clothingdatasetsecondhand/resolve/main/data/{u}.parquet', block_size=2**20))
    idx += f.read(columns=['filename', 'image_type', 'type', 'size']).to_pylist()
z = RemoteZip('https://zenodo.org/records/13788681/files/clothing_v3.zip?download=1'); by = {n.split('/')[-1]: n for n in z.namelist()}
random.seed(3)
for k, t in (('tshirt', 3), ('shorts', 20)):
    v = [r for r in idx if r['type'] == t and r['image_type'] == 'front']; random.shuffle(v)
    for r in v[:45]:
        b = r['filename'].replace('.png', '.jpg')
        if b in by: open(f'{O}/{k}/{b}', 'wb').write(z.read(by[b]))
q = urllib.request.quote('"articleType"=\'Socks\'')
rows = json.load(urllib.request.urlopen(f'https://datasets-server.huggingface.co/filter?dataset=benitomartin/fashion-product-images-small-900x1200&config=default&split=train&where={q}&offset=0&length=100'))['rows']
for r in rows: open(f"{O}/socks/{r['row']['id']}.jpg", 'wb').write(urllib.request.urlopen(r['row']['image']['src']).read())
