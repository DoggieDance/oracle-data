// Daily: make sure the scanner knows every printing Scryfall has. Only new ones are fetched (one small picture each) and
// fingerprinted; everything else is carried over from the file already published. Printings that Scryfall files under one
// illustration share a fingerprint only if their pictures really look alike: about 1 in 50 does not and gets its own.
// Output: public/scan/meta.json {file, size, date, count} + public/scan/cards-<date>-<hash>.bin (the previous one is kept a while for
// anyone mid-download). The file is ~12 MB and every phone fetches it again when it changes, so a new one is published only
// when enough is new: 120+ printings, or any after six days.
// node scan/build.mjs [--force: publish in any case] [--anew: fingerprint everything again, about 107,000 pictures] [--strict]
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { looks, imageUrl, BACK } from './catalog.mjs';
import { E, writeBin, loadBin, loadModel, quantize } from './format.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url)), OUT = path.join(process.env.PUBLIC_DIR || path.join(HERE, '..', 'public'), 'scan'), LOCAL = process.env.SCAN_IMAGES || path.join(HERE, '..', 'cache', 'scan', 'small');
const UA = { 'User-Agent': 'card-scan/1.0' }, log = (...a) => console.log('scan:', ...a);
const ALIKE = 0.86; // two pictures this much alike are the same look
export async function buildScan(force, anew) {
  const { model, scale } = loadModel(path.join(HERE, 'model.bin'), fs), D = model.dims, metaFile = path.join(OUT, 'meta.json');
  let old = null, meta = null; const had = new Map(); // printing -> {i: its look in the old file, hi: fingerprinted from a clear scan, ok: from a picture at all}
  try { meta = JSON.parse(fs.readFileSync(metaFile, 'utf8')); old = loadBin(fs.readFileSync(path.join(OUT, meta.file))); if (old.index.dims !== D || Math.abs(old.index.scale - scale) > 1e-3) old = null; } catch (e) { old = null; }
  if (old) for (let i = 0; i < old.index.count; i++) old.prints(i).forEach(p => had.set(p.id + p.face, { i, hi: p.hi, ok: !p.guess }));
  const L = await looks(), all = L.flatMap(l => l.prints), known = p => { const h = had.get(p.id + p.face); return !anew && h && h.ok && (h.hi || !p.hi); }, fresh = all.filter(p => !known(p)), age = meta ? (Date.now() - Date.parse(meta.date)) / 864e5 : 1e9;
  log(`${L.length} illustrations, ${all.length} printings, ${fresh.length} new`);
  if (L.length < 50000) throw new Error('only ' + L.length + ' looks: the card list looks cut short');
  if (old && !force && fresh.length < 120 && (age < 6 || !fresh.length)) return log('nothing worth a new file yet');
  const V = new Map(); let i = 0, bad = 0;
  await Promise.all(Array.from({ length: 16 }, async () => {
    while (i < fresh.length) {
      const p = fresh[i++], disk = path.join(LOCAL, `${p.id}-${p.face}.jpg`); let buf = null; if (i % 10000 === 0) log(i + ' pictures');
      if (fs.existsSync(disk)) buf = fs.readFileSync(disk);
      for (let k = 0; !buf && k < 4; k++) try { const r = await fetch(imageUrl(p.id, p.face, 'small'), { headers: UA }); if (!r.ok) throw new Error(r.status); buf = Buffer.from(await r.arrayBuffer()); } catch (e) { await new Promise(z => setTimeout(z, 400 * 2 ** k)); }
      try { const { data, info } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true }), img = { w: info.width, h: info.height, d: data }; V.set(p, quantize(E.project(model, E.feature(E.warp(img, E.fullQuad(img), E.CW, E.CH))), scale).vecs); } catch (e) { bad++; }
    }
  }));
  if (bad > 50 && bad > fresh.length * 0.05) throw new Error(bad + ' pictures failed');
  // one look per picture that is really different; a printing without a picture goes with the clearest one of its illustration
  const alike = (a, b) => { let s = 0; for (let j = 0; j < D; j++) s += a[j] * b[j]; return s / scale / scale; }, keep = [];
  for (const l of L) {
    const own = [], lost = [];
    for (const p of l.prints) {
      const h = had.get(p.id + p.face), v = V.get(p) || (h && h.ok ? old.index.vecs.subarray(h.i * D, h.i * D + D) : null); if (!v) { lost.push(p); continue; }
      let best = null, s = ALIKE; for (const o of own) { const x = alike(o.v, v); if (x >= s) { s = x; best = o; } }
      if (best) best.prints.push(p); else own.push({ name: p.name, v, prints: [p] });
    }
    if (own.length) { lost.forEach(p => { p.guess = 1; own[0].prints.push(p); }); keep.push(...own); }
  }
  // a few playtest cards have nothing but the ordinary card back on their second side: that is no way to tell a card
  const back = keep.find(l => l.prints[0].id === BACK); if (!back) throw new Error('no picture of the card back');
  for (let k = keep.length - 1; k >= 0; k--) if (keep[k] !== back && alike(keep[k].v, back.v) >= ALIKE) { log('looks like any card back: ' + keep[k].name); keep.splice(k, 1); }
  const vecs = new Int8Array(keep.length * D); keep.forEach((l, k) => vecs.set(l.v, k * D));
  const date = new Date().toISOString().slice(0, 10), bin = writeBin({ model, vecs, scale, date, looks: keep }), check = loadBin(bin), file = `cards-${date}-${createHash('sha1').update(bin).digest('hex').slice(0, 8)}.bin`; // a name that changes with the content: phones keep the file by its address
  if (check.index.count !== keep.length || check.name(0) !== keep[0].name || !check.prints(keep.length - 1).length) throw new Error('the new file does not read back');
  fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(path.join(OUT, file), bin);
  for (const f of fs.readdirSync(OUT)) if (/^cards-.*\.bin$/.test(f) && f !== file && (!meta || f !== meta.file)) fs.rmSync(path.join(OUT, f));
  fs.writeFileSync(metaFile, JSON.stringify({ file, size: bin.length, date, count: keep.length })); log(`published ${file}, ${(bin.length / 1e6).toFixed(1)} MB, ${keep.length} looks of ${L.length} illustrations (${bad} pictures missing)`);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) buildScan(process.argv.includes('--force') || process.argv.includes('--anew'), process.argv.includes('--anew')).catch(e => { console.error('scan failed, keeping the previous file:', e.message); process.exitCode = process.argv.includes('--strict') ? 1 : 0; });
