/* Idiomas, variantes, precios y CSV de eBay (File Exchange / Seller Hub "Cargas"). */
window.Shop = (() => {
  const LANGS = {
    en: { n: 'Inglés', ebay: '', item: 'English', disc: 1 },
    es: { n: 'Español', ebay: 'Spanish', item: 'Spanish', disc: 0.8 },
    la: { n: 'Latinoamérica', ebay: 'Latin America', item: 'Spanish', disc: 0.8 },
    pt: { n: 'Portugués', ebay: 'Portuguese', item: 'Portuguese', disc: 0.5 },
    fr: { n: 'Francés', ebay: 'French', item: 'French', disc: 1 },
    de: { n: 'Alemán', ebay: 'German', item: 'German', disc: 1 },
    it: { n: 'Italiano', ebay: 'Italian', item: 'Italian', disc: 1 },
    ja: { n: 'Japonés', ebay: 'Japanese', item: 'Japanese', disc: 1 }
  };
  const PAT = { pokeball: ['Poké Ball', 'Poke Ball'], masterball: ['Master Ball', 'Master Ball'], energy: ['Energía', 'Energy'], cosmos: ['Cosmos', 'Cosmos'], league: ['Liga', 'League'], rainbow: ['Arcoíris', 'Rainbow'], gold: ['Dorada', 'Gold'], galaxy: ['Galaxia', 'Galaxy'], duskball: ['Dusk Ball', 'Dusk Ball'], loveball: ['Love Ball', 'Love Ball'], friendball: ['Friend Ball', 'Friend Ball'], quickball: ['Quick Ball', 'Quick Ball'] };
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  function vLabel(v) {
    if (v === 'normal') return 'Normal'; if (v === 'holo') return 'Holo'; if (v === 'reverse') return 'Reverse';
    const [a, b] = v.split('-'); const p = PAT[b] ? PAT[b][0] : cap(b || '');
    return (a === 'reverse' ? 'Reverse ' : a === 'holo' ? 'Holo ' : cap(a) + ' ') + p;
  }
  // Grupo de publicación: '' = la publicación normal de la edición.
  function vGroup(v) {
    if (v === 'normal' || v === 'holo') return '';
    if (v === 'reverse') return 'Reverse Holo';
    const [a, b] = v.split('-'); const p = PAT[b] ? PAT[b][1] : cap(b || '');
    return a === 'reverse' ? p + ' Reverse' : p + ' ' + cap(a);
  }
  const normN = n => { const t = String(n ?? '').toUpperCase().replace(/\s/g, ''); const m = t.match(/^([A-Z-]*?)0*(\d+)([A-Z]*)$/); return m ? m[1] + m[2] + m[3] : t; };
  const normT = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/&/g, 'and').replace(/[^a-z0-9]/g, '');
  function numFmt(set, num) { const t = String(num).toUpperCase(); return /^\d+$/.test(t) ? t.padStart(3, '0') + (set.t ? '/' + String(set.t).padStart(3, '0') : '') : t; }
  function varValue(set, card) {
    const name = String(card.name).replace(/\bex\b/g, 'EX').replace(/[=;|]/g, ' ').replace(/\s+/g, ' ').trim();
    const tail = ' ' + numFmt(set, card.num) + (card.rar ? ' ' + card.rar : '');
    return (name.slice(0, Math.max(10, 65 - tail.length)) + tail).slice(0, 65);
  }
  function title(set, lang, group) {
    const l = LANGS[lang]?.ebay || '';
    const tries = [[l, group], [l, group.replace(/ Holo$/, '')]];
    for (const [a, b] of tries) {
      const q = [a, b].filter(Boolean).join(' ');
      const t = `Pokemon TCG ${set.lc}: ${set.ln} - ` + (q ? q + ' - ' : '') + 'Pick Your Card';
      if (t.length <= 80) return t;
    }
    const q = [l, group.replace(/ Holo$/, '')].filter(Boolean).join(' ');
    return (`Pokemon TCG ${set.lc}: ${set.ln.slice(0, Math.max(8, 80 - 33 - q.length))} - ` + (q ? q + ' - ' : '') + 'Pick Your Card').slice(0, 80);
  }
  function finalPrice(base, lang) {
    if (!base || !(base > 0)) return 0.99;
    const p = base * (LANGS[lang]?.disc ?? 1);
    return p <= 0.99 ? 0.99 : Math.round(p * 1.1 * 100) / 100;
  }

  // ---------- CSV ----------
  function parseCSV(text) {
    const rows = []; let row = [], f = '', q = false;
    text = text.replace(/^﻿/, '');
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
      else if (c === '"') q = true;
      else if (c === ',') { row.push(f); f = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
      else f += c;
    }
    if (f || row.length) { row.push(f); rows.push(row); }
    return rows.filter(r => r.some(x => x.trim() !== ''));
  }
  const esc = v => { const s = v == null ? '' : String(v); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const toCSV = (head, rows) => '﻿' + [head, ...rows.map(r => head.map(h => r[h] ?? ''))].map(r => r.map(esc).join(',')).join('\r\n');

  // ---------- Informe de publicaciones activas ----------
  function parseTitle(t, SETS) {
    const m = String(t).match(/Pokemon TCG\s+(\S+?):\s*(.+?)\s+-\s+(?:(.+?)\s+-\s+)?Pick Your Card/i);
    if (!m) return null;
    const lc = m[1].toUpperCase(), ln = normT(m[2]), qual = m[3] || '';
    const cands = SETS.filter(s => s.lc.toUpperCase() === lc);
    const set = cands.find(s => normT(s.ln) === ln) || cands.find(s => ln.startsWith(normT(s.ln))) || (cands.length === 1 ? cands[0] : null);
    if (!set) return null;
    let lang = 'en', rest = qual;
    const langs = Object.entries(LANGS).filter(([, v]) => v.ebay).sort((a, b) => b[1].ebay.length - a[1].ebay.length);
    for (const [k, v] of langs) { const re = new RegExp('\\b' + v.ebay + '\\b', 'i'); if (re.test(rest)) { lang = k; rest = rest.replace(re, '').trim(); break; } }
    rest = rest.replace(/\bPart\s*\d+\b/i, '').trim();
    return { set, lang, group: rest };
  }
  function parseReport(text, SETS) {
    const rows = parseCSV(text);
    const hi = rows.findIndex(r => r.some(c => /^item\s*(number|id)$/i.test(c.trim())));
    if (hi < 0) throw new Error('No encontré la columna "Item number" en el archivo. ¿Es el informe de publicaciones activas?');
    const H = rows[hi].map(c => c.trim());
    const col = re => H.findIndex(h => re.test(h));
    const ci = col(/^item\s*(number|id)$/i), ct = col(/^title$/i), cv = col(/variation/i), cq = col(/available\s*quantity|quantity\s*available|^quantity$/i);
    if (ct < 0 || cq < 0) throw new Error('Faltan las columnas de título o cantidad en el informe.');
    const L = new Map(); let skipped = 0;
    for (const r of rows.slice(hi + 1)) {
      const id = (r[ci] || '').trim(); if (!id) continue;
      let li = L.get(id);
      if (!li) {
        const t = (r[ct] || '').trim(); const p = parseTitle(t, SETS);
        li = { itemId: id, title: t, info: p, attr: '', vars: new Map(), values: [] };
        L.set(id, li); if (!p) skipped++;
      }
      const vd = cv >= 0 ? (r[cv] || '').trim().replace(/^\[|\]$/g, '') : '';
      if (!vd) continue;
      const k = vd.search(/[:=]/); if (k < 0) continue;
      const attr = vd.slice(0, k).trim(), value = vd.slice(k + 1).trim();
      li.attr = li.attr || attr;
      const m = value.match(/([A-Z]*\d+[A-Z]*)\s*\/\s*(\d+)/i);
      const key = m ? normN(m[1]) : normT(value);
      const qty = parseInt(String(r[cq]).replace(/[^\d-]/g, ''), 10) || 0;
      li.vars.set(key, { value, qty }); li.values.push(value);
    }
    const listings = [...L.values()];
    return { listings, ok: listings.filter(l => l.info).length, skipped, withVars: listings.filter(l => l.vars.size).length };
  }

  // ---------- Precios (pokemontcg.io → TCGplayer) ----------
  const priceCache = {};
  async function setPrices(k, apiKey) {
    if (priceCache[k]) return priceCache[k];
    const out = {}; let page = 1, total = 1;
    while ((page - 1) * 250 < total && page <= 4) {
      const r = await fetch(`https://api.pokemontcg.io/v2/cards?q=set.id:${encodeURIComponent(k)}&select=number,tcgplayer&pageSize=250&page=${page}`, { headers: apiKey ? { 'X-Api-Key': apiKey } : {} });
      if (!r.ok) throw new Error('pokemontcg.io respondió ' + r.status);
      const j = await r.json(); total = j.totalCount || 0;
      for (const c of j.data || []) out[normN(c.number)] = c.tcgplayer?.prices || {};
      page++;
    }
    return (priceCache[k] = out);
  }
  function pickPrice(prices, v) {
    if (!prices) return 0;
    const order = v === 'normal' ? ['normal', 'holofoil', 'unlimitedHolofoil'] : v === 'holo' || v.startsWith('holo') ? ['holofoil', 'unlimitedHolofoil', 'normal'] : ['reverseHolofoil', 'holofoil', 'normal'];
    for (const k of order) { const p = prices[k]; if (p && (p.market || p.mid)) return p.market || p.mid; }
    return 0;
  }

  // ---------- Cambios y CSV ----------
  // items: [{k,num,name,rar,variant,lang,qty,img}] ya agrupados.
  async function plan(items, report, SETS, opts) {
    const byK = Object.fromEntries(SETS.map(s => [s.k, s]));
    const g = x => normT(x).replace(/holo$/, '');
    const find = (set, lang, group) => report ? report.listings.find(l => l.info && l.info.set.k === set.k && l.info.lang === lang && g(l.info.group) === g(group)) : null;
    const rows = []; const warn = [];
    for (const it of items) {
      const set = byK[it.k]; if (!set) continue;
      const group = vGroup(it.variant);
      let base = 0;
      try { base = pickPrice((await setPrices(it.k, opts.ptcgKey))[normN(it.num)], it.variant); } catch (e) { warn.push(`Sin precio para ${set.n}: ${e.message}`); }
      const li = find(set, it.lang, group);
      const v = li ? li.vars.get(normN(it.num)) : null;
      rows.push({ it, set, group, base, price: finalPrice(base, it.lang), listing: li, cur: v ? v.qty : 0, value: v ? v.value : varValue(set, it), isNewVar: li && !v, isNewListing: !li });
    }
    return { rows, warn: [...new Set(warn)] };
  }
  const HEAD = ['*Action(SiteID=US|Country=US|Currency=USD|Version=1193)', 'ItemID', '*Category', '*Title', '*ConditionID', 'CD:Card Condition - (ID: 40001)', 'C:Game', 'C:Set', 'C:Language', '*Description', '*Format', '*Duration', '*Location', 'Country', 'ShippingProfileName', 'ReturnProfileName', 'PaymentProfileName', 'Relationship', 'RelationshipDetails', '*Quantity', '*StartPrice', 'PicURL'];
  function buildCSV(p, opts) {
    const A = HEAD[0], out = [];
    const byItem = new Map(), newL = new Map();
    for (const r of p.rows) {
      if (r.listing) { if (!byItem.has(r.listing.itemId)) byItem.set(r.listing.itemId, []); byItem.get(r.listing.itemId).push(r); }
      else { const key = r.set.k + '|' + r.it.lang + '|' + r.group; if (!newL.has(key)) newL.set(key, []); newL.get(key).push(r); }
    }
    for (const [id, rs] of byItem) {
      const li = rs[0].listing, attr = li.attr || rs[0].set.lc;
      const parent = { [A]: 'Revise', ItemID: id };
      if (rs.some(r => r.isNewVar)) parent.RelationshipDetails = attr + '=' + [...new Set([...li.values, ...rs.filter(r => r.isNewVar).map(r => r.value)])].join(';');
      out.push(parent);
      for (const r of rs) out.push({ Relationship: 'Variation', RelationshipDetails: attr + '=' + r.value, '*Quantity': r.cur + r.it.qty, '*StartPrice': r.price.toFixed(2), PicURL: r.isNewVar && r.it.img ? r.value + '=' + r.it.img : '' });
    }
    for (const [, rs] of newL) {
      const s = rs[0].set, lang = rs[0].it.lang, attr = s.lc;
      for (let part = 0; part * 250 < rs.length; part++) {
        const chunk = rs.slice(part * 250, part * 250 + 250);
        let t = title(s, lang, rs[0].group); if (rs.length > 250) t = t.replace(' - Pick Your Card', ` - Part ${part + 1} - Pick Your Card`).slice(0, 80);
        out.push({ [A]: opts.live ? 'Add' : 'VerifyAdd', '*Category': 183454, '*Title': t, '*ConditionID': 4000, 'CD:Card Condition - (ID: 40001)': 400010, 'C:Game': 'Pokémon TCG', 'C:Set': s.ln, 'C:Language': LANGS[lang]?.item || 'English',
          '*Description': `<p>${t}</p><p>Choose your card from the list. Ungraded, Near Mint or better. Photos are the official card images for reference.</p>`,
          '*Format': 'FixedPrice', '*Duration': 'GTC', '*Location': opts.city || 'Los Angeles', Country: 'CL', ShippingProfileName: opts.ship || '', ReturnProfileName: opts.ret || '', PaymentProfileName: opts.pay || '',
          RelationshipDetails: attr + '=' + chunk.map(r => r.value).join(';'), PicURL: chunk[0].it.img || '' });
        for (const r of chunk) out.push({ Relationship: 'Variation', RelationshipDetails: attr + '=' + r.value, '*Quantity': r.it.qty, '*StartPrice': r.price.toFixed(2), PicURL: r.it.img ? r.value + '=' + r.it.img : '' });
      }
    }
    return toCSV(HEAD, out);
  }

  return { LANGS, vLabel, vGroup, normN, normT, numFmt, finalPrice, parseCSV, toCSV, parseReport, plan, buildCSV, title };
})();
