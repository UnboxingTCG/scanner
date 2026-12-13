/* Detección del idioma de la carta leyendo su texto (Tesseract.js, local en el celular).
   Se carga solo cuando el idioma de la tanda es "Detectar automáticamente". */
window.LangOCR = (() => {
  const strip = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  // Palabras que aparecen en casi todas las cartas (barra de debilidad, ataques, textos de reglas).
  const W = {
    es: 'debilidad resistencia retirada dano roba carta cartas tu rival este ataque energia mano baraja banca puntos descartes contrincante adjunta une busca habilidad fase evoluciona basico entrenador partidario objeto estadio',
    pt: 'fraqueza resistencia recuo dano compre cartas seu oponente ataque energia mao baralho banco pontos descarte ligue procure habilidade estagio evolui basico treinador apoiador item estadio',
    en: 'weakness resistance retreat damage draw card cards your opponent this attack energy hand deck bench points discard attach search ability stage evolves basic trainer supporter item stadium',
    fr: 'faiblesse resistance retraite degats piochez carte cartes votre adversaire attaque energie main banc points defausse talent niveau evolue base dresseur supporter objet stade',
    de: 'schwache resistenz ruckzug schadenspunkte ziehe karte karten deine gegner angriff energie hand deck bank ablagestapel fahigkeit phase entwickelt basis trainer unterstutzer item stadion',
    it: 'debolezza resistenza ritirata danni pesca carta carte tuo avversario attacco energia mano mazzo panchina punti scarti abilita fase evoluzione base allenatore aiuto strumento stadio'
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
  return { load, detect, classify, get ready() { return !!worker; } };
})();
