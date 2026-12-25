const icons = {
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2 20v-1c0-6 14-6 14 0v1M16 5a3.5 3.5 0 0 1 0 6.5M18.5 15c2 .7 3.5 1.7 3.5 4v1"/>',
  bot: '<rect x="4" y="7" width="16" height="13" rx="3"/><path d="M12 7V3h-2M1 12v4m22-4v4M9 12v2m6-2v2m-5 3h4"/>',
  key: '<circle cx="16.5" cy="7.5" r="5.5"/><path d="m12.5 11.5-10 10m3-3 3 3m0-6 3 3"/>',
  pencil: '<path d="m3 21 1-5L17 3a2 2 0 0 1 3 0l1 1a2 2 0 0 1 0 3L8 20zM15 5l4 4"/>',
  book: '<path d="M12 6C9 4 5 4 2 4v15c3 0 7 0 10 2 3-2 7-2 10-2V4c-3 0-7 0-10 2v15"/>',
  sound: '<path d="M11 4 5 9H2v6h3l6 5ZM15 9c2 1.5 2 4.5 0 6m3-10c5 4 5 10 0 14"/>',
  mute: '<path d="M11 4 5 9H2v6h3l6 5ZM16 9l6 6m0-6-6 6"/>',
  trophy: '<path d="M6 3h12v5c0 9-12 9-12 0ZM6 5H2q0 7 5 7m11-7h4q0 7-5 7m-5 3v4m-5 2c1-3 9-3 10 0Z"/>',
  close: '<path d="m6 6 12 12m0-12L6 18"/>',
  back: '<path d="M20 12H4m7-7-7 7 7 7"/>',
  arrow: '<path d="M4 12h16m-7-7 7 7-7 7"/>',
  link: '<path d="m9 15 6-6m-4-3 2-2a5 5 0 0 1 7 7l-3 3m-4 4-2 2a5 5 0 0 1-7-7l3-3"/>',
  plus: '<path d="M4 12h16M12 4v16"/>',
  copy: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 5V4a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h1"/>',
  again: '<path d="M4 9a8.5 8.5 0 1 1 0 7m0-13v6h6"/>',
  cards: '<rect x="10" y="5" width="11" height="16" rx="2" transform="rotate(12 15 13)"/><path d="M8 3 3 4q-2 0-1.5 2l3 13"/>',
  exit: '<path d="M10 4H4v16h6M8 12h14m-6-6 6 6-6 6"/>',
  sort: '<path d="M7 20V4m-4 4 4-4 4 4m6-4v16m-4-4 4 4 4-4"/>',
  check: '<path d="m4 13 5 5L20 6"/>',
  transfer: '<path d="M3 7h17l-4-4m5 14H4l4 4"/>'
};

export const icon = name => `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24">${icons[name] || ''}</svg>`;
export const esc = value => String(value).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
export const suits = {S:'♠', H:'♥', D:'♦', C:'♣'};
export const modes = {throw:'Подкидной', transfer:'Переводной', simple:'Простой'};
export const levels = {easy:'Легко', normal:'Обычно', hard:'Сложно'};
export const avatar = index => `<span class="avatar a${index}">${['♠','♥','♣','♦','♛','♞'][index] ?? '♠'}</span>`;
export const btn = (action, html, cls = '', extra = '') => `<button type="button" data-act="${action}" class="${cls}" ${extra}>${html}</button>`;
export const tool = (action, symbol, label, text = '') => btn(action, icon(symbol)+text, 'tool', `aria-label="${label}" title="${label}"`);
export const primary = (action, label, symbol, extra='') => btn(action, (symbol ? icon(symbol) : '') + label, 'btn gold', extra);
const line = '<div class="divider" aria-hidden="true"><i></i>♠ <b>♥</b> ♣ <b>♦</b><i></i></div>';
export function header(profile, sound, room) {
  return `<div>${room ? btn('leave', icon('exit')+'<span>Выйти</span>', 'tool')
    : btn('profile', avatar(profile.avatar)+'<strong>'+esc(profile.name)+'</strong>'+icon('pencil'), 'identity', 'aria-label="Изменить профиль"')}</div>
    <nav>${!room ? tool('stats','trophy','Статистика') : ''}${tool('sound',sound?'sound':'mute',sound?'Выключить звук':'Включить звук')}${tool('rules','book','Правила','<span>Правила</span>')}</nav>`;
}

export function home() {
  return `<section class="home">
    <div class="hero"><img src="./assets/jester.webp" alt="Шут с веером карт" width="1254" height="1254" fetchpriority="high" draggable="false"></div>
    <div class="menu">
      ${line}<h1>Дурак</h1>
      <div class="actions">
      ${btn('friends',icon('users')+'Создать комнату','btn gold')}
      ${btn('solo',icon('bot')+'Играть с ботами','btn outline')}
      ${btn('join',icon('key')+'Войти по коду','minor')}
      </div>
    </div>
  </section>`;
}

const select = (key, title, variants, current) => `<fieldset><legend>${title}</legend><div class="options">
  ${Object.entries(variants).map(([value, label]) => btn('option',label, '', `aria-pressed="${value == current}" data-field="${key}" data-value="${value}"`)).join('')}
  </div></fieldset>`;
