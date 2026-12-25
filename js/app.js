import {Room, cleanName} from './room.js';
import {newCode, hostRoom, joinRoom} from './network.js';
import {header, home, icon, esc, btn, primary, setup, profileForm, joinForm, rules, lobby} from './ui.js';
import {table, choices, validState} from './table.js';

const $ = selector => document.querySelector(selector);
const modal = $('#modal'), screen = $('#screen'), bar = $('#bar');
const key = k => 'durak-v1.' + k;
function read(k, fallback, session = false) {
  try { return JSON.parse((session ? sessionStorage : localStorage).getItem(key(k))) ?? fallback; }
  catch { return fallback; }
}
function save(k, value, session = false) {
  try { (session ? sessionStorage : localStorage).setItem(key(k), JSON.stringify(value)); }
  catch { /* Private browsing can disable storage. */ }
}

let profile = read('profile', {name:'Игрок',avatar:0});
let sound = read('sound',true), byRank = read('byRank',false);
let options = read('options', {mode:'throw',deck:36,difficulty:'normal',firstFive:false,neighbors:false});
let count = read('count',2), solo = false;
let room, state, network, remote, code, invitation, connecting, pending = false;
let botTimer, toastTimer, syncTimer, audio;
const codeOf = text => text.trim().split('#room=').pop().toUpperCase().replace(/[ -]/g,'');
const validCode = code => /^[A-HJ-NP-Z2-9]{8}$/.test(code);
const inviteURL = () => location.href.split('#')[0] + '#room=' + code;

function toast(text) {
  const el = $('#toast');
  el.textContent = text;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(()=>el.hidden = true, 3000);
}

// A short filtered rustle for a card landing on the felt.
function rustle() {
  if (!sound || !audio) return;
  const buffer = audio.createBuffer(1, Math.round(audio.sampleRate * .095), audio.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i=0;i<samples.length;i++) samples[i]=(Math.random()-.5)*Math.exp(-i/samples.length*4);
  const source = audio.createBufferSource(), filter = audio.createBiquadFilter(), gain = audio.createGain();
  source.buffer = buffer;
  filter.type='lowpass';
  filter.frequency.value=3600;
  gain.gain.value=.4;
  source.connect(filter).connect(gain).connect(audio.destination);
  source.start();
}

function drawBar() {
  bar.innerHTML = header(profile, sound, !!(state || network));
}
function draw() {
  drawBar();
  document.body.classList.toggle('in-game',!!state?.game);
  document.body.classList.toggle('at-home',!state && !network);
  if (!state && !network) {
    screen.innerHTML = home();
  } else if (!state || (connecting && !state.game)) {
    screen.innerHTML = `<section class="panel connecting"><div class="spinner"></div><h2>${room?'Создаём комнату':'Подключение'}</h2>
      <p class="note">${esc(connecting || 'Устанавливаем связь…')}</p>${btn('quit','Отмена','minor')}</section>`;
  } else if (!state.game) {
    screen.innerHTML = lobby(state, code,room?.canStart);
  } else {
    const pos = $('.hand-scroll')?.scrollLeft;
    screen.innerHTML = table(state,solo,!!connecting,byRank);
    if (pos) $('.hand-scroll').scrollLeft = pos;
  }
}

function show(title, inner, kind = '') {
  modal.dataset.kind = kind;
  modal.innerHTML = `<div class="dialog-body">${btn('close',icon('close'),'square x','aria-label="Закрыть"')}
    <h2 id="modal-title">${title}</h2>${inner}</div>`;
  if (!modal.open) modal.showModal();
}
function showSetup() {
  const scroll = modal.scrollTop;
  show(solo?'Игра с ботами':'Новая комната',setup(options,solo,count),'setup');
  modal.scrollTop = scroll;
}

function stats() {
  const {won,lost,tied} = read('stats',{won:0,lost:0,tied:0});
  show('Статистика',`<div class="stats"><div><b>${won}</b>Побед</div><div><b>${lost}</b>Поражений</div><div><b>${tied}</b>Ничьих</div></div>
    <p class="note">Завершённые партии в этом браузере</p>`);
}

function applyState(next) {
  if (modal.open && modal.dataset.kind==='choose' && next.revision !== state?.revision) modal.close();
  const g = next.game;
  if (g && next.revision !== state?.revision) {
    if (g.over && (!state?.game?.over || next.deal !== state.deal)) {
      const id = code + '.' + next.deal;
      if (solo || read('result',null,true) !== id) {
        const stats = read('stats',{won:0,lost:0,tied:0});
        stats[g.loser===null?'tied':g.loser===next.me?'lost':'won']++;
        save('stats',stats);
        if (!solo) save('result',id,true);
      }
    }
    rustle();
  }
  state = next;
  pending = false;
  draw();
}

