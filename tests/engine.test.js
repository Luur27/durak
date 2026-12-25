import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createGame, play, view, moves, botMove} from '../js/engine.js';

function scenario(hands, options = {}) {
  const g = createGame(hands.length, options);
  g.hands = hands;
  g.stock = [];
  g.trump = 'H';
  g.lead = g.turn = g.attacker = 0;
  g.defender = 1;
  g.limit = Math.min(g.limit, hands[1].length);
  return g;
}

function step(g, type, card, target) {
  assert.equal(play(g, {type, card, target}), true);
}

function reject(g, action) {
  const original = structuredClone(g);
  assert.equal(play(g, action), false);
  assert.deepEqual(g, original);
}

test('table sizes, trump and private views', () => {
  for (const bad of [1, 2.5, 7]) assert.throws(() => createGame(bad), RangeError);
  assert.throws(() => createGame(5, {deck: 24}), RangeError);
  assert.throws(() => createGame(2, {deck: 48}), RangeError);
  assert.throws(() => createGame(2, {mode: 'other'}), RangeError);
  const full = createGame(4, {deck: 24});
  assert.equal(full.stock.length, 0);
  assert.ok(full.hands[3].some(card => card.endsWith(full.trump)));
  assert.equal(view(full, 0).trumpCard, null);
  const g = createGame(3);
  const own = g.turn;
  const other = (own + 1) % 3;
  const snapshot = view(g, own);
  assert.equal(snapshot.trumpCard, g.stock[0]);
  assert.equal(snapshot.stock, 18);
  assert.deepEqual(snapshot.counts, [6, 6, 6]);
  assert.deepEqual(view(g, other).moves, []);
  assert.deepEqual(snapshot.moves, moves(g));
  assert.throws(() => view(g, -1), RangeError);
  const serialized = JSON.stringify(snapshot);
  for (const hidden of [...g.hands[other], ...g.stock.slice(1)]) {
    assert.ok(!serialized.includes('"' + hidden + '"'));
  }
  snapshot.hand.pop();
  assert.equal(g.hands[own].length, 6);
});

test('only valid actions on a hand or table, proper overtrumps and no transfers in throw mode', () => {
  const g = scenario([['7S','8H','9D'], ['6S','7H','7D','8S','AD','KH']]);
  reject(g, null);
  reject(g, {type: 'pass'});
  reject(g, {type: 'attack', card: '8S'});
  step(g, 'attack', '7S');
  reject(g, {type: 'transfer', card: '7D'});
  reject(g, {type: 'defend', card: 'AD', target: 0});
  reject(g, {type: 'defend', card: '6S', target: 0});
  reject(g, {type: 'defend', card: '8S', target: 1});
  step(g, 'defend', '8S', 0);
  reject(g, {type: 'attack', card: '9D'});
  step(g, 'attack', '8H');
  reject(g, {type: 'defend', card: '7H', target: 1});
  reject(g, {type: 'defend', card: 'AD', target: 1});
  step(g, 'defend', 'KH', 1);
  step(g, 'pass');
  assert.equal(g.discard, 4);
  assert.equal(g.attacker, 1);
  assert.equal(g.round, 2);
});

test('a transfer changes the target and is limited by the new hand, cover order is flexible', () => {
  const g = scenario([['7S','8D'], ['7C','9D'], ['7D','8S','6H']], {mode: 'transfer'});
  step(g, 'attack', '7S');
  step(g, 'transfer', '7C');
  assert.equal(g.attacker, 1);
  assert.equal(g.defender, 2);
  assert.equal(g.limit, 3);
  reject(g, {type: 'transfer', card: '7D'});
  step(g, 'defend', '6H', 1);
  reject(g, {type: 'defend', card: '8S', target: 1});
  step(g, 'defend', '8S', 0);
  step(g, 'pass');
  assert.equal(g.turn, 0);
  step(g, 'pass');
  assert.equal(g.attacker, 2);
  assert.equal(g.defender, 0);
});

test('transfer back in a duel, no transfer after the first cover', () => {
  const g = scenario([['9C','9H','JC','KD','6C','8C'], ['9D','9S','10H','KC']], {mode: 'transfer'});
  step(g, 'attack', '9C');
  step(g, 'transfer', '9D');
  step(g, 'transfer', '9H');
  assert.equal(g.defender, 1);
  step(g, 'defend', 'KC', 0);
  reject(g, {type: 'transfer', card: '9S'});
  step(g, 'take');
  step(g, 'pass');
  assert.equal(g.hands[1].length, 6);
  assert.equal(g.discard, 0);
  assert.equal(g.attacker, 0);
});

