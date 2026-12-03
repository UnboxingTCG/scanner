"""Une pokemon-tcg-data (ids, rareza, imágenes) con TCGdex (variantes y nombres por idioma).
Uso: python3 build_data.py <pokemon-tcg-data> <tcgdex cards-database> <salida>"""
import json, os, re, sys, glob
PT, TD, OUT = sys.argv[1:4]
norm = lambda s: re.sub(r'[^a-z0-9]', '', (s or '').lower().replace('&', 'and'))
nnum = lambda n: (lambda m: m.group(1) + m.group(2) + m.group(3) if m else str(n).upper())(re.match(r'^([A-Z-]*?)0*(\d+)([A-Z]*)$', str(n).upper()))

def block(txt, key):
    m = re.search(r'\b' + key + r'\s*:\s*\{(.*?)\}', txt, re.S)
    if not m: return {}
    return {k.strip("'\""): v for k, v in re.findall(r"""['"]?([\w-]+)['"]?\s*:\s*["'](.*?)(?<!\\)["']\s*,?\s*$""", m.group(1), re.M)}

# TCGdex sets
td_sets = {}
for f in glob.glob(os.path.join(TD, 'data', '*', '*.ts')):
    t = open(f, encoding='utf-8').read()
    mid = re.search(r'\bid:\s*"([^"]+)"', t)
    if not mid: continue
    nm = block(t, 'name'); ab = block(t, 'abbreviations'); cc = re.search(r'official:\s*(\d+)', t)
    folder = f[:-3]
    if not os.path.isdir(folder): continue
    td_sets[mid.group(1)] = dict(en=nm.get('en', ''), code=ab.get('official', ''), total=int(cc.group(1)) if cc else None, folder=folder)

def td_cards(folder):
    out = {}
    for f in glob.glob(os.path.join(folder, '*.ts')):
        t = open(f, encoding='utf-8').read()
        num = os.path.basename(f)[:-3]
        nm = block(t, 'name')
        vs = []
        i = re.search(r'variants\s*:\s*([\[{])', t)
        if i:
            st, depth, j = i.start(1), 0, i.start(1)
            while j < len(t):
                if t[j] in '[{': depth += 1
                elif t[j] in ']}':
                    depth -= 1
                    if depth == 0: break
                j += 1
            body = t[st:j + 1]
            if body.startswith('['):
                body = re.sub(r'thirdParty\s*:\s*\{.*?\}', '', body, flags=re.S)
                for item in re.findall(r'\{(.*?)\}', body, re.S):
                    ty = re.search(r"type\s*:\s*['\"](\w+)['\"]", item); fo = re.search(r"foil\s*:\s*['\"](\w+)['\"]", item)
                    if ty: vs.append(ty.group(1) + ('-' + fo.group(1) if fo else ''))
            else:
                for k, v in re.findall(r'(\w+)\s*:\s*(true|false)', body):
                    if v == 'true': vs.append(k)
        out[nnum(num)] = dict(es=nm.get('es', ''), la=nm.get('es-mx', ''), pt=nm.get('pt', ''), v=sorted(set(vs)))
    return out

# pokemon-tcg-data a veces repite un número dentro de una edición (ej. Black Bolt: Escavalier y
# Antique Cover Fossil como 60). Si el número se repite, se usa el que trae el nombre de la imagen
# (…/zsv10pt5/80_hires.png → 80; …/cel25c/15_B_hires.png → 15B). build_index.mjs hace lo mismo.
def img_token(c):
    u = c.get('images', {}).get('large', '') or c.get('images', {}).get('small', '')
    m = re.search(r'/([^/]+?)(?:_hires)?\.png$', u) or re.search(r'-([^/-]+)/(?:large|small)$', u)
    return m.group(1).replace('_', '') if m else ''
def uniq_num(c, pcs):
    n = c['number']
    if sum(1 for o in pcs if o['number'] == n) < 2: return n
    t = img_token(c)
    return t if t and t != n else n

pt_sets = json.load(open(os.path.join(PT, 'sets', 'en.json')))
by_name = {}
for k, s in td_sets.items(): by_name.setdefault(norm(s['en']), []).append(k)
sets_out, cards_out, matched = [], {}, 0
for s in pt_sets:
    sid = s['id']
    cand = by_name.get(norm(s['name']), [])
    if len(cand) != 1:
        cand = [k for k, x in td_sets.items() if x['code'] and x['code'] == s.get('ptcgoCode') and x['total'] == s.get('printedTotal')] or cand
    td = td_cards(td_sets[cand[0]]['folder']) if len(cand) == 1 else {}
    if td: matched += 1
    rows = []
    pcs = json.load(open(os.path.join(PT, 'cards', 'en', sid + '.json')))
    for c, n in [(c, uniq_num(c, pcs)) for c in pcs]: c['number'] = n
    for c in pcs:
        x = td.get(nnum(c['number']), {})
        L = c.get('images', {}).get('large', '')
        tpl = (f"https://images.scrydex.com/pokemon/{sid}-{c['number']}/large" if 'scrydex' in str(s.get('images', {})) else f"https://images.pokemontcg.io/{sid}/{c['number']}_hires.png")
        row = [c['number'], c['name'], c.get('rarity') or '', x.get('v', []), x.get('es', ''), x.get('la', ''), x.get('pt', '')]
        if L and L != tpl: row.append(L)
        rows.append(row)
    cards_out[sid] = rows
    sets_out.append(dict(k=sid, n=s['name'], c=s.get('ptcgoCode') or '', t=s.get('printedTotal'), s=s['series'], y=int(s['releaseDate'][:4]), td=cand[0] if len(cand) == 1 else '', im='s' if 'scrydex' in str(s.get('images', {})) else 'p'))
sets_out.sort(key=lambda z: (-z['y'], z['n']))
os.makedirs(OUT, exist_ok=True)
json.dump(sets_out, open(os.path.join(OUT, 'sets.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
json.dump(cards_out, open(os.path.join(OUT, 'cards.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
print('sets', len(sets_out), 'con TCGdex', matched)
print('sin TCGdex:', [s['k'] for s in sets_out if not s['td']])
