// Cards that are only good in a certain color although any deck may play them (Jet Medallion wants black spells), and mana "in your commander's colors". -> { W: [cards], U: …, id: [cards] }
const COL = { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G', plains: 'W', island: 'U', swamp: 'B', mountain: 'R', forest: 'G' };
module.exports = function (cards) {
  const out = { W: [], U: [], B: [], R: [], G: [], id: [] };
  cards.forEach((c, i) => { const o = (c.o || '').replace(/\([^)]*\)/g, ''), s = new Set();
    for (const m of o.matchAll(/\b(white|blue|black|red|green)(?:,? (?:and\/or|or|and) (?:white|blue|black|red|green))? (?:[a-z]+ )?(spells?|creatures?|permanents?|cards?|sources?|instant|sorcery)\b/gi)) { const before = o.slice(Math.max(0, m.index - 60), m.index).toLowerCase().split(/[.\n]/).pop(); if (/destroy|exile|protection from|nonblack|target|opponent|prevent|counter |can.t|damage (to|that)|choose|token|create/.test(before)) continue; s.add(COL[m[1].toLowerCase()]); }
    for (const m of o.matchAll(/\b(Plains|Islands?|Swamps?|Mountains?|Forests?)\b([^.\n]*)/g)) { const before = o.slice(Math.max(0, m.index - 50), m.index).toLowerCase().split(/[.\n]/).pop(); if (/(each|every|number of|control an?|control)\s+(untapped |basic |snow )?$/.test(before) || /you control/.test(m[2].slice(0, 20))) s.add(COL[m[1].toLowerCase() === 'plains' ? 'plains' : m[1].toLowerCase().replace(/s$/, '')]); }
    if (![...s].some(x => c.i.includes(x))) s.forEach(x => out[x].push(i)); if (/commander's color identity/i.test(c.o || '') && /add /i.test(c.o || '')) out.id.push(i); });
  return out;
};
