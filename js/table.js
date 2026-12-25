import {icon, esc, avatar, modes, suits, btn, primary} from './ui.js';

const suitMark = suit => `<span class="suit ${suit === 'H' || suit === 'D' ? 'red' : ''}">${suits[suit]}</span>`;
const short = card => card.slice(0,-1) + suits[card.at(-1)];
const rankNames = {J:'В',Q:'Д',K:'К',A:'Т'};
function cardFace(card) {
  const rank = card.slice(0,-1), suit = card.at(-1);
  const r = rankNames[rank] || rank;
  const c = `<span class="corner">${r}<span>${suits[suit]}</span></span>`;
  return `<span class="card ${'DH'.includes(suit) ? 'red':''}">${c}<span class="pip">${suits[suit]}</span>${c}</span>`;
}

function opponent(p, i, g) {
  const count = g.counts[i];
  let sub = !p.online ? 'Нет связи' : g.finished.includes(i) ? 'Вышел' :
    i === g.defender ? (g.taking ? 'Берёт' : 'Защита') : i === g.turn ? 'Ходит' : i === g.attacker ? 'Атака' : p.bot ? 'Бот' : 'В игре';
  return `<div class="opponent ${i===g.turn?'active':''}">
    ${avatar(p.avatar)}<div class="op-name"><strong>${esc(p.name)}</strong><small>${sub}</small></div>
    <span class="count">${icon('cards')}${count}</span>
  </div>`;
}

function status(s, canTransfer) {
  const {me,game:g,seats} = s;
  if (g.over) return 'Партия окончена';
  if (g.finished.includes(me)) return 'Вы вышли из игры · Наблюдение';
  if (me !== g.turn) {
    const name = esc(seats[g.turn].name);
    if (!g.table.length) return 'Ходит ' + name;
    if (g.turn === g.defender) return name + ' отбивается';
    if (g.taking) return esc(seats[g.defender].name)+' берёт · Подкидывает '+name;
    return name + ' может подкинуть';
  }
  if (!g.table.length) return 'Ваш ход';
  if (g.turn === g.defender) return canTransfer ? 'Отбейте или переведите' : 'Отбейте карты';
  if (g.taking) return esc(seats[g.defender].name) + ' берёт';
  return g.moves.some(m=>m.card) ? 'Можно подкинуть' : 'Карты отбиты';
}

function result(s, solo) {
  const {me,game:g,seats} = s;
  const draw = g.loser===null;
  const text = draw ? 'Ничья' : g.loser === me ? 'Вы проиграли' : 'Вы победили!';
  return `<div class="veil"><section class="panel result">
    ${icon('trophy')}<h2>${text}</h2>
    <p class="note">${draw?'Последние карты вышли одновременно.':'С картами остался игрок «'+esc(seats[g.loser].name)+'».'}</p>
    <div class="scores">${seats.map((p,i)=>`<div>${avatar(p.avatar)}<strong>${esc(p.name)}${me===i?' (вы)':''}</strong>${p.wins} ${icon('trophy')}</div>`).join('')}</div>
    ${me===0 ? primary('again','Сыграть ещё','again',seats.some(p=>!p.online)?'disabled':'')+
        (solo?'':btn('lobby','В комнату','minor')) : '<p class="note">Ждём решения ведущего…</p>'}
    ${btn('quit','В главное меню','minor')}
  </section></div>`;
}

function pause(s, waiting) {
  const gone = s.seats.map((p,i)=>[p,i]).filter(([p,i])=>!p.online && !s.game.finished.includes(i));
  return `<div class="veil"><section class="panel result"><h2>Пауза</h2>
    <p class="note">${waiting ? 'Восстанавливаем связь с ведущим…' : 'Ждём подключения игроков…'}</p>
    ${gone.map(([p,i])=>`<div class="missing">${esc(p.name)}${s.me===0 ? btn('replace','Заменить ботом','btn outline',`data-index="${i}"`):''}</div>`).join('')}
    ${btn('leave','Выйти из игры','minor')}</section></div>`;
}

