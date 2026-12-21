/* UnboxingTCG Scanner — lógica de la app. */
(() => {
  const $ = id => document.getElementById(id);
  const S = window.Shop, R = window.Recog;
  const KEY = 'utcg1';
  const VERSION = 37;
  const EXOTIC = /cosmos|league|galaxy|rainbow|gold|tinsel|mirror|starlight|metal/;
  let SETS = [], byK = {}, CARDS = {}, cardIdx = {};
  let state = load();
  let report = null, planRes = null, last = null, toastT = null;

  // ---------- estado ----------
  function load() {
    let s = null; try { s = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
    s = s || {};
    s.items = s.items || {};
    s.cfg = Object.assign({ readName: true, esAs: 'la', thr: 0.78, score: false, sound: true, vib: true, keyAnt: '', keyPtcg: '', ship: '', ret: '', pay: '', city: 'Los Angeles', live: false, cam: '', zoom: 2 }, s.cfg || {});
    s.sess = Object.assign({ lang: 'en', set: '', rev: false, mode: 'inv' }, s.sess || {});
    // Tienda y compra: todo configurable (pensado para que otra tienda pueda usar la app con sus reglas).
    s.cfg.store = Object.assign({ name: 'UnboxingTCG', rut: '', contact: '' }, s.cfg.store || {});
    s.cfg.buy = Object.assign({
      tiers: [{ max: 0.5, kind: 'fix', val: 10 }, { max: 2, kind: 'pct', val: 30 }, { max: 10, kind: 'pct', val: 45 }, { max: 50, kind: 'pct', val: 55 }, { max: 1e9, kind: 'pct', val: 65 }],
      conds: { NM: 100, LP: 85, MP: 70, HP: 50, DMG: 30 }, langAdj: true, rateAuto: true, rate: 0
    }, s.cfg.buy || {});
    s.buy = Object.assign({ lines: {}, cond: 'NM', seller: '', pay: 'Efectivo', paid: '' }, s.buy || {});
    s.purchases = s.purchases || [];
    return s;
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { toast('No se pudo guardar en el celular. Descarga un respaldo.'); } }
  const ikey = (k, num, v, lang) => [k, S.normN(num), v, lang].join('|');

  // ---------- datos ----------
  async function loadData() {
    const [sets, cards] = await Promise.all([fetch('data/sets.json').then(r => r.json()), fetch('data/cards.json').then(r => r.json())]);
    SETS = sets; byK = Object.fromEntries(sets.map(s => [s.k, s])); CARDS = cards;
    for (const k in cards) { const m = {}; cards[k].forEach(r => { const n = S.normN(r[0]); (m[n] = m[n] || []).push(r); }); cardIdx[k] = m; }
  }
  const row = (k, num) => (cardIdx[k] && cardIdx[k][S.normN(num)] || [])[0] || null;
  function img(k, num, big) {
    const r = row(k, num), s = byK[k];
    if (r && r[7]) { if (big) return r[7]; if (/_hires\.png$/.test(r[7])) return r[7].replace('_hires', ''); if (/\/large$/.test(r[7])) return r[7].replace(/\/large$/, '/small'); }
    if (!s) return '';
    return s.im === 's' ? `https://images.scrydex.com/pokemon/${k}-${num}/${big ? 'large' : 'small'}` : `https://images.pokemontcg.io/${k}/${num}${big ? '_hires' : ''}.png`;
  }
  // Idioma con que se guarda una carta: el elegido, o con "Detectar" el último detectado (se corrige al leer la carta).
  const curLang = () => state.sess.lang === 'auto' ? (state.sess.lastLang || 'en') : state.sess.lang;
  function names(r, lang) { if (!r) return ''; return (lang === 'es' && r[4]) || (lang === 'la' && (r[5] || r[4])) || (lang === 'pt' && r[6]) || r[1]; }
  function variants(r, set) {
    let v = r && r[3] && r[3].length ? r[3].slice() : null;
    if (!v) {
      const rar = (r && r[2] || '').toLowerCase(), modern = set && set.y >= 2002;
      if (/^(common|uncommon|rare)$/.test(rar)) v = modern ? ['normal', 'reverse'] : ['normal'];
      else if (rar === 'rare holo') v = modern ? ['holo', 'reverse'] : ['holo'];
      else v = ['holo'];
    }
    const prim = v.filter(x => !EXOTIC.test(x)), ex = v.filter(x => EXOTIC.test(x));
    const order = x => x === 'normal' ? 0 : x === 'holo' ? 1 : x === 'reverse' ? 2 : 3;
    prim.sort((a, b) => order(a) - order(b));
    // Las Rare salen holo en la base de datos, pero hay impresiones sin brillo (p. ej. en español):
    // se ofrece "Normal" a mano, sin cambiar la variante por defecto.
    const extra = /^rare$/i.test(r && r[2] || '') && v.includes('holo') && !v.includes('normal') ? ['normal'] : [];
    const hi = prim.indexOf('holo');
    const allP = extra.length ? [...prim.slice(0, hi + 1), ...extra, ...prim.slice(hi + 1)] : prim;
    return { all: [...allP, ...ex], prim: prim.length ? prim : v, base: v.includes('normal') ? 'normal' : v.includes('holo') ? 'holo' : (prim[0] || v[0]) };
  }
  function decide(vs, obs) {
    const p = String(obs.pattern || '').toLowerCase();
    if (p && p !== 'none' && vs.all.includes('reverse-' + p)) return 'reverse-' + p;
    if (!vs.all.includes('reverse')) return vs.base;
    const art = obs.artwork_foil === true, body = obs.body_foil === true;
    if (vs.base === 'holo') return art ? 'holo' : body ? 'reverse' : 'holo';
    return art || body ? 'reverse' : vs.base;
  }

  // ---------- vistas ----------
  document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => show(b.dataset.v));
  function show(v) {
    document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
    document.querySelectorAll('.view').forEach(x => x.classList.toggle('on', x.id === 'v-' + v));
    if (v === 'inv') renderInv();
    if (v === 'buy') renderBuy();
    if (v !== 'scan') pauseLoop(); else resumeLoop();
  }

  // ---------- sesión ----------
  function fillSelects() {
    $('sLang').add(new Option('Detectar automáticamente', 'auto'));
    for (const [k, v] of Object.entries(S.LANGS)) $('sLang').add(new Option(v.n, k));
    let g = null, lastS = '';
    for (const s of SETS) { if (s.s !== lastS) { g = document.createElement('optgroup'); g.label = s.s; $('sSet').append(g); lastS = s.s; } g.append(new Option(s.n + (s.c ? ' (' + s.c + ')' : ''), s.k)); }
    $('sLang').value = state.sess.lang; $('sSet').value = state.sess.set; $('sRev').checked = state.sess.rev;
    $('sLang').onchange = () => { state.sess.lang = $('sLang').value; save(); tandaTxt(); if (state.sess.lang === 'auto') preloadOCR(); };
    $('sSet').onchange = () => { state.sess.set = $('sSet').value; save(); tandaTxt(); };
    $('sRev').onchange = () => { state.sess.rev = $('sRev').checked; save(); tandaTxt(); };
    for (const c of Object.keys(state.cfg.buy.conds)) $('sCond').add(new Option(COND_N[c] || c, c));
    $('sCond').value = state.buy.cond;
    $('sCond').onchange = () => { state.buy.cond = $('sCond').value; save(); tandaTxt(); };
    // Ajustes de la tanda en una hoja sobre la cámara, para dejarle más espacio a la cámara.
    $('btnTanda').onclick = () => { closeAlts(); $('tanda').hidden = false; };
    $('tandaClose').onclick = $('tandaOk').onclick = () => { $('tanda').hidden = true; };
    document.querySelectorAll('#sMode button').forEach(b => b.onclick = () => setMode(b.dataset.m));
    setMode(state.sess.mode || 'inv', true);
  }
  function tandaTxt() {
    const set = byK[state.sess.set];
    $('tandaTxt').textContent = [state.sess.lang === 'auto' ? 'Idioma automático' : S.LANGS[state.sess.lang]?.n || '', set ? set.c || set.n : 'Todas las ediciones', state.sess.mode === 'buy' ? state.buy.cond : '', state.sess.rev ? 'Reverse' : ''].filter(Boolean).join(' · ');
  }
  function setMode(m, quiet) {
    state.sess.mode = m === 'buy' ? 'buy' : 'inv'; save();
    document.querySelectorAll('#sMode button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.m === state.sess.mode)));
    $('condWrap').hidden = state.sess.mode !== 'buy'; tandaTxt();
    document.body.classList.toggle('buying', state.sess.mode === 'buy');
    updCount();
    if (!quiet) toast(state.sess.mode === 'buy' ? 'Modo compra: lo que escanees va a la compra en curso.' : 'Modo inventario: lo que escanees va a "Por subir a eBay".');
  }

  // ---------- cámara y reconocimiento ----------
  const video = $('video'), guide = $('guide'), cv = $('cv'), ctx = cv.getContext('2d', { willReadFrequently: true });
  cv.width = 224; cv.height = 224;
  const cva = document.createElement('canvas'); cva.width = 224; cva.height = 224; const ctxa = cva.getContext('2d', { willReadFrequently: true });
  // Un lienzo por recorte (carta completa e ilustración en cada escala) para pasarlos juntos por el modelo.
  const mkc = () => { const c = document.createElement('canvas'); c.width = 224; c.height = 224; return c; };
  const cvF = [mkc(), mkc(), mkc()], cvA = [mkc(), mkc(), mkc()];
  let running = false, busy = false, timer = null, audio = null;
  let cand = { i: -1, n: 0 }, armed = true, lastAccepted = -1, low = 0, live = null;

  // ---------- cámara: lente y zoom ----------
  let stream = null, track = null, lenses = [], digital = 1;
  let mainId = '';
  const lensName = (d, i) => {
    const l = d.label || '';
    if (d.deviceId === mainId) return 'Principal';
    if (/ultra|wide angle|gran angular|0[.,]5/i.test(l)) return 'Gran angular';
    if (/tele/i.test(l)) return 'Teleobjetivo';
    if (/dual|triple/i.test(l)) return 'Automático';
    return 'Lente ' + (i + 1);
  };
  // Lente principal: en iPhone "Back Camera"; en Android el "camera2" trasero de número más bajo. Nunca el gran angular.
  function pickMain(list) {
    const ok = list.filter(d => !/ultra|wide angle|gran angular|0[.,]5|tele/i.test(d.label));
    const exact = ok.find(d => /^(back camera|cámara trasera|câmera traseira)$/i.test(d.label.trim()));
    if (exact) return exact;
    const num = d => { const m = d.label.match(/camera2?\s*(\d+)/i); return m ? +m[1] : 99; };
    return [...(ok.length ? ok : list)].sort((a, b) => num(a) - num(b))[0];
  }
  async function openCam(deviceId) {
    if (stream) stream.getTracks().forEach(t => t.stop());
    const v = { width: { ideal: 1920 }, height: { ideal: 1080 } };
    if (deviceId) v.deviceId = { exact: deviceId }; else v.facingMode = { ideal: 'environment' };
    stream = await navigator.mediaDevices.getUserMedia({ video: v, audio: false });
    track = stream.getVideoTracks()[0];
    video.srcObject = stream; await video.play();
    try { const c = track.getCapabilities?.() || {}; if (c.focusMode && c.focusMode.includes('continuous')) await track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }); } catch (e) {}
  }
  async function listLenses() {
    const all = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput');
    const back = all.filter(d => !/front|frontal|user|facetime|selfie/i.test(d.label));
    return back.length ? back : all;
  }
  async function setZoom(z) {
    state.cfg.zoom = z; save();
    const c = track?.getCapabilities?.() || {};
    if (c.zoom && c.zoom.max >= 1) {
      try { await track.applyConstraints({ advanced: [{ zoom: Math.max(c.zoom.min, Math.min(c.zoom.max, z)) }] }); digital = 1; }
      catch (e) { digital = z; }
    } else digital = z;
    video.style.transform = digital > 1 ? `scale(${digital})` : '';
    renderCamCtl();
  }
  function renderCamCtl() {
    $('camctl').hidden = false;
    const zb = $('zooms'); zb.replaceChildren();
    for (const z of [1, 2, 3]) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'zb'; b.textContent = z + '×';
      b.setAttribute('aria-pressed', String(state.cfg.zoom === z)); b.onclick = () => setZoom(z); zb.append(b);
    }
    const cur = track?.getSettings?.().deviceId, i = lenses.findIndex(d => d.deviceId === cur);
    $('btnLens').hidden = lenses.length < 2;
    $('btnLens').textContent = (i >= 0 ? lensName(lenses[i], i) : 'Lente') + (lenses.length > 1 ? ` · ${i + 1}/${lenses.length}` : '');
  }
  $('btnLens').onclick = async () => {
    if (lenses.length < 2) return;
    const cur = track?.getSettings?.().deviceId, i = lenses.findIndex(d => d.deviceId === cur);
    const next = lenses[(i + 1) % lenses.length];
    try { await openCam(next.deviceId); state.cfg.cam = next.deviceId; save(); await setZoom(state.cfg.zoom); toast('Lente: ' + lensName(next, lenses.indexOf(next))); }
    catch (e) { toast('No se pudo abrir ese lente.'); try { await openCam(cur); await setZoom(state.cfg.zoom); } catch (e2) {} }
  };

  $('btnStart').onclick = async () => {
    try { audio = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {}
    $('startMsg').textContent = 'Abriendo cámara…';
    try {
      await openCam(null);
      lenses = await listLenses();
      const main = pickMain(lenses); mainId = main ? main.deviceId : '';
      const num = d => { const m = d.label.match(/camera2?\s*(\d+)/i); return m ? +m[1] : 50; };
      lenses.sort((a, b) => (b.deviceId === mainId) - (a.deviceId === mainId) || num(a) - num(b));
      const saved = lenses.find(d => d.deviceId === state.cfg.cam);
      const want = saved || main;
      if (want && want.deviceId && want.deviceId !== track.getSettings().deviceId) {
        try { await openCam(want.deviceId); } catch (e) { await openCam(null); }
      }
      await setZoom(state.cfg.zoom || 2);
    } catch (e) { $('startMsg').textContent = 'No se pudo abrir la cámara. Revisa el permiso de cámara del navegador para esta página.'; return; }
    if (!R.ready) {
      try { await R.load(m => $('startMsg').textContent = m); updIdx(); prepNames(); }
      catch (e) { $('startMsg').textContent = 'El índice de imágenes todavía no está listo (GitHub lo prepara después de cada actualización). Vuelve a intentar en unos minutos.'; return; }
    }
    $('start').hidden = true; running = true; navigator.storage?.persist?.(); tick();
  };
  // El marco siempre conserva la forma de una carta (63 × 88), según el espacio de la cámara.
  function sizeGuide() {
    const cam = $('cam'), W = cam.clientWidth, H = cam.clientHeight; if (!W || !H) return;
    // Lo más grande posible (más detalle de la carta), dejando abajo el espacio de los botones de zoom.
    const w = Math.max(90, Math.min(W * 0.84, 420, (H - 70) * 63 / 88)), h = w * 88 / 63;
    guide.style.width = Math.round(w) + 'px'; guide.style.height = Math.round(h) + 'px';
    guide.style.top = Math.round(Math.max(h / 2 + 6, (H - 52) / 2)) + 'px';
  }
  if (window.ResizeObserver) new ResizeObserver(sizeGuide).observe($('cam'));
  addEventListener('resize', sizeGuide);
  function pauseLoop() { clearTimeout(timer); timer = null; }
  function resumeLoop() { if (running && !timer) tick(); }
  function cropRect() {
    const vr = video.getBoundingClientRect(), gr = guide.getBoundingClientRect(), vw = video.videoWidth, vh = video.videoHeight;
    const sc = Math.max(vr.width / vw, vr.height / vh), ox = (vr.width - vw * sc) / 2, oy = (vr.height - vh * sc) / 2;
    return { x: (gr.left - vr.left - ox) / sc, y: (gr.top - vr.top - oy) / sc, w: gr.width / sc, h: gr.height / sc };
  }
  // Cada intento prueba varios recortes dentro del marco (la carta rara vez lo llena exacto)
  // y se queda con el mejor. Reglas medidas con fotos reales (carta en español, con funda):
  //  - con edición: correcta ≥ 0.60 y ventaja ≥ 0.10 sobre la 2ª carta de esa edición;
  //  - sin edición: ≥ 0.65 y ventaja ≥ 0.05 entre todas, o la edición de la última carta reconocida con ≥ 0.62 y ventaja ≥ 0.12;
  //  - siempre: seguridad alta (ajuste) con ventaja ≥ 0.02.
  const SCALES = [1, 0.92, 0.84];
  let lastSet = '', emptySeen = false, sugg = { i: -1, n: 0, r: null, miss: 0, copy: false };
  // Umbrales medidos con videos reales. Con la huella de la ilustración el puntaje es el promedio
  // de carta completa e ilustración (más bajo en valor, pero separa mucho mejor cartas parecidas).
  const TH = () => R.hasArt
    ? { set: [0.33, 0.08], all: [0.40, 0.08], last: [0.38, 0.10], hiGap: 0.06, fast: 0.15, empty: 0.30, seen: 0.38, sugg: 0.35 }
    : { set: [0.60, 0.10], all: [0.65, 0.05], last: [0.62, 0.12], hiGap: 0.02, fast: 0.15, empty: 0.45, seen: 0.55, sugg: 0.50 };
  function judge(r, mode) {
    const gap = r.score - r.second, t = TH();
    if (r.score >= state.cfg.thr && gap >= t.hiGap) return true;
    const [ms, mg] = t[mode] || t.all;
    return r.score >= ms && gap >= mg;
  }
  const cvd = document.createElement('canvas'); cvd.width = 64; cvd.height = 90;
  const ctxd = cvd.getContext('2d', { willReadFrequently: true });
  // Detalle medio (diferencia entre píxeles vecinos) en el marco: ~1 sin carta, 5–13 con carta.
  function frameDetail(g) {
    try {
      ctxd.drawImage(video, g.x, g.y, g.w, g.h, 0, 0, 64, 90);
      const d = ctxd.getImageData(0, 0, 64, 90).data; let sum = 0, prev = 0;
      for (let y = 0; y < 90; y++) for (let x = 0; x < 64; x++) {
        const k = (y * 64 + x) * 4, v = d[k] * 0.299 + d[k + 1] * 0.587 + d[k + 2] * 0.114;
        if (x) sum += Math.abs(v - prev); prev = v;
      }
      return sum / (90 * 63);
    } catch (e) { return 99; }
  }
  // ---------- lectura del nombre (OCR) ----------
  // Diccionario de nombres para el OCR, y cartas LEGEND (medias cartas con textura de fondo, que se
  // parecían a una mesa o un mouse pad) fuera de la aceptación automática en "Todas".
  function prepNames() {
    try {
      if (!CardNames.ready) CardNames.build(CARDS, R.ids);
      const ex = new Set(); R.ids.forEach((id, i) => { const r = row(id[0], id[1]); if (r && /LEGEND/.test(r[2] || '')) ex.add(i); });
      R.setExclude(ex);
      // Número de colección + total impreso de la edición ("48/72") → cartas.
      numIdx = new Map(); numOf = [];
      R.ids.forEach((id, i) => { const set = byK[id[0]], key = id[0] === 'sve' ? numKey(id[1], 'SVE') : set && set.t ? numKey(id[1], set.t) : null; if (key) { numOf[i] = key; const a = numIdx.get(key) || []; a.push(i); numIdx.set(key, a); } });
    } catch (e) { console.error(e); }
  }
  let numIdx = new Map(), numOf = [];
  function numKey(n, t) {
    const m = String(n).toUpperCase().match(/^([A-Z]*)0*(\d+)([A-Z]?)$/); if (!m) return null;
    const pre = m[1] === 'O' ? '' : m[1];
    return pre + m[2] + m[3] + '/' + (t === 'SVE' ? t : +t);
  }
  let lastNr = null, lastNb = null, nameRead = null, ocrBusy = false, nameHist = [], numHist = [], nameCrop = null, lastQ = null, ocrTurn = 0, tickMs = 0, accQ = null;
  // Franja de abajo de la carta, donde va el número de colección (y la sigla de la edición).
  function numCanvas(g) {
    const vh = video.videoHeight, y0 = g.y + g.h * 0.86, h = Math.min(g.h * 0.16, vh - y0);
    const c = document.createElement('canvas');
    c.width = 1600; c.height = Math.max(20, Math.round(1600 * h / g.w));
    const x = c.getContext('2d'); x.filter = 'grayscale(1) contrast(1.4)';
    x.drawImage(video, g.x, y0, g.w, Math.max(1, h), 0, 0, c.width, c.height);
    return c;
  }
  // Misma carta en otra edición (mismo nombre en inglés): solo entonces se corrige sola la última contada.
  const sameName = (l, r) => { const a = row(l.k, l.num), b = row(r.id[0], r.id[1]); return !!(a && b && a[1] === b[1]); };
  const dotq = (a, b) => { let d = 0; for (let k = 0; k < a.length; k++) d += a[k] * b[k]; return d; };
  // Lecturas del número que corresponden a la carta del marco; solo cuentan las que existen en el catálogo.
  function numFor(q) {
    const by = new Map();
    const now = Date.now();
    for (const h of numHist) { if (now - h.t > 30000 || dotq(q, h.q) < 0.6) continue; const a = by.get(h.key) || []; a.push(h); by.set(h.key, a); }
    let best = null;
    for (const a of by.values()) if (!best || a.length > best.length || (a.length === best.length && a[a.length - 1].t > best[best.length - 1].t)) best = a;
    if (!best) return null;
    return { key: best[0].key, set: new Set(numIdx.get(best[0].key)), count: best.length };
  }
  let ocrMs = 0;
  const ocrTime = t0 => { const d = performance.now() - t0; ocrMs = ocrMs ? ocrMs * 0.7 + d * 0.3 : d; };
  function readNumAsync(g) {
    ocrBusy = true;
    const qRef = lastQ, t0 = performance.now();
    LangOCR.readNumber(numCanvas(g)).then(list => {
      const now = Date.now(); ocrTime(t0);
      if (qRef && list.text) { numText.push({ t: now, q: qRef, txt: list.text.replace(/[Oo]/g, '0') }); numText = numText.filter(x => now - x.t < 30000).slice(-12); }
      for (const x of list) { const key = numKey(x.n, x.t); if (key && numIdx.has(key) && qRef) { numHist.push({ t: now, key, q: qRef }); break; } }
      if (list.sc && qRef) pushLang(list.sc, qRef, now);
      numHist = numHist.filter(x => now - x.t < 30000).slice(-12);
    }).catch(() => {}).finally(() => { ocrBusy = false; });
  }
  // Verificación: aunque el lector no entregue "002/131" limpio (lee "002713", la barra inclinada como 7),
  // se busca en lo leído el número de cada carta candidata (las parecidas por imagen y las del nombre leído).
  let numText = [];
  const numRx = new Map();
  function rxFor(key) {
    if (numRx.has(key)) return numRx.get(key);
    const m = key.match(/^([A-Z]*)(\d+)[A-Z]?\/(\d+)$/); let rx = null;
    if (m) rx = new RegExp('(?<![0-9])' + m[1] + '0{0,2}' + m[2] + '\\s?[/7lI|1\\\\]?\\s?[A-Z]{0,2}0{0,2}' + m[3].slice(0, Math.max(2, m[3].length - 1)));
    numRx.set(key, rx); return rx;
  }
  function numVerify(q, cands) {
    const now = Date.now(), texts = numText.filter(h => now - h.t <= 30000 && dotq(q, h.q) >= 0.6);
    if (!texts.length) return null;
    const hit = new Map();
    for (const i of cands) { const key = numOf[i], rx = key && rxFor(key); if (!rx) continue; const n = texts.filter(h => rx.test(h.txt)).length; if (n) hit.set(key, n); }
    if (hit.size !== 1) return null; // ninguno, o dos números distintos: no decide
    const [key, count] = [...hit][0];
    return { key: '≈' + key, set: new Set(numIdx.get(key)), count };
  }
  // Idioma leído (del número o de la mitad de abajo) para la carta del marco: el que más veces salió.
  let langHist = [];
  // Se suman las palabras de todas las lecturas de esta carta (franja del nombre, del número y mitad de abajo):
  // antes cada lectura tenía que juntar 2 palabras sola y en español casi nunca pasaba.
  function pushLang(sc, q, now) {
    if (!Object.values(sc).some(v => v > 0)) return;
    langHist.push({ t: now, sc, q }); langHist = langHist.filter(x => now - x.t < 30000).slice(-16); langReady();
  }
  function langFor(q) {
    if (!q) return null;
    const now = Date.now(), tot = {};
    for (const h of langHist) if (now - h.t <= 30000 && dotq(q, h.q) >= 0.6) for (const k in h.sc) tot[k] = (tot[k] || 0) + h.sc[k];
    const r = Object.entries(tot).sort((a, b) => b[1] - a[1]);
    if (!r.length) return null;
    const second = r[1] ? r[1][1] : 0;
    return r[0][1] >= 2 && r[0][1] - second >= 1 && r[0][1] >= 1.5 * second ? r[0][0] : null;
  }
  // Si la última carta espera idioma y ya se leyó, se aplica al tiro.
  function langReady() {
    if (!last || !last.langPending || !accQ) return;
    const l = langFor(accQ); if (l) setLang(last, l);
  }
  function setLang(item, lang) {
    if (item.langPending && item.langWaiting && last === item) { langWait(false); beepLang(); }
    item.langWaiting = false;
    const nl = lang === 'es' ? (state.cfg.esAs === 'es' ? 'es' : 'la') : lang;
    item.langPending = false; item.langNote = ''; moveLang(item, nl); state.sess.lastLang = nl; save();
    if (last === item) renderLast('');
  }
  // Un solo lector de texto: alterna nombre y número; si uno ya se leyó para esta carta, se prioriza el otro.
  function readLangAsync() {
    ocrBusy = true;
    const qRef = lastQ, t0 = performance.now();
    LangOCR.detect(langCanvas()).then(({ sc }) => {
      const now = Date.now(); ocrTime(t0);
      if (sc && qRef) pushLang(sc, qRef, now);
    }).catch(() => {}).finally(() => { ocrBusy = false; });
  }
  function readTextAsync(g) {
    if (!state.cfg.readName || !window.LangOCR || !LangOCR.ready || !CardNames.ready || ocrBusy) return;
    // Recién contada una carta y esperando su idioma: el lector alterna la franja de abajo (número + Debilidad/
    // Resistencia/Retirada, también confirma la edición) y la mitad de abajo (ataques). Antes eran 6 lecturas
    // seguidas solo de idioma que dejaban al lector ocupado ~20 s en el celular.
    if (last && last.langPending) { if ((ocrTurn++ % 2) === 0) readNumAsync(g); else readLangAsync(); return; }
    const hasName = lastQ && nameFor(lastQ), hasNum = lastQ && numFor(lastQ);
    let num = (ocrTurn++ % 2) === 1;
    // Si uno ya se leyó 2 veces para esta carta, se prioriza el otro; con 1 lectura se sigue alternando.
    if (hasName && hasName.count >= 2 && !hasNum) num = true; else if (hasNum && hasNum.count >= 2 && !hasName) num = false;
    if (num) readNumAsync(g); else readNameAsync(g);
  }
  function nameCanvas(g) {
    const c = document.createElement('canvas'), y0 = g.y, h = g.h * 0.13; // solo la línea del nombre (probado en 4 videos: el doble de lecturas buenas)
    c.width = 900; c.height = Math.round(900 * h / g.w);
    const x = c.getContext('2d'); x.filter = 'grayscale(1) contrast(1.4)';
    x.drawImage(video, g.x, y0, g.w, h, 0, 0, c.width, c.height);
    return c;
  }
  function readNameAsync(g) {
    if (!state.cfg.readName || !window.LangOCR || !LangOCR.ready || !CardNames.ready || ocrBusy) return;
    ocrBusy = true;
    const qRef = lastQ; // la imagen del momento en que se leyó: la lectura vale mientras la carta siga en el marco
    const t0 = performance.now();
    LangOCR.readName(nameCanvas(g)).then(txt => {
      const m = CardNames.match(txt), now = Date.now(); ocrTime(t0);
      if (qRef && LangOCR.nameSc) pushLang(LangOCR.nameSc, qRef, now);
      nameRead = { t: now, txt, m };
      if (m && qRef) {
        nameHist.push({ t: now, m, q: qRef, strong: (m.dist === 0 && m.word.length >= 5) || (m.dist === 1 && m.word.length >= 7) || (m.dist === 2 && m.word.length >= 10) });
        nameHist = nameHist.filter(x => now - x.t < 30000).slice(-12);
      }
    }).catch(() => {}).finally(() => { ocrBusy = false; });
  }
  // Lecturas del nombre que corresponden a la carta que está ahora en el marco (imagen parecida, coseno ≥ 0,6):
  // la lectura tarda 1–3 s en el celular, así que no basta con la última. Gana el nombre más leído.
  function nameFor(q) {
    const by = new Map();
    const now = Date.now();
    for (const h of nameHist) {
      if (now - h.t > 30000) continue;
      let d = 0; for (let k = 0; k < q.length; k++) d += q[k] * h.q[k];
      if (d < 0.6) continue;
      const a = by.get(h.m.name) || []; a.push(h); by.set(h.m.name, a);
    }
    let best = null;
    for (const a of by.values()) if (!best || a.length > best.length || (a.length === best.length && a[a.length - 1].t > best[best.length - 1].t)) best = a;
    if (!best) return null;
    const h = best[best.length - 1];
    return { m: h.m, set: new Set(h.m.idx), count: best.length, strong: best.some(x => x.strong) };
  }
  async function tick() {
    timer = setTimeout(tick, 300);
    if (busy || !running || !video.videoWidth || document.hidden) return;
    busy = true;
    try {
      const g = cropRect(); let best = null, top = null;
      // Marco vacío: sin bordes ni texto (mesa lisa o fondo desenfocado). No se compara con el índice,
      // porque una superficie gris se parece a algunas cartas doradas/plateadas.
      if (frameDetail(g) < 3) { live = null; nameRead = null; nameCrop = null; lastNr = null; lastNb = null; nameHist = []; numHist = []; handle({ i: -1, score: 0, second: 0, gap: 0, ok: false, mode: 'vacío', id: null }); busy = false; return; }
      // El nombre se lee en la escala donde mejor calzó la carta (la carta puede quedar más chica o baja que el marco).
      readTextAsync(nameCrop || g);
      const t0 = performance.now();
      let bestSc = null;
      let nr = null, nb = null, vb = null;
      // Todos los recortes en una sola pasada del modelo.
      const boxes = SCALES.map(sc => ({ x: g.x + g.w * (1 - sc) / 2, y: g.y + g.h * (1 - sc) / 2, w: g.w * sc, h: g.h * sc }));
      const cvs = [], arts = [];
      boxes.forEach((b, j) => {
        cvF[j].getContext('2d').drawImage(video, b.x, b.y, b.w, b.h, 0, 0, 224, 224); cvs.push(cvF[j]); arts.push(false);
        if (R.hasArt) { const A = R.ART; cvA[j].getContext('2d').drawImage(video, b.x + b.w * A.x, b.y + b.h * A.y, b.w * A.w, b.h * A.h, 0, 0, 224, 224); cvs.push(cvA[j]); arts.push(true); }
      });
      const embs = await R.embedMany(cvs, arts), per = R.hasArt ? 2 : 1;
      for (let j = 0; j < SCALES.length; j++) {
        const sc = SCALES[j], cx0 = boxes[j].x, cy0 = boxes[j].y, cw = boxes[j].w, ch = boxes[j].h;
        const q = embs[j * per], qa = R.hasArt ? embs[j * per + 1] : null;
        if (j === 0) { lastQ = q; nr = nameFor(q); nb = numFor(q); }
        const tries = state.sess.set ? [[R.search(q, state.sess.set, qa), 'set']] : [[R.search(q, '', qa), 'all']];
        if (!bestSc || tries[0][0].score > bestSc.s) bestSc = { s: tries[0][0].score, x: cx0, y: cy0, w: cw, h: ch };
        for (let [r, mode] of tries) {
          r.gap = r.score - r.second; r.ok = judge(r, mode); r.mode = mode;
          // Segunda regla: solo la ilustración (reverse Poké Ball, fundas), con umbral medido en 4 videos reales.
          // Con el lector de nombres activo, esta regla solo vale si el nombre leído coincide (sola daba errores: Exeggutor → Caterpie).
          const ocrOn = state.cfg.readName && window.LangOCR && LangOCR.ready;
          if (!r.ok && r.artTop && r.artTop.score >= 0.62 && r.artTop.score - r.artTop.second >= 0.08 && (!ocrOn || (nr && nr.set.has(r.artTop.i)))) {
            const a = r.artTop, alts = [{ i: a.i, id: a.id, score: a.score }, ...(r.alts || []).filter(x => x.i !== a.i)].slice(0, 5);
            r = { ...r, i: a.i, id: a.id, gap: a.score - a.second, ok: true, mode: mode + '·ilustración', alts };
          }
          // Número de colección leído (ej. 048/072): separa ediciones con la misma ilustración o parecidas.
          // Vale si se leyó 2 veces, o si coincide con el nombre leído o con alguna de las cartas parecidas.
          let byNum = false, numLock = null;
          if (!nb && numText.length) {
            const cands = new Set([r.i, ...(r.alts || []).map(a => a.i), ...(r.artTop ? [r.artTop.i] : []), ...(nr ? nr.set : [])]);
            const v = numVerify(q, cands); if (v) { nb = v; if (j === 0) vb = v; }
          }
          if (nb) {
            let inter = nr ? [...nb.set].filter(i => nr.set.has(i)) : [];
            let use = inter.length ? inter : [...nb.set];
            // El mismo número existe en varias ediciones (004/086: Pansage de Black Bolt y Carnivine de Chaos Rising):
            // se busca la sigla impresa (BLK, CRI…) en lo leído; si no aparece, la carta elegida tiene que estar
            // entre las parecidas por imagen o ser la del nombre leído.
            const setsIn = new Set(use.map(i => R.ids[i][0]));
            let multi = setsIn.size > 1;
            if (multi) {
              const txt = numText.filter(h => dotq(q, h.q) >= 0.6).map(h => h.txt).join(' ');
              const hit = [...setsIn].filter(k => byK[k] && byK[k].c && new RegExp('\\b' + byK[k].c.replace(/O/g, '[O0]') + '\\b').test(txt));
              if (hit.length === 1) { use = use.filter(i => R.ids[i][0] === hit[0]); multi = false; }
            }
            const near = new Set([r.i, ...(r.alts || []).map(a => a.i), ...(r.artTop ? [r.artTop.i] : [])]);
            let trusted = nb.count >= 2 || inter.length > 0 || nb.set.has(r.i) || (r.alts || []).some(a => nb.set.has(a.i));
            // Una sola lectura también vale si, entre las cartas con ese número, una se parece bastante a la imagen
            // (≥ 0.35 y a menos de 0.12 de la más parecida de todo el catálogo) y le saca ventaja a las otras.
            let rn0 = null;
            if (!trusted) { rn0 = R.search(q, '', qa, use); trusted = rn0.score >= 0.35 && rn0.score >= r.score - 0.12 && (use.length === 1 || rn0.score - rn0.second >= 0.10) && (!multi || near.has(rn0.i)); }
            if (trusted) {
              // Con un número confiable, ninguna otra regla puede aceptar una carta con otro número
              // (antes el nombre elegía otra edición: Exeggutor 135/132 en vez de 002/131, Thievul 090/132 en vez de 048/072).
              numLock = new Set(use);
              if (r.ok && use.includes(r.i)) { r = { ...r, gap: Math.max(r.gap, 0.15), mode: r.mode + '·número' }; byNum = true; }
              else {
                const rn = rn0 || R.search(q, '', qa, use); rn.gap = rn.score - rn.second;
                // Nombre y número leídos apuntan a una sola carta: basta con que la imagen no sea otra cosa (≥ 0.10).
                const both = inter.length === 1 && use.length === 1;
                const okMulti = !multi || inter.length > 0 || near.has(rn.i);
                if (okMulti && ((both && rn.score >= 0.10) || (use.length === 1 && rn.score >= 0.25) || (rn.score >= 0.30 && rn.gap >= 0.04))) {
                  const alts = [{ i: rn.i, id: rn.id, score: rn.score }, ...(r.alts || []).filter(x => x.i !== rn.i)].slice(0, 5);
                  r = { ...r, i: rn.i, id: rn.id, score: Math.max(rn.score, 0.33), gap: 0.15, ok: true, mode: mode + '·número', alts };
                  byNum = true;
                } else if (r.ok && !use.includes(r.i)) r.ok = false;
              }
            }
          }
          // Nombre leído en la carta: si es claro y la imagen apunta a otra carta, manda el nombre.
          if (nr && !byNum) {
            if (r.ok && nr.strong && !nr.set.has(r.i)) r.ok = false;
            // Un nombre dudoso solo cuenta si se leyó igual al menos dos veces (evita "Exeggcute" por "Exeggutor").
            if (!r.ok && (nr.strong || nr.count >= 2)) {
              let list = state.sess.set ? nr.m.idx.filter(i => R.ids[i][0] === state.sess.set) : nr.m.idx;
              if (numLock) list = list.filter(i => numLock.has(i));
              if (list.length) {
                const rn = R.search(q, '', qa, list); rn.gap = rn.score - rn.second;
                let pick = null;
                if (rn.score >= 0.33 && (rn.gap >= 0.07 || list.length === 1)) pick = { i: rn.i, id: rn.id, gap: rn.gap, m: '·nombre' };
                // Entre las cartas con ese nombre, la ilustración decide cuando el resto de la carta engaña (reverse Poké Ball).
                else if (rn.artTop && rn.artTop.score >= 0.50 && rn.artTop.score - rn.artTop.second >= 0.08) pick = { i: rn.artTop.i, id: rn.artTop.id, gap: rn.artTop.score - rn.artTop.second, m: '·nombre·ilustración' };
                if (pick) {
                  const alts = [{ i: pick.i, id: pick.id, score: rn.score }, ...(r.alts || []).filter(x => x.i !== pick.i)].slice(0, 5);
                  r = { ...r, i: pick.i, id: pick.id, score: Math.max(rn.score, 0.33), gap: Math.max(pick.gap, 0.1), ok: true, mode: mode + pick.m, alts };
                }
              }
            }
          }
          if (r.ok && (!best || r.score > best.score)) best = r;
          if (!top || r.score > top.score) top = r;
        }
        // Carta clara solo por la imagen: no hace falta probar recortes más chicos (cada uno cuesta 2 lecturas del modelo).
        if (best && best.mode === (state.sess.set ? 'set' : 'all') && best.gap >= 0.10) break;
      }
      lastNr = nr; lastNb = nb || vb;
      tickMs = performance.now() - t0;
      if (bestSc) nameCrop = { x: bestSc.x, y: bestSc.y, w: bestSc.w, h: bestSc.h };
      live = remap(best || top); handle(live);
    } catch (e) { console.error(e); }
    busy = false;
  }
  function handle(r) {
    if (state.cfg.score) { const s = $('score'); s.hidden = false; const rr = r.id && row(r.id[0], r.id[1]); s.textContent = `${r.ok ? '✔' : '·'} ${r.score.toFixed(2)} ventaja ${r.gap.toFixed(2)} ${r.mode}  ${rr ? rr[1] + ' ' + r.id[1] : ''}${lastNr ? '  [' + lastNr.m.name + ' ×' + lastNr.count + ']' : ''}${lastNb ? '  [#' + lastNb.key + ' ×' + lastNb.count + ']' : ''}  ${(tickMs / 1000).toFixed(1)}s ${window.tf ? tf.getBackend() : ''}${ocrMs ? ' · lector ' + (ocrMs / 1000).toFixed(1) + 's' : ''}${video.videoWidth ? ' · ' + video.videoWidth + '×' + video.videoHeight : ''}`; }
    else $('score').hidden = true;
    const t = TH();
    guide.classList.toggle('seen', r.score > t.seen);
    if (r.ok) {
      cand = cand.i === r.i ? { i: r.i, n: cand.n + 1 } : { i: r.i, n: 1 };
      // Carta dudosa solo por imagen (ventaja < 0.10) con el lector encendido: 5 intentos (~3,5 s) para que alcance
      // a leer nombre o número (antes un Exeggutor se contó como Caterpie de Evolutions antes de leer nada).
      const textOn = state.cfg.readName && window.LangOCR && LangOCR.ready, pureImg = !/nombre|número|ilustración/.test(r.mode);
      const need = r.gap >= t.fast ? 2 : (textOn && pureImg && r.gap < 0.10 ? 5 : 3);
      if (cand.n >= need) {
        // La carta recién contada resultó ser otra edición según el número impreso: se corrige sola.
        if (r.i !== lastAccepted && /número/.test(r.mode) && last && last.i === lastAccepted && accQ && lastQ && dotq(accQ, lastQ) >= 0.6 && !emptySeen && sameName(last, r)) {
          add(last.k, last.num, last.v, last.lang, -1, last.ctx); confus.set(last.i, r.i); last = null;
          accept(r); lastAccepted = r.i; hideSugg(); renderLast('Corregida por el número impreso.');
        }
        else if (r.i !== lastAccepted) { accept(r); lastAccepted = r.i; emptySeen = false; hideSugg(); }
        // La misma carta otra vez después de sacarla del marco: puede ser otra copia o la misma; se pregunta.
        else if (emptySeen) { emptySeen = false; showSugg(r, true); }
      }
    } else cand = { i: -1, n: 0 };
    // Marco vacío (puntaje bajo) durante 3 intentos seguidos.
    if (r.score < t.empty) { if (++low >= 3) emptySeen = true; } else low = 0;
    // Sugerencia tocable cuando la app ve una carta distinta probable pero no está segura.
    if (!r.ok && r.score > t.sugg && r.i !== lastAccepted) {
      sugg = sugg.i === r.i ? { i: r.i, n: sugg.n + 1, r, miss: 0 } : { i: r.i, n: 1, r, miss: 0 };
      if (sugg.n >= 4) showSugg(r, false);
    } else if (!$('sugg').hidden && !sugg.copy && (r.ok || r.score <= t.empty)) { if (++sugg.miss >= 3 || r.ok) hideSugg(); }
  }
  function showSugg(r, copy) {
    const [k, num] = r.id, cr = row(k, num), set = byK[k];
    $('sugg').hidden = false; sugg.miss = 0; sugg.copy = copy;
    const nm = `${names(cr, curLang()) || num} ${S.numFmt(set || {}, num)}`;
    $('suggTxt').textContent = copy ? `¿Otra copia de ${nm}?` : `¿${nm}${set ? ' · ' + set.n : ''}?`;
    $('sugg').onclick = () => {
      if (copy && last && last.k === k && S.normN(last.num) === S.normN(num)) { add(last.k, last.num, last.v, last.lang, 1, last.ctx); beep(); renderLast(''); }
      else { accept(r); lastAccepted = r.i; }
      hideSugg();
    };
    if (copy) setTimeout(() => { if (sugg.copy) hideSugg(); }, 6000);
  }
  function hideSugg() { $('sugg').hidden = true; sugg = { i: -1, n: 0, r: null, miss: 0, copy: false }; }
  function beepLang() {
    if (state.cfg.vib && navigator.vibrate) navigator.vibrate(30);
    if (!state.cfg.sound || !audio) return;
    try {
      audio.resume(); const t = audio.currentTime, o = audio.createOscillator(), g = audio.createGain();
      o.type = 'sine'; o.frequency.value = 2093; g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.25, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.10);
      o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.12);
    } catch (e) {}
  }
  function beep() {
    if (state.cfg.vib && navigator.vibrate) navigator.vibrate(70);
    if (!state.cfg.sound || !audio) return;
    try {
      audio.resume();
      const t = audio.currentTime;
      [[1046, 0], [1568, 0.09]].forEach(([f, d]) => {
        const o = audio.createOscillator(), g = audio.createGain();
        o.type = 'sine'; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t + d);
        g.gain.exponentialRampToValueAtTime(0.35, t + d + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.13);
        o.connect(g).connect(audio.destination); o.start(t + d); o.stop(t + d + 0.15);
      });
    } catch (e) {}
  }
  function accept(r) {
    const [k, num] = r.id, set = byK[k], cr = row(k, num);
    lastSet = k;
    const vs = variants(cr, set), lang = curLang();
    const ambiguous = vs.prim.length > 1;
    let v = ambiguous && state.sess.rev && vs.all.includes('reverse') ? 'reverse' : vs.base;
    const c = curCtx();
    accQ = lastQ;
    // Lo leído ya se usó: la carta siguiente parte de cero (antes el nombre de una carta "pegaba" en la siguiente).
    nameHist = []; numHist = [];
    add(k, num, v, lang, 1, c);
    last = { k, num, v, lang, vs, ambiguous, ctx: c, i: r.i, t: Date.now(), alts: (r.alts || []).filter(a => a.i !== r.i).slice(0, 4) };
    closeAlts();
    beep();
    guide.classList.add('hit'); setTimeout(() => guide.classList.remove('hit'), 600);
    $('flash').classList.remove('go'); void $('flash').offsetWidth; $('flash').classList.add('go');
    renderLast('');
    if (ambiguous && state.cfg.keyAnt && !state.sess.rev) askClaude(last);
    if (state.sess.lang === 'auto') detectLang(last);
  }
  // Destino de lo escaneado: inventario (por subir a eBay) o la compra en curso (con el estado de la carta).
  const curCtx = () => ({ mode: state.sess.mode === 'buy' ? 'buy' : 'inv', cond: state.buy.cond || 'NM' });
  const INV = { mode: 'inv', cond: 'NM' };
  const bagOf = c => c.mode === 'buy' ? state.buy.lines : state.items;
  const keyOf = (k, num, v, lang, c) => ikey(k, num, v, lang) + (c.mode === 'buy' ? '|' + c.cond : '');
  function add(k, num, v, lang, n, c) {
    c = c || curCtx();
    const bag = bagOf(c), id = keyOf(k, num, v, lang, c), cur = bag[id];
    const q = (cur ? cur.qty : 0) + n;
    if (q <= 0) delete bag[id];
    else bag[id] = Object.assign(cur || {}, { k, num: String(num), v, lang, qty: q, ts: cur ? cur.ts : Date.now() }, c.mode === 'buy' ? { cond: c.cond } : {});
    save(); updCount();
  }
  function setVariant(nv) {
    if (!last || nv === last.v) return;
    add(last.k, last.num, last.v, last.lang, -1, last.ctx); add(last.k, last.num, nv, last.lang, 1, last.ctx);
    last.v = nv; renderLast('');
  }
  function renderLast(note) {
    // El panel ocupa siempre el mismo alto (vacío o con carta) para que la cámara no cambie de tamaño
    // al contar la primera carta: con el celular en un soporte, el marco debe quedar fijo.
    if (!last) { $('last').classList.add('noCard'); return; }
    const set = byK[last.k], cr = row(last.k, last.num);
    $('last').classList.remove('noCard');
    $('lImg').src = img(last.k, last.num, false); $('lImg').alt = cr ? cr[1] : '';
    $('lName').textContent = names(cr, last.lang);
    $('lMeta').textContent = [set ? set.n : last.k, S.numFmt(set || {}, last.num), cr ? cr[2] : '', S.LANGS[last.lang]?.n, last.ctx.mode === 'buy' ? 'Compra · ' + last.ctx.cond : ''].filter(Boolean).join(' · ');
    const sel = $('lVar'); sel.replaceChildren();
    for (const x of last.vs.all) sel.add(new Option(S.vLabel(x), x));
    sel.value = last.v; sel.disabled = last.vs.all.length < 2;
    sel.onchange = () => setVariant(sel.value);
    const ls = $('lLang'); ls.replaceChildren();
    for (const [k, v] of Object.entries(S.LANGS)) ls.add(new Option(v.n, k));
    ls.value = last.lang; ls.onchange = () => { last.langPending = false; last.langNote = ''; moveLang(last, ls.value); state.sess.lastLang = ls.value; save(); renderLast(''); };
    const it = bagOf(last.ctx)[keyOf(last.k, last.num, last.v, last.lang, last.ctx)];
    $('lQ').textContent = it ? it.qty : 0;
    $('lNote').textContent = note;
    $('lFix').hidden = !(last.alts && last.alts.length);
    showPrice(last);
  }
  // ---------- idioma automático ----------
  function preloadOCR() { if (!window.LangOCR || LangOCR.ready) return; LangOCR.load().catch(() => toast('No se pudo cargar el lector de texto (nombre e idioma). Revisa tu conexión.')); }
  function moveLang(item, nl) {
    if (!item || nl === item.lang) return;
    add(item.k, item.num, item.v, item.lang, -1, item.ctx); add(item.k, item.num, item.v, nl, 1, item.ctx);
    item.lang = nl;
  }
  let langQ = Promise.resolve();
  // Lee la mitad de abajo de la carta (ataques, debilidad/resistencia/retirada) y decide el idioma por palabras.
  function langCanvas() {
    const g = nameCrop || cropRect(), c = document.createElement('canvas');
    c.width = 1000; c.height = Math.round(1000 * (g.h * 0.5) / g.w);
    const x = c.getContext('2d'); x.filter = 'grayscale(1) contrast(1.4)';
    x.drawImage(video, g.x, g.y + g.h * 0.5, g.w, g.h * 0.5, 0, 0, c.width, c.height);
    return c;
  }
  // Idioma: si ya se leyó mientras se reconocía la carta (franja del número), se usa al tiro.
  // Si no, lee la mitad de abajo hasta 6 veces mientras la carta siga en el marco; basta una lectura clara
  // (el clasificador ya exige 2 palabras propias del idioma y ventaja sobre el segundo).
  // Mientras se lee el idioma, el marco se pone celeste y pide dejar la carta; al leerlo suena un "tin" corto.
  const HINT = 'Carta dentro del marco, con buena luz';
  function langWait(on) {
    guide.classList.toggle('lang', on);
    $('hint').textContent = on ? 'Leyendo idioma… deja la carta' : HINT;
  }
  function detectLang(item) {
    item.langPending = true;
    const now = langFor(accQ);
    if (now) { setLang(item, now); return; }
    item.langNote = 'Detectando idioma…'; if (last === item) $('lNote').textContent = item.langNote;
    langWait(true); item.langWaiting = true;
    // Las lecturas las hace el lector en sus turnos (readTextAsync); aquí solo se espera hasta 15 s.
    const t0 = Date.now();
    const iv = setInterval(() => {
      if (!item.langPending || last !== item) { clearInterval(iv); item.langPending = false; if (last === item || !last || !last.langPending) langWait(false); return; }
      const l = langFor(accQ); if (l) { clearInterval(iv); setLang(item, l); return; }
      // Sacaron la carta (marco vacío u otra carta distinta) antes de leer el idioma: queda el de la carta anterior.
      const gone = emptySeen || (lastQ && accQ && dotq(lastQ, accQ) < 0.6);
      if (gone || Date.now() - t0 > 15000) {
        clearInterval(iv); langWait(false); item.langPending = false;
        const nm = S.LANGS[item.lang]?.n || item.lang;
        item.langNote = gone ? `Sacaste la carta antes de leer el idioma: quedó en ${nm}, revísalo.` : 'No pude leer el idioma: revísalo.';
        if (last === item) renderLast(item.langNote);
      }
    }, 300);
  }

  // Precio de mercado de TCGplayer de la variante y el precio final con la regla de la tienda.
  const money = n => 'US$' + n.toFixed(2);
  // Solo el precio de mercado de TCGplayer de la variante (sin la regla de precios de eBay).
  function priceText(el, base) {
    el.replaceChildren();
    if (!base) { el.textContent = 'Sin precio de mercado en TCGplayer'; return; }
    el.append('Mercado TCGplayer ');
    const b = document.createElement('b'); b.textContent = money(base); el.append(b);
  }
  function showPrice(item) {
    const el = $('lPrice'), set = byK[item.k], key = item.k + item.num + item.v + item.lang + (item.ctx ? item.ctx.mode + item.ctx.cond : '');
    if (el.dataset.key === key && el.textContent) return;
    el.dataset.key = key; el.textContent = 'Buscando precio…';
    S.priceFor(set, item.num, item.v).then(({ base }) => {
      if (el.dataset.key !== key) return;
      priceText(el, base);
      if (item.ctx && item.ctx.mode === 'buy') {
        const line = state.buy.lines[keyOf(item.k, item.num, item.v, item.lang, item.ctx)];
        if (line) { line.usd = base || 0; save(); }
        loadRate().then(() => { if (el.dataset.key !== key || !base) return; const u = unitValue({ usd: base, lang: item.lang, cond: item.ctx.cond }); el.append(' · oferta '); const b = document.createElement('b'); b.textContent = clp(u.offer); el.append(b); });
      }
    })
      .catch(() => { if (el.dataset.key === key) el.textContent = 'Precio no disponible (¿sin internet?)'; });
  }
  // Lista de cartas parecidas: corrige la última aceptada ("¿No es esta?") o agrega una que no se reconoció ("Elegir").
  function openAlts(list, replace) {
    const box = $('altList'); box.replaceChildren();
    $('altTitle').textContent = replace ? '¿Cuál era? Toca la carta correcta' : 'Cartas parecidas a la del marco';
    if (!list.length) { const p = document.createElement('p'); p.className = 'altEmpty'; p.textContent = 'Pon la carta dentro del marco y vuelve a tocar Elegir.'; box.append(p); }
    for (const a of list) {
      const [k, num] = a.id, cr = row(k, num), set = byK[k];
      const b = document.createElement('button'); b.type = 'button'; b.className = 'alt';
      const im = document.createElement('img'); im.src = img(k, num, false); im.alt = ''; im.loading = 'lazy';
      const t = document.createElement('span');
      const n1 = document.createElement('b'); n1.textContent = names(cr, curLang()) || num;
      const n2 = document.createElement('small'); n2.textContent = [set ? set.c || set.n : k, S.numFmt(set || {}, num), cr ? cr[2] : ''].filter(Boolean).join(' · ');
      t.append(n1, n2); b.append(im, t);
      b.onclick = () => {
        if (replace && last) { add(last.k, last.num, last.v, last.lang, -1, last.ctx); if (last.i >= 0) confus.set(last.i, a.i); last = null; }
        accept({ ...a, alts: [] }); lastAccepted = a.i; hideSugg(); closeAlts();
      };
      box.append(b);
    }
    $('alts').hidden = false;
  }
  // Correcciones de esta sesión: si la app confunde A con B y el usuario corrige, la próxima vez que vea A
  // con B muy cerca entre las parecidas, toma B (así no vuelve a contar la equivocada con la carta aún en el marco).
  const confus = new Map();
  function remap(r) {
    const to = r && confus.get(r.i); if (to === undefined) return r;
    const a = (r.alts || []).find(x => x.i === to);
    return a && r.score - a.score < 0.12 ? { ...r, i: a.i, id: a.id } : r;
  }
  function closeAlts() { $('alts').hidden = true; }
  $('altClose').onclick = closeAlts;
  $('lFix').onclick = () => { if (last && last.alts) openAlts(last.alts, true); };
  $('btnPick').onclick = () => openAlts(live && live.alts && live.score > 0.15 ? live.alts : [], false);

  $('lPlus').onclick = () => { if (last) { add(last.k, last.num, last.v, last.lang, 1, last.ctx); renderLast($('lNote').textContent); } };
  $('lMinus').onclick = () => { if (last) { add(last.k, last.num, last.v, last.lang, -1, last.ctx); renderLast($('lNote').textContent); } };

  async function askClaude(item) {
    const c = cropRect(), big = document.createElement('canvas');
    big.width = 630; big.height = 880;
    big.getContext('2d').drawImage(video, c.x, c.y, c.w, c.h, 0, 0, 630, 880);
    const b64 = big.toDataURL('image/jpeg', 0.85).split(',')[1];
    const cr = row(item.k, item.num);
    renderLast('Revisando el brillo con Claude…');
    const prompt = `This photo shows the Pokémon TCG card "${cr ? cr[1] : ''}" (rarity: ${cr ? cr[2] : 'unknown'}). Report only what shines (holographic foil: rainbow sheen, sparkle) in the reflections:\n- artwork_foil: true if the illustration itself, inside the artwork window, has foil.\n- body_foil: true if the card face outside the artwork (background, attack and text area) has foil. Ignore a plain silver or yellow border.\n- pattern: "pokeball", "masterball" or "energy" if the foil shows that repeating pattern, otherwise "none".\nReply with only JSON: {"artwork_foil":false,"body_foil":true,"pattern":"none"}`;
    try {
      const r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': state.cfg.keyAnt, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
        body: JSON.stringify({ model: 'claude-haiku-5-5', max_tokens: 120, messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: b64 } }, { type: 'text', text: prompt }] }] })
      });
      if (!r.ok) throw new Error(r.status === 401 ? 'clave inválida' : 'error ' + r.status);
      const j = await r.json();
      const txt = (j.content || []).map(x => x.text || '').join('');
      const obs = JSON.parse(txt.slice(txt.indexOf('{'), txt.lastIndexOf('}') + 1));
      const nv = decide(item.vs, obs);
      if (last === item) { setVariant(nv); renderLast(''); }
      else if (nv !== item.v) { add(item.k, item.num, item.v, item.lang, -1, item.ctx); add(item.k, item.num, nv, item.lang, 1, item.ctx); item.v = nv; }
    } catch (e) { if (last === item) renderLast('Claude no respondió (' + e.message + '). Revisa la variante.'); }
  }


  // ---------- compra de colecciones ----------
  const COND_N = { NM: 'Near Mint', LP: 'Lightly Played', MP: 'Moderately Played', HP: 'Heavily Played', DMG: 'Dañada' };
  const clp = n => '$' + Math.round(n).toLocaleString('es-CL');
  let rate = { v: 0, src: '' };
  // Dólar del día (mindicador.cl, dólar observado del Banco Central). Si no hay internet, el último guardado o el manual.
  async function loadRate() {
    const b = state.cfg.buy;
    if (!b.rateAuto && b.rate > 0) { rate = { v: b.rate, src: 'manual' }; return rate; }
    const c = state.rateCache;
    if (c && Date.now() - c.t < 6 * 3600e3) { rate = { v: c.v, src: 'Banco Central · ' + c.d }; return rate; }
    try {
      const j = await (await fetch('https://mindicador.cl/api/dolar')).json();
      const it = j.serie && j.serie[0];
      if (!it || !(it.valor > 0)) throw 0;
      state.rateCache = { v: it.valor, d: String(it.fecha).slice(0, 10), t: Date.now() }; save();
      rate = { v: it.valor, src: 'Banco Central · ' + state.rateCache.d };
    } catch (e) {
      if (c) rate = { v: c.v, src: 'guardado · ' + c.d };
      else if (b.rate > 0) rate = { v: b.rate, src: 'manual' };
      else rate = { v: 0, src: '' };
    }
    return rate;
  }
  // Valor de mercado ajustado (idioma y estado) y oferta por unidad, según los tramos de la tienda.
  function unitValue(x) {
    const b = state.cfg.buy;
    if (x.bulk) return { usd: 0, mkt: 0, offer: +x.each || 0, tier: -1 };
    if (x.manual > 0) return { usd: 0, mkt: x.manual / ((b.tiers.find(t => t.kind === 'pct') || { val: 50 }).val / 100), offer: x.manual, tier: -2 };
    if (!(x.usd > 0)) return { usd: 0, mkt: 0, offer: 0, tier: -3 };
    const usd = x.usd * (b.langAdj ? (S.LANGS[x.lang]?.disc ?? 1) : 1) * ((b.conds[x.cond] ?? 100) / 100);
    const ti = Math.max(0, b.tiers.findIndex(t => usd < t.max)), t = b.tiers[ti] || b.tiers[b.tiers.length - 1];
    const mkt = usd * rate.v;
    return { usd, mkt, offer: t.kind === 'fix' ? +t.val : mkt * t.val / 100, tier: ti };
  }
  function buyLines() { return Object.entries(state.buy.lines).map(([id, x]) => ({ id, ...x })); }
  function buyTotals() {
    let n = 0, mkt = 0, offer = 0, missing = 0, sOffer = 0;
    for (const x of buyLines()) { const u = unitValue(x); n += x.qty; mkt += u.mkt * x.qty; offer += u.offer * x.qty; if (!x.bulk && u.mkt) sOffer += u.offer * x.qty; if (!x.bulk && !(x.usd > 0) && !(x.manual > 0) && x.usd !== undefined) missing += x.qty; }
    return { n, mkt, offer: Math.round(offer), missing, sOffer };
  }
  const roundOffer = n => n >= 10000 ? Math.round(n / 1000) * 1000 : Math.round(n / 100) * 100;
  function moveCond(x, nc) {
    const it = state.buy.lines[x.id]; if (!it) return;
    delete state.buy.lines[x.id];
    const c = { mode: 'buy', cond: nc }, id = keyOf(x.k, x.num, x.v, x.lang, c), cur = state.buy.lines[id];
    if (cur) cur.qty += it.qty; else state.buy.lines[id] = Object.assign(it, { cond: nc });
    save(); renderBuy();
  }
  async function renderBuy() {
    await loadRate();
    $('rateInfo').textContent = rate.v ? `Dólar ${clp(rate.v)} (${rate.src})` : 'Sin tipo de cambio: escribe el valor del dólar en Ajustes → Compra.';
    const list = buyLines().sort((a, b) => (b.bulk ? 1 : 0) - (a.bulk ? 1 : 0) || a.ts - b.ts);
    const box = $('buyList'); box.replaceChildren();
    $('buyEmpty').hidden = list.length > 0;
    for (const x of list) {
      const el = document.createElement('div'); el.className = 'it';
      const info = document.createElement('div');
      const n = document.createElement('div'); n.className = 'itn';
      const m = document.createElement('div'); m.className = 'itm';
      const pr = document.createElement('div'); pr.className = 'itp';
      if (x.bulk) {
        const ic = document.createElement('div'); ic.className = 'bulkIc'; ic.textContent = 'BULK'; el.append(ic);
        n.textContent = x.label || 'Cartas sin escanear'; m.textContent = `${clp(+x.each)} c/u`;
        info.append(n, m, pr);
      } else {
        const cr = row(x.k, x.num), set = byK[x.k];
        const im = document.createElement('img'); im.loading = 'lazy'; im.src = img(x.k, x.num, false); im.alt = ''; el.append(im);
        n.textContent = names(cr, x.lang) || x.num;
        m.textContent = [set ? set.c || set.n : x.k, S.numFmt(set || {}, x.num), S.vLabel(x.v), x.lang !== 'en' ? S.LANGS[x.lang]?.n : ''].filter(Boolean).join(' · ');
        const cs = document.createElement('select'); cs.className = 'cond'; cs.setAttribute('aria-label', 'Estado');
        for (const c of Object.keys(state.cfg.buy.conds)) cs.add(new Option(c, c));
        cs.value = x.cond; cs.onchange = () => moveCond(x, cs.value);
        const tags = document.createElement('div'); tags.className = 'tags'; tags.append(cs);
        info.append(n, m, tags, pr);
        if (x.usd === undefined) queuePrice(() => S.priceFor(set, x.num, x.v).then(({ base }) => { const it = state.buy.lines[x.id]; if (it) { it.usd = base || 0; save(); paintLine(pr, { ...x, usd: it.usd }); renderBuyTotals(); } }).catch(() => {}));
      }
      paintLine(pr, x);
      const qd = document.createElement('div'); qd.className = 'itq';
      const mi = document.createElement('button'); mi.className = 'qb'; mi.textContent = '−'; mi.setAttribute('aria-label', 'Quitar una');
      const o = document.createElement('output'); o.textContent = x.qty;
      const pl = document.createElement('button'); pl.className = 'qb'; pl.textContent = '+'; pl.setAttribute('aria-label', 'Sumar una');
      const bump = d => { const it = state.buy.lines[x.id]; if (!it) return; it.qty += d; if (it.qty <= 0) delete state.buy.lines[x.id]; save(); updCount(); renderBuy(); };
      mi.onclick = () => bump(-1); pl.onclick = () => bump(1);
      qd.append(mi, o, pl);
      el.append(info, qd); box.append(el);
    }
    renderBuyTotals();
    renderHistory();
  }
  function paintLine(pr, x) {
    pr.replaceChildren();
    const u = unitValue(x);
    if (!x.bulk && x.usd === undefined) { pr.textContent = 'Buscando precio…'; return; }
    if (u.tier === -3) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'lFix'; b.textContent = 'Sin precio: poner oferta a mano';
      b.onclick = () => { const v = prompt('Oferta por unidad en pesos:', ''); const n = parseInt(String(v || '').replace(/\D/g, '')); if (n > 0) { state.buy.lines[x.id].manual = n; save(); renderBuy(); } };
      pr.append(b); return;
    }
    const each = x.qty > 1 ? ` (${clp(u.offer)} c/u)` : '';
    pr.append(x.bulk || u.tier === -2 ? 'Oferta ' : `Mercado ${clp(u.mkt)} · oferta `);
    const b = document.createElement('b'); b.textContent = clp(u.offer * x.qty); pr.append(b, each);
  }
  function renderBuyTotals() {
    const t = buyTotals();
    $('buySum').textContent = t.n ? `${t.n} cartas · mercado ${clp(t.mkt)}` : '';
    $('buyOffer').textContent = clp(t.offer);
    $('buyMkt').textContent = clp(t.mkt);
    $('buyPct').textContent = t.mkt ? `Las cartas escaneadas: ${Math.round(t.sOffer / t.mkt * 100)}% de su valor de mercado.` : '';
    $('buyMissing').hidden = !t.missing; $('buyMissing').textContent = `${t.missing} carta(s) sin precio de mercado: ponles oferta a mano o quedan en $0.`;
    $('buyPaid').placeholder = clp(roundOffer(t.offer)).slice(1);
    $('btnBuyDone').disabled = !t.n;
  }
  $('btnBulk').onclick = () => {
    const q = parseInt(String(prompt('¿Cuántas cartas bulk (sin escanear)?', '') || '').replace(/\D/g, ''));
    if (!(q > 0)) return;
    const t0 = state.cfg.buy.tiers[0], def = t0 && t0.kind === 'fix' ? t0.val : 10;
    const e = parseInt(String(prompt('Pago por carta en pesos:', def) || '').replace(/\D/g, ''));
    if (!(e >= 0)) return;
    const label = (prompt('Descripción (opcional), por ejemplo "Comunes borde gris":', '') || '').trim();
    state.buy.lines['bulk|' + Date.now()] = { bulk: true, qty: q, each: e, label: label || 'Cartas bulk sin escanear', ts: Date.now() };
    save(); updCount(); renderBuy();
  };
  $('buySeller').oninput = () => { state.buy.seller = $('buySeller').value; save(); };
  $('buyPay').onchange = () => { state.buy.pay = $('buyPay').value; save(); };
  $('buyPaid').oninput = () => { state.buy.paid = $('buyPaid').value; save(); };
  $('btnBuyClear').onclick = () => {
    if (!confirm('¿Descartar la compra en curso? Se borran sus cartas (no toca el inventario).')) return;
    const prev = JSON.parse(JSON.stringify(state.buy));
    state.buy.lines = {}; state.buy.seller = ''; state.buy.paid = ''; save(); updCount(); renderBuy(); fillBuyForm();
    toast('Compra descartada.', () => { state.buy = prev; save(); updCount(); renderBuy(); fillBuyForm(); });
  };
  function fillBuyForm() { $('buySeller').value = state.buy.seller || ''; $('buyPay').value = state.buy.pay || 'Efectivo'; $('buyPaid').value = state.buy.paid || ''; }
  $('btnBuyDone').onclick = async () => {
    await loadRate();
    const t = buyTotals(), lines = buyLines();
    if (!t.n) return;
    const paid = parseInt(String($('buyPaid').value).replace(/\D/g, '')) || roundOffer(t.offer);
    if (!confirm(`¿Cerrar la compra por ${clp(paid)}? Las cartas escaneadas pasan a "Por subir a eBay" y se guarda el comprobante.`)) return;
    // El costo pagado se reparte entre las líneas según su oferta (queda guardado para calcular ganancias).
    const k = t.offer > 0 ? paid / t.offer : 0;
    const n = (state.purchases.reduce((a, p) => Math.max(a, p.n || 0), 0)) + 1;
    const rec = { n, date: new Date().toISOString(), seller: state.buy.seller || '', pay: state.buy.pay || '', paid, offer: t.offer, mkt: Math.round(t.mkt), rate: rate.v, cards: t.n, lines: lines.map(x => { const u = unitValue(x); return { k: x.k, num: x.num, v: x.v, lang: x.lang, cond: x.cond, qty: x.qty, bulk: !!x.bulk, label: x.label, usd: x.usd || 0, mkt: Math.round(u.mkt), offer: Math.round(u.offer), fix: !x.bulk && (state.cfg.buy.tiers[u.tier] || {}).kind === 'fix', cost: Math.round(u.offer * k) }; }) };
    for (const x of lines) if (!x.bulk) add(x.k, x.num, x.v, x.lang, x.qty, INV);
    state.purchases.unshift(rec);
    state.buy.lines = {}; state.buy.seller = ''; state.buy.paid = ''; save(); updCount(); fillBuyForm(); renderBuy();
    if (last && last.ctx.mode === 'buy') { last = null; renderLast(''); }
    await shareReceipt(rec);
  };
  function renderHistory() {
    const box = $('buyHist'); box.replaceChildren();
    $('buyHistWrap').hidden = !state.purchases.length;
    for (const p of state.purchases.slice(0, 20)) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'hist';
      const d = new Date(p.date);
      b.innerHTML = '<span></span><b></b>';
      b.firstChild.textContent = `#${String(p.n).padStart(4, '0')} · ${d.toLocaleDateString('es-CL')} · ${p.seller || 'Sin nombre'} · ${p.cards} cartas`;
      b.lastChild.textContent = clp(p.paid);
      b.onclick = () => shareReceipt(p);
      box.append(b);
    }
  }
  // Comprobante de compra como imagen (para mandar por WhatsApp o guardar).
  async function shareReceipt(p) {
    const st = state.cfg.store, W = 1080, pad = 64;
    const rows = [];
    let lowQ = 0, lowT = 0;
    for (const x of p.lines) {
      if (x.bulk) { rows.push([`${x.qty} × ${x.label || 'cartas bulk'}`, `${clp(x.offer)} c/u · sin escanear`, clp(x.offer * x.qty)]); continue; }
      if (x.fix) { lowQ += x.qty; lowT += x.offer * x.qty; continue; }
      const cr = row(x.k, x.num), set = byK[x.k];
      rows.push([`${x.qty} × ${names(cr, x.lang) || x.num} ${set ? (set.c || '') + ' ' + S.numFmt(set, x.num) : ''}`, `${S.vLabel(x.v)} · ${x.cond}${x.lang !== 'en' ? ' · ' + (S.LANGS[x.lang]?.n || '') : ''}`, clp(x.offer * x.qty)]);
    }
    if (lowQ) rows.unshift([`${lowQ} × cartas de bajo valor`, 'Escaneadas, precio fijo por carta', clp(lowT)]);
    const H = 520 + rows.length * 92 + 260;
    const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#e50314'; g.fillRect(0, 0, W, 190);
    g.fillStyle = '#fff'; g.font = '900 56px Archivo, sans-serif'; g.fillText(st.name || 'Tienda', pad, 100);
    g.font = '500 30px Inter, sans-serif'; g.fillText([st.rut ? 'RUT ' + st.rut : '', st.contact].filter(Boolean).join(' · '), pad, 150);
    g.fillStyle = '#1a1a1d'; g.font = '800 44px Archivo, sans-serif'; g.fillText('Comprobante de compra de cartas', pad, 275);
    g.font = '500 30px Inter, sans-serif'; g.fillStyle = '#6b6b73';
    const d = new Date(p.date);
    g.fillText(`N° ${String(p.n).padStart(4, '0')} · ${d.toLocaleDateString('es-CL')} ${d.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' })}`, pad, 330);
    g.fillText(`Vendedor: ${p.seller || '—'} · Pago: ${p.pay || '—'}`, pad, 375);
    g.fillText(`${p.cards} cartas · dólar ${clp(p.rate)}`, pad, 420);
    let y = 500;
    g.strokeStyle = '#ececef'; g.lineWidth = 2;
    for (const [a, b2, v] of rows) {
      g.beginPath(); g.moveTo(pad, y - 40); g.lineTo(W - pad, y - 40); g.stroke();
      g.fillStyle = '#1a1a1d'; g.font = '600 32px Inter, sans-serif'; g.fillText(fit(g, a, W - pad * 2 - 220), pad, y);
      g.fillStyle = '#6b6b73'; g.font = '500 26px Inter, sans-serif'; g.fillText(fit(g, b2, W - pad * 2 - 220), pad, y + 36);
      g.fillStyle = '#1a1a1d'; g.font = '700 32px Inter, sans-serif'; g.textAlign = 'right'; g.fillText(v, W - pad, y); g.textAlign = 'left';
      y += 92;
    }
    g.fillStyle = '#fde6e7'; g.fillRect(0, y, W, 150);
    g.fillStyle = '#1a1a1d'; g.font = '800 40px Archivo, sans-serif'; g.fillText('Total pagado', pad, y + 92);
    g.fillStyle = '#e50314'; g.font = '900 56px Archivo, sans-serif'; g.textAlign = 'right'; g.fillText(clp(p.paid), W - pad, y + 96); g.textAlign = 'left';
    g.fillStyle = '#6b6b73'; g.font = '500 24px Inter, sans-serif'; g.fillText('Compra de cartas usadas entre particulares. Valores de referencia: TCGplayer.', pad, y + 210);
    const blob = await new Promise(r => c.toBlob(r, 'image/png'));
    const name = `compra-${String(p.n).padStart(4, '0')}.png`;
    const file = new File([blob], name, { type: 'image/png' });
    try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: 'Comprobante de compra' }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  function fit(g, t, w) { if (g.measureText(t).width <= w) return t; while (t.length > 3 && g.measureText(t + '…').width > w) t = t.slice(0, -1); return t + '…'; }

  // ---------- toast ----------
  function toast(msg, undo) {
    $('tMsg').textContent = msg; $('toast').hidden = false; $('tUndo').hidden = !undo;
    $('tUndo').onclick = () => { $('toast').hidden = true; undo && undo(); };
    clearTimeout(toastT); toastT = setTimeout(() => $('toast').hidden = true, 5000);
  }
  function updCount() {
    if (state.sess.mode === 'buy') { const n = Object.values(state.buy.lines).reduce((a, x) => a + x.qty, 0); $('count').textContent = 'Compra: ' + n + (n === 1 ? ' carta' : ' cartas'); return; }
    const n = Object.values(state.items).reduce((a, x) => a + x.qty, 0);
    $('count').textContent = n === 1 ? '1 pendiente' : n + ' pendientes';
  }

  // ---------- inventario ----------
  function itemsList() { return Object.entries(state.items).map(([id, x]) => ({ id, ...x })); }
  function renderInv() {
    const q = S.normT($('invSearch').value);
    const order = k => { const i = SETS.findIndex(s => s.k === k); return i < 0 ? 999 : i; };
    const list = itemsList().filter(x => {
      if (!q) return true; const cr = row(x.k, x.num), s = byK[x.k];
      return S.normT((cr ? cr[1] + names(cr, x.lang) : '') + (s ? s.n + s.c : '')).includes(q);
    }).sort((a, b) => order(a.k) - order(b.k) || (parseInt(a.num) || 0) - (parseInt(b.num) || 0));
    const units = itemsList().reduce((a, x) => a + x.qty, 0);
    $('invSum').textContent = units ? `${units} cartas · ${itemsList().length} líneas` : '';
    $('invEmpty').hidden = list.length > 0;
    const box = $('invList'); box.replaceChildren();
    let g = null, gk = '';
    for (const x of list) {
      if (x.k !== gk) { gk = x.k; g = document.createElement('div'); g.className = 'grp'; const h = document.createElement('h4'); h.textContent = byK[x.k] ? byK[x.k].n + (byK[x.k].c ? ' (' + byK[x.k].c + ')' : '') : x.k; g.append(h); box.append(g); }
      const cr = row(x.k, x.num), set = byK[x.k];
      const el = document.createElement('div'); el.className = 'it';
      const im = document.createElement('img'); im.loading = 'lazy'; im.src = img(x.k, x.num, false); im.alt = '';
      const info = document.createElement('div');
      const n = document.createElement('div'); n.className = 'itn'; n.textContent = names(cr, x.lang) || x.num;
      const m = document.createElement('div'); m.className = 'itm'; m.textContent = [S.numFmt(set || {}, x.num), cr ? cr[2] : ''].filter(Boolean).join(' · ');
      const tags = document.createElement('div'); tags.className = 'tags';
      const t1 = document.createElement('span'); t1.className = 'tag' + (x.v.startsWith('reverse') ? ' r' : ''); t1.textContent = S.vLabel(x.v); tags.append(t1);
      if (x.lang !== 'en') { const t2 = document.createElement('span'); t2.className = 'tag l'; t2.textContent = S.LANGS[x.lang]?.n || x.lang; tags.append(t2); }
      const pr = document.createElement('div'); pr.className = 'itp';
      info.append(n, m, tags, pr);
      queuePrice(() => S.priceFor(set, x.num, x.v).then(({ base }) => { if (pr.isConnected) priceText(pr, base); }).catch(() => {}));
      const qd = document.createElement('div'); qd.className = 'itq';
      const mi = document.createElement('button'); mi.className = 'qb'; mi.textContent = '−'; mi.setAttribute('aria-label', 'Quitar una');
      const o = document.createElement('output'); o.textContent = x.qty;
      const pl = document.createElement('button'); pl.className = 'qb'; pl.textContent = '+'; pl.setAttribute('aria-label', 'Sumar una');
      mi.onclick = () => { add(x.k, x.num, x.v, x.lang, -1, INV); renderInv(); };
      pl.onclick = () => { add(x.k, x.num, x.v, x.lang, 1, INV); renderInv(); };
      qd.append(mi, o, pl);
      el.append(im, info, qd); g.append(el);
    }
  }
  $('invSearch').oninput = renderInv;
  const pq = []; let pRun = 0;
  function queuePrice(fn) { pq.push(fn); pump(); }
  function pump() { while (pRun < 4 && pq.length) { pRun++; pq.shift()().finally(() => { pRun--; pump(); }); } }
  function download(name, text, type) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: type || 'text/csv;charset=utf-8' }));
    a.download = name; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  const stamp = () => new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  $('btnScansCsv').onclick = () => {
    const rows = itemsList().map(x => { const cr = row(x.k, x.num), s = byK[x.k]; return { Edicion: s ? s.n : x.k, Codigo: s ? s.c : '', Numero: S.numFmt(s || {}, x.num), Carta: cr ? cr[1] : '', Rareza: cr ? cr[2] : '', Variante: S.vLabel(x.v), Idioma: S.LANGS[x.lang]?.n || x.lang, Cantidad: x.qty }; });
    download(`escaneos-${stamp()}.csv`, S.toCSV(['Edicion', 'Codigo', 'Numero', 'Carta', 'Rareza', 'Variante', 'Idioma', 'Cantidad'], rows));
  };
  $('btnBackup').onclick = () => download(`respaldo-unboxing-${stamp()}.json`, JSON.stringify({ app: 'utcg', v: 1, items: state.items, cfg: Object.assign({}, state.cfg, { keyAnt: '', keyPtcg: '' }) }), 'application/json');
  $('fRestore').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try { const j = JSON.parse(await f.text()); if (j.app !== 'utcg' || !j.items) throw 0; if (!confirm('¿Reemplazar las cartas pendientes por las del respaldo?')) return; state.items = j.items; save(); updCount(); renderInv(); toast('Respaldo restaurado'); }
    catch (err) { toast('Ese archivo no es un respaldo de esta app.'); }
  };

  // ---------- eBay ----------
  function info(id, msg, cls) { const e = $(id); e.textContent = msg; e.className = 'info' + (cls ? ' ' + cls : ''); }
  $('fReport').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try {
      report = S.parseReport(await f.text(), SETS);
      info('repInfo', `Leí ${report.listings.length} publicaciones (${report.ok} de Pick Your Card, ${report.withVars} con variantes).` + (report.ok ? '' : ' No reconocí ninguna publicación Pick Your Card: revisa que sea el informe correcto.'), report.ok ? 'ok' : 'err');
    } catch (err) { report = null; info('repInfo', err.message, 'err'); }
  };
  // Normal y Holo van a la misma variante de la publicación de la edición: se suman en una sola línea.
  function mergeMain(items) {
    const m = new Map();
    for (const x of items) {
      const g = S.vGroup(x.v), key = [x.k, S.normN(x.num), x.lang, g].join('|'), cur = m.get(key);
      if (!cur || g) { if (!cur) m.set(key, { ...x }); else cur.qty += x.qty; continue; }
      cur.qty += x.qty;
    }
    return [...m.values()];
  }
  $('btnCalc').onclick = async () => {
    const items = itemsList();
    if (!items.length) { info('calcInfo', 'No hay cartas pendientes.', 'err'); return; }
    if (!report && !confirm('No subiste el informe de eBay. Sin él, el stock que se publica es solo lo escaneado y puede pisar ventas. ¿Seguir igual?')) return;
    info('calcInfo', 'Buscando precios…'); $('btnCalc').disabled = true;
    try {
      planRes = await S.plan(mergeMain(items).map(x => { const cr = row(x.k, x.num); return { k: x.k, num: x.num, name: cr ? cr[1] : x.num, rar: cr ? cr[2] : '', variant: x.v, lang: x.lang, qty: x.qty, img: img(x.k, x.num, true) }; }), report, SETS, { ptcgKey: state.cfg.keyPtcg });
      renderPlan();
      $('btnCsv').disabled = false; $('btnDone').disabled = false;
    } catch (err) { info('calcInfo', 'No se pudieron calcular: ' + err.message, 'err'); }
    $('btnCalc').disabled = false;
  };
  function renderPlan() {
    const rs = planRes.rows;
    const nl = new Set(rs.filter(r => r.isNewListing).map(r => S.title(r.set, r.it.lang, r.group)));
    info('calcInfo', `${rs.length} cartas: ${rs.filter(r => !r.isNewListing).length} en publicaciones existentes` + (nl.size ? `, ${rs.filter(r => r.isNewListing).length} en ${nl.size} publicación(es) nueva(s)` : '') + (planRes.warn.length ? '. ' + planRes.warn.join(' ') : '.'), planRes.warn.length ? 'err' : 'ok');
    const t = document.createElement('table'); t.className = 'tbl';
    t.innerHTML = '<thead><tr><th>Carta</th><th class="n">Stock</th><th class="n">Mercado</th><th class="n">Precio</th></tr></thead>';
    const tb = document.createElement('tbody');
    for (const r of rs) {
      const tr = document.createElement('tr');
      const a = document.createElement('td'); a.textContent = `${r.it.name} ${S.numFmt(r.set, r.it.num)} · ${S.vLabel(r.it.variant)}${r.it.lang !== 'en' ? ' · ' + S.LANGS[r.it.lang].n : ''}${r.isNewListing ? ' (nueva publicación)' : r.isNewVar ? ' (variante nueva)' : ''}`;
      const b = document.createElement('td'); b.className = 'n'; b.textContent = `${r.cur} → ${r.cur + r.it.qty}`;
      const c = document.createElement('td'); c.className = 'n'; c.textContent = r.base ? '$' + r.base.toFixed(2) : '—';
      const d = document.createElement('td'); d.className = 'n'; d.textContent = '$' + r.price.toFixed(2);
      tr.append(a, b, c, d); tb.append(tr);
    }
    t.append(tb); $('changes').replaceChildren(t);
  }
  $('btnCsv').onclick = () => {
    if (!planRes) return;
    download(`ebay-pick-your-card-${stamp()}.csv`, S.buildCSV(planRes, { live: state.cfg.live, ship: state.cfg.ship, ret: state.cfg.ret, pay: state.cfg.pay, city: state.cfg.city }));
  };
  $('btnDone').onclick = () => {
    if (!confirm('¿Ya subiste el CSV a eBay y salió bien? Las cartas pendientes se van a vaciar (puedes descargar un respaldo antes).')) return;
    state.items = {}; save(); updCount(); planRes = null; $('changes').replaceChildren(); info('calcInfo', 'Pendientes vaciados. Para la próxima tanda, descarga un informe nuevo de eBay.', 'ok');
    $('btnCsv').disabled = true; $('btnDone').disabled = true; last = null; renderLast('');
  };

  // ---------- ajustes ----------
  function bindCfg() {
    const c = state.cfg;
    const bind = (id, key, kind) => { const e = $(id); if (kind === 'chk') { e.checked = !!c[key]; e.onchange = () => { c[key] = e.checked; save(); }; } else { e.value = c[key] ?? ''; e.onchange = () => { c[key] = kind === 'num' ? parseFloat(e.value) : e.value.trim(); save(); }; } };
    bind('thr', 'thr', 'num'); bind('optScore', 'score', 'chk'); bind('optSound', 'sound', 'chk'); bind('optVib', 'vib', 'chk');
    bind('keyAnt', 'keyAnt'); bind('esAs', 'esAs');
    $('optReadName').checked = c.readName; $('optReadName').onchange = () => { c.readName = $('optReadName').checked; save(); if (c.readName) preloadOCR(); }; bind('polShip', 'ship'); bind('polRet', 'ret'); bind('polPay', 'pay'); bind('locCity', 'city'); bind('optLive', 'live', 'chk');
    const tv = () => $('thrV').textContent = Math.round(c.thr * 100) + '%'; tv(); $('thr').addEventListener('input', () => { c.thr = parseFloat($('thr').value); tv(); save(); });
    // Tienda
    const st = c.store, sb = (id, key) => { const e = $(id); e.value = st[key] || ''; e.onchange = () => { st[key] = e.value.trim(); save(); }; };
    sb('stName', 'name'); sb('stRut', 'rut'); sb('stContact', 'contact');
    // Compra
    const b = c.buy;
    $('optLangAdj').checked = b.langAdj; $('optLangAdj').onchange = () => { b.langAdj = $('optLangAdj').checked; save(); };
    $('optRateAuto').checked = b.rateAuto; $('optRateAuto').onchange = () => { b.rateAuto = $('optRateAuto').checked; state.rateCache = null; save(); };
    $('rateMan').value = b.rate || ''; $('rateMan').onchange = () => { b.rate = parseFloat(String($('rateMan').value).replace(',', '.')) || 0; save(); };
    renderTiers(); renderConds();
  }
  function renderTiers() {
    const b = state.cfg.buy, box = $('tiers'); box.replaceChildren();
    b.tiers.forEach((t, i) => {
      const r = document.createElement('div'); r.className = 'tier';
      const lo = i ? b.tiers[i - 1].max : 0;
      const l = document.createElement('span'); l.textContent = t.max >= 1e8 ? `Desde US$${lo}` : `US$${lo} a`;
      const mx = document.createElement('input'); mx.inputMode = 'decimal'; mx.value = t.max >= 1e8 ? '' : t.max; mx.hidden = t.max >= 1e8; mx.setAttribute('aria-label', 'Hasta US$');
      mx.onchange = () => { const v = parseFloat(mx.value.replace(',', '.')); if (v > lo) { t.max = v; save(); renderTiers(); } else mx.value = t.max; };
      const k = document.createElement('select'); k.add(new Option('% del mercado', 'pct')); k.add(new Option('$ fijo por carta', 'fix')); k.value = t.kind;
      k.onchange = () => { t.kind = k.value; save(); };
      const v = document.createElement('input'); v.inputMode = 'numeric'; v.value = t.val; v.setAttribute('aria-label', 'Valor');
      v.onchange = () => { t.val = parseFloat(v.value.replace(',', '.')) || 0; save(); };
      r.append(l, mx, k, v); box.append(r);
    });
  }
  function renderConds() {
    const b = state.cfg.buy, box = $('conds'); box.replaceChildren();
    for (const [k, val] of Object.entries(b.conds)) {
      const r = document.createElement('label'); r.className = 'cnd';
      const l = document.createElement('span'); l.textContent = `${k} · ${COND_N[k] || ''}`;
      const v = document.createElement('input'); v.inputMode = 'numeric'; v.value = val;
      v.onchange = () => { b.conds[k] = Math.max(0, Math.min(100, parseFloat(v.value) || 0)); v.value = b.conds[k]; save(); };
      const pc = document.createElement('i'); pc.textContent = '%';
      r.append(l, v, pc); box.append(r);
    }
  }
  function updIdx() {
    fetch('index/meta.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).then(m => info('idxInfo', m ? `Índice: ${m.count.toLocaleString('es-CL')} cartas, preparado el ${String(m.built).slice(0, 10)}.` : 'El índice de imágenes aún no está listo.', m ? 'ok' : 'err')).catch(() => info('idxInfo', 'El índice de imágenes aún no está listo.', 'err'));
  }

  // ---------- actualizar ----------
  $('appVer').textContent = VERSION;
  $('btnUpdate').onclick = async () => {
    const b = $('btnUpdate'); b.disabled = true; info('updInfo', 'Buscando…');
    try {
      const html = await (await fetch('index.html?check=' + Date.now(), { cache: 'no-store' })).text();
      const m = html.match(/app\.js\?v=(\d+)/); const latest = m ? +m[1] : VERSION;
      const n = Object.values(state.items).reduce((a, x) => a + x.qty, 0);
      const keep = n ? ` Tus ${n} cartas pendientes se mantienen.` : '';
      if (latest <= VERSION) { info('updInfo', `Ya tienes la última versión (${VERSION}).` + keep, 'ok'); b.disabled = false; return; }
      info('updInfo', `Actualizando a la versión ${latest}…` + keep, 'ok');
      save();
      const reg = await navigator.serviceWorker?.getRegistration?.();
      if (reg) await reg.update().catch(() => {});
      setTimeout(() => location.reload(), 600);
    } catch (e) { info('updInfo', 'No se pudo revisar (¿sin internet?). Intenta de nuevo.', 'err'); b.disabled = false; }
  };

  // ---------- inicio ----------
  (async () => {
    try { await loadData(); } catch (e) { $('startMsg').textContent = 'No se pudieron cargar los datos de cartas. Revisa tu conexión.'; return; }
    fillSelects(); bindCfg(); fillBuyForm(); updCount(); updIdx();
    if (state.sess.lang === 'auto' || state.cfg.readName) setTimeout(preloadOCR, 1500);
    if (!navigator.mediaDevices?.getUserMedia) $('startMsg').textContent = 'Este navegador no permite usar la cámara aquí. Abre la app en Chrome o Safari.';
  })();
  if ('serviceWorker' in navigator) {
    // Al publicar una versión nueva, el service worker nuevo toma el control y la página se recarga sola una vez.
    const had = !!navigator.serviceWorker.controller; let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !reloaded) { reloaded = true; location.reload(); } });
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => r.update()).catch(() => {});
  }
})();
