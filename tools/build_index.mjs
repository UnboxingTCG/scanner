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

let model = null;
for (const opt of [{ version: 2, alpha: 1.0 }, { version: 2, alpha: 1.0, modelUrl: 'https://storage.googleapis.com/tfjs-models/savedmodel/mobilenet_v2_1.0_224/model.json' }]) {
  try { model = await mobilenet.load(opt); console.log('modelo cargado', opt.modelUrl || 'tfhub'); break; } catch (e) { console.log('no se pudo cargar', opt.modelUrl || 'tfhub', e.message); }
}
if (!model) throw new Error('No se pudo cargar MobileNet');
fs.mkdirSync(path.join(OUT, 'model'), { recursive: true });
await model.model.save('file://' + path.join(OUT, 'model'));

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
fs.writeFileSync(path.join(CACHE, 'ids.json'), JSON.stringify(ids));
console.log('listo:', ids.length, 'huellas de', dim, 'números; sin imagen:', cards.length - ids.length);
