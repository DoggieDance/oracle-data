// One small file of every card that is legal in Commander, with its community tags: cache/db.json
import fs from 'node:fs'; import path from 'node:path'; import readline from 'node:readline'; import { fileURLToPath } from 'node:url'; import own from './ownkw.cjs';
const C = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'cache');
const lines = f => readline.createInterface({ input: fs.createReadStream(path.join(C, f)), crlfDelay: Infinity });
const cards = [], skip = { legal: 0, layout: 0 };
for await (const l of lines('oracle-cards.jsonl')) { if (l.length < 5) continue; const c = JSON.parse(l.replace(/,\s*$/, ''));
  if (!c.legalities || c.legalities.commander !== 'legal') { skip.legal++; continue; } if (['token', 'double_faced_token', 'emblem', 'art_series', 'vanguard', 'planar', 'scheme'].includes(c.layout)) { skip.layout++; continue; }
  const f = c.card_faces || [];
  cards.push({ id: c.oracle_id || (f[0] && f[0].oracle_id), n: c.name, t: c.type_line || f.map(x => x.type_line).join(' // '), o: c.oracle_text != null ? c.oracle_text : f.map(x => x.oracle_text || '').join('\n//\n'), m: c.mana_cost || (f[0] && f[0].mana_cost) || '', v: c.cmc || 0, p: c.power, q: c.toughness, l: c.loyalty, c: c.colors || (f[0] && f[0].colors) || [], i: c.color_identity || [], k: c.keywords || [], r: c.edhrec_rank || null, s: c.set, d: c.released_at, y: c.layout, g: c.produced_mana, st: c.set_type, ra: c.rarity, gc: c.game_changer ? 1 : 0, rs: c.reserved ? 1 : 0, fr: c.frame_effects, sl: c.scryfall_uri ? c.id : c.id, f: f.length ? f.map(x => ({ n: x.name, t: x.type_line, o: x.oracle_text, m: x.mana_cost, p: x.power, q: x.toughness, l: x.loyalty, c: x.colors })) : undefined }); }
cards.forEach(c => { c.k = own(c); });
const at = new Map(cards.map((c, i) => [c.id, i])); const tags = [];
let shape = null; for await (const l of lines('oracle-tags.jsonl')) { if (l.length < 5) continue; const t = JSON.parse(l.replace(/,\s*$/, '')); if (!shape) { shape = Object.keys(t); console.log('tag fields', shape.join(' ')); } tags.push(t); }
const tl = tags.map(t => ({ id: t.id, s: t.slug, n: t.label || t.name, d: t.description || '', up: t.parent_ids || [], down: t.child_ids || [], c: (t.taggings || []).map(x => [at.get(x.oracle_id), x.weight, x.annotation || '']).filter(x => x[0] !== undefined) }));
fs.writeFileSync(path.join(C, 'db.json'), JSON.stringify({ cards, tags: tl })); console.log('cards', cards.length, 'left out', skip, 'tags', tl.length, 'taggings', tl.reduce((a, t) => a + t.c.length, 0));
console.log('commanders, roughly', cards.filter(c => /Legendary/.test(c.t) && /Creature/.test(c.t.split('//')[0])).length); const w = {}; tl.forEach(t => t.c.forEach(x => w[x[1]] = (w[x[1]] || 0) + 1)); console.log('strength labels', w);
