"""Comprime las huellas a 128 números (PCA) y las guarda en int8 para el celular.
Uso: python3 pca.py <cache> <salida/index> [dim]"""
import json, os, sys, datetime
import numpy as np
CACHE, OUT = sys.argv[1], sys.argv[2]
D = int(sys.argv[3]) if len(sys.argv) > 3 else 128
NAME = sys.argv[4] if len(sys.argv) > 4 else 'emb'   # 'emb' = carta completa, 'art' = ilustración
SRC, IDX, PCA = {'emb': ('emb.f32', 'index.bin', 'pca.bin'), 'art': ('art.f32', 'art.bin', 'pca_art.bin')}[NAME]
ids = json.load(open(os.path.join(CACHE, 'ids.json')))
E = np.fromfile(os.path.join(CACHE, SRC), dtype=np.float32).reshape(len(ids), -1).astype(np.float64)
E /= np.linalg.norm(E, axis=1, keepdims=True) + 1e-12
mean = E.mean(0)
X = E - mean
w, V = np.linalg.eigh(X.T @ X / len(X))
comps = V[:, ::-1][:, :D].T
P = X @ comps.T
P /= np.linalg.norm(P, axis=1, keepdims=True) + 1e-12
q = np.clip(np.round(P * 127), -127, 127).astype(np.int8)
os.makedirs(OUT, exist_ok=True)
q.tofile(os.path.join(OUT, IDX))
np.concatenate([mean, comps.ravel()]).astype(np.float32).tofile(os.path.join(OUT, PCA))
json.dump(ids, open(os.path.join(OUT, 'ids.json'), 'w'), separators=(',', ':'))
mp = os.path.join(OUT, 'meta.json')
meta = json.load(open(mp)) if (NAME == 'art' and os.path.exists(mp)) else {}
info = {'dim': D, 'inDim': E.shape[1], 'explained': float(w[::-1][:D].sum() / w.sum())}
if NAME == 'emb':
    meta.update({'count': len(ids), 'built': datetime.datetime.now(datetime.timezone.utc).isoformat(), **info})
else:
    meta['art'] = info
json.dump(meta, open(mp, 'w'))
print('índice', q.shape, 'varianza explicada', round(float(w[::-1][:D].sum() / w.sum()), 3))