export function table(s, solo, waiting, byRank) {
  const {game:g,seats,me,options} = s;
  const others = Array.from({length:seats.length-1}, (_,i)=>(me+i+1)%seats.length);
  const transfer = g.moves.some(m=>m.type==='transfer');
  const take = g.moves.some(m=>m.type==='take');
  const pass = g.moves.some(m=>m.type==='pass');
  const closeLabel = g.taking ? 'Хватит' : (options.mode==='simple' || seats.length===2 || g.table.length===g.limit) ? 'Бито' : 'Пас';
  const cards = [...g.hand];
  const ranks = ['2','3','4','5','6','7','8','9','10','J','Q','K','A'];
  if (byRank) cards.sort((a,b)=>ranks.indexOf(a.slice(0,-1))-ranks.indexOf(b.slice(0,-1)));
  const hand = cards.map((c,i)=>{
    const legal = g.moves.some(m=>m.card===c);
    const trans = g.moves.some(m=>m.card===c && m.type==='transfer');
    return btn('card',cardFace(c)+(trans?'<span class="tag">'+icon('transfer')+'</span>':''),
      'hand-card', `aria-label="${short(c)}" data-value="${c}" ${legal?'':'disabled'} style="--p:${(i-(cards.length-1)/2)/Math.max(3,cards.length/2)}"`);
  }).join('');
  return `<section class="table">
    <div class="table-title"><strong>${modes[options.mode]}</strong> <span>·</span> Раздача ${s.deal}</div>
    <div class="opponents n${others.length}">${others.map(i=>opponent(seats[i],i,g)).join('')}</div>
    <div class="felt">
      <aside class="stock">
        <div class="trump">Козырь ${g.trumpCard ? (rankNames[g.trumpCard.slice(0,-1)] || g.trumpCard.slice(0,-1)) : ''}${suitMark(g.trump)}</div>
        ${g.trumpCard ? `<div class="pile">${cardFace(g.trumpCard)}${g.stock>1 ? '<span class="back"></span>' : ''}</div>`:''}
        <div class="stock-count">${icon('cards')} ${g.stock}</div>
      </aside>
      <div class="pairs size${g.table.length}">
        ${g.table.map(pair=>`<div class="pair">${cardFace(pair.attack)}${pair.defense?cardFace(pair.defense):''}</div>`).join('') || `<div class="empty">${s.last?esc(s.last):'♠'}</div>`}
      </div>
      <aside class="discard"><span class="discard-label">Отбой</span><span class="stack ${g.discard?'filled':''}"></span><div class="stock-count">${icon('cards')} ${g.discard}</div></aside>
    </div>
    <div class="controls ${me===g.turn?'playing':''}">
      <div aria-live="polite">${status(s,transfer)}</div>
      ${take ? btn('take','Беру','btn outline'):''}
      ${pass ? primary('pass',closeLabel,'check'):''}
    </div>
    <div class="hand-zone ${me===g.turn?'playing':''}">
      <div class="hand-scroll"><div class="hand" style="--qty:${Math.max(cards.length-1,1)}">
        ${hand || '<span class="note">На руках нет карт</span>'}
      </div></div>
      <div class="self">${avatar(seats[me].avatar)}<strong>${esc(seats[me].name)}</strong> <span>·</span> ${icon('cards')} ${cards.length}
        ${btn('sort',icon('sort'),'square',`title="Сортировать по ${byRank?'масти':'достоинству'}" aria-label="Сменить сортировку"`)}
      </div>
    </div>
    ${waiting || s.paused ? pause(s,waiting):g.over?result(s,solo):''}
  </section>`;
}

export function choices(s, card) {
  return `<div class="choices">${s.game.moves.map((move,i)=>{
    if (move.card !== card) return '';
    if (move.type === 'transfer') return btn('choose',icon('transfer')+'Перевести', 'btn gold', `data-index="${i}"`);
    const target = s.game.table[move.target].attack;
    return btn('choose','Побить '+short(target), 'btn outline', `data-index="${i}"`);
  }).join('')}</div>`;
}

// Only render known card values, bounded counts and escaped player names.
export function validState(s) {
  const index = i => Number.isInteger(i) && i >= 0 && i < s.seats.length;
  const count = n => Number.isInteger(n) && n >= 0 && n <= 52;
  const card = c => typeof c === 'string' && /^(?:[2-9]|10|[JQKA])[SHDC]$/.test(c);
  if (!Array.isArray(s.seats) || !s.seats.length || s.seats.length > 6 || !index(s.me) ||
      !Number.isSafeInteger(s.revision) || !Number.isSafeInteger(s.deal) ||
      ![24,36,52].includes(s.options?.deck) || !Object.hasOwn(modes,s.options.mode) ||
      !s.seats.every(p=>p && Number.isSafeInteger(p.wins) && count(p.avatar) && typeof p.name==='string' && p.name.length<=64) ||
      typeof s.last !== 'string') return false;
  const g = s.game;
  return g === null || !!(g && (g.over || index(g.turn)) && index(g.defender) &&
    (g.loser===null || index(g.loser)) && Object.hasOwn(suits,g.trump) && count(g.stock) && count(g.discard) &&
    (g.trumpCard===null || card(g.trumpCard)) &&
    Array.isArray(g.hand) && g.hand.length<=52 && g.hand.every(card) &&
    Array.isArray(g.table) && g.table.length<=6 && g.table.every(p=>p && card(p.attack) && (!p.defense || card(p.defense))) &&
    Array.isArray(g.moves) && g.moves.every(m=>m && (!m.card || (card(m.card) && (m.type==='attack'||m.type==='transfer'||(m.type==='defend' && Number.isInteger(m.target) && g.table[m.target]))))) &&
    Array.isArray(g.finished) && Array.isArray(g.counts) && g.counts.length===s.seats.length && g.counts.every(count));
}
