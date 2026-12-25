import test from 'node:test';
import assert from 'node:assert/strict';
import {Room} from '../js/room.js';

const create = (deck = 24) => new Room({name: 'Аня', avatar: 0}, {mode: 'throw', deck});

function join(room, token) {
  const link = {
    send(msg) { if (msg.kind === 'welcome') this.token = msg.token; },
    close() { this.closed = true; }
  };
  assert.equal(room.join(link, {name: 'Саша', avatar: 2, token}), null);
  assert.ok(link.token);
  return link;
}

function start() {
  const room = create();
  const guest = join(room);
  assert.equal(room.start(), true);
  // Reach a guest turn independently of who received the lowest trump.
  const {game, revision} = room.snapshot(0);
  if (game.turn === 0) assert.ok(room.act(0, revision, game.moves[0]));
  assert.equal(room.snapshot(1).game.turn, 1);
  return {room, guest};
}

function command(room) {
  const {revision, game} = room.snapshot(1);
  return {kind: 'move', revision, move: game.moves[0]};
}

test('room capacity follows deck size, lobby removal frees seats', () => {
  for (const [deck, max] of [[24, 4], [36, 6], [52, 6]]) {
    const room = create(deck);
    assert.equal(room.start(), false);
    const guest = join(room);
    for (let i = 2; i < max; i++) assert.ok(room.addBot());
    assert.equal(room.addBot(), false);
    assert.ok(room.join({}, {name: 'Гость'}));
    assert.equal(room.remove(1), guest);
    assert.equal(room.snapshot(0).seats.length, max - 1);
    join(room);
    assert.ok(room.start());
    assert.equal(room.snapshot(0).seats.length, max);
  }
});

test('snapshots exclude other hands, reconnect tokens and inactive moves', () => {
  const room = create();
  const links = [join(room), join(room)];
  assert.notEqual(links[0].token, links[1].token);
  assert.ok(room.start());
  const players = [0, 1, 2].map(i => room.snapshot(i));
  for (const p of players) {
    const data = JSON.stringify(p);
    for (const link of links) assert.ok(!data.includes(link.token));
    for (const other of players) {
      if (other.me === p.me) continue;
      for (const card of other.game.hand) assert.ok(!data.includes(JSON.stringify(card)));
    }
    assert.equal(p.game.moves.length, p.me === p.game.turn ? 6 : 0);
  }
});

test('only the assigned guest can submit the current legal move once', () => {
  const {room, guest} = start();
  const before = room.snapshot(1);
  const msg = command(room);
  assert.equal(room.receive({}, {...msg, me: 1}), false);
  assert.equal(room.act(0, msg.revision, msg.move), false);
  assert.equal(room.receive(guest, {...msg, revision: msg.revision - 1}), false);
  assert.equal(room.receive(guest, {...msg, move: {type: 'pass'}}), false);
  assert.deepEqual(room.snapshot(1), before);
  assert.ok(room.receive(guest, msg));
  const after = room.snapshot(1);
  assert.equal(after.revision, before.revision + 1);
  assert.equal(room.receive(guest, msg), false);
  assert.deepEqual(room.snapshot(1), after);
});

test('disconnect pauses play and only the current connection can resume the seat', () => {
  const {room, guest} = start();
  const initial = room.snapshot(1);
  assert.ok(room.disconnect(guest));
  assert.ok(room.paused);
  assert.equal(room.act(1, room.snapshot(1).revision, initial.game.moves[0]), false);
  assert.ok(room.join({}, {token: 'unknown'}));
  const resumed = join(room, guest.token);
  assert.equal(room.paused, false);
  const current = join(room, resumed.token);
  assert.ok(resumed.closed);
  assert.equal(room.disconnect(resumed), false);
  assert.deepEqual(room.snapshot(1).game, initial.game);
  const msg = command(room);
  assert.equal(room.receive(guest, msg), false);
  assert.equal(room.receive(resumed, msg), false);
  assert.ok(room.receive(current, msg));
});

test('a finished spectator can leave without pausing the remaining players', () => {
  const room = create();
  const guest = join(room);
  room.addBot();
  room.start();
  // Simulate the boundary just after the guest has shed their last card.
  room.game.finished = [1];
  room.game.hands[1] = [];
  room.game.turn = 0;
  room.game.attacker = 0;
  room.game.defender = 2;
  assert.ok(room.disconnect(guest));
  assert.equal(room.paused, false);
  assert.equal(room.addBot(1), false);
  assert.ok(room.act(0, room.revision, room.snapshot(0).game.moves[0]));
});

test('bot replacement revokes the former seat and the next deal retains scores', () => {
  const {room, guest} = start();
  assert.equal(room.again(), false);
  assert.equal(room.addBot(1), false);
  room.disconnect(guest);
  assert.equal(room.stepBot(), false);
  assert.ok(room.addBot(1));
  assert.equal(room.paused, false);
  assert.ok(room.join({}, {token: guest.token}));
  assert.ok(room.stepBot());
  let state = room.snapshot(0);
  for (let i = 0; !state.game.over && i < 1000; i++) {
    const {game, revision} = state;
    if (game.turn === 1) assert.ok(room.stepBot());
    else {
      const move = game.moves.find(m => m.type === 'defend') ?? game.moves[0];
      assert.ok(room.act(0, revision, move));
    }
    state = room.snapshot(0);
  }
  assert.ok(state.game.over);
  assert.deepEqual(state.seats.map(p => p.wins),
    [0, 1].map(i => Number(state.game.loser !== null && state.game.loser !== i)));
  assert.ok(room.again());
  assert.equal(room.snapshot(0).game, null);
  assert.ok(room.start());
  const next = room.snapshot(0);
  assert.equal(next.deal, 2);
  assert.deepEqual(next.seats, state.seats);
  assert.deepEqual(next.game.counts, [6, 6]);
});
