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
  for (const c of JSON.parse(fs.readFileSync(path.join(PT, 'cards', 'en', s.id + '.json'), 'utf8'))) {
    if (c.images?.small) cards.push({ k: s.id, num: c.number, url: c.images.small });
  }
}
console.log('cartas con imagen:', cards.length);

const HUB = 'https://tfhub.dev/google/imagenet/mobilenet_v2_100_224/classification/2';
const model = await mobilenet.load({ version: 2, alpha: 1.0 });
console.log('modelo cargado desde TF Hub');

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

const embDir = path.join(CACHE, 'emb');
fs.mkdirSync(embDir, { recursive: true });
const file = c => path.join(embDir, `${c.k}__${c.num.replace(/[^A-Za-z0-9-]/g, '_')}.f32`);
async function get(url) {
  for (let a = 0; a < 4; a++) {
    try { const r = await fetch(url); if (r.ok) return Buffer.from(await r.arrayBuffer()); if (r.status === 404) return null; } catch (e) {}
    await new Promise(r => setTimeout(r, 1500 * (a + 1)));
  }
  return null;
}
let done = 0, fail = 0, i = 0;
async function worker() {
  while (i < cards.length) {
    const c = cards[i++];
    if (fs.existsSync(file(c))) { done++; continue; }
    const buf = await get(c.url);
    if (!buf) { fail++; continue; }
    try {
      const e = tf.tidy(() => model.infer(tf.node.decodeImage(buf, 3), true).flatten());
      fs.writeFileSync(file(c), Buffer.from((await e.data()).buffer)); e.dispose(); done++;
    } catch (err) { fail++; }
    if ((done + fail) % 500 === 0) console.log(done + fail, '/', cards.length, 'fallidas', fail);
  }
}
await Promise.all(Array.from({ length: 12 }, worker));
const ids = [], parts = [];
let dim = 0;
for (const c of cards) {
  if (!fs.existsSync(file(c))) continue;
  const b = fs.readFileSync(file(c)); dim = b.length / 4;
  ids.push([c.k, c.num]); parts.push(b);
}
fs.writeFileSync(path.join(CACHE, 'emb.f32'), Buffer.concat(parts));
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
console.log('listo:', ids.length, 'huellas de', dim, 'números; sin imagen:', cards.length - ids.length);