// The host alone advances the game. Every guest receives a separate view.
function publish() {
  clearTimeout(botTimer);
  const current = room;
  current.seats.forEach((p,i)=>p.link?.send(current.snapshot(i)));
  applyState(current.snapshot(0));
  const g = current.game;
  if (!g || g.over || current.paused || !current.seats[g.turn].bot) return;
  const delay = g.table.length && g.turn !== g.defender ? 1000 : 730;
  botTimer = setTimeout(()=>{
    if (room === current && current.stepBot()) publish();
  }, delay);
}

function reject(link, text) {
  link.send({kind:'end',text});
  setTimeout(()=>link.close(),300);
}

function reset(reason) {
  modal.close();
  clearTimeout(botTimer);
  clearTimeout(syncTimer);
  if (room) room.seats.forEach(p=>p.link?.send({kind:'end',text:'Ведущий закрыл комнату'}));
  else remote?.send({kind:'leave'});
  network?.close();
  state = room = network = remote = code = connecting = invitation = null;
  pending = false;
  if (location.hash) history.replaceState(null,'',location.href.split('#')[0]);
  draw();
  if (reason) toast(reason);
}

function netError(text, fatal) {
  if (fatal) return reset(text);
  if (room && state) return toast(text);
  connecting = text;
  draw();
}

function create() {
  modal.close();
  save('options',options);
  save('count',count);
  room = new Room(profile,options);
  if (solo) {
    for (let i=1; i<count; i++) room.addBot();
    room.start();
    return publish();
  }
  code = newCode();
  network = hostRoom(code,{
    ready() { connecting = ''; publish(); },
    error: netError,
    message(link, msg) {
      if (msg.kind==='hello') {
        const issue = room.join(link,msg);
        if (issue) return reject(link,issue);
        publish();
      } else if (msg.kind==='leave') {
        if (room.disconnect(link,true)) publish();
        link.close();
      } else if (msg.kind==='move') {
        if (room.receive(link,msg)) publish();
        else {
          const i = room.seats.findIndex(p=>p.link===link);
          if (i>0) link.send(room.snapshot(i));
        }
      }
    },
    disconnect(link) { if (room.disconnect(link)) publish(); }
  });
  draw();
}

function join(nextCode) {
  modal.close();
  solo = false;
  code = nextCode;
  invitation = '';
  history.replaceState(null,'',inviteURL());
  network = joinRoom(code,{
    error:netError,
    connect(link) {
      remote = link;
      clearTimeout(syncTimer);
      syncTimer = setTimeout(()=>link.close(),12000);
      link.send({kind:'hello',name:profile.name,avatar:profile.avatar,token:read('seat.'+code,null,true)});
    },
    message(link, msg) {
      if (link !== remote) return;
      if (msg.kind==='end') return reset(String(msg.text).slice(0,150));
      if (msg.kind==='welcome' && typeof msg.token==='string') {
        save('seat.'+code,msg.token,true);
      }
      if (msg.kind==='state') {
        if (!validState(msg) || msg.me===0) return reset('Некорректное состояние комнаты');
        clearTimeout(syncTimer);

        connecting = '';
        applyState(msg);
      }
    },
    disconnect(link) {
      if (link!==remote) return;
      remote = null;
      connecting = 'Восстанавливаем связь…';
      clearTimeout(syncTimer);
      if (modal.dataset.kind==='choose') modal.close();
      draw();
    }
  });
  draw();
}

function move(action) {
  if (!action || pending || connecting || !state?.game) return;
  modal.close();
  if (room) {
    if (room.act(0,state.revision,action)) publish();
  } else if (remote) {
    pending = remote.send({kind:'move',revision:state.revision,move:action});
    if (pending) syncTimer = setTimeout(()=>remote?.close(),12000);
  }
}
async function copy(value) {
  try {
    await navigator.clipboard.writeText(value);
    toast(value === code ? 'Код скопирован' : 'Ссылка скопирована');
  } catch {
    show('Приглашение',`<label>Скопируйте приглашение<input id="manual" value="${esc(value)}" readonly></label>`);
    $('#manual').select();
  }
}

