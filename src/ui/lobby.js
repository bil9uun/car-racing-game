// LAN lobby. Rows are built once and only changed text is written, so updates never touch focus or typing.
import { CARS } from '../cars/specs.js';
import { TRACKS } from '../track/trackData.js';
import { carName } from './hud.js';
import { levelText } from './tune.js';

const SEATS = 6, NAME_KEY = 'hurd.name';
const DIFFICULTY = { easy: 'Хялбар', normal: 'Дунд', hard: 'Хэцүү' };
const star = '<svg class="star" viewBox="0 0 24 24" fill="currentColor" role="img" aria-label="Өрөөний эзэн"><path d="m12 2 3 6.500 7 .8-5.200 4.800 1.400 7L12 17.600 5.800 21.100l1.400-7L2 9.300l7-.8z"/></svg>';
const clean = (s) => s.replace(/\s+/g, ' ').trim();

export const savedName = () => localStorage.getItem(NAME_KEY) || '';

/** picker = car tabs, paint = swatches, seg = option group: shared with the garage. */
export const lobbyHtml = ({ picker, maps, paint, seg, laps, difficulty }) => `
  <div class="title address"><div class="maker">Найзууд тань энэ хаягаар орно</div><div class="name"><small>http://</small><span></span></div>
    <div class="meta"><span>Бүгд нэг Wi-Fi-д холбогдсон байх ёстой</span><b class="other"></b></div></div>
  <div class="tools"><button class="help leave hit">Өрөөнөөс гарах</button></div>
  ${maps}
  <ol class="seats" aria-label="Тоглогчид">${`<li class="seat"><div><b>${star}<span class="who"></span></b><span class="ping"></span></div><div><span class="ride"><i></i><span></span><b class="level"></b></span><span class="state"></span></div></li>`.repeat(SEATS)}</ol>
  <div class="deck">${picker}
    <div class="board hit">
      <label class="nick"><span class="label">Таны нэр</span><input type="text" maxlength="16" autocomplete="off" autocapitalize="words" spellcheck="false" enterkeyhint="done"></label>
      ${paint}
      <div class="opts host">
        <div class="pair"><div><span class="label">Тойргийн тоо</span>${seg('lan-laps', laps, 'Тойргийн тоо')}</div>
        <div><span class="label">AI өрсөлдөгч</span>${seg('lan-ai', [[1, 'Тийм'], [0, 'Үгүй']], 'Сул байрыг AI өрсөлдөгчөөр дүүргэх')}</div></div>
        <div><span class="label">Өрсөлдөгчдийн түвшин</span>${seg('lan-difficulty', difficulty, 'Өрсөлдөгчдийн түвшин')}</div>
      </div>
      <div class="opts guest"><span class="label">Өрөөний эзний сонголт</span><b class="rules"></b></div>
      <div class="launch"><button class="btn-main start hit" aria-describedby="lan-why"></button><p id="lan-why" aria-live="polite"></p></div>
    </div>
  </div>`;

