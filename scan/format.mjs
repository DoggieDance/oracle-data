// Writes the one file the scanner downloads (layout: see load() in core.js).
import { createRequire } from 'node:module';
export const E = createRequire(import.meta.url)('./core.js');
// looks: [{name, prints:[{id, face, hi, guess}]}] in the same order as vecs
export function writeBin({ model, vecs, scale, date, looks }) {
  const names = [...new Set(looks.map(l => l.name))].sort(), at = new Map(names.map((n, i) => [n, i])), count = looks.length;
  const nameOf = new Uint32Array(looks.map(l => at.get(l.name))), first = new Uint32Array(count + 1); looks.forEach((l, i) => { first[i + 1] = first[i] + l.prints.length; });
  const pr = Buffer.alloc(first[count] * 17); let k = 0;
  for (const l of looks) for (const p of l.prints) { Buffer.from(p.id.replace(/-/g, ''), 'hex').copy(pr, k * 17); pr[k++ * 17 + 16] = p.face | (p.hi ? 2 : 0) | (p.guess ? 4 : 0); }
  const head = Buffer.from(JSON.stringify({ v: E.VERSION, dims: model.dims, dim: E.DIM, count, scale, date, prints: first[count], names: names.length })), pad = (4 - head.length % 4) % 4, h = Buffer.concat([head, Buffer.alloc(pad, 32)]), len = Buffer.alloc(4);
  len.writeUInt32LE(h.length); const b = x => Buffer.from(x.buffer, x.byteOffset, x.byteLength);
  return Buffer.concat([Buffer.from('OEYE'), len, h, b(model.mean), b(model.P), b(vecs), b(nameOf), b(first), pr, Buffer.from(names.join('\n'))]);
}
export const loadBin = buf => E.load(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
export function quantize(V, fixed) { if (fixed) { const o = new Int8Array(V.length); for (let i = 0; i < V.length; i++) o[i] = Math.max(-127, Math.min(127, Math.round(V[i] * fixed))); return { vecs: o, scale: fixed }; }  let m = 0; for (const x of V) { const a = Math.abs(x); if (a > m) m = a; } const scale = 127 / m, o = new Int8Array(V.length); for (let i = 0; i < V.length; i++) o[i] = Math.round(V[i] * scale); return { vecs: o, scale }; }
// What was learned once (scan/train.py): kept in the repo, so fingerprints made on different days compare.
export function saveModel(file, model, scale, fs) { const h = Buffer.alloc(16); h.write('OMDL'); h.writeUInt32LE(E.VERSION, 4); h.writeUInt32LE(model.dims, 8); h.writeFloatLE(scale, 12); const b = x => Buffer.from(x.buffer, x.byteOffset, x.byteLength); fs.writeFileSync(file, Buffer.concat([h, b(model.mean), b(model.P)])); }
export function loadModel(file, fs) { const b = fs.readFileSync(file), ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), dims = b.readUInt32LE(8); if (b.readUInt32LE(4) !== E.VERSION) throw new Error('model version'); return { model: { dims, mean: new Float32Array(ab, 16, E.DIM), P: new Float32Array(ab, 16 + E.DIM * 4, E.DIM * dims) }, scale: b.readFloatLE(12) }; }
