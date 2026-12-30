// Lands, basic lands, and who can lead a deck
const { cards, leads, front } = require('./base.cjs'); const basic = i => /^Basic /.test(cards[i].t), land = i => /Land/.test(front(cards[i])) && !/Creature/.test(front(cards[i])); module.exports = { land, basic, can: new Set(leads) };
