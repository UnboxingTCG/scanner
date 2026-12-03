// Calcula la "huella" (embedding de MobileNet v2) de la imagen oficial de cada carta.
// Uso: node build_index.mjs <pokemon-tcg-data> <salida> <cache>
// Escribe: <salida>/model/ (copia del modelo para el celular), <cache>/emb.f32 y <cache>/ids.json
import fs from 'node:fs';
import path from 'node:path';
import * as tf from '@tensorflow/tfjs-node';
import * as mobilenet from '@tensorflow-models/mobilenet';

const [PT, OUT, CACHE] = process.argv.slice(2);
const sets = JSON.parse(fs.readFileSync(path.join(PT, 'sets', 'en.json'), 'utf8'));
const cards = [];
for (const s of sets) {
  const pcs = JSON.parse(fs.readFileSync(path.join(PT, 'cards', 'en', s.id + '.json'), 'utf8'));
  for (const c of pcs) {
    if (!c.images?.small) continue;
    // Número repetido en la edición: se usa el del nombre de la imagen (igual que build_data.py).
    const dup = pcs.filter(o => o.number === c.number).length > 1;
    let num = c.number;
    if (dup) {
      const u = c.images.large || c.images.small;
      const m = u.match(/\/([^/]+?)(?:_hires)?\.png$/) || u.match(/-([^/-]+)\/(?:large|small)$/);
      const t = m ? m[1].replace(/_/g, '') : '';
      if (t && t !== num) num = t;
    }
    cards.push({ k: s.id, num, url: c.images.small, dup });
  }
}
console.log('cartas con imagen:', cards.length);

const HUB = 'https://tfhub.dev/google/imagenet/mobilenet_v2_100_224/classification/2';
const model = await mobilenet.load({ version: 2, alpha: 1.0 });
console.log('modelo cargado desde TF Hub');

