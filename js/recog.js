/* Reconocimiento de cartas por imagen.
   Cada carta oficial tiene una "huella" (vector de 128 números) calculada por GitHub con el
   mismo modelo (MobileNet v2) y comprimida con PCA. Aquí se calcula la huella de lo que ve la
   cámara y se busca la más parecida. Todo corre en el teléfono, sin internet después de la
   primera carga. Archivos: index/meta.json, index/ids.json, index/index.bin, index/pca.bin, model/. */
window.Recog = (() => {
  const st = { ready: false, model: null, dim: 0, inDim: 0, N: 0, index: null, mean: null, comps: null, ids: null, bySet: {} };

  async function load(onMsg) {
    const j = u => fetch(u, { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error(u + ' ' + r.status); return r.json(); });
    const b = u => fetch(u, { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error(u + ' ' + r.status); return r.arrayBuffer(); });
    onMsg && onMsg('Cargando índice de cartas…');
    const meta = await j('index/meta.json');
    const [ids, idx, pca] = await Promise.all([j('index/ids.json'), b('index/index.bin'), b('index/pca.bin')]);
    st.dim = meta.dim; st.inDim = meta.inDim; st.ids = ids; st.N = ids.length;
    st.index = new Int8Array(idx);
    const p = new Float32Array(pca);
    st.mean = p.subarray(0, st.inDim); st.comps = p.subarray(st.inDim);
    st.bySet = {};
    ids.forEach((r, i) => { (st.bySet[r[0]] = st.bySet[r[0]] || []).push(i); });
    onMsg && onMsg('Cargando modelo de visión…');
    await tf.ready();
    st.model = await mobilenet.load({ version: 2, alpha: 1.0, modelUrl: 'model/model.json', inputRange: [0, 1] });
    tf.tidy(() => st.model.infer(tf.zeros([224, 224, 3]), true));
    st.meta = meta; st.ready = true;
    return meta;
  }

  async function embed(canvas) {
    const t = tf.tidy(() => st.model.infer(tf.browser.fromPixels(canvas), true).flatten());
    const e = await t.data(); t.dispose();
    let n = 0; for (let i = 0; i < e.length; i++) n += e[i] * e[i];
    n = Math.sqrt(n) || 1;
    const q = new Float32Array(st.dim);
    for (let k = 0; k < st.dim; k++) {
      let s = 0; const off = k * st.inDim;
      for (let i = 0; i < st.inDim; i++) s += (e[i] / n - st.mean[i]) * st.comps[off + i];
      q[k] = s;
    }
    let m = 0; for (let k = 0; k < st.dim; k++) m += q[k] * q[k];
    m = Math.sqrt(m) || 1;
    for (let k = 0; k < st.dim; k++) q[k] /= m;
    return q;
  }

  // Devuelve la carta más parecida y la segunda (de otra carta) para medir la diferencia.
  function search(q, setK) {
    const list = setK && st.bySet[setK] ? st.bySet[setK] : null;
    const D = st.dim, X = st.index;
    let b1 = -9, i1 = -1, b2 = -9;
    const n = list ? list.length : st.N;
    for (let t = 0; t < n; t++) {
      const i = list ? list[t] : t, off = i * D;
      let s = 0;
      for (let k = 0; k < D; k++) s += q[k] * X[off + k];
      if (s > b1) { b2 = b1; b1 = s; i1 = i; } else if (s > b2) b2 = s;
    }
    return { i: i1, score: b1 / 127, second: b2 / 127, id: i1 >= 0 ? st.ids[i1] : null };
  }

  return { load, embed, search, get ready() { return st.ready; }, get size() { return st.N; } };
})();
