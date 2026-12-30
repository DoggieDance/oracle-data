// What Card Kingdom charges, and what it pays, for every printing. Their public price list already carries Scryfall ids.
// Output: public/ck/<first two hex digits of the Scryfall id>.json
//   { d: date, p: { scryfallId: { n: [sell, pays, wanted, inStock, url], f: [...] , e: [...] } } }   cents; n normal, f foil, e etched
// One request a day. A failure keeps the previous files.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.dirname(fileURLToPath(import.meta.url)), OUT = path.join(process.env.PUBLIC_DIR || path.join(ROOT, 'public'), 'ck');
const UA = { 'User-Agent': 'card-scan/1.0', Accept: 'application/json' };
const LIST = 'Mystery Booster/The List';
export function shape(rows) {
  const best = new Map();
  for (const x of rows) {
    if (!/^[0-9a-f-]{36}$/.test(x.scryfall_id || '')) continue;
    const kind = /\betched\b/i.test(x.variation + ' ' + x.edition) ? 'e' : x.is_foil === 'true' ? 'f' : 'n', k = x.scryfall_id + kind, had = best.get(k);
    // a List reprint is sometimes filed under the original printing's id: the original wins
    if (had && (x.edition === LIST || had.x.edition !== LIST)) continue;
    best.set(k, { x, kind });
  }
  const shards = {};
  for (const { x, kind } of best.values()) {
    const c = v => Math.round(parseFloat(v) * 100) || 0, s = shards[x.scryfall_id.slice(0, 2)] ||= {};
    (s[x.scryfall_id] ||= {})[kind] = [c(x.price_retail), +x.qty_buying > 0 ? c(x.price_buy) : 0, +x.qty_buying || 0, +x.qty_retail || 0, String(x.url || '').replace(/^mtg\//, '')];
  }
  return shards;
}
export async function buildCardKingdom() {
  const res = await fetch('https://api.cardkingdom.com/api/v2/pricelist', { headers: UA });
  if (!res.ok) throw new Error('card kingdom ' + res.status);
  const j = await res.json(), rows = j.data || [];
  if (rows.length < 50000) throw new Error('card kingdom: only ' + rows.length + ' rows');
  const shards = shape(rows), all = Object.values(shards).flatMap(s => Object.values(s)), some = i => all.filter(p => Object.values(p).some(v => v[i] > 0)).length;
  // today: 101,000 printings, all with a price, 68,000 of them wanted. Far fewer means their list has changed its format.
  if (all.length < 60000 || some(0) < all.length * 0.8 || some(1) < 15000) throw new Error(`card kingdom: ${all.length} printings, ${some(0)} priced, ${some(1)} wanted: does not look right`);
  const d = (j.meta && j.meta.created_at || new Date().toISOString()).slice(0, 10);
  fs.mkdirSync(OUT, { recursive: true });
  let n = 0;
  for (let i = 0; i < 256; i++) { const k = i.toString(16).padStart(2, '0'), p = shards[k] || {}; n += Object.keys(p).length; fs.writeFileSync(path.join(OUT, k + '.json'), JSON.stringify({ d, p })); }
  console.log(`card kingdom: ${n} printings, ${d}`);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) buildCardKingdom().catch(e => { console.error('card kingdom failed, keeping the previous files:', e.message); process.exitCode = process.argv.includes('--strict') ? 1 : 0; });
