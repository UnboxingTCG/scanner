/* Reconocimiento de cartas por imagen.
   Cada carta oficial tiene una "huella" (vector de 128 números) calculada por GitHub con el
   mismo modelo (MobileNet v2) y comprimida con PCA. Aquí se calcula la huella de lo que ve la
   cámara y se busca la más parecida. Todo corre en el teléfono, sin internet después de la
   primera carga. Archivos: index/meta.json, index/ids.json, index/index.bin, index/pca.bin, model/. */
window.Recog = (() => {
  const st = { ready: false, model: null, dim: 0, inDim: 0, N: 0, index: null, mean: null, comps: null, ids: null, bySet: {}, art: null };
  // Recorte de la ilustración dentro de la carta (igual que tools/build_index.mjs → ART).
  const ART = { x: 0.08, y: 0.11, w: 0.84, h: 0.37 };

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
    st.art = null;
    if (meta.art) {
      const [ai, ap] = await Promise.all([b('index/art.bin'), b('index/pca_art.bin')]);
      const pa = new Float32Array(ap);
      st.art = { dim: meta.art.dim, inDim: meta.art.inDim, index: new Int8Array(ai), mean: pa.subarray(0, meta.art.inDim), comps: pa.subarray(meta.art.inDim) };
    }
    st.bySet = {};
    ids.forEach((r, i) => { (st.bySet[r[0]] = st.bySet[r[0]] || []).push(i); });
    onMsg && onMsg('Cargando modelo de visión…');
    await tf.ready();
    st.model = await mobilenet.load({ version: 2, alpha: 1.0, modelUrl: 'model/model.json', inputRange: [0, 1] });
    tf.tidy(() => st.model.infer(tf.zeros([224, 224, 3]), true));
    st.meta = meta; st.ready = true;
    return meta;
  }

  async function embed(canvas, art) {
    const t = tf.tidy(() => st.model.infer(tf.browser.fromPixels(canvas), true).flatten());
    const e = await t.data(); t.dispose();
    return project(e, art ? st.art : st);
  }
  // Varias imágenes en una sola pasada del modelo (en el celular, 6 pasadas sueltas tardaban ~2 s;
  // juntas se ahorra la preparación y la lectura de la GPU de cada una). arts[i]: true si es ilustración.
  async function embedMany(canvases, arts) {
    const t = tf.tidy(() => { const b = st.model.infer(tf.stack(canvases.map(c => tf.browser.fromPixels(c))), true); return b.reshape([canvases.length, -1]); });
    const all = await t.data(), d = t.shape[1]; t.dispose();
    return canvases.map((c, i) => project(all.subarray(i * d, (i + 1) * d), arts[i] ? st.art : st));
  }
  function project(e, P) {
    let n = 0; for (let i = 0; i < e.length; i++) n += e[i] * e[i];
    n = Math.sqrt(n) || 1;
    const q = new Float32Array(P.dim);
    for (let k = 0; k < P.dim; k++) {
      let s = 0; const off = k * P.inDim;
      for (let i = 0; i < P.inDim; i++) s += (e[i] / n - P.mean[i]) * P.comps[off + i];
      q[k] = s;
    }
    let m = 0; for (let k = 0; k < P.dim; k++) m += q[k] * q[k];
    m = Math.sqrt(m) || 1;
    for (let k = 0; k < P.dim; k++) q[k] /= m;
    return q;
  }

  // Devuelve la carta más parecida y la segunda (de otra carta) para medir la diferencia.
  // Con qa (huella de la ilustración) el puntaje es el promedio de carta completa e ilustración.
  // only: lista de índices donde buscar (p. ej. las cartas con el nombre leído). excl: cartas que no se aceptan solas en "Todas".
  let excl = null;
  function search(q, setK, qa, only) {
    const list = only || (setK && st.bySet[setK] ? st.bySet[setK] : null);
    const ex = !list ? excl : null;
    const D = st.dim, X = st.index, A = qa && st.art ? st.art : null, DA = A ? A.dim : 0, XA = A ? A.index : null;
    let b1 = -9, i1 = -1, b2 = -9, f1 = 0, a1 = 0, ia = -1, ba1 = -9, ba2 = -9;
    const top = []; // las 5 mejores (para "¿No es esta?")
    const n = list ? list.length : st.N;
    for (let t = 0; t < n; t++) {
      const i = list ? list[t] : t, off = i * D;
      if (ex && ex.has(i)) continue;
      let s = 0;
      for (let k = 0; k < D; k++) s += q[k] * X[off + k];
      let sa = 0;
      if (A) { const oa = i * DA; for (let k = 0; k < DA; k++) sa += qa[k] * XA[oa + k]; }
      const c = A ? (s + sa) / 2 : s;
      if (c > b1) { b2 = b1; b1 = c; i1 = i; f1 = s; a1 = sa; } else if (c > b2) b2 = c;
      if (A) { if (sa > ba1) { ba2 = ba1; ba1 = sa; ia = i; } else if (sa > ba2) ba2 = sa; }
      if (top.length < 5 || c > top[top.length - 1][0]) {
        let j = top.length; while (j > 0 && top[j - 1][0] < c) j--;
        top.splice(j, 0, [c, i]); if (top.length > 5) top.pop();
      }
    }
    return { i: i1, score: b1 / 127, second: b2 / 127, full: f1 / 127, art: a1 / 127, id: i1 >= 0 ? st.ids[i1] : null,
      alts: top.map(([c, i]) => ({ i, id: st.ids[i], score: c / 127 })),
      // Mejor carta solo por la ilustración (sirve cuando el resto de la carta engaña: reverse Poké Ball, fundas, brillo).
      artTop: ia >= 0 ? { i: ia, id: st.ids[ia], score: ba1 / 127, second: ba2 / 127 } : null };
  }

  return { load, embed, embedMany, search, ART, setExclude(set) { excl = set; }, get ids() { return st.ids; }, get ready() { return st.ready; }, get size() { return st.N; }, get hasArt() { return !!st.art; } };
})();
