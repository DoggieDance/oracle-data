// The engine of a deck: every piece the commander's deck is built on stands in one of three steps.
// Fuel: what it runs on. Boosts: what makes it stronger, or happen more often. Payoffs: what turns all of that into a win.
//   const EN = makeEngine(facts)      facts[i]: the abilities of card i, read with their numbers
//   EN.step(lead, '~tokens' | ':Goblin', points) -> 'fuel' | 'boost' | 'payoff'      points: 1 … 3, how much the plan wants it
//   EN.steps(lead, roles, chosen) -> [{ step, pieces: [role key, …] }]      chosen: what the weekly job worked out (src/engines.cjs); without it the strongest wishes of the plan
'use strict';
function makeEngine(facts) {
  const list = x => Array.isArray(x) ? x : x ? [x] : [], STEPS = ['fuel', 'boost', 'payoff'];
  const BOOST = new Set('reducers copyspell tokendoubler anthems blink cheat counterdoubler proliferate damagedoubler unblockable pumpone haste doublestrike extracombat untap triggers clones tutors lure deathtouch protect abilitypay'.split(' '));
  const PAYOFF = new Set('spellpay artpay attachpay enchpay historicpay deathpay enterspay reanimate regrow discardpay gypay counterpay landfall drawpay lifegainpay attackpay hitpay exilepay manasinks fight hate'.split(' '));
  // what depends on the commander: fuel for one that waits for it, or where it is the heart of the deck, for the others what they get out of it. gy, o:gy: it uses cards in your graveyard, in an opponent's
  const WAITS = { sacoutlets: ['die', 'sac', 'leave', 'gy'], burn: ['dmg', 'o:dmg', 'o:lose', 'o:hurt'], drain: ['o:lose', 'dmg', 'lose'], goad: ['oppattack', 'o:attack'], discard: ['o:discard', 'o:gy'], millopp: ['o:mill', 'o:gy'], edicts: ['o:sac', 'o:die', 'o:gy'], theft: ['steal'], politics: ['o:draw', 'monarch'], oppdraw: ['o:draw'], tapdown: ['o:tap'], bounce: ['bounced', 'o:bounced'], stax: ['o:cast'], poison: ['poison'], tricks: ['cast', 'target'], monarch: ['monarch'], castexile: ['xcast'] }, ELSE = { tricks: 'boost' };
  const COUNTS = { died: 'die', saced: 'sac', gained: 'gain', drawn: 'draw', lostlife: 'o:lose', cast: 'cast', discarded: 'discard', milled: 'mill' };
  const memo = new Map(), waits = L => { let h = memo.get(L); if (h) return h; h = new Set(); for (const A of (facts[L] || {}).abil || []) { for (const e of list(A.ev)) if (e.who !== 'self') { h.add((e.who === 'opp' ? 'o:' : '') + e.e); if (e.who === 'any') h.add('o:' + e.e); if (e.e === 'enter' && e.f && list(e.f.t).includes('land')) h.add('land'); }
    for (const e of A.fx || []) { const k = e.ext && COUNTS[e.ext.k]; if (k) h.add(k); if (e.op === 'dbldmg') h.add('dmg'); if (e.op === 'monarch') h.add('monarch'); if (e.op === 'steal') h.add('steal'); if (/^(?:reanimate|regrow|impulse|free|gycast|cheat)$/.test(e.op) && (e.f && e.f.zone === 'gy' || e.op === 'reanimate' || e.op === 'regrow' || e.op === 'gycast')) { const o = e.f && (e.f.who === 'opp' || e.f.who === 'any') || e.any; h.add('gy'); if (o) h.add('o:gy'); } } } memo.set(L, h); if (memo.size > 24) memo.delete(memo.keys().next().value); return h; };
  const step = (L, key, w) => { if (key[0] === ':') return 'fuel'; const t = key.replace('~', ''); if (BOOST.has(t)) return 'boost'; if (PAYOFF.has(t)) return 'payoff'; const on = WAITS[t]; if (!on || w >= 3 || on.some(x => waits(L).has(x))) return 'fuel'; return ELSE[t] || 'payoff'; };
  const MOST = 3;
  const steps = (L, roles, chosen) => { const c = chosen || STEPS.map(s => Object.keys(roles).filter(k => !roles[k].job && roles[k].pt >= 2 && step(L, k, roles[k].pt) === s).sort((a, b) => roles[b].pt - roles[a].pt).slice(0, MOST)); return STEPS.map((s, q) => ({ step: s, pieces: (c[q] || []).filter(k => roles[k]) })); };
  return { STEPS, step, steps, waits };
}
if (typeof module !== 'undefined') module.exports = { makeEngine };
