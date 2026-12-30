// How well does it read? Made-up camera frames of cards it has seen only as clean 146px scans.
// node scan/bench.mjs [count] [badness] [sleeve 0/1]
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads'; import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
import sharp from 'sharp'; import { loadBin } from './format.mjs';
const require = createRequire(import.meta.url), E = require('./core.js'), S = require('./scene.js');
const N = +process.argv[2] || 600, K = process.argv[3] ? +process.argv[3] : 1, SL = +process.argv[4] || 0, FILE = process.argv[5] || 'cache/scan/look.bin', dir = 'cache/scan/normal';
const files = fs.readdirSync(dir).sort();
if (isMainThread) {
  const T = Math.min(12, os.cpus().length - 3), rows = []; let ms = 0;
  await Promise.all(Array.from({ length: T }, (_, t) => new Promise((res, rej) => { const w = new Worker(fileURLToPath(import.meta.url), { workerData: { t, T }, argv: process.argv.slice(2) }); w.on('message', m => rows.push(m)); w.on('error', rej); w.on('exit', res); })));
  const pct = (a, p) => a.length ? a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))] : NaN;
  const ok = rows.filter(r => r.ok), bad = rows.filter(r => !r.ok);
  console.log(`k=${K} sleeve=${SL}: right look family ${ok.length}/${rows.length} = ${(100 * ok.length / rows.length).toFixed(1)}%  | score right p5/p50 ${pct(ok.map(r => r.s), .05).toFixed(2)}/${pct(ok.map(r => r.s), .5).toFixed(2)} wrong p50/p95 ${pct(bad.map(r => r.s), .5)}/${pct(bad.map(r => r.s), .95)} | gap right p5 ${pct(ok.map(r => r.gap), .05).toFixed(3)} wrong p95 ${pct(bad.map(r => r.gap), .95)} | corner err p50/p90 ${pct(ok.map(r => r.err), .5).toFixed(4)}/${pct(ok.map(r => r.err), .9).toFixed(4)} | ${pct(rows.map(r => r.ms), .5).toFixed(0)}ms tried ${pct(rows.map(r => r.tried), .5)}`);
  for (const th of [0.45, 0.5, 0.55, 0.6]) { const a = rows.filter(r => r.s >= th); console.log(`  accept s>=${th}: ${(100 * a.length / rows.length).toFixed(1)}% accepted, ${a.filter(r => !r.ok).length} wrong`); }
  if (process.env.SHOW) console.log(bad.slice(0, 25).map(r => r.f + ' ' + r.name + ' -> ' + r.got + ' s=' + r.s.toFixed(2) + ' err=' + r.err.toFixed(3)).join('\n'));
} else {
  const { t, T } = workerData, db = loadBin(fs.readFileSync(FILE)), { model, index } = db;
  const names = JSON.parse(fs.readFileSync('cache/scan/names.json', 'utf8'));
  const load = async f => { const { data, info } = await sharp(path.join(dir, f)).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); return { w: info.width, h: info.height, d: data }; };
  for (let i = t; i < Math.min(N, files.length); i += T) {
    const f = files[i].replace('.jpg', ''), card = await load(files[i]), bg = await load(files[(i * 31 + 7) % files.length]);
    const W = 216, H = 300, gw = 150, gh = gw / E.ASPECT, g = [[(W - gw) / 2, (H - gh) / 2], [(W + gw) / 2, (H - gh) / 2], [(W + gw) / 2, (H + gh) / 2], [(W - gw) / 2, (H + gh) / 2]];
    const { img, quad } = S.scene(card, bg, i * 7919 + 5, { w: W, h: H, guide: g, k: K, sleeve: SL });
    const t0 = performance.now(), r = E.read(img, g, model, index), ms = performance.now() - t0;
    const nm = names[f], gn = db.name(r.m[0].i), other = r.m.find(m => db.name(m.i) !== gn);
    const Q = r.flip ? [r.quad[2], r.quad[3], r.quad[0], r.quad[1]] : r.quad;
    parentPort.postMessage({ f, ok: nm === gn, name: nm, got: gn, s: r.s, gap: other ? r.s - other.s : 1, ms, tried: r.tried, err: Math.max(...Q.map((p, j) => E.dist(p, quad[j]))) / gw });
  }
}