const embDir = path.join(CACHE, 'emb2');
const imgDir = path.join(CACHE, 'img');
fs.mkdirSync(imgDir, { recursive: true });
fs.mkdirSync(embDir, { recursive: true });
const file = c => path.join(embDir, `${c.k}__${c.num.replace(/[^A-Za-z0-9-]/g, '_')}.f32`);
// Huella de la ilustración: mismo recorte relativo que usa la app (js/recog.js → ART).
const ART = { x: 0.08, y: 0.11, w: 0.84, h: 0.37 };
const artDir = path.join(CACHE, 'art1');
fs.mkdirSync(artDir, { recursive: true });
const afile = c => path.join(artDir, `${c.k}__${c.num.replace(/[^A-Za-z0-9-]/g, '_')}.f32`);
function artCrop(x) {
  const [h, w] = x.shape;
  return tf.slice(x, [Math.round(h * ART.y), Math.round(w * ART.x), 0], [Math.round(h * ART.h), Math.round(w * ART.w), 3]);
}
const imgFile = c => path.join(imgDir, `${c.k}__${c.num.replace(/[^A-Za-z0-9-]/g, '_')}.img`);
// Las cartas con número repetido pudieron quedar en caché con la imagen de otra carta: se rehacen siempre (son pocas).
if (process.env.ONLY_EMB) for (const c of cards.filter(c => c.dup)) for (const f of [file(c), afile(c), imgFile(c)]) { try { fs.unlinkSync(f); } catch (e) {} }
async function getImg(c) {
  if (fs.existsSync(imgFile(c))) return fs.readFileSync(imgFile(c));
  const b = await get(c.url); if (b) fs.writeFileSync(imgFile(c), b); return b;
}
// Versiones "tipo foto" de la imagen oficial: nítida, desenfocada, con fondo y más chica, y con otra luz.
// (Solo operaciones que existen en tfjs-node: cambio de tamaño, relleno y aritmética.)
function views(x) {
  return tf.tidy(() => {
    const f = tf.cast(x, 'float32'); const [h, w] = f.shape;
    const down = (t, k) => tf.image.resizeBilinear(tf.image.resizeBilinear(t, [Math.round(h / k), Math.round(w / k)]), [h, w]);
    const blur = down(f, 3);
    const ph = Math.round(h * 0.05), pw = Math.round(w * 0.05);
    const framed = tf.pad(tf.image.resizeBilinear(f, [h - 2 * ph, w - 2 * pw]), [[ph, ph], [pw + 2, pw - 2], [0, 0]], 90);
    const light = down(framed, 2).mul(1.12).add(-8).clipByValue(0, 255);
    return [f, blur, framed, light];
  });
}
function embedAvg(x) {
  const vs = views(x);
  const e = tf.tidy(() => { const es = vs.map(v => { const z = model.infer(v, true).flatten(); return z.div(z.norm()); }); return tf.stack(es).mean(0); });
  vs.forEach(v => v.dispose()); return e;
}
async function get(url) {
  for (let a = 0; a < 4; a++) {
    try { const r = await fetch(url); if (r.ok) return Buffer.from(await r.arrayBuffer()); if (r.status === 404) return null; } catch (e) {}
    await new Promise(r => setTimeout(r, 1500 * (a + 1)));
  }
  return null;
}
// Reparto entre máquinas: SHARD=i/n calcula solo su parte; ONLY_EMB=1 termina después de calcular.
const [SI, SN] = (process.env.SHARD || '0/1').split('/').map(Number);
const mine = cards.filter((_, j) => j % SN === SI);
let done = 0, fail = 0, i = 0, firstErr = null;
async function worker() {
  while (i < mine.length) {
    const c = mine[i++];
    const hasF = fs.existsSync(file(c)), hasA = fs.existsSync(afile(c));
    if (hasF && hasA) { done++; continue; }
    const buf = await getImg(c);
    if (!buf) { fail++; continue; }
    try {
      const x = tf.node.decodeImage(buf, 3);
      if (!hasF) { const e = embedAvg(x); fs.writeFileSync(file(c), Buffer.from((await e.data()).buffer)); e.dispose(); }
      if (!hasA) { const ac = artCrop(x); const e = embedAvg(ac); ac.dispose(); fs.writeFileSync(afile(c), Buffer.from((await e.data()).buffer)); e.dispose(); }
      x.dispose(); done++;
    } catch (err) { fail++; if (!firstErr) { firstErr = err; console.log('ERROR en', c.k, c.num, '→', err.message); } }
    if (done === 0 && fail >= 30) throw new Error('Las primeras 30 cartas fallaron: ' + (firstErr && firstErr.message));
    if ((done + fail) % 500 === 0) console.log(done + fail, '/', mine.length, 'fallidas', fail);
  }
}
await Promise.all(Array.from({ length: 12 }, worker));
console.log('parte', SI + 1, 'de', SN, ':', done, 'huellas,', fail, 'sin imagen');
if (process.env.ONLY_EMB) process.exit(0);

// Copia exacta de los archivos del modelo para el celular (model/model.json + pesos).
async function getBuf(u) { const r = await fetch(u, { redirect: 'follow' }); if (!r.ok) throw new Error(u + ' ' + r.status); return Buffer.from(await r.arrayBuffer()); }
async function getHub(p) { try { return await getBuf(`${HUB}/${p}?tfjs-format=file`); } catch (e) { return await getBuf(`${HUB}/${p}`); } }
const MD = path.join(OUT, 'model');
fs.rmSync(MD, { recursive: true, force: true }); fs.mkdirSync(MD, { recursive: true });
const mj = JSON.parse((await getHub('model.json')).toString());
let expected = 0, got = 0;
for (const g of mj.weightsManifest) {
  for (const w of g.weights) expected += w.shape.reduce((a, b) => a * b, 1) * (w.dtype === 'float32' || w.dtype === 'int32' ? 4 : 1);
  for (const p of g.paths) { const b = await getHub(p); got += b.length; fs.writeFileSync(path.join(MD, p), b); }
}
fs.writeFileSync(path.join(MD, 'model.json'), JSON.stringify(mj));
console.log('modelo copiado:', got, 'bytes de pesos (esperados', expected + ')');
if (got < expected * 0.9) throw new Error('Los pesos del modelo están incompletos');


