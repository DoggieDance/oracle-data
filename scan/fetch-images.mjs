// Local research copy of the look pictures (cache/scan/small/<id>-<face>.jpg). The daily action never needs this.
import fs from 'node:fs'; import path from 'node:path';
import { looks, imageUrl } from './catalog.mjs';
const size = process.argv[2] || 'small', limit = +process.argv[3] || Infinity, seed = +process.argv[4] || 0;
const dir = path.join('cache', 'scan', size); fs.mkdirSync(dir, { recursive: true });
let L = await looks();
if (seed) { let s = seed; const r = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648; L = L.map(x => [r(), x]).sort((a, b) => a[0] - b[0]).map(x => x[1]); }
L = L.slice(0, limit);
const have = new Set(fs.readdirSync(dir)); let i = 0, ok = 0, bad = 0; const t0 = Date.now();
await Promise.all(Array.from({ length: 24 }, async () => {
  while (i < L.length) {
    const { rep } = L[i++], f = `${rep.id}-${rep.face}.jpg`;
    if (have.has(f)) { ok++; continue; }
    for (let k = 0; k < 4; k++) {
      try {
        const r = await fetch(imageUrl(rep.id, rep.face, size), { headers: { 'User-Agent': 'card-scan/1.0' } });
        if (!r.ok) throw new Error(r.status);
        fs.writeFileSync(path.join(dir, f), Buffer.from(await r.arrayBuffer())); ok++; break;
      } catch (e) { if (k === 3) { bad++; console.log('fail', f, e.message); } else await new Promise(r => setTimeout(r, 500 * 2 ** k)); }
    }
    if ((ok + bad) % 5000 === 0) console.log(ok, bad, ((Date.now() - t0) / 1000).toFixed(0) + 's');
  }
}));
console.log('done', ok, bad, L.length);
