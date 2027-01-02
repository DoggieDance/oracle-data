'use strict';
// How likely is it that a condition holds at the moment it matters? From the structured condition of the reading (v94/conds.js)
// to a plain number, or to a short formula where the answer depends on the deck. The economy (flow/econ.js) works the formula out for the deck in front of it.
//
//   0.75                     the same in every deck
//   ['have', f, n, k]        n or more of f on the table (k: how much of the stock counts)
//   ['opp', f, n]            an opponent has them
//   ['type', 'Swamp', n]     lands of a basic type, by the colors of the commander
//   ['did', event, f, n, m, plus]   it happened n times this turn: rate of the event x m + plus
//   ['gain', n]              n life gained this turn        ['lifeup', n]  n life above the start
//   ['gy', f, n]             n cards f in your graveyard    ['kinds', n]   n card types there
//   ['of', f, k]             one of the k cards from the library is f
//   ['share', f, base]       what part of base (on the table) is f
//   ['devo', colors, n]      ['pow', n]  total power        ['few']  an opponent has more creatures        ['perm', n]  permanents
//   ['not', p]  ['all', p, …]  ['any', p, …]
const num = v => typeof v === 'number', list = x => Array.isArray(x) ? x : x === undefined || x === null ? [] : [x], clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const not = p => num(p) ? 1 - p : p[0] === 'not' ? p[1] : ['not', p];
const all = l => { let k = 1; const o = []; for (const p of l) if (num(p)) k *= p; else o.push(p); return !o.length ? k : o.length === 1 && k > .999 ? o[0] : ['all'].concat(k > .999 ? [] : [k], o); };
const any = l => { let k = 1; const o = []; for (const p of l) if (num(p)) k *= 1 - p; else o.push(p); return !o.length ? 1 - k : o.length === 1 && k > .999 ? o[0] : ['any'].concat(k > .999 ? [] : [1 - k], o); };
const times = (p, k) => num(p) ? p * k : ['all', k, p];
const BASIC = { Plains: 1, Island: 1, Swamp: 1, Mountain: 1, Forest: 1 };
const without = (f, ...k) => { const g = Object.assign({}, f); for (const x of k) delete g[x]; return g; };
const empty = f => !f || !Object.keys(f).some(k => !/^(who|card|zone|other|spell|my|one)$/.test(k));

// so many of something: op and number to "n or more"
const count = (q, at, dflt) => { const n = num(q.n) ? q.n : dflt === undefined ? 2 : dflt, op = q.op || '>='; let p;
  if (op === '>=') p = at(n); else if (op === '>') p = at(n + 1); else if (op === '<') p = not(at(n)); else if (op === '<=') p = not(at(n + 1));
  else if (op === '=') p = n === 0 ? not(at(1)) : all([at(n), not(at(n + 1))]); else p = at(n);
  return q.not ? not(p) : p; };

