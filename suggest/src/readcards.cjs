// What every card does, as facts.   facts(cards, kinds) -> { facts: [{ abil }], miss, fresh: [cards read just now] }
// A card whose text is still the one of expert/facts.json.gz keeps the facts from there: two independent readings went into them (ORACLE's own and the one of phase.rs, see THANKS there).
// A new card, or one with a new text, is read here and now by ORACLE's own reader (../reader).
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib'), H = path.join(__dirname, '..'), FILE = path.join(H, 'expert', 'facts.json.gz');
// the text without reminders in brackets, upper case and spacing: a change in those changes nothing about what the card does
const mark = c => require('crypto').createHash('md5').update([c.n, c.t, c.o, c.m, c.p, c.q, c.l].map(x => x === undefined || x === null ? '' : String(x)).join('|').replace(/\([^)]*\)/g, '').replace(/\s+/g, ' ').toLowerCase()).digest('base64').slice(0, 8);
const reader = kinds => { const R = require('../flow/read.js'); R.setSubtypes(kinds); const B = require('../reader/both.js'), L = require('../reader/lower.js'); return c => { const r = B.read(c); return { abil: JSON.parse(JSON.stringify(L.lower(r.abil, c))), miss: r.miss.length }; }; };
const facts = (cards, kinds, O = {}) => { const old = O.old || (fs.existsSync(FILE) ? JSON.parse(zlib.gunzipSync(fs.readFileSync(FILE)).toString('utf8')) : {}), fresh = []; let read = null, miss = 0; const out = cards.map(c => { const k = old[c.id]; if (k && k[0] === mark(c)) return { abil: k[1] }; if (!read) read = reader(kinds); fresh.push(c); try { const r = read(c); miss += r.miss; return { abil: r.abil }; } catch (e) { miss++; return { abil: [] }; } }); return { facts: out, miss, fresh }; };
module.exports = { facts, mark, reader };