const toggle = (key, title, current) => `<label class="toggle">${title}<input type="checkbox" data-field="${key}" ${current ? 'checked' : ''}><span></span></label>`;
export function setup(options, solo, count) {
  const max = options.deck === 24 ? 4 : 6;
  const counts = Object.fromEntries(Array.from({length: max-1}, (_,i)=>[i+2,i+2]));
  return `<div class="settings">
    ${select('mode','Режим игры',modes,options.mode)}
    ${select('deck','Карт в колоде',{24:24,36:36,52:52},options.deck)}
    ${solo ? select('count','Игроков за столом', counts,count):''}
    ${select('difficulty','Сложность ботов',levels,options.difficulty)}
    ${options.mode !== 'simple' ? toggle('firstFive','В первом бою до 5 карт',options.firstFive) +
      toggle('neighbors','Подкидывают только соседи',options.neighbors):''}
    ${solo ? '' : `<p class="note">До ${max} игроков. Пригласите друзей по ссылке после создания комнаты.</p>`}
    ${primary('create',solo?'Начать игру':'Создать комнату',solo?'cards':'users')}
  </div>`;
}

export function profileForm(profile, code = '') {
  return `<form id="profile-form">
    ${code ? `<p class="note">Приглашение в комнату <strong>${esc(code)}</strong></p>` : ''}
    <label>Ваше имя<input id="nickname" required maxlength="16" autocomplete="nickname" value="${esc(profile.name)}" placeholder="Введите имя"></label>
    <fieldset><legend>Аватар</legend><div class="avatars">${Array.from({length:6},(_,i)=>btn('avatar',avatar(i),'',`aria-label="Аватар ${i+1}" data-value="${i}" aria-pressed="${profile.avatar === i}"`)).join('')}</div></fieldset>
    <button class="btn gold">${code ? 'Войти за стол' : 'Сохранить'}</button>
  </form>`;
}
export function joinForm() {
  return `<form id="join-form">
    <label>Код комнаты<input id="code" required autocomplete="off" maxlength="160" placeholder="Например, H7K3PXQ5" spellcheck="false"></label>
    <button class="btn gold">${icon('arrow')}Войти</button></form>`;
}
export function rules() {
  return `<div class="rules">
    <h3>Цель</h3><p>Избавьтесь от всех карт. Кто последним остался с картами, тот дурак. Если последние игроки вышли одновременно, объявляется ничья.</p>
    <h3>Раздача и козырь</h3><p>Каждый получает по 6 карт. Масть нижней карты в колоде становится козырем. Если раздали всю колоду, козырь определяет последняя розданная карта. Начинает владелец младшего козыря на руках. Если козырей нет ни у кого, выбираем случайно.</p>
    <h3>Как ходить</h3><p>Нажмите на карту, чтобы сыграть её. При защите побейте каждую карту старшей той же масти или козырем. Козырь бьётся только старшим козырем. Если есть несколько вариантов, выберите цель или перевод. Можно взять весь стол.</p>
    <h3>Подкидной</h3><p>Подкидывайте карты любого достоинства, которое уже есть на столе, в том числе после «Беру». Сначала подкидывает атакующий, потом другие по кругу. Нажмите «Пас» или «Бито», чтобы закончить. Предел — 6 карт атаки и не больше, чем было на руках у защитника в начале боя.</p>
    <h3>Переводной</h3><p>Действуют правила подкидного. Пока не побита ни одна карта, можно положить карту того же достоинства и перевести всё следующему игроку, если ему хватит карт для защиты. Переводить можно несколько раз.</p>
    <h3>Простой</h3><p>На столе всегда одна карта атаки. Её нужно побить или забрать. Подкидывать и переводить нельзя.</p>
    <h3>После боя</h3><p>Добирают до шести по часовой стрелке, начиная с открывшего бой. Защитник добирает последним. Если он отбился, то ходит сам. Если взял, ход переходит к следующему.</p>
    <h3>Игра с друзьями</h3><p>Создайте комнату, скопируйте ссылку и отправьте друзьям. Ведущему нужно держать вкладку открытой. При обрыве связи гость может вернуться по приглашению в той же вкладке.</p>
  </div>`;
}

const describe = o => [modes[o.mode], o.deck+' карт', o.mode!=='simple' && o.firstFive && 'Первый бой до 5', o.mode!=='simple' && o.neighbors && 'Только соседи'].filter(Boolean).join(' · ');
export function lobby(s, code, canStart) {
  const host = s.me === 0;
  const max = s.options.deck === 24 ? 4 : 6;
  return `<section class="panel lobby">
    <h2>Игровая комната</h2><p class="note">${describe(s.options)}</p>
    <div class="invite">${btn('copycode',esc(code)+icon('copy'),'code', 'title="Скопировать код"')}${btn('copy',icon('link')+'Скопировать ссылку','btn outline')}</div>
    <div class="seat-title">Игроки · ${s.seats.length} из ${max}</div>
    <div class="seats">${s.seats.map((p,i)=>`<div class="seat">${avatar(p.avatar)}
      <strong>${esc(p.name)}${s.me===i ? ' (вы)' : ''}</strong>
      <span>${!p.online ? 'Нет связи' : p.bot ? 'Бот' : i===0 ? 'Ведущий':'В игре'}</span>
      ${host && i ? btn('remove',icon('close'),'square',`data-index="${i}" aria-label="Убрать игрока"`):''}</div>`).join('')}
    </div>
    ${host && s.seats.length < max ? btn('add',icon('plus')+'Добавить бота','minor'):''}
    ${host ? primary('start','Начать игру','cards',canStart?'':'disabled'):''}
    <p class="note">${host ? (s.seats.length === 1 ? 'Ждём друзей. Можно добавить бота.' : 'Не закрывайте и не обновляйте вкладку во время игры.') : 'Ожидаем начала игры…'}</p>
  </section>`;
}