// what "it" is, as far as the sentence says: a card from the library, something on the table, or a thing of theirs
const AGAINST = /^(?:kill|counter|steal|dmg|tapdown|goad|noabil|strip|wipe|edict|stop)$/, PART = f => (f.mv && !num(f.mv[1]) || f.pow && !num(f.pow[1])) ? .35 : f.c ? .28 : f.leg ? .3 : f.tok ? .2 : f.mv ? (f.mv[0] === '<' ? clamp(.1 + .12 * f.mv[1], .1, .85) : clamp(1.05 - .13 * f.mv[1], .1, .85)) : f.pow ? (f.pow[0] === '<' ? clamp(.12 + .16 * f.pow[1], .1, .85) : clamp(1 - .16 * f.pow[1], .1, .85)) : f.kw ? .2 : f.s ? .1 : f.all ? .12 : f.t ? (f.t.includes('creature') ? .6 : f.t.includes('land') ? .1 : .25 * f.t.length) : f.multi ? .25 : f.cmd ? .15 : .5;
const LIB = f => ['of', without(f, 'card', 'zone', 'who', 'it', 'spell'), 1];
const about = (f, e, c) => { if (!f) return .5; if (f.self) return .5; if (f.who === 'you' && empty(f)) return .6; if (e && AGAINST.test(e.op) && !(e.f && e.f.who === 'you')) return PART(f); const g = without(f, 'card', 'zone', 'who', 'it', 'spell', 'other'), S = list(g.s); if (f.mv && !S.length) return PART(f); if (S.some(s => BASIC[s])) return .3; const base = S.includes('Aura') ? { t: ['enchantment'] } : S.some(s => /^(?:Equipment|Vehicle|Treasure|Food|Clue|Blood|Map)$/.test(s)) ? { t: ['artifact'] } : 0; if (base) return ['share', g, base];
  return ['share', g, g.t && !g.s && !g.leg && !g.c && !g.pow && !g.mv && !g.kw && !g.all && !g.tok ? { perm: 1, no: ['land'] } : g.t && !g.all ? { t: g.t } : { t: ['creature'] }]; };

const DID = {
  died: (q, f) => ['did', 'die', f && f.t ? without(f, 'who') : { t: ['creature'] }, q.n || 1, .7, q.f && q.f.who === 'you' ? 0 : .3],
  left: q => ['did', 'die', undefined, q.n || 1, .5, .15], descended: q => ['did', 'die', { tok: 0 }, q.n || 1, .8, .15], 'left the graveyard': () => ['did', 'mill', undefined, 1, .3, .08],
  gained: (q, f) => q.who === 'opp' ? .4 : ['gain', num(q.n) ? q.n : 1], 'gained and lost': () => times(['gain', 1], .5),
  lost: q => q.who === 'opp' ? .75 : q.who === 'you' ? .35 : q.who === 'that' ? .5 : .85, hurt: (q, f) => q.combat && f ? ['did', 'cdmg', without(f, 'who'), 1, 1, 0] : num(q.n) && q.n > 4 ? .4 : q.who === 'you' ? .5 : .75,
  hit: (q, f) => ['did', 'cdmg', empty(f) || f.same ? undefined : without(f, 'who'), q.n || 1, .9, 0], 'dealt damage': () => .7, 'excess damage': () => .3,
  attacked: (q, f) => q.who === 'self' || q.who === 'it' ? .7 : q.who === 'opp' || q.who === 'that' ? .5 : q.tpow ? times(['pow', q.tpow], .8) : ['did', 'attack', empty(f) ? undefined : without(f, 'who'), q.n || 1, (q.n || 1) > 1 ? 1 : .6, (q.n || 1) > 1 ? .3 : .1], 'attacked you': () => .35, 'attacked by you': () => .8, 'attacked or blocked': () => .7, blocked: () => .3,
  cast: (q, f) => f && f.nm === '~' ? .35 : q.when === 'last turn' ? (q.n > 1 ? .3 : q.op === '=' ? .1 : .7) : q.who === 'opp' || q.who === 'any' || q.who === 'that' ? (q.op === '=' ? .4 : (q.n || 1) > 1 ? .4 : empty(f) ? .8 : .6) : q.from ? (q.op === '=' ? .35 : .5) : ['did', 'cast', empty(f) ? undefined : without(f, 'who', 'other', 'spell'), q.n || 1, f && f.other ? .75 : 1, 0],
  'cast or copied': (q, f) => ['did', 'cast', empty(f) ? undefined : without(f, 'who', 'other', 'spell'), q.n || 1, 1.1, 0],
  entered: (q, f) => q.who === 'self' || f && f.self ? .25 : f && f.who === 'opp' ? (f.other && f.t && f.t.includes('land') ? .15 : .7) : ['did', 'enter', empty(f) ? undefined : without(f, 'who', 'other'), q.n || 1, 1, f && f.t && f.t.includes('land') ? .3 : 0],
  created: (q, f) => ['did', 'make', f && (f.s || f.t) ? without(f, 'who', 'tok') : undefined, q.n || 1, 1.1, 0], sacrificed: (q, f) => ['did', 'sac', empty(f) ? undefined : without(f, 'who', 'other'), q.n || 1, 1, 0],
  discarded: (q, f) => q.who === 'opp' || q.who === 'that' ? .3 : ['did', 'discard', undefined, q.n || 1, 1, .05], drew: q => q.who === 'opp' ? .4 : (q.n || 1) === 1 ? .95 : ['did', 'draw', undefined, q.n, .6, .4],
  counter: () => ['did', 'ctr', undefined, 1, .4, .15], 'put counters': () => ['did', 'ctr', undefined, 1, .8, .05], scried: () => ['did', 'scry', undefined, 1, .9, .05], surveiled: () => ['did', 'scry', undefined, 1, .7, .03],
  used: () => .1, 'gained control': () => .3, activated: () => .5, 'was milled': () => ['did', 'mill', undefined, 1, .5, .1], milled: () => ['did', 'mill', undefined, 1, .5, .1], 'played a land': () => .8, searched: () => .25, 'committed a crime': () => .6, 'dealt combat damage': () => .7 };