function requestLeave() {
  if (!state || (solo && state.game?.over)) return reset();
  show('Выйти из игры?', `<p class="note">${solo?'Текущая партия завершится.':room?'Комната закроется для всех игроков.':'Вы покинете комнату.'}</p>
    ${primary('quit','Выйти','exit')}${btn('close','Остаться','minor')}`);
}

function invite() {
  const next = codeOf(location.hash);
  if (!validCode(next) || !location.hash.startsWith('#room=') || state || network) return;
  invitation = next;
  show('Войти в игру', profileForm(profile,next),'invite');
}

document.addEventListener('click', event=>{
  const button = event.target.closest('button[data-act]');
  if (!button || button.disabled) return;
  if (window.AudioContext) {
    audio ??= new AudioContext();
    if (audio.state==='suspended') audio.resume().catch(()=>{});
  }
  const {act,field,value,index} = button.dataset;
  const g = state?.game;
  switch(act) {
    case 'sound': sound = !sound; save('sound',sound); rustle(); drawBar(); break;
    case 'rules': show('Правила игры',rules()); break;
    case 'stats': stats(); break;
    case 'profile': show('Профиль',profileForm(profile),'profile'); break;
    case 'avatar':
      $('.avatars [aria-pressed=true]').setAttribute('aria-pressed','false');
      button.setAttribute('aria-pressed','true'); break;
    case 'solo': case 'friends':
      solo = act==='solo'; showSetup(); break;
    case 'option':
      if (field==='count') count = Number(value);
      else options[field] = field==='deck'?Number(value):value;
      if (options.deck===24) count = Math.min(count,4);
      showSetup(); break;
    case 'create': create(); break;
    case 'join': show('Войти по коду',joinForm()); $('#code').focus(); break;
    case 'close': modal.close(); break;
    case 'copy': copy(inviteURL()); break;
    case 'copycode': copy(code); break;
    case 'add': if (room.addBot()) publish(); break;
    case 'remove': {
      const link = room.remove(Number(index));
      if (link) reject(link,'Ведущий убрал вас из комнаты');
      publish(); break;
    }
    case 'replace': if (room.addBot(Number(index))) publish(); break;
    case 'again':
      if (!room?.again()) return;
      room.start(); publish(); break;
    case 'lobby': if (room?.again()) publish(); break;
    case 'start': if (room?.start()) publish(); break;
    case 'card': {
      const legal = g.moves.filter(m=>m.card===value);
      if (legal.length===1) move(legal[0]);
      else if (legal.length>1) show('Выберите ход',choices(state,value),'choose');
      break;
    }
    case 'choose': move(g.moves[Number(index)]); break;
    case 'pass': case 'take': move(g.moves.find(m=>m.type===act)); break;
    case 'sort': byRank=!byRank; save('byRank',byRank); draw(); break;
    case 'leave': requestLeave(); break;
    case 'quit': reset(); break;
  }
});
modal.addEventListener('change', e=>{
  if (e.target.type==='checkbox') options[e.target.dataset.field] = e.target.checked;
});
modal.addEventListener('submit', e=>{
  e.preventDefault();
  if (e.target.id==='profile-form') {
    const name = cleanName($('#nickname').value);
    if (!name) return $('#nickname').focus();
    profile = {name, avatar:Number($('.avatars [aria-pressed=true]').dataset.value)};
    save('profile',profile);
    if (invitation) join(invitation);
    else { modal.close(); drawBar(); }
  } else {
    const next = codeOf($('#code').value);
    if (validCode(next)) join(next);
    else {
      $('#code').setCustomValidity('Проверьте код из восьми знаков');
      $('#code').reportValidity();
    }
  }
});
modal.addEventListener('input', e=>e.target.setCustomValidity(''));
modal.addEventListener('click', e=>{ if (e.target===modal) modal.close(); });
modal.addEventListener('close', ()=>{
  if (invitation && !network && !modal.open) {
    invitation = null;
    history.replaceState(null,'',location.href.split('#')[0]);
  }
});
window.addEventListener('hashchange',invite);
window.addEventListener('beforeunload',e=>{
  if (room && !solo && room.seats.some(p=>p.link)) {
    e.preventDefault();
    e.returnValue = true;
  }
});
window.addEventListener('pagehide',()=>{
  if (room && !solo) {
    room.seats.forEach(p=>p.link?.send({kind:'end',text:'Ведущий закрыл комнату'}));
  }
  network?.close();
});
window.addEventListener('pageshow',e=>{ if (e.persisted && network) { location.reload(); } });
draw();
invite();
