'use strict';
// Keyword abilities exactly as the rulebook defines them: one place, every detail. Runs last, over whatever the readings hold for a keyword.
//   keyw = require('./keyw.js')(R, CO, HM, ST, fit);   keyw(card, r)
// The definitions stand in rulebook.js and are read by the strict reader like printed sentences; only what it cannot read yet is written here by hand (BY).
const list = x => Array.isArray(x) ? x : x === undefined || x === null ? [] : [x], cp = (o, ...x) => Object.assign({}, o, ...x);
const SELF = { self: 1, who: 'any' }, CREA = { t: ['creature'], who: 'you' }, D = require('./rulebook.js');
module.exports = (R, CO, HM, ST, fit) => {
  const memo = new Map(), T = (s, p) => ({ k: 'text', s, p });
  // the definition of one keyword as facts; n: the number behind it, x: what else stands there (a name, a kind of thing)
  const def = (k, n, x) => { const key = k + '|' + n + '|' + (x || ''); if (memo.has(key)) return memo.get(key); let out = null; if (D[k]) { const o = D[k].replace(/\bN\b/g, n === undefined ? 1 : n).replace(/\{C\}/g, '{1}').replace('NAME', x || '').replace('FILTER', x || 'creature').replace(/~/g, 'Zyxwv'), L = ST.card({ n: 'Zyxwv', t: 'Creature — Human', o, k: [], p: '2', q: '2' }); if (L.length && L.every(l => l.A)) out = [].concat(...L.map(l => [].concat(...[l.A].concat(list(l.more)).map(a => fit(a))))); } memo.set(key, out); return out; };
  const ev = (A, e, who) => list(A.ev).some(x => x.e === e && (!who || x.who === who)), one = (A, op, t) => { const l = list(A.fx); return l.length === 1 && l[0].op === op && (!t || t(l[0])); }, num = v => typeof v === 'number' ? v : undefined;
  const atk = A => ev(A, 'attack', 'self'), hit = A => ev(A, 'cdmg', 'self'), etb = A => ev(A, 'enter', 'self'), die = A => ev(A, 'die', 'self'), cast = A => ev(A, 'cast', 'you'), copy = A => one(A, 'token', e => e.copy);
  // by which shape the older readers hold a keyword (they do not write its name down)
  const IS = {
    training: A => atk(A) && one(A, 'ctr', e => e.on === 'self'), dethrone: A => atk(A) && one(A, 'ctr', e => e.on === 'self'), mentor: A => atk(A) && one(A, 'ctr', e => e.on === 'one'), evolve: A => ev(A, 'enter', 'you') && one(A, 'ctr', e => e.on === 'self'),
    exalted: A => list(A.ev).some(e => e.alone) && one(A, 'pump'), extort: A => cast(A) && one(A, 'drain'), prowess: A => cast(A) && one(A, 'pump', e => e.on === 'self'), undying: A => die(A) && one(A, 'reanimate', e => e.self), persist: A => die(A) && one(A, 'reanimate', e => e.self),
    renown: A => hit(A) && one(A, 'ctr', e => e.on === 'self'), afflict: A => atk(A) && one(A, 'drain'), annihilator: A => atk(A) && one(A, 'edict'), 'battle cry': A => atk(A) && one(A, 'pump', e => e.on === 'each'), firebending: A => atk(A) && one(A, 'mana'),
    cascade: A => one(A, 'cascade'), storm: A => one(A, 'copyspell', e => e.storm), myriad: A => atk(A) && copy(A), mobilize: A => atk(A) && one(A, 'token', e => e.atk && !e.copy), fabricate: A => etb(A) && one(A, 'token', e => list(e.s).includes('Servo')), afterlife: A => die(A) && one(A, 'token', e => list(e.s).includes('Spirit')),
    embalm: A => A.cost && A.cost.fromGy && copy(A), eternalize: A => A.cost && A.cost.fromGy && copy(A), encore: A => A.cost && A.cost.fromGy && copy(A), offspring: A => etb(A) && A.cost && copy(A), squad: A => etb(A) && A.cost && copy(A),
    vanishing: A => one(A, 'vanish'), fading: A => one(A, 'vanish'), dredge: A => one(A, 'dredge'), 'cumulative upkeep': A => one(A, 'keep', e => e.grow), cycling: A => A.cost && A.cost.fromHand && one(A, 'draw')
  };
  // written by hand: what the strict reader cannot read yet, or what the deck economy keeps in a form of its own
  const BY = {
    myriad: A => cp(A, { may: 1, fx: [{ op: 'token', n: 2, copy: 1, of: { self: 1 }, p: 'x', q: 'x', t: ['creature'], atk: 1, tapped: 1, brief: 1, end: 'ex', cb: 1, may: 1 }] }),
    encore: A => cp(A, { sorc: 1, fx: [{ op: 'token', n: 1, foreach: 'opponent', copy: 1, of: { self: 1 }, p: 'x', q: 'x', t: ['creature'], atk: 1, haste: 1, brief: 1, end: 'sac' }] }),
    offspring: A => A, squad: A => cp(A, { cost: cp(A.cost, { opt: 1, times: 1 }), fx: A.fx.map(e => cp(e, { paid: 1 })) }), cascade: A => A, dredge: A => A, vanishing: A => A, fading: A => A, cycling: A => A, 'cumulative upkeep': A => A,
    storm: A => cp(A, { fx: [{ op: 'copyspell', n: 2, storm: 1, self: 1 }] }),
    riot: A => cp(A, { modes: list(A.modes).map(m => cp(m, { fx: m.fx.map(e => { const x = cp(e); if (x.op === 'give') delete x.eot; return x; }) })) }),
    provoke: A => cp(A, { may: 1, st: 1, fx: [{ op: 'lure', n: 1, one: 1, on: 'self', by: { t: ['creature'], who: 'opp' }, cbt: 1, may: 1 }, { op: 'untap', n: 1, f: { t: ['creature'], who: 'opp', it: 1 } }] }),
    rampage: (A, card) => cp(A, { fx: A.fx.map(e => cp(e, { ext: { k: 'n', m: .3, am: cp(HM.read('the number of creatures blocking it', card), { plus: -1 }) } })) }),
    champion: (A, card, n) => { const s = card.k && /champion an? ([a-z ,]+?)(?:\.|\n|$| \()/i.exec(String(card.o || '')), L = def('champion', 1, s ? s[1].toLowerCase() : 'creature'); return L ? L.map((B, i) => cp(i ? {} : A, B, { kw: 1, k: 'champion', st: 1 })) : A; },
    devour: (A, card) => cp(A, { fx: A.fx.map(e => cp(e, { ext: cp(e.ext, { am: HM.read('the number of creatures sacrificed this way', card) }) })) }), amplify: (A, card) => cp(A, { fx: A.fx.map(e => cp(e, { ext: cp(e.ext, { am: HM.read('the number of creature cards revealed this way', card) }) })) })
  };
  const SKIP = new Set(['kw', 'k', 'cost', 'face', 'p', 'need', 'lim']), NUMBER = { renown: 'ctr', afflict: 'drain', annihilator: 'edict', firebending: 'mana', mobilize: 'token', fabricate: 'token', afterlife: 'token', frenzy: 'pump', melee: 0 };
  const redo = (A, k, card) => {
    if (BY[k]) return BY[k](A, card); const e = list(A.fx)[0] || {}, n = k in NUMBER ? k === 'frenzy' ? num(e.p) : num(e.n) : 1; if (n === undefined || e.ext && k in NUMBER) return A; const L = def(k, n); if (!L || !L.length) return A;
    const B = L[0], out = {}; for (const q in A) if (SKIP.has(q)) out[q] = A[q]; for (const q in B) if (q !== 'cost' && q !== 'st') out[q] = B[q]; if (e.w !== undefined && list(out.fx).length === 1) out.fx = [cp(out.fx[0], { w: e.w })]; out.st = 1; return out;
  };
  const DONE = new Set(['training', 'dethrone', 'mentor', 'evolve', 'exalted', 'extort', 'prowess', 'undying', 'persist', 'renown', 'afflict', 'annihilator', 'battle cry', 'firebending', 'myriad', 'mobilize', 'fabricate', 'afterlife', 'embalm', 'eternalize', 'encore', 'squad', 'storm', 'riot', 'provoke', 'rampage', 'melee', 'increment', 'champion', 'gravestorm', 'devour', 'amplify', 'frenzy']);
  return function keyw(card, r) {
    const K = new Set(list(card.k).map(x => String(x).toLowerCase())), out = [];
    for (const A of r.abil) {
      if (!A.kw) { out.push(A); continue; } let k = A.k; if (!k && A.w !== 'again') k = Object.keys(IS).find(q => K.has(q) && IS[q](A)); if (!k) { out.push(A); continue; } const B = A.k === k ? A : cp(A, { k }); if (!DONE.has(k)) { out.push(B); continue; } out.push(...list(redo(B, k, card)));
    }
    { const said = (String(card.o || (card.f || []).map(f => f.o).join('\n')).match(/^cascade(?:, cascade)+/im) || [''])[0].split(',').length; if (said > 1) for (let i = 0; i < out.length; i++) if (out[i].k === 'cascade') out[i] = cp(out[i], { fx: list(out[i].fx).map(e => e.op === 'cascade' ? cp(e, { n: said }) : e) }); const at = /It's an artifact creature at (\d+)\+/i.exec(String(card.o || '')); if (at) for (let i = 0; i < out.length; i++) if (out[i].k === 'station') out[i] = cp(out[i], { fx: list(out[i].fx).map(e => e.how === 'station' ? cp(e, { at: +at[1] }) : e) }); }
    // two keywords that bring a second half with them
    const has = (k, t) => out.some(A => A.k === k && (!t || t(A)));
    { const m = /^partner with ([^\n(.]+)/im.exec(String(card.o || (card.f || []).map(f => f.o).join('\n'))); if (m && !has('partner with')) { const L = def('partner with', 1, m[1].trim()); if (L) out.push(...L.map(B => cp(B, { kw: 1, k: 'partner with', st: 1 }))); } }
    if (has('unleash') && !has('unleash', A => list(A.fx).some(e => e.op === 'stop'))) { const L = def('unleash', 1); if (L) out.push(...L.map(B => cp(B, { kw: 1, k: 'unleash', st: 1 }))); }
    r.abil = out; return r;
  };
};