test('a fifth attack is the first-round limit with firstFive on', () => {
  const g = scenario([['6S','6C','7S','6D','7H','6H'], ['7C','7D','8D','9D','10D','QD']],
    {firstFive: true});
  step(g, 'attack', '6C');
  step(g, 'defend', '7C', 0);
  step(g, 'attack', '6S');
  step(g, 'take');
  step(g, 'attack', '7S');
  step(g, 'attack', '6D');
  step(g, 'attack', '7H');
  assert.equal(g.limit, 5);
  reject(g, {type: 'attack', card: '6H'});
  step(g, 'pass');
  assert.equal(g.limit, 6);
});

test('the defender can take more cards, neighbors restrict throws and taking skips the next attack', () => {
  for (const neighbors of [true, false]) {
    const g = scenario([['6D','8H'], ['7D','10C','10H'], ['6C','QD'], ['6S','KD']], {neighbors});
    step(g, 'attack', '6D');
    step(g, 'take');
    step(g, 'pass');
    assert.equal(g.turn, 2);
    step(g, 'attack', '6C');
    step(g, 'pass');
    if (!neighbors) {
      assert.equal(g.turn, 3);
      step(g, 'attack', '6S');
      step(g, 'pass');
    }
    assert.equal(g.attacker, 2);
    assert.equal(g.hands[1].length, neighbors ? 5 : 6);
  }
});

test('original lead draws first after a transfer, final defender last', () => {
  const g = scenario([
    ['7S','8D','10C','QD','KD','AH'], ['7C','9D','JD','KS','6C','6H'], ['8S','8C','10H','QH','9H','KH']
  ], {mode: 'transfer'});
  g.stock = ['7H','AS','AD'];
  step(g, 'attack', '7S');
  step(g, 'transfer', '7C');
  step(g, 'defend', '8S', 0);
  step(g, 'defend', '8C', 1);
  step(g, 'pass');
  step(g, 'pass');
  assert.ok(g.hands[0].includes('AD'));
  assert.ok(g.hands[1].includes('AS'));
  assert.ok(g.hands[2].includes('7H'));
  assert.deepEqual(view(g, 0).counts, [6,6,5]);
  assert.equal(g.stock.length, 0);
});

test('simple mode never allows a throw, exhausted players are skipped and ties are final', () => {
  const basic = scenario([['6S','6C'], ['7S', '8S']], {mode: 'simple'});
  step(basic, 'attack', '6S');
  step(basic, 'defend', '7S', 0);
  reject(basic, {type: 'attack', card: '6C'});
  const g = scenario([['6S','6C'], ['7S'], ['10D','9D']], {mode: 'simple'});
  step(g, 'attack', '6S');
  step(g, 'defend', '7S', 0);
  reject(g, {type: 'attack', card: '6C'});
  step(g, 'pass');
  assert.deepEqual(g.finished, [1]);
  assert.equal(g.attacker, 2);
  assert.equal(g.defender, 0);
  const duel = scenario([['6C'], ['AC']]);
  step(duel, 'attack', '6C');
  step(duel, 'defend', 'AC', 0);
  step(duel, 'pass');
  assert.equal(duel.over, true);
  assert.equal(duel.loser, null);
  assert.deepEqual(moves(duel), []);
  reject(duel, {type: 'take'});
});

test('bots finish every supported table size and preserve all cards', () => {
  for (const deck of [24, 36, 52]) for (let n = 2; n <= Math.min(6, deck/6); n++) {
    for (const mode of ['simple','throw','transfer']) for (const level of ['easy','normal','hard']) {
      const g = createGame(n, {deck, mode, neighbors: level === 'hard', firstFive: level === 'easy'});
      for (let i = 0; !g.over && i < 2000; i++) {
        const move = botMove(g, level);
        assert.ok(play(g, move));
        const table = g.table.flatMap(pair => [pair.attack, pair.defense].filter(Boolean));
        const live = [...g.hands.flat(), ...g.stock, ...table];
        assert.equal(new Set(live).size, live.length);
        assert.equal(live.length + g.discard, deck);
        assert.ok(g.table.length <= g.limit);
      }
      assert.equal(g.over, true);
      assert.equal(g.finished.length, g.loser === null ? n : n - 1);
      if (g.loser !== null) assert.ok(g.hands[g.loser].length > 0);
    }
  }
});
