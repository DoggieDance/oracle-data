// Whole binder pages in one photo: how many of the cards are read, and is any read wrong?
// [T=6] [V=1] [DRAW=folder] [CORE=./other.js] node scan/bench-binder.mjs [photos of each kind] [only these kinds, comma]     uses the pictures in cache/pile (bench-pile.mjs fetches them)
import fs from 'node:fs'; import path from 'node:path'; import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads'; import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url'; import sharp from 'sharp'; import { loadBin } from './format.mjs';
const require = createRequire(import.meta.url), HERE = path.dirname(fileURLToPath(import.meta.url)), E = require(process.env.CORE || './core.js'), S = require('./binder.js'), OUT = path.join(HERE, '..', 'public', 'scan'), DIR = path.join(HERE, '..', 'cache', 'pile'), N = +process.argv[2] || 12;
export const KINDS = {
  straight: r => ({ tilt: r.in(0, 6), roll: r.in(-3, 3), glare: .2 }),
  hand: r => ({ tilt: r.in(4, 18), roll: r.in(-9, 9), glare: .5, curl: r.in(0, 8) }),
  slanted: r => ({ tilt: r.in(15, 34), roll: r.in(-30, 30), glare: .5, curl: r.in(0, 8) }),
  spread: r => ({ pages: 2, w: 2600, h: 1950, tilt: r.in(4, 18), roll: r.in(-7, 7), glare: .5, curl: r.in(4, 14), fill: .93 }),
  sideways: r => ({ w: 2000, h: 1500, tilt: r.in(4, 18), roll: (r() < .5 ? 90 : -90) + r.in(-9, 9), glare: .5, curl: r.in(0, 8) }),
  holes: r => ({ tilt: r.in(4, 18), roll: r.in(-9, 9), glare: .5, empty: .4 }),
  sizes: r => Object.assign({ tilt: r.in(4, 18), roll: r.in(-9, 9), glare: .5 }, r() < .5 ? { cols: 2, rows: 2 } : { cols: 4, rows: 3 }),
  sleeved: r => ({ tilt: r.in(4, 18), roll: r.in(-9, 9), glare: .7, sleeve: r.in(1, 2.2), loose: 2.2 }),
  glare: r => ({ tilt: r.in(4, 18), roll: r.in(-9, 9), glare: 1.1, curl: r.in(0, 8) }),
  table: r => ({ pocket: 0, cols: 4, rows: 2, w: 2000, h: 1500, loose: 6, tilt: r.in(4, 25), roll: r.in(-12, 12), glare: .3, flips: .15 }),
  one: r => ({ pocket: 0, cols: 1, rows: 1, loose: 6, tilt: r.in(0, 25), roll: r.in(-25, 25), glare: .3, fill: r.in(.4, .85) }),
};
const kinds = process.argv[3] ? process.argv[3].split(',') : Object.keys(KINDS), seedOf = (k, i) => Object.keys(KINDS).indexOf(k) * 1009 + i * 31 + 17;
export async function scene(kind, i, have, get, meta) { const r = S.rng(seedOf(kind, i)), o = KINDS[kind](r), m = (o.cols || 3) * (o.rows || 3) * (o.pages || 1), l = Array.from({ length: m }, () => have[r() * have.length | 0]); const sc = S.photo(await Promise.all(l.map(get)), o, r); sc.truth.forEach(t => { t.file = l[t.n]; }); sc.o = o; return sc; }
if (isMainThread) {
  const db0 = loadBin(fs.readFileSync(path.join(OUT, JSON.parse(fs.readFileSync(path.join(OUT, 'meta.json'))).file))), have = fs.readdirSync(DIR).filter(f => db0.name(+f.split('.')[0]) !== 'Famous Museum').sort(), T = Math.min(+process.env.T || 6, N * kinds.length), rows = [];
  await Promise.all(Array.from({ length: T }, (_, t) => new Promise((res, rej) => { const w = new Worker(fileURLToPath(import.meta.url), { workerData: { t, T, have }, argv: process.argv.slice(2) }); w.on('message', m => rows.push(m)); w.on('error', rej); w.on('exit', res); })));
  const sum = (l, k) => l.reduce((a, r) => a + r[k], 0), med = (l, q) => l.slice().sort((a, b) => a - b)[Math.floor((l.length - 1) * q)] || 0; let A = 0, G = 0, W = 0;
  for (const k of kinds) { const l = rows.filter(r => r.kind === k).sort((a, b) => a.i - b.i), all = l.reduce((s, r) => s + r.all, 0), ok = l.reduce((s, r) => s + r.ok, 0), bad = l.reduce((s, r) => s + r.bad.length, 0); A += all; G += ok; W += bad;
    console.log(k.padEnd(9), l.length, 'photos', `${ok}/${all}`.padStart(8), (100 * ok / all).toFixed(1).padStart(5) + '%', ' complete', l.filter(r => r.ok === r.all).length, ' wrong', bad, ' pointed out', sum(l, 'flag') + '/' + (all - ok - bad), sum(l, 'idle') ? '+' + sum(l, 'idle') + ' for nothing' : '', ' rows', l.filter(r => r.laid > 0).length + (l.some(r => r.laid < 0) ? ' WRONG ' + l.filter(r => r.laid < 0).map(r => r.i) : ''), ' s', (med(l.map(r => r.ms), .5) / 1000).toFixed(1), '/', (med(l.map(r => r.ms), 1) / 1000).toFixed(1)); if (process.env.V) l.filter(r => r.ok < r.all || r.bad.length).forEach(r => console.log('    ', k, r.i, r.ok + '/' + r.all, (r.ms / 1000).toFixed(1) + ' s', 'tilt', r.o.tilt.toFixed(0), 'roll', r.o.roll.toFixed(0), r.bad.join('; '), r.bad.length ? '' : r.miss.slice(0, 4).join(' | '))); }
  console.log('all', `${G}/${A}`, (100 * G / A).toFixed(1) + '%', 'wrong', W);
} else {
  const { t, T, have } = workerData, db = loadBin(fs.readFileSync(path.join(OUT, JSON.parse(fs.readFileSync(path.join(OUT, 'meta.json'))).file))), P = new Map(), get = async f => { if (!P.has(f)) { const { data, info } = await sharp(path.join(DIR, f)).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); P.set(f, { w: info.width, h: info.height, d: data }); } return P.get(f); }; let n = 0;
  for (const kind of kinds) for (let i = 0; i < N; i++) {
    if (n++ % T !== t) continue; const sc = await scene(kind, i, have, get);
    const jpg = await sharp(Buffer.from(sc.d.buffer), { raw: { width: sc.w, height: sc.h, channels: 4 } }).removeAlpha().jpeg({ quality: 86 }).toBuffer(), raw = await sharp(jpg).ensureAlpha().raw().toBuffer(), img = { w: sc.w, h: sc.h, d: new Uint8ClampedArray(raw) }, name = f => db.name(+f.split('.')[0]);
    const t0 = performance.now(), got = (E.findPage || E.findAll)(img, db.model, db.index, { name: db.name }), ms = performance.now() - t0, mid = q => [(q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4, (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4], used = new Set(), bad = [], miss = []; let ok = 0;
    for (const g of got) { const c = mid(g.quad), w = Math.hypot(g.quad[1][0] - g.quad[0][0], g.quad[1][1] - g.quad[0][1]), at = sc.truth.findIndex((x, j) => !used.has(j) && Math.hypot(mid(x.quad)[0] - c[0], mid(x.quad)[1] - c[1]) < w * .4), nm = db.name(g.m[0].i); if (at < 0) { bad.push(nm + ' for nothing ' + g.s.toFixed(2)); continue; } used.add(at); if (name(sc.truth[at].file) === nm) ok++; else bad.push(nm + ' for ' + name(sc.truth[at].file) + ' ' + g.s.toFixed(2) + ' ' + g.gap.toFixed(2)); }
    // cards it could not read but pointed out, spots it pointed out for nothing, and whether rows and columns are right
    const flag = got.unread.filter(u => sc.truth.some((x, j) => !used.has(j) && Math.hypot(mid(x.quad)[0] - mid(u.quad)[0], mid(x.quad)[1] - mid(u.quad)[1]) < E.dist(u.quad[0], u.quad[1]) * .4)).length, idle = got.unread.length - flag, cols = sc.o.cols || 3; let laid = got.pages.length ? 1 : 0;
    if (laid) { const at = i => { for (let g = 0; g < got.pages.length; g++) { const P = got.pages[g], k = P.cells.indexOf(i); if (k >= 0) return [g, k / P.cols | 0, k % P.cols]; } return null; }, seen = []; got.forEach((g, i) => { const c = mid(g.quad), t = sc.truth.find(x => Math.hypot(mid(x.quad)[0] - c[0], mid(x.quad)[1] - c[1]) < E.dist(g.quad[0], g.quad[1]) * .4); if (t) seen.push([t, at(i)]); }); const [t0_, a0] = seen[0] || []; if (seen.some(([t, a]) => !a || t.row - t0_.row !== a[1] - a0[1] || (t.page === t0_.page && t.col - t0_.col !== a[2] - a0[2]) || (t.page !== t0_.page) !== (a[0] !== a0[0]))) laid = -1; }
    sc.truth.forEach((x, j) => { if (!used.has(j)) miss.push(`${x.page ? 'right ' : ''}${x.row},${x.col} ${name(x.file)}`); });
    if (process.env.DRAW) { fs.mkdirSync(process.env.DRAW, { recursive: true }); const f = path.join(process.env.DRAW, kind + '-' + i); fs.writeFileSync(f + '.jpg', jpg); fs.writeFileSync(f + '.json', JSON.stringify({ truth: sc.truth.map(x => ({ look: +x.file.split('.')[0], id: db.prints(+x.file.split('.')[0])[0].id, name: name(x.file), page: x.page, row: x.row, col: x.col, quad: x.quad })), found: got.map(g => ({ name: db.name(g.m[0].i), s: g.s, gap: g.gap, quad: g.quad })), unread: got.unread.map(u => u.quad), pages: got.pages })); }
    parentPort.postMessage({ kind, i, all: sc.truth.length, ok, bad, miss, ms, flag, idle, laid, o: { tilt: sc.o.tilt, roll: sc.o.roll } });
  }
}
