// Readings corrected by hand, card by card, in the usual fact language (v94/FACTS.md). They win over every reader as long as the printed text is the same.
//   fixed.json: { "<card name>": { h: mark of the printed text, abil: [abilities], why: what was wrong } }        filled by  node v95/read/fix.cjs take <files>
'use strict'; const fs = require('fs'), path = require('path'); let D = {}; try { D = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixed.json'), 'utf8')); } catch (e) { D = {}; }
const text = c => (c.f && c.f.length ? c.f.map(f => f.o || '').join('\n//\n') : c.o || ''), hash = s => { let h = 5381; for (let k = 0; k < s.length; k++) h = (Math.imul(h, 33) ^ s.charCodeAt(k)) >>> 0; return h.toString(36); };
module.exports = { D, hash: c => hash(text(c)), get: c => { const e = D[c.n]; return e && e.h === hash(text(c)) ? JSON.parse(JSON.stringify(e.abil)) : null; } };
