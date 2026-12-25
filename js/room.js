import {createGame, play, view, botMove} from './engine.js';

const bots = ['Барон', 'Маркиза', 'Валет', 'Граф', 'Дама'];
export function cleanName(name) {
  if (typeof name !== 'string') return '';
  return [...name.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '').trim()].slice(0, 16).join('');
}

function player(name, avatar, bot = false) {
  return {name, avatar, bot, online: true, wins: 0};
}

export class Room {
  constructor(profile, options) {
    this.options = {...options};
    this.seats = [player(profile.name, profile.avatar)];
    this.game = null;
    this.revision = 0;
    this.deal = 0;
    this.last = '';
  }

  get max() {
    return Math.min(6, Math.floor(this.options.deck / 6));
  }

  get paused() {
    return !!this.game && !this.game.over && this.seats.some((p,i) => !p.online && !this.game.finished.includes(i));
  }

  get canStart() {
    return !this.game && this.seats.length >= 2 && this.seats.every(p => p.online);
  }

  unique(name, excluding = -1) {
    const taken = new Set(this.seats.filter((_, i) => i !== excluding).map(p => p.name));
    let result = name, i = 2;
    while (taken.has(result)) result = name + ' ' + i++;
    return result;
  }

  addBot(index = this.seats.length) {
    if (!Number.isInteger(index) || index < 1 || index >= this.max || index > this.seats.length) return false;
    if (index === this.seats.length ? this.game : this.seats[index].online) return false;
    if (this.game?.finished.includes(index)) return false;
    const name = bots.find(n => !this.seats.some(p => p.name === n)) || 'Бот';
    this.seats[index] = player(this.unique(name, index), (index + 1) % 6, true);
    this.revision++;
    return true;
  }

  remove(index) {
    if (this.game || !Number.isInteger(index) || index <= 0 || index >= this.seats.length) return;
    const [removed] = this.seats.splice(index, 1);
    this.revision++;
    return removed.link;
  }

  join(link, hello) {
    if (this.seats.some(p => p.link === link)) return 'Вы уже за столом';
    let seat = this.seats.find(p => p.token && p.token === hello.token);
    if (!seat) {
      if (this.game) return 'Партия уже идёт. Дождитесь следующей раздачи.';
      if (this.seats.length >= this.max) return 'За столом нет свободных мест';
      const name = cleanName(hello.name) || 'Игрок';
      const avatar = Number.isInteger(hello.avatar) && hello.avatar >= 0 && hello.avatar < 6 ? hello.avatar : 1;
      seat = player(this.unique(name), avatar);
      seat.token = crypto.randomUUID();
      this.seats.push(seat);
    }
    const oldLink = seat.link;
    seat.link = link;
    seat.online = true;
    this.revision++;
    oldLink?.close();
    link.send({kind: 'welcome', token: seat.token});
    return null;
  }

  disconnect(link, left = false) {
    const index = this.seats.findIndex(p => p.link === link);
    if (index < 1) return false;
    if (left && !this.game) this.seats.splice(index, 1);
    else {
      const seat = this.seats[index];
      seat.online = false;
      delete seat.link;
    }
    this.revision++;
    return true;
  }

  start() {
    if (!this.canStart) return false;
    this.game = createGame(this.seats.length, this.options);
    this.deal++;
    this.revision++;
    this.last = '';
    return true;
  }

  again() {
    if (!this.game?.over) return false;
    this.game = null;
    this.revision++;
    this.last = '';
    return true;
  }

  act(index, revision, move) {
    const g = this.game;
    if (!g || g.over || this.paused || index !== g.turn || this.revision !== revision) return false;
    const round = g.round;
    const took = g.taking;
    const defender = this.seats[g.defender];
    if (!play(g, move)) return false;
    const who = this.seats[index].name;
    this.last = move.type === 'transfer' ? who + ' переводит' : move.type === 'take' ? who + ' берёт' : '';
    if (g.round !== round || g.over) this.last = took ? defender.name + ' забирает карты' : 'Бито';
    if (g.over && g.loser !== null) {
      for (const winner of g.finished) this.seats[winner].wins++;
    }
    this.revision++;
    return true;
  }

  receive(link, msg) {
    const index = this.seats.findIndex(p => p.link === link);
    return index > 0 && msg?.kind === 'move' && this.act(index, msg.revision, msg.move);
  }

  stepBot() {
    const g = this.game;
    if (!g || g.over || this.paused || !this.seats[g.turn].bot) return false;
    return this.act(g.turn, this.revision, botMove(g, this.options.difficulty));
  }

  snapshot(index) {
    return {
      kind: 'state', me: index, options: {...this.options}, revision: this.revision,
      deal: this.deal, paused: this.paused, last: this.last,
      seats: this.seats.map(({name, avatar, online, wins, bot}) => ({name, avatar, online, wins, bot})),
      game: this.game && view(this.game, index)
    };
  }
}
