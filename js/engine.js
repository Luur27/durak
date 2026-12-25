const SUITS = ['S', 'H', 'C', 'D'];
const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
const suit = card => card.slice(-1);
const rank = card => RANKS.indexOf(card.slice(0, -1));

function randomIndex(size) {
  const value = new Uint32Array(1);
  const limit = 2 ** 32 - (2 ** 32 % size);
  do crypto.getRandomValues(value); while (value[0] >= limit);
  return value[0] % size;
}

function deck(size) {
  const cards = SUITS.flatMap(s => RANKS.slice(-size / 4).map(r => r + s));
  for (let i = cards.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1);
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}

function sortHands(game) {
  const value = card => (suit(card) === game.trump ? 4 : SUITS.indexOf(suit(card))) * 13 + rank(card);
  for (const hand of game.hands) hand.sort((a, b) => value(a) - value(b));
}

export function createGame(count, options = {}) {
  const rules = {
    mode: options.mode ?? 'throw',
    deck: options.deck ?? 36,
    firstFive: !!options.firstFive,
    neighbors: !!options.neighbors
  };
  if (!['throw', 'transfer', 'simple'].includes(rules.mode) || ![24, 36, 52].includes(rules.deck)) {
    throw new RangeError('Неизвестный режим или колода');
  }
  if (!Number.isInteger(count) || count < 2 || count > 6 || count * 6 > rules.deck) {
    throw new RangeError('На каждого игрока нужно по шесть карт');
  }

  const stock = deck(rules.deck);
  const trump = suit(stock[0]); // Also the last dealt card if everyone gets the whole deck.
  const hands = Array.from({length: count}, () => []);
  for (let i = 0; i < 6; i++) for (const hand of hands) hand.push(stock.pop());

  let attacker = randomIndex(count);
  let lowest = Infinity;
  hands.forEach((hand, seat) => {
    for (const card of hand) {
      if (suit(card) === trump && rank(card) < lowest) {
        attacker = seat;
        lowest = rank(card);
      }
    }
  });

  const game = {
    rules, hands, stock, trump, discard: 0, round: 0, finished: [], loser: null, over: false
  };
  sortHands(game);
  startRound(game, attacker);
  return game;
}

function clockwise(game, start) {
  const n = game.hands.length;
  return Array.from({length: n}, (_, i) => (start + i) % n);
}

function nextPlayer(game, current) {
  return clockwise(game, current + 1).find(i => i !== current && !game.finished.includes(i));
}

function limit(game, defender) {
  if (game.rules.mode === 'simple') return 1;
  const max = game.round === 1 && game.rules.firstFive ? 5 : 6;
  return Math.min(max, game.hands[defender].length);
}

function startRound(game, attacker) {
  game.round++;
  game.lead = game.attacker = game.turn = attacker;
  game.defender = nextPlayer(game, attacker);
  game.limit = limit(game, game.defender);
  game.table = [];
  game.taking = false;
  game.queue = [];
}

function beats(card, attack, trump) {
  return suit(card) === suit(attack) ? rank(card) > rank(attack) : suit(card) === trump;
}

function throwIns(game, seat) {
  if (game.table.length >= game.limit) return [];
  const ranks = new Set();
  for (const pair of game.table) {
    ranks.add(rank(pair.attack));
    if (pair.defense) ranks.add(rank(pair.defense));
  }
  return game.hands[seat].filter(card => ranks.has(rank(card)));
}

// Attacks and throws are sequential. One lead player explicitly closes the exchange
// even when the table is full, so that the defense stays visible until confirmation.
export function moves(game) {
  if (game.over) return [];
  const {turn, defender, table, trump} = game;
  const hand = game.hands[turn];
  if (!table.length) return hand.map(card => ({type: 'attack', card}));

  if (turn !== defender) {
    return [...throwIns(game, turn).map(card => ({type: 'attack', card})), {type: 'pass'}];
  }

  const legal = [{type: 'take'}];
  table.forEach(({attack, defense}, target) => {
    if (defense) return;
    for (const card of hand) {
      if (beats(card, attack, trump)) legal.push({type: 'defend', card, target});
    }
  });
  if (game.rules.mode === 'transfer' && table.every(pair => !pair.defense)) {
    const next = nextPlayer(game, defender);
    if (table.length < limit(game, next)) {
      for (const card of hand) {
        if (rank(card) === rank(table[0].attack)) legal.push({type: 'transfer', card});
      }
    }
  }
  return legal;
}