// how the card itself stands with counters: does it put them on itself?
const OWN = (c, all_) => { let b = 0; for (const A of list(all_)) for (const e of list(A.fx)) { if (e.op === 'entersctr') b = Math.max(b, .88); else if (e.op === 'ctr' && (e.on === 'self' || e.f && e.f.self)) b = Math.max(b, A.w === 'trig' ? .75 : A.w === 'act' ? clamp(.8 - .08 * ((A.cost && num(A.cost.mana) ? A.cost.mana : 0)), .35, .8) : .6); } return b; };

const chance = (q, x) => { const p = judge(q, x); return num(p) && !Number.isFinite(p) ? .5 : p; };
function judge(q, x) { // x: {e: effect, A: ability, c: card, all: all abilities, F: filter for the economy}
  if (!q) return undefined; const { e, A, c } = x || {}, F = x && x.F || (f => f), at = p => q.not ? not(p) : p, f = q.f && F(q.f);
  switch (q.k) {
    case 'all': return at(all(list(q.l).map(y => one(y, x)))); case 'any': return at(any(list(q.l).map(y => one(y, x)))); case 'not': return not(all(list(q.l).map(y => one(y, x))));
    case 'text': return at(num(q.p) ? q.p : .5);
    case 'time': if (q.v === 'my turn' && q.not) return e && e.op === 'altcost' ? .8 : .65; return at({ 'my turn': .95, 'my main phase': .9, 'first combat': .95, 'their turn': e && e.op === 'altcost' ? .8 : .6, "not that player's turn": .7, 'my end step': .25, 'first end step': .95, 'my combat': .5, night: .4, day: .5 }[q.v] || .5);
    case 'paid': { const v = q.v; if (v === 'reveal' || v === 'behold' || v === 'had') return at(f ? any([['have', without(f, 'who', 'zone'), 1, 1]].concat(v === 'had' ? [] : [['of', without(f, 'who', 'zone', 'card'), 4]])) : .5); return at({ kicker: .5, gift: .5, extra: .55, escape: .35, teamwork: .5, tribute: .5, bargain: .6, foretell: .6, prowl: .4, sneak: .45, surge: .5, spectacle: .5, madness: .35, 'web-slinging': .5, freerunning: .4, emerge: .5, evidence: .6, life: .3, 'a sacrifice': .4 }[v] || .5); }
    case 'done': { const v = q.v; if (q.who === 'you') return v === 'do' ? (q.not ? .45 : 1) : v === 'discard' ? at(['did', 'discard', undefined, 1, .35, .02]) : v === 'can' ? (q.not ? .1 : .9) : v === 'pay' ? at(.8) : at(.8); return v === 'do' ? (q.not ? .55 : 1) : v === 'can' ? (q.not ? .25 : .75) : at(.5); }
    case 'status': { const v = q.v, n = q.n; if (v === 'monarch') return at(q.who === 'you' ? .5 : q.who === 'nobody' ? .3 : .35); if (/city's blessing/.test(v)) return at(['perm', 10]); if (/completed dungeon/.test(v)) return at(['did', 'dungeon', undefined, 1, .9, .02]); if (/full party/.test(v)) return at(.12); if (v === 'ring') return n > 2 ? .35 : .6; if (v === 'players out') return .06; if (v === 'ring-bearer') return at(.6); if (/max speed/.test(v)) return at(.45); return at(.5); }
    case 'have': { const g = q.f || {}, who = q.who, n = num(q.n) ? q.n : 1;
      if (who === 'opp' || who === 'that' || who === 'def' || who === 'eachopp') { return count(q, m => who === 'opp' ? ['opp', without(F(g), 'who'), m] : times(['opp', without(F(g), 'who'), m], .6), 1); }
      if (who === 'all' && n > 3 && g.t && g.t.includes('creature') && !g.s) return count(q, m => ['have', without(F(g), 'who'), Math.max(1, m - 9), 1], 1);
      if (g.nm || g.named) return count(q, m => clamp(.06 / m, .01, .06), 1); if (g.notmine) return count(q, m => m <= 1 ? .35 : .2, 1); if (g.samename || g.alike || g.same) return at(.5); if (g.cmd) return at(q.op === '=' && n === 0 ? .25 : .78); const L = g.t && g.t.length === 1 && g.t[0] === 'land', bt = list(g.s).filter(s => BASIC[s]);
      if (bt.length && bt.length === list(g.s).length && !list(g.q).length) return count(q, m => bt.length === 1 || g.sall ? all(bt.map(s => ['type', s, m])) : any(bt.map(s => ['type', s, m])), 1);
      if (L && !g.s && !list(g.q).length && !g.nm && !g.leg && !g.kw) return count(q, m => g.unlike ? clamp(1.1 - .1 * m, .1, .9) : g.basic ? clamp(1.1 - .16 * m, .05, .95) : clamp(1.35 - .14 * (m + (g.other ? 1 : 0)), .1, .97), 1);
      const h = without(F(g), 'who', 'powers', 'unlike', 'my'); if (h.self && empty(without(h, 'self'))) return at(.9);
      const p = count(q, m => ['have', h, m, g.powers ? .5 : g.tapd && !g.t ? .6 : 1], 1); return who === 'any' ? any([p, ['opp', h, n]]) : p; }
    case 'did': { if (num(q.n) && (q.op === '>' || q.op === '<=')) q = Object.assign({}, q, { op: q.op === '>' ? '>=' : '<', n: q.n + 1 }); if (q.op === '<' && num(q.n) && q.n > 0) return not(judge(Object.assign({}, q, { op: '>=' }), x)); const d = DID[q.v]; let p = d ? d(q, f) : .5; if (q.op === '=' && q.n === 0 || q.not) p = q.when === 'last turn' && q.v === 'cast' ? p : not(d ? d(Object.assign({}, q, { n: 1, op: '>=' }), f) : .5); if (q.v === 'cast' && q.who === 'you' && q.op === '=' && q.n === 0 && q.when === 'turn' && !q.from) p = any([.25, p]); if (q.when === 'last turn' && q.v !== 'cast') p = times(p, .8); if (q.when === 'game') p = any([p, p, p]); return p; }
    case 'way': { const n = num(q.n) ? q.n : 1, v = q.v, zero = q.op === '=' && n === 0, on = p => zero || q.not ? not(p) : p; if (v === 'milled' || v === 'revealed' || v === 'exiled' || v === 'put onto the battlefield' || v === 'returned') { const k = e && e.deep ? e.deep : (list(A && A.fx).find(y => /^(?:mill|look|dig|exlib)$/.test(y.op) && (num(y.n) || num(y.deep))) || {}); const d = num(k) ? k : num(k.deep) ? k.deep : num(k.n) ? k.n : 1; return empty(f) ? on(n > 2 ? .5 : .9) : on(n === 1 ? ['of', without(f, 'who', 'card', 'zone'), clamp(d, 1, 60)] : times(['of', without(f, 'who', 'card', 'zone'), clamp(d / n, 1, 30)], .8)); }
      if (v === 'discarded') return on(empty(f) ? .85 : ['of', without(f, 'who', 'card', 'zone'), 1.4]); if (v === 'drawn') return zero ? .3 : on(n > 2 ? .4 : .8); if (v === 'sacrificed') return on(empty(f) || f.perm ? .7 : ['have', without(f, 'who'), n, .6]); if (v === 'dead' || v === 'destroyed') return on(.7); if (v === 'cast') return on(.6); if (v === 'created') return on(.7); if (v === 'prevented') return on(.8); if (v === 'dealt damage') return on(.7); if (v === 'excess damage') return on(.35); return on(.5); }
    case 'nth': { const n = q.n || 1; if (q.what === 'draw') return at(n === 1 ? .35 : ['did', 'draw', undefined, n, .6, .4]); if (q.what === 'cast') return at(q.when === 'game' ? .1 : n === 1 ? .6 : ['did', 'cast', undefined, n, 1, 0]); if (q.upto && n > 1) return at(.95); return at(n === 1 ? .8 : n === 2 ? .28 : n === 3 ? .1 : .05); }
    case 'hand': { const you = q.who === 'you'; return count(q, m => m <= 1 ? (you ? .82 : .88) : m === 2 ? (you ? .8 : .85) : clamp(1.05 - .125 * m, .04, .8), 0); }
    case 'life': { const n = num(q.n) ? q.n : 0; if (q.start === .5) return at(/</.test(q.op || '') ? .22 : .78); if (q.start) return at(/</.test(q.op || '') ? .6 : n > 0 ? ['lifeup', n] : ['lifeup', 1]); const m = q.who === 'you' ? 30 : 28, p = v => v > 42 ? ['lifeup', v - 40] : clamp(1 - Math.exp(-Math.pow((44 - v) / 13, 1.6)), .05, .92); if (q.op === '=') return at(.04); return count(q, p, m); }
    case 'more': { const w = q.what, opp = q.who === 'opp', you = q.who === 'you'; if (w === 'creatures' && opp && q.than === 'you') return at(['few']); if (w === 'creatures' && you) return at(times(not(['few']), .8)); return at(w === 'lands' ? (opp ? .65 : you ? .3 : .5) : w === 'life' ? (opp ? .75 : you ? (q.than === 'opp' ? .8 : .35) : .45) : w === 'cards in hand' ? (opp ? .7 : you ? (/each/.test(q.than || '') ? .35 : .7) : .5) : .45); }
    case 'total': return q.of === 'pow' || q.of === 'power' ? count(q, m => ['pow', m], 8) : at(.5);
    case 'pow': return count(q, m => ['pow', m], 8);
    case 'host': return at(q.v ? { attacking: .5, untapped: .5, tapped: .5, 'face down': .1 }[q.v] || .5 : f ? (q.of === 'permanent' ? (f.t && f.t.includes('creature') ? .75 : .2) : any([.1, ['share', without(f, 'who'), { t: ['creature'] }]])) : .5);
    case 'came': return at(q.from === 'gy' ? ['did', 'mill', undefined, 1, .25, .12] : q.from ? .3 : q.mine ? .8 : .5);
    case 'zone': return at(q.v === 'cmd' ? .95 : q.v === 'bf' ? (q.of ? .6 : .95) : q.v === 'gy' ? (q.above ? .15 : .35) : /exile/.test(q.v || '') ? .5 : q.v === 'suspended' ? .6 : .5);
    case 'stash': return count(q, m => m <= 1 ? .7 : m <= 3 ? .45 : .3, 1);
    case 'unspent': return at(.25);
    case 'roll': { const m = 6; return at(q.v ? .5 : count(Object.assign({}, q, { not: undefined }), v => clamp((m - v + 1) / m, 0, 1), 1)); }
    case 'x': return count(q, m => clamp(1.15 - .15 * m, .13, .95), 5);
    case 'lib': return q.op === '=' && !q.n ? at(.04) : count(q, m => m <= 20 ? .97 : m <= 60 ? .8 : .02, 10);
    case 'best': return at(q.by === 'pow' || !q.by ? any([.25, ['have', { t: ['creature'], pow: ['>', 5] }, 1, 1]]) : .5);
    case 'colors': return count(q, m => clamp(1.4 - .25 * m, .1, .95), 5); case 'domain': return count(q, m => clamp(1.3 - .2 * m, .1, .95), 3); case 'doors': return count(q, m => m <= 1 ? .8 : .4, 2);
    case 'top': return at(q.of === 'gy' ? .3 : f ? ['of', without(f, 'who', 'card', 'zone'), 1] : .5);
    case 'common': return at(.3); case 'vote': return at(.5); case 'coin': return .5; case 'clash': return .5; case 'only': return at(.4);
    case 'targets': return at(q.you ? .4 : f ? (f.who === 'you' ? .7 : f.atk || f.tapd ? .5 : PART(f)) : .5);
    case 'pctrs': { const n = num(q.n) ? q.n : 1; if (q.v === 'poison') { const p = m => ['did', 'poison', undefined, 1, m > 1 ? .7 : 1.3, .01]; return count(q, p, 1); } if (q.v === 'rad') return count(q, () => ['did', 'o:mill', undefined, 1, .2, .02], 1); if (q.who === 'you' && q.v === 'energy') return at(['did', 'energy', undefined, n, 1.3, 0]); if (q.who === 'you' && /experience/.test(q.v || '')) return at(['did', 'xp', undefined, n, 1.5, 0]); return at(.4); }
    case 'types': return q.of && /sacrificed/.test(q.of) ? at(.2) : count(q, m => ['kinds', /mana value/.test(q.of || '') ? m - .5 : m], 4);
    case 'formation': return at({ 'an unblocked attacker': .6, 'a poisoned player is attacked': ['did', 'poison', undefined, 1, 1, .01], 'you are attacked': .35, 'somebody attacks you': .4 }[q.v] || (q.v === 'attackers' ? ['did', 'attack', empty(f) ? undefined : without(f, 'who'), q.n || 1, 1.2, .1] : .5));
    case 'mana': return at(q.op === '=' && q.n === 0 ? .04 : q.than ? .5 : q.c ? .6 : q.src ? .4 : count(Object.assign({}, q, { not: undefined }), m => clamp(1.15 - .13 * m, .08, .95), 1));
    case 'cast': if (q.not && (!q.from || q.from === 'hand')) return ['uncast', q.from ? 1 : 0]; if (q.from === 'exile' && c && /\b(?:foretell|plot|suspend|impending|adventure)\b/i.test(JSON.stringify(c.k || '') + (c.y || '') + (c.x || c.o || ''))) return at(.55); return at(q.from === 'gy' ? ((e || A) && A && A.w === 'spell' ? .35 : .15) : q.from === 'exile' ? .25 : q.from === 'nohand' ? .3 : q.from === 'hand' ? .9 : q.main ? .5 : .95);
    case 'gy': { if (q.who === 'opp' || q.who === 'any' || q.who === 'all') return count(q, m => q.f && !empty(q.f) ? clamp(.95 - .07 * m, .05, .95) : clamp(1.25 - .07 * m, .08, .97), 1); if (q.who !== 'you' && q.who !== undefined) return count(q, m => clamp(1 - .085 * m, .06, .9), 1); const g = empty(f) ? undefined : without(f, 'who', 'card', 'zone'); return count(q, m => ['gy', g, m], 1); }
    case 'devo': return count(q, m => ['devo', list(q.c), m], 5);
    case 'ctrs': { const v = q.v || '', self = q.of === 'self' || q.of === 'it' && A && list(A.ev).every(y => y.who === 'self' || y.e === 'turn') && !(A && A.ev && !A.ev.length); if (q.was && q.n === 0) return at(q.op === '=' ? .85 : .5); if (v === '+1/+1' || v === 'any kind of' || !v) { const own = self ? OWN(c, x && x.all) : 0; return count(q, m => own ? clamp(own - .09 * (m - 1), .04, .9) : m <= 1 ? ['did', 'ctr', undefined, 1, .45, .05] : ['did', 'ctr', undefined, 1, .45 / Math.sqrt(m), .01], 1); } if (v === '-1/-1') return count(q, () => ['did', 'mctr', undefined, 1, .5, .05], 1); return count(q, m => m >= 15 ? .03 : m >= 6 ? .12 : m >= 4 ? .27 : m === 3 ? .35 : m === 2 ? .5 : .6, 1); }
    case 'self': { const v = q.v; if (v === 'equipped' && !q.n) return at(['have', { s: ['Equipment'] }, 1, .4]); if (/^enchanted/.test(v || '')) return count(Object.assign({}, q, { v: undefined }), m => v === 'enchanted or equipped' ? any([['have', { s: ['Equipment'] }, 1, .4], ['have', { s: ['Aura'] }, 1, .35]]) : ['have', { s: ['Aura'] }, m, .35], 1); if (v === 'equipped') return ['have', { s: ['Equipment'] }, q.n || 1, .5];
      if (f && f.pow && c) { const p0 = +((c.f ? c.f[0].p : c.p) || 0) || 0, n = f.pow[1], d = n - p0; return at(f.pow[0] === '>' ? (d <= 0 ? .95 : d === 1 ? .5 : d <= 3 ? .35 : .2) : f.pow[0] === '<' ? (p0 <= n ? .85 : .1) : .3); } if (f) return at(f.t ? (f.t.includes('creature') ? .5 : .8) : f.tok ? .1 : .55);
      return at({ tapped: .5, untapped: .5, attacking: .6, blocking: .3, renowned: .4, monstrous: .5, 'paired with another creature': .75, 'attached to a creature': .8, 'attached to a creature of yours': .8, 'the ring-bearer': .5, suspected: .4, saddled: .6, 'being declared as an attacker': .5 }[v] || .5); }
    case 'it': { const v = q.v; if (q.best) return at(.45); if (q.q && q.q.k === 'name') return at(.06); if (/most life/.test(v || '')) return at(.8); if (v === 'a mana ability') return q.not ? .95 : .05; if (v === 'a token') return at(.3); if (v === 'equipped') return at(['have', { s: ['Equipment'] }, 1, .3]); if (v === 'enchanted') return at(['have', { s: ['Aura'] }, 1, .3]); if (/all colors/.test(v || '')) return at(.05); if (v) return at({ attacking: .5, untapped: .5, tapped: .4 }[v] || .4); if (!f) return at(.5); if (f.tou && f.tou[0] === '<' && f.tou[1] <= 0) return at(.25); const isCard = f.card || q.f && q.f.card || q.of === 'spell' && 0; if (isCard) return at(LIB(f)); if (q.of === 'spell') return at(e && AGAINST.test(e.op) ? PART(f) : f.perm ? .7 : ['of', without(f, 'who', 'spell', 'it'), 1.5]); if (q.of === 'token') return at(f.t && f.t.includes('creature') ? .7 : .3); return at(about(f, e, c)); }
  }
  return undefined; }
const one = (q, x) => { const p = chance(q, x); return p === undefined ? .5 : p; };
module.exports = { chance };
