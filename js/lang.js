/* Detección del idioma de la carta leyendo su texto (Tesseract.js, local en el celular).
   Se carga solo cuando el idioma de la tanda es "Detectar automáticamente". */
window.LangOCR = (() => {
  const strip = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  // Palabras que aparecen en casi todas las cartas (barra de debilidad, ataques, textos de reglas).
  // Solo palabras propias de cada idioma (las compartidas, como "ataque" o "energia" en español y portugués, confunden).
  const W = {
    es: 'debilidad retirada roba tu rival baraja banca descartes contrincante adjunta une busca habilidad evoluciona entrenador partidario objeto puntos dano los las del una con mano fase basico',
    pt: 'fraqueza recuo compre seu sua oponente mao baralho banco pontos descarte ligue procure habilidade estagio evolui treinador apoiador voce cada os do da uma com nao basico',
    en: 'weakness retreat damage draw card cards your opponent this attack energy hand bench discard attach search ability stage evolves basic trainer supporter stadium the of and to with',
    fr: 'faiblesse retraite degats piochez carte votre adversaire attaque energie main banc defausse talent niveau evolue dresseur objet stade les des du ce',
    de: 'schwache resistenz ruckzug schadenspunkte ziehe karte karten deine dein gegner angriff bank ablagestapel fahigkeit entwickelt unterstutzer stadion und der die',
    it: 'debolezza resistenza ritirata danni pesca tuo avversario attacco mazzo panchina punti scarti abilita evoluzione allenatore aiuto strumento stadio il della'
  };
  const SETS = Object.fromEntries(Object.entries(W).map(([k, v]) => [k, new Set(v.split(' '))]));
  // Puntos por idioma: palabras propias + el código de idioma impreso junto a la sigla de la edición
  // en las cartas desde Escarlata y Púrpura ("PRE ES 002/131", "BLK EN 004/086"), que vale 3.
  function scores(text) {
    const words = strip(text).match(/[a-z]{3,}/g) || []; // las de 2 letras (il, os, da…) salen mucho de basura del lector
    const sc = {};
    for (const k in SETS) { sc[k] = 0; for (const w of words) if (SETS[k].has(w)) sc[k]++; }
    const m = text.match(/\b[A-Z]{3}\s?(EN|ES|PT|FR|DE|IT)\s?[0-9O(]/);
    if (m) sc[m[1].toLowerCase()] += 3;
    return sc;
  }
  function classify(text) {
    const sc = scores(text);
    const r = Object.entries(sc).sort((a, b) => b[1] - a[1]);
    // Español y portugués comparten palabras ("resistencia", "dano"…): se exige ventaja sobre el segundo.
    return r[0][1] >= 2 && r[0][1] - r[1][1] >= 1 ? r[0][0] : null;
  }
  let worker = null, loading = null;
  function load() {
    if (worker) return Promise.resolve(worker);
    if (loading) return loading;
    loading = (async () => {
      if (!window.Tesseract) await new Promise((ok, ko) => { const s = document.createElement('script'); s.src = 'ocr/tesseract.min.js'; s.onload = ok; s.onerror = () => ko(new Error('No se pudo cargar el lector de texto')); document.head.append(s); });
      const base = new URL('ocr/', location.href).href;
      const w = await Tesseract.createWorker('eng', 1, { workerPath: base + 'worker.min.js', corePath: base, langPath: base, gzip: true });
      await w.setParameters({ tessedit_pageseg_mode: '11' });
      worker = w; return w;
    })();
    loading.catch(() => { loading = null; });
    return loading;
  }
  // canvas: mitad inferior de la carta, ~1000 px de ancho, en grises.
  let dturn = 0;
  async function detect(canvas) {
    const w = await load();
    // Alterna grises y umbral adaptativo (este último lee mejor sobre reverse holo).
    const src = (dturn++ % 2) === 1 ? binCanvas(canvas, 31, 12) : canvas;
    await w.setParameters({ tessedit_pageseg_mode: '11' });
    const { data } = await w.recognize(src);
    return { lang: classify(data.text || ''), sc: scores(data.text || ''), text: data.text || '' };
  }
  // Umbral adaptativo (media local): separa letras oscuras de fondos con brillo o textura (reverse holo, madera).
  function binarize(gray, w, h, bs = 41, C = 15) {
    const I = new Float64Array((w + 1) * (h + 1));
    for (let y = 0; y < h; y++) { let rs = 0; for (let x = 0; x < w; x++) { rs += gray[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + rs; } }
    const out = new Uint8ClampedArray(w * h), r = bs >> 1;
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
      for (let x = 0; x < w; x++) {
        const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
        const sum = I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0];
        out[y * w + x] = gray[y * w + x] > sum / ((x1 - x0) * (y1 - y0)) - C ? 255 : 0;
      }
    }
    return out;
  }
  // Elige el nombre entre las palabras leídas: letra grande (≥ 2,8% del ancho), sin la línea "Evoluciona de…".
  function pickName(data, W) {
    const words = [];
    for (const b of data.blocks || []) for (const p of b.paragraphs || []) for (const l of p.lines || []) {
      if (/evol|from|\bdo\b/i.test(l.text || '')) continue;
      for (const wd of l.words || []) { const h = wd.bbox.y1 - wd.bbox.y0; if (/[A-Za-z]{3,}/.test(wd.text) && h >= W * 0.028) words.push({ t: wd.text, h }); }
    }
    if (!words.length) return '';
    const mh = Math.max(...words.map(x => x.h));
    return words.filter(x => x.h >= mh * 0.7).map(x => x.t).join(' ');
  }
  function binCanvas(canvas, bs, C) {
    const W = canvas.width, H = canvas.height;
    const x = canvas.getContext('2d', { willReadFrequently: true }), d = x.getImageData(0, 0, W, H), g = new Uint8ClampedArray(W * H);
    for (let i = 0; i < W * H; i++) g[i] = d.data[i * 4] * 0.299 + d.data[i * 4 + 1] * 0.587 + d.data[i * 4 + 2] * 0.114;
    const bw = binarize(g, W, H, bs, C);
    for (let i = 0; i < W * H; i++) { d.data[i * 4] = d.data[i * 4 + 1] = d.data[i * 4 + 2] = bw[i]; d.data[i * 4 + 3] = 255; }
    const c2 = document.createElement('canvas'); c2.width = W; c2.height = H; c2.getContext('2d').putImageData(d, 0, 0); return c2;
  }
  // Número de colección impreso abajo ("048/072", "SV082/SV122", "TG05/TG30"). Devuelve [{n, t}].
  // Letras que el lector confunde con dígitos (O→0, l/I→1) se corrigen solo dentro del número.
  function parseNums(txt) {
    const out = [], fix = s => s.replace(/[Oo]/g, '0').replace(/[lI|]/g, '1');
    const re = /(?:^|[^A-Za-z0-9])([A-Z]{0,3})([\dOolI]{1,3})\s*\/\s*[A-Z]{0,3}([\dOolI]{2,3})(?![\d])/g;
    for (const m of txt.matchAll(re)) {
      const n = m[1] + fix(m[2]), t = +fix(m[3]);
      if (/\d/.test(m[2]) && t >= 10) out.push({ n, t });
    }
    // Energías básicas de Escarlata y Púrpura: "SVE EN 002", sin total.
    for (const m of txt.matchAll(/SVE[^0-9\n]{0,6}([\dOolI]{3})(?![\d])/g)) out.push({ n: fix(m[1]), t: 'SVE' });
    return out;
  }
  let nturn = 0;
  async function readNumber(canvas) {
    const w = await load();
    // Alterna umbral adaptativo (mejor con brillo holo) y grises (mejor con letra blanca sobre fondo oscuro).
    const src = (nturn++ % 2) === 0 ? binCanvas(canvas, 31, 12) : canvas;
    await w.setParameters({ tessedit_pageseg_mode: '11' });
    const { data } = await w.recognize(src);
    // La franja de abajo trae la línea Debilidad/Resistencia/Retirada y el texto de ambientación: sirve para el idioma.
    const out = parseNums(data.text || ''); out.lang = classify(data.text || ''); out.sc = scores(data.text || ''); out.text = data.text || ''; return out;
  }
  let turn = 0;
  // Lee el nombre alternando dos versiones de la imagen (contraste simple / umbral adaptativo), porque cada una
  // funciona mejor con distintas cartas.
  async function readName(canvas) {
    const w = await load();
    const W = canvas.width, H = canvas.height, alt = (turn++ % 2) === 1;
    const src = alt ? binCanvas(canvas, 41, 15) : canvas;
    await w.setParameters({ tessedit_pageseg_mode: '6' });
    const { data } = await w.recognize(src, {}, { text: true, blocks: true });
    await w.setParameters({ tessedit_pageseg_mode: '11' });
    // La franja del nombre trae "Fase 1 / Básico / Stage 1" y "Evoluciona de…": también vota idioma.
    nameSc = scores(data.text || '');
    return pickName(data, W);
  }
  let nameSc = null;
  return { load, detect, readName, readNumber, parseNums, classify, scores, get nameSc() { return nameSc; }, binarize, pickName, get ready() { return !!worker; } };
})();
