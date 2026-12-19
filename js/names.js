/* Índice de nombres de cartas (inglés, español, portugués) para reconocer el nombre leído por OCR,
   tolerando errores de lectura (una o dos letras). */
window.CardNames = (() => {
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z]+/g, ' ').trim();
  // Palabras impresas cerca del nombre que no son nombres.
  const STOP = new Set('basic basico basica stage fase estagio evolves evoluciona evolui from pokemon trainer item supporter stadium tool partidario objeto estadio entrenador treinador apoiador herramienta ferramenta energia energy rule regla regra legend break prism star radiant radiante dentro marco buena luz carta con the and del de la el los ps hp pv pc'.split(' '));
  let tok = null; // token -> Set(índices del índice de imágenes)
  let list = [], cardToks = null; // índice -> listas de palabras de cada nombre
  function build(cards, ids) {
    const at = new Map(ids.map((r, i) => [r[0] + '|' + r[1], i]));
    tok = new Map(); cardToks = new Map();
    for (const [k, rows] of Object.entries(cards)) for (const r of rows) {
      const i = at.get(k + '|' + r[0]); if (i === undefined) continue;
      const lists = [];
      for (const nm of [r[1], r[4], r[5], r[6]]) {
        const ws = norm(nm).split(' ').filter(w => w.length >= 4 && !STOP.has(w));
        if (ws.length) lists.push(ws);
        for (const w of ws) { let s = tok.get(w); if (!s) tok.set(w, s = new Set()); s.add(i); }
      }
      cardToks.set(i, lists);
    }
    list = [...tok.keys()];
  }
  function lev(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i]; let best = i;
      for (let j = 1; j <= b.length; j++) {
        const v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        cur.push(v); if (v < best) best = v;
      }
      if (best > max) return max + 1;
      prev = cur;
    }
    return prev[b.length];
  }
  // Devuelve las cartas cuyo nombre coincide con alguna palabra leída (la de mejor coincidencia).
  function match(text) {
    if (!tok) return null;
    let best = null;
    for (const w of norm(text).split(' ')) {
      if (w.length < 4 || STOP.has(w)) continue;
      const max = w.length >= 8 ? 2 : w.length >= 5 ? 1 : 0;
      if (tok.has(w)) { const d = 0; if (!best || d < best.d || (d === best.d && w.length > best.w.length)) best = { w, t: w, d }; continue; }
      for (const t of list) {
        if (!max || Math.abs(t.length - w.length) > max) continue;
        const d = lev(w, t, max);
        if (d <= max && (!best || d < best.d || (d === best.d && t.length > best.t.length))) best = { w, t, d };
      }
    }
    if (!best) return null;
    // Solo las cartas cuyo nombre completo aparece en lo leído: "Exeggutor" no trae "Alolan Exeggutor ex".
    const read = norm(text).split(' ').filter(w => w.length >= 4);
    const has = t => read.some(w => w === t || (w.length >= 5 && Math.abs(w.length - t.length) <= 1 && lev(w, t, 1) <= 1));
    const all = [...tok.get(best.t)];
    const full = all.filter(i => (cardToks.get(i) || []).some(ws => ws.includes(best.t) && ws.every(t => t === best.t || has(t))));
    return { word: best.w, name: best.t, dist: best.d, idx: full.length ? full : all };
  }
  return { build, match, norm, get ready() { return !!tok; } };
})();