function askForThrows(game) {
  game.turn = game.attacker;
  game.queue = [];
  if (game.table.length >= game.limit) return;
  for (const seat of clockwise(game, game.defender + 1)) {
    if (seat === game.defender || seat === game.attacker || game.finished.includes(seat)) continue;
    if (throwIns(game, seat).length) game.queue.push(seat);
    if (game.rules.neighbors) break;
  }
}

function settle(game) {
  const {hands, stock, defender, taking, table} = game;
  const cards = table.flatMap(pair => pair.defense ? [pair.attack, pair.defense] : [pair.attack]);
  if (taking) hands[defender].push(...cards);
  else game.discard += cards.length;
  game.table = [];
  game.taking = false;

  // Preserve the original lead through transfers and refill the final defender last.
  const order = clockwise(game, game.lead).filter(i => i !== defender);
  order.push(defender);
  for (const seat of order) {
    while (stock.length && hands[seat].length < 6) hands[seat].push(stock.pop());
    if (!hands[seat].length && !game.finished.includes(seat)) game.finished.push(seat);
  }
  sortHands(game);
  const remaining = hands.length - game.finished.length;
  if (remaining <= 1) {
    game.over = true;
    game.loser = remaining ? hands.findIndex(hand => hand.length) : null;
    game.turn = -1;
    return;
  }
  const next = taking || !hands[defender].length ? nextPlayer(game, defender) : defender;
  startRound(game, next);
}

export function play(game, action) {
  if (!action || typeof action !== 'object') return false;
  const valid = moves(game).find(m => m.type === action.type && m.card === action.card && m.target === action.target);
  if (!valid) return false;
  const {type, card, target} = valid;
  const hand = game.hands[game.turn];
  if (card) hand.splice(hand.indexOf(card), 1);

  if (type === 'take') {
    game.taking = true;
    askForThrows(game);
  } else if (type === 'pass') {
    if (game.queue.length) game.turn = game.queue.shift();
    else settle(game);
  } else if (type === 'defend') {
    game.table[target].defense = card;
    if (game.table.every(pair => pair.defense)) askForThrows(game);
  } else {
    game.table.push({attack: card, defense: null});
    if (type === 'transfer') {
      game.attacker = game.defender;
      game.defender = nextPlayer(game, game.attacker);
      game.limit = limit(game, game.defender);
    }
    if (game.taking) askForThrows(game);
    else game.turn = game.defender;
  }
  return true;
}

// This is the only representation intended for another player.
export function view(game, seat) {
  if (!Number.isInteger(seat) || !game.hands[seat]) throw new RangeError('Неизвестный игрок');
  const {turn, attacker, defender, trump, round, table, taking, limit, over, loser, finished, hands, stock, discard} = game;
  return {
    turn, attacker, defender, trump, round, table: table.map(pair => ({...pair})), taking, limit,
    over, loser, finished: [...finished], discard, hand: [...hands[seat]], counts: hands.map(h => h.length),
    stock: stock.length, trumpCard: stock[0] ?? null, moves: turn === seat ? moves(game) : []
  };
}

export function botMove(game, difficulty = 'normal') {
  const legal = moves(game);
  if (legal.length < 2) return legal[0];
  if (difficulty === 'easy') return legal[randomIndex(legal.length)];

  // Higher levels use only the active player's own cards and public table information.
  const hand = game.hands[game.turn];
  const hard = difficulty === 'hard';
  const cost = card => rank(card) + (suit(card) === game.trump ? 16 : 0);
  const score = action => {
    const {type, card, target} = action;
    if (type === 'pass') return hard && game.stock.length && hand.length > 1 ? 15 : 32;
    if (type === 'take') return 36;
    let value = cost(card);
    if (type === 'transfer') value -= hard ? 8 : 3;
    if (hard && type === 'attack' && hand.some(c => c !== card && rank(c) === rank(card))) value -= 4;
    if (hard && type === 'defend') {
      const attack = game.table[target].attack;
      // Keep flexible trumps for other suits when several cards need covering.
      if (suit(attack) !== suit(card)) value += 5;
    }
    return value;
  };
  return legal.reduce((best, move) => score(move) < score(best) ? move : best);
}
