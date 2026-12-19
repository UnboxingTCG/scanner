/* Detección del idioma de la carta leyendo su texto (Tesseract.js, local en el celular).
   Se carga solo cuando el idioma de la tanda es "Detectar automáticamente". */
window.LangOCR = (() => {
  const strip = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  // Palabras que aparecen en casi todas las cartas (barra de debilidad, ataques, textos de reglas).
  // Solo palabras propias de cada idioma (las compartidas, como "ataque" o "energia" en español y portugués, confunden).
  const W = {
    es: 'debilidad retirada roba tu rival baraja banca descartes contrincante adjunta une busca habilidad evoluciona entrenador partidario objeto puntos dano el los del una con mano pokemon',
    pt: 'fraqueza recuo compre seu sua oponente mao baralho banco pontos descarte ligue procure habilidade estagio evolui treinador apoiador voce cada os do da uma com nao',
    en: 'weakness retreat damage draw card cards your opponent this attack energy hand bench discard attach search ability stage evolves basic trainer supporter stadium the of and to with',
    fr: 'faiblesse retraite degats piochez carte votre adversaire attaque energie main banc defausse talent niveau evolue dresseur objet stade les des du ce',
    de: 'schwache resistenz ruckzug schadenspunkte ziehe karte karten deine dein gegner angriff bank ablagestapel fahigkeit entwickelt unterstutzer stadion und der die',
    it: 'debolezza resistenza ritirata danni pesca tuo avversario attacco mazzo panchina punti scarti abilita evoluzione allenatore aiuto strumento stadio il della'
  };
  const SETS = Object.fromEntries(Object.entries(W).map(([k, v]) => [k, new Set(v.split(' '))]));
  function classify(text) {
    const words = strip(text).match(/[a-z]{2,}/g) || [];
    const sc = {};
    for (const k in SETS) { sc[k] = 0; for (const w of words) if (SETS[k].has(w)) sc[k]++; }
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
  async function detect(canvas) {
    const w = await load();
    const { data } = await w.recognize(canvas);
    return { lang: classify(data.text || ''), text: data.text || '' };
  }
  // Nombre: se quedan solo las palabras de letra más grande de la franja superior (el nombre),
  // no el "Evoluciona de…" ni el "BÁSICO", que van en letra chica.
  async function readName(canvas) {
    const w = await load();
    const { data } = await w.recognize(canvas, {}, { text: true, blocks: true });
    const words = [];
    for (const b of data.blocks || []) for (const p of b.paragraphs || []) for (const l of p.lines || []) {
      // La línea "Evoluciona de Nickit" / "Evolves from…" nombra a otra carta: se descarta.
      if (/evol|from|\bdo\b/i.test(l.text || '')) continue;
      for (const wd of l.words || []) {
      const h = wd.bbox.y1 - wd.bbox.y0; if (/[A-Za-z]{3,}/.test(wd.text)) words.push({ t: wd.text, h, c: wd.confidence });
      }
    }
    if (!words.length) return '';
    const mh = Math.max(...words.map(x => x.h));
    return words.filter(x => x.h >= mh * 0.7).map(x => x.t).join(' ');
  }
  return { load, detect, readName, classify, get ready() { return !!worker; } };
})();