export function createLobby(el, emit) {
  const $ = (q) => el.querySelector(q), $$ = (q) => [...el.querySelectorAll(q)];
  const seats = $$('.seat'), nick = $('.nick input'), button = $('.launch button');
  let lobby = null, me = null, blocked = true, sentName = '', typing = 0;
  const put = (n, v) => { if (n.textContent !== v) n.textContent = v; };
  const press = (q, key, v) => $$(q).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset[key] === String(v))));

  // ---------- name ----------
  function sendName() {
    clearTimeout(typing);
    const name = clean(nick.value);
    if (!name || name === sentName) return;
    sentName = name;
    localStorage.setItem(NAME_KEY, name);
    emit('lanUpdate', { name });
  }
  nick.oninput = () => { clearTimeout(typing); typing = setTimeout(sendName, 500); };
  nick.onblur = () => { sendName(); nick.value = sentName; };
  // Letters typed here are not garage or driving keys.
  nick.onkeydown = (e) => { e.stopPropagation(); if ((e.key === 'Enter' || e.key === 'Escape') && !e.isComposing) nick.blur(); };

  // ---------- controls ----------
  $$('[data-lan-laps]').forEach((b) => { b.onclick = () => emit('lanConfigure', { laps: +b.dataset.lanLaps }); });
  $$('[data-lan-difficulty]').forEach((b) => { b.onclick = () => emit('lanConfigure', { difficulty: b.dataset.lanDifficulty }); });
  $$('[data-lan-ai]').forEach((b) => { b.onclick = () => emit('lanConfigure', { aiFill: b.dataset.lanAi === '1' }); });
  $$('[data-track]').forEach((b) => { b.onclick = () => emit('lanConfigure', { track: b.dataset.track }); });
  $('.leave').onclick = () => emit('lanLeave');
  button.onclick = () => {
    if (blocked) return;
    if (lobby.hostId === me.id) { sendName(); emit('lanStart'); } else emit('lanUpdate', { ready: !me.ready });
  };

  function paintSeat(li, p, first) {
    li.classList.toggle('me', !!p && p === me);
    li.classList.toggle('empty', !p);
    li.classList.toggle('isready', !!p?.ready && p.id !== lobby.hostId && !p.inRace);
    li.classList.toggle('ishost', p?.id === lobby.hostId);
    const [who, ping, ride, state] = ['.who', '.ping', '.ride span', '.state'].map((q) => li.querySelector(q));
    put(who, p ? p.name : lobby.aiFill ? 'AI жолооч' : 'Сул байр');
    put(ping, p && Number.isFinite(p.ping) && p !== me ? `${Math.round(p.ping)} мс` : '');
    put(ride, p ? CARS[p.carId] ? carName(CARS[p.carId]) : '' : first ? 'Найзаа урь' : '');
    put(li.querySelector('.level'), p ? levelText(p.tune) : '');
    li.querySelector('.ride i').style.background = p ? p.color : '';
    put(state, !p ? '' : p.inRace ? 'Уралдаанд' : p.id === lobby.hostId ? 'Өрөөний эзэн' : p.ready ? 'Бэлэн' : 'Бэлдэж байна');
  }

  function paintButton() {
    const host = me.id === lobby.hostId, waiting = lobby.players.filter((p) => p.id !== lobby.hostId && !p.ready);
    let label, why;
    blocked = false;
    if (lobby.state === 'race') {
      blocked = true; label = 'Хүлээж байна'; why = 'Уралдаан явж байна. Та дараагийнхад нь орно.';
    } else if (host) {
      label = 'Эхлүүлэх';
      if (waiting.length) { blocked = true; why = waiting.length === 1 ? `${waiting[0].name} бэлэн болоогүй байна` : `${waiting.length} тоглогч бэлэн болоогүй байна`; }
      else if (lobby.players.length === 1) why = 'Та ганцаараа байна. Дээрх хаягийг найздаа хэлээрэй.';
      else why = 'Бүгд бэлэн';
    } else {
      label = me.ready ? 'Болих' : 'Бэлэн';
      why = me.ready ? 'Та бэлэн. Өрөөний эзэн уралдааныг эхлүүлнэ.' : 'Машинаа сонгоод «Бэлэн» дээр дарна уу';
    }
    put(button, label); put($('#lan-why'), why);
    button.setAttribute('aria-disabled', String(blocked));
    button.classList.toggle('undo', !blocked && !host && me.ready);
  }

  return {
    primary: button,
    nick,
    update(next, myId) {
      lobby = next; me = next.players.find((p) => p.id === myId);
      if (!me) return;
      const [url = location.origin, other] = next.urls;
      put($('.address .name span'), url.replace(/^http:\/\//, ''));
      put($('.other'), other ? `Нээгдэхгүй бол: ${other.replace(/^http:\/\//, '')}` : '');
      const players = [...next.players].sort((a, b) => (b.id === next.hostId) - (a.id === next.hostId)); // stable: host first, then joining order
      seats.forEach((li, i) => paintSeat(li, players[i], i === players.length));
      if (document.activeElement !== nick) { sentName = me.name; if (nick.value !== me.name) nick.value = me.name; }
      el.classList.toggle('hosting', me.id === next.hostId);
      press('[data-lan-laps]', 'lanLaps', next.laps); press('[data-lan-difficulty]', 'lanDifficulty', next.difficulty); press('[data-lan-ai]', 'lanAi', next.aiFill ? 1 : 0);
      $('.maps').hidden = !next.track; press('[data-track]', 'track', next.track);
      for (const b of $$('[data-track]')) b.disabled = me.id !== next.hostId;
      for (const b of $$('[data-lan-laps]')) b.disabled = !!TRACKS[next.track]?.open; // driven once
      put($('.rules'), `${TRACKS[next.track]?.open ? '' : `${next.laps} тойрог · `}${DIFFICULTY[next.difficulty]} түвшин · AI\u00a0${next.aiFill ? 'өрсөлдөгчтэй' : 'өрсөлдөгчгүй'}`);
      paintButton();
    },
  };
}