const ids = [], parts = [], aparts = [];
let dim = 0;
for (const c of cards) {
  if (!fs.existsSync(file(c)) || !fs.existsSync(afile(c))) continue;
  const b = fs.readFileSync(file(c)); dim = b.length / 4;
  ids.push([c.k, c.num]); parts.push(b); aparts.push(fs.readFileSync(afile(c)));
}
fs.writeFileSync(path.join(CACHE, 'emb.f32'), Buffer.concat(parts));
fs.writeFileSync(path.join(CACHE, 'art.f32'), Buffer.concat(aparts));
// Verificación: la copia local del modelo debe dar la misma huella que el modelo de TF Hub.
const local = await mobilenet.load({ version: 2, alpha: 1.0, modelUrl: 'file://' + path.join(MD, 'model.json'), inputRange: [0, 1] });
const probe = cards.find(c => fs.existsSync(file(c)));
const img = tf.node.decodeImage(await get(probe.url), 3);
const a = await model.infer(img, true).flatten().data(), b = await local.infer(img, true).flatten().data();
let dot = 0, na = 0, nb = 0; for (let k = 0; k < a.length; k++) { dot += a[k] * b[k]; na += a[k] * a[k]; nb += b[k] * b[k]; }
const cos = dot / Math.sqrt(na * nb);
console.log('verificación de la copia del modelo, similitud =', cos.toFixed(6));
if (!(cos > 0.999)) throw new Error('La copia del modelo no coincide');
fs.writeFileSync(path.join(CACHE, 'ids.json'), JSON.stringify(ids));
{
  const N = ids.length, D = dim;
  const norm = buf => { const A = new Float32Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length)); for (let i = 0; i < N; i++) { let n = 0; for (let k = 0; k < D; k++) n += A[i * D + k] ** 2; n = Math.sqrt(n); for (let k = 0; k < D; k++) A[i * D + k] /= n; } return A; };
  const F = norm(Buffer.concat(parts)), A = norm(Buffer.concat(aparts));
  let okF = 0, okA = 0, okC = 0, tot = 0; const step = Math.max(1, Math.floor(N / 300));
  const embN = t => { const z = model.infer(t, true).flatten(); return z.div(z.norm()); };
  for (let i = 0; i < N; i += step) {
    const c = cards.find(z => z.k === ids[i][0] && z.num === ids[i][1]); const buf = c && await getImg(c); if (!buf) continue;
    const [qf, qa] = tf.tidy(() => { const f = tf.cast(tf.node.decodeImage(buf, 3), 'float32'); const [h, w] = f.shape;
      const b2 = tf.image.resizeBilinear(tf.image.resizeBilinear(f, [Math.round(h / 2.2), Math.round(w / 2.2)]), [h, w]).mul(1.08).add(-6).clipByValue(0, 255);
      return [embN(b2), embN(artCrop(b2))]; });
    const fa = await qf.data(), aa = await qa.data(); qf.dispose(); qa.dispose();
    let bF = -9, iF = -1, bA = -9, iA = -1, bC = -9, iC = -1;
    for (let j = 0; j < N; j++) { let sf = 0, sa = 0; const o = j * D; for (let k = 0; k < D; k++) { sf += fa[k] * F[o + k]; sa += aa[k] * A[o + k]; }
      if (sf > bF) { bF = sf; iF = j; } if (sa > bA) { bA = sa; iA = j; } if (sf + sa > bC) { bC = sf + sa; iC = j; } }
    tot++; if (iF === i) okF++; if (iA === i) okA++; if (iC === i) okC++;
  }
  const pct = x => (100 * x / tot).toFixed(1) + '%';
  console.log(`auto-prueba con fotos simuladas (${tot}): carta completa ${pct(okF)} · ilustración ${pct(okA)} · combinadas ${pct(okC)}`);
}
console.log('listo:', ids.length, 'huellas de', dim, 'números; sin imagen:', cards.length - ids.length);
