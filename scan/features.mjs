// Research: clean features of every look + A noisy features of a sample, as raw float32 files for the training step.
import fs from 'node:fs'; import path from 'node:path'; import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads'; import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
const require = createRequire(import.meta.url), E = require('./core.js'), A = require('./augment.js');
const dir = 'cache/scan/small', out = 'cache/scan';
const N_SAMPLE = 9000, N_AUG = 8;
if (isMainThread) {
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.jpg')).sort(); fs.writeFileSync(out + '/files.json', JSON.stringify(files));
  const shared = new SharedArrayBuffer(files.length * E.DIM * 4), step = files.length / N_SAMPLE, sample = Array.from({ length: N_SAMPLE }, (_, i) => Math.floor(i * step));
  const aug = new SharedArrayBuffer(N_SAMPLE * N_AUG * E.DIM * 4), T = 10, t0 = Date.now();
  await Promise.all(Array.from({ length: T }, (_, t) => new Promise((res, rej) => new Worker(fileURLToPath(import.meta.url), { workerData: { t, T, files, shared, sample, aug } }).on('error', rej).on('exit', res))));
  fs.writeFileSync(out + '/clean.f32', Buffer.from(shared)); fs.writeFileSync(out + '/aug.f32', Buffer.from(aug)); fs.writeFileSync(out + '/sample.json', JSON.stringify({ sample, N_AUG, DIM: E.DIM }));
  console.log('features', files.length, 'dim', E.DIM, (Date.now() - t0) / 1000 + 's');
} else {
  const { t, T, files, shared, sample, aug } = workerData, F = new Float32Array(shared), G = new Float32Array(aug), at = new Map(sample.map((f, i) => [f, i]));
  sharp.concurrency(1);
  for (let i = t; i < files.length; i += T) {
    try {
      const { data, info } = await sharp(path.join(dir, files[i])).ensureAlpha().raw().toBuffer({ resolveWithObject: true }), img = { w: info.width, h: info.height, d: data };
      F.set(E.feature(E.warp(img, E.fullQuad(img), E.CW, E.CH)), i * E.DIM);
      const s = at.get(i); if (s != null) for (let a = 0; a < N_AUG; a++) G.set(E.feature(A.shot(img, A.rng(i * 97 + a * 7919 + 13), 1)), (s * N_AUG + a) * E.DIM);
    } catch (e) { console.log('bad', files[i], e.message); }
  }
}
