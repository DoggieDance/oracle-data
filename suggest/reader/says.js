// A third witness: does a reading answer every verb of the printed line?   missing(line, abilities) -> names of what is said on the card and not in the reading
'use strict';
const list = x => Array.isArray(x) ? x : x === undefined || x === null ? [] : [x], N = '(?:a|an|one|two|three|four|five|six|seven|eight|ten|x|that many|another|half|cards|its|the top|any number of|all|each|both|up to|\\d+)';
const SAYS = [
  ['token', new RegExp('\\bcreates? (?!an? emblem)[^.]*\\btokens?\\b|\\bincubates? |\\bamass(?:es)? |\\bmanifests? |\\binvestigates?\\b|\\bcloaks? |\\bpopulates?\\b', 'i'), 'token populate addtok dbltok bettertok clone'],
  ['draw', new RegExp('\\bdraws? ' + N + '\\b[^.]*\\bcards?\\b|\\bdraws? cards? equal|\\bconnives?\\b', 'i'), 'draw loot dbldraw dig landhand tutor stop skipdraw explore discard'],
  ['damage', /\bdeals? (?:\d+|x|that much|twice|double|half|an? amount|damage)\b[^.]*\bdamage\b|\bdeals? damage\b/i, 'dmg kill dbldmg wipe prevent pay drain'],
  ['destroy', /\bdestroy (?:target|all|each|that|it|those|up to|any|another|the|two|x)\b/i, 'kill wipe undo giveup prevent save'],
  ['exile', /\bexile (?:target|all|each(?! (?:turn|of|player))|another target|up to \w+ (?:other )?target|two target)\b/i, 'kill wipe hate blink counter losemine impulse reanimate gycast free regrow cheat copyspell token discard'],
  ['counter', /\bcounter (?:target|that|it|all|up to)\b/i, 'counter stop'],
  ['search', /\bsearch(?:es)? (?:your|their|his or her|its|target|that|a|for)\b[^.]*\blibrar/i, 'tutor land landhand wish hate cheat free kill impulse mill'],
  ['gain life', /\b(?:gains?) (?:\d+|x|that much|half|twice|double|an? amount)\b[^.]*\blife\b|\bgains? life equal/i, 'life dbllife stop'],
  ['lose life', /\bloses? (?:\d+|x|that much|half|twice|double|an? amount)\b[^.]*\blife\b|\bloses? life equal/i, 'drain pay dbldmg dbllife'],
  ['play it', /\byou may (?:play|cast) [^.]*\b(?:exiled|from (?:your graveyard|exile|among|the top|your library)|that card|those cards|the cop(?:y|ies)|it this turn)\b/i, 'impulse free gycast toplay copyspell cascade cheat castself castit castnow reanimate mkick again freecast landdrop hidden wish regrow'],
  ['sacrifice', new RegExp('\\b(?:player|opponent|controller|they|who does|who do|and)[^.]{0,40}? sacrifices? ' + N + '\\b', 'i'), 'edict sacmine wipe giveup cost:sac pay:sac unless keep altcost gone brief'],
  ['discard', new RegExp('\\bdiscards? (?:' + N + '|their|your|that|those|them)\\b', 'i'), 'discard loot cost:discard pay:discard cheat ev:discard cost:fromHand cycle unless keep altcost choice stop'],
  ['mill', /\bmills? (?:a|an|one|two|three|four|five|six|seven|eight|ten|x|that many|half|cards|\d+)\b/i, 'mill dig dblmill reanimate regrow cost:mill pay:mill'],
  ['+1/+1 counter', /\b(?:puts?|distribute|enters?|support)\b[^.]*\+1\/\+1 counters?\b/i, 'ctr entersctr dblctr token reanimate cheat blink clone ev:ctr grant'],
  ['gets', /\bgets? [+-][\dx]+\/[+-][\dx]+/i, 'pump bigas grant token emblem animate ctr'],
  ['onto the battlefield', /\b(?:returns?|puts?)\b[^.]*\b(?:to|onto) the battlefield\b/i, 'reanimate cheat blink land landdrop undo token tutor flip steal impulse dig selfbounce'],
  ['to hand', /\b(?:returns?|puts?)\b[^.]*\b(?:to|into) (?:its|their|your|that player's|his or her|the) (?:owner(?:s'|'s)? )?hands?\b/i, 'regrow kill wipe selfbounce dig tutor landhand draw tohand cost:selfret cost:bounce pay:bounce blink reanimate wish impulse steal cheat land explore cascade undo mill scry unless keep altcost'],
  ['untap', /\buntaps? (?:target|all|each|it|that|up to|another|two|those|them|~|this|x)\b/i, 'untap stop tapdown keep giveup'],
  ['control', /(?<!can't )\bgains? control of\b|\bexchange control\b/i, 'steal reanimate mindslaver keep'],
  ['extra turn', /(?<!player takes an )\bextra turns? after\b/i, 'xturn'], ['extra combat', /\badditional combat phase/i, 'combat xstep'],
  ['proliferate', /\bproliferates?\b/i, 'prolif dblprolif ev:prolif'], ['goad', /\bgoads? (?:target|all|each|it|that|up to|another|those|them)\b/i, 'goad'], ['fight', /\bfights? \b/i, 'kill dmg'],
  ['mana', /\badds? (?:\{|one mana|two mana|three mana|x mana|an amount|that much|twice that much|an additional|mana)/i, 'mana dblmana'],
  ['more lands', /\bplay (?:an|two|up to \w+|any number of) additional lands?\b/i, 'landdrop'], ['costs less', /\bcosts? [^.]*\bless to (?:cast|activate)\b/i, 'cheap cheapme cheapact dearme cost:less castself'],
  ['more tokens', /\btokens? would be created\b|\bwould create (?:one or more|a) (?:[a-z]+ )?tokens?\b/i, 'dbltok addtok bettertok stop']
].map(([n, re, ops]) => [n, re, new Set(ops.split(' '))]);
function ops(abil) { const S = new Set(), one = (o, d) => { if (!o || d > 4) return; S.add(o.op); if (o.unless) S.add('unless'); if (o.brief) S.add('brief'); if (o.pay) for (const k in o.pay) S.add('pay:' + k); if (o.g) list(o.g).forEach(A => add(A, d + 1)); list(o.modes).forEach(m => (Array.isArray(m) ? m : m.fx || []).forEach(q => one(q, d + 1))); if (o.kw && o.op === 'token' && o.more) S.add('more'); }, add = (A, d) => { if (!A) return; if (A.cost) for (const k in A.cost) S.add('cost:' + k); list(A.ev).forEach(e => S.add('ev:' + e.e)); list(A.fx).forEach(o => one(o, d)); list(A.modes).forEach(m => m.fx.forEach(o => one(o, d))); }; abil.forEach(A => add(A, 0)); return S; }
// the printed line without its cost, its reminder text and what a token or another card is given in quotes
const bare = t => { let s = String(t || '').replace(/\([^)]*\)/g, ' ').replace(/[“”]/g, '"').replace(/"[^"]*"/g, ' '); const m = /^([^:.]{1,140}): (?=[A-Z\[])/.exec(s); if (m && /[{}]|sacrifice|discard|tap|pay|remove|exile|return|reveal|[+−-]?\d|\bput\b/i.test(m[1])) s = s.slice(m[0].length);
  s = s.replace(/^\s*(?:[^—.]{2,40} — )?(?:When(?:ever)?|At the) [^,]*, (?=.)/, '').replace(/^\s*(?:[^—.]{2,40} — )?If [^,.]*\bwould\b[^,.]*, /, ''); if (/^return (?:the|all|those|each|that)?[^.]*(?:exiled )?cards?[^.]*to (?:the battlefield|its owner's hand|their owners' hands?)/i.test(s) && /leaves the battlefield/i.test(String(t))) return ''; return s; };
const expect = t => { const s = bare(t); return SAYS.filter(([, re]) => re.test(s)); };
const missing = (t, abil) => { const E = expect(t); if (!E.length) return []; const S = ops(abil); return E.filter(([, , o]) => { for (const x of o) if (S.has(x)) return false; return true; }).map(x => x[0]); };
// what in these abilities answers one of the verbs?
const answers = (name, abil) => { const E = SAYS.find(x => x[0] === name), out = []; if (E) abil.forEach(A => list(A.fx).forEach(o => { if (E[2].has(o.op)) out.push([A, o]); })); return out; };
module.exports = { missing, expect, ops, bare, SAYS, answers };
