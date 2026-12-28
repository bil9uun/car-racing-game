import './ui.css';
import './lobby.css';
import './select.css';
import './tune.css';
import { CAR_IDS, CARS } from '../cars/specs.js';
import { cleanTune, STOCK, tunedSpec, UPGRADES } from '../cars/tuning.js';
import { TRACKS, trackId } from '../track/trackData.js';
import { carName, createHud, formatTime, hudHtml, points } from './hud.js';
import { createLobby, lobbyHtml, savedName } from './lobby.js';
import { createTune, levelText, paintName, tuneHtml } from './tune.js';

const LAPS = [1, 3, 5];
const DIFFICULTY = [['easy', 'Хялбар'], ['normal', 'Дунд'], ['hard', 'Хэцүү']];
const QUALITY = [['low', 'Бага'], ['medium', 'Дунд'], ['high', 'Өндөр']];
const DRIVE = { AWD: 'Дөрвөн дугуйн хөтлөгчтэй', RWD: 'Хойд дугуйн хөтлөгчтэй', FWD: 'Урд дугуйн хөтлөгчтэй' };
const comma = (n, d) => n.toFixed(d).replace('.', ',');
const SPECS = [ // label, value, text, unit, lower is better
  ['Хүч', (c) => c.powerPs, String, 'м.х.'],
  ['Эргүүлэх момент', (c) => c.torqueNm, String, 'Нм'],
  ['0–100 км/ц', (c) => c.zeroTo100, (v) => comma(v, 1), 'сек', true],
  ['Дээд хурд', (c) => c.topSpeed, String, 'км/ц'],
];
const KEYS = [
  ['Хурдлах', '↑', 'W'], ['Тоормослох, ухрах', '↓', 'S'], ['Зүүн тийш эргэх', '←', 'A'], ['Баруун тийш эргэх', '→', 'D'],
  ['Гар тоормос', 'Space'], ['Араа ахиулах', 'E'], ['Араа буулгах', 'Q'], ['Камер солих', 'C'], ['Зам дээр буцах', 'R'], ['Түр зогсоох', 'Esc'],
];
const ARROWS = { '↑': 0, '→': 90, '↓': 180, '←': 270 }; // one glyph from our own font, rotated
const engineText = (s) => s.replace('.', ',').replace(/ L\b/, ' л').replace(/inline-(\d)/, 'эгнээ $1').replace('twin-turbo', 'хос турботой').replace('quad-turbo', 'дөрвөн турботой').replace(/\bturbo\b/, 'турботой').replace('flat-6', 'боксер 6').replace('twin-rotor', 'хос ротортой').replace(/\s*\+?\s*\bhybrid\b/, ' гибрид').replace(/\s*\(.*\)/, '');
const chevron = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.500" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const seg = (key, items, label) => `<div class="seg" role="group" aria-label="${label}">${items.map(([v, t]) => `<button class="hit" data-${key}="${v}">${t}</button>`).join('')}</div>`;
const stripes = '<div class="stripes" aria-hidden="true"><i></i><i></i><i></i></div>';
const arcs = [[880, '#dc1f5f'], [780, '#ffc21a'], [680, '#58b7f0']];
const arc = (r) => `M${1000 - r} 1000A${r} ${r} 0 0 1 1000 ${1000 - r}`;

const CLASSES = [...new Set(CAR_IDS.map((id) => CARS[id].class))];

/** The loop seen from above as an SVG path in metres; a Catmull-Rom segment is exactly one Bezier curve. */
function outline(points, open) {
  const at = (i) => points[open ? Math.max(0, Math.min(points.length - 1, i)) : (i + points.length) % points.length], n = (v) => v.toFixed(1);
  const xs = points.map((p) => -p[0]), ys = points.map((p) => -p[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0, m = Math.max(w, h) * 0.12;
  const d = (open ? points.slice(0, -1) : points).map((b, i) => {
    const [a, c, e] = [at(i - 1), at(i + 1), at(i + 2)];
    return `C${n(-b[0] + (a[0] - c[0]) / 6)} ${n(-b[1] + (a[1] - c[1]) / 6)} ${n(-c[0] + (e[0] - b[0]) / 6)} ${n(-c[1] + (e[1] - b[1]) / 6)} ${n(-c[0])} ${n(-c[1])}`;
  });
  return { d: `M${n(-points[0][0])} ${n(-points[0][1])}${d.join('')}${open ? '' : 'Z'}`, box: [x0 - m, y0 - m, w + 2 * m, h + 2 * m].map(n).join(' '), start: `M${n(-points[0][0])} ${n(-points[0][1])}h.1` };
}
const mapPicker = `<div class="maps" role="group" aria-label="Зам сонгох" hidden>${Object.entries(TRACKS).map(([id, { name, points, open }]) => {
  const { d, box, start } = outline(points, open);
  return `<button class="hit" data-track="${id}"><svg viewBox="${box}" aria-hidden="true"><path class="loop" d="${d}"/><path class="line" d="${start}"/></svg><span><b>${name}</b><small></small></span></button>`;
}).join('')}</div>`;

const carPicker = `<div class="cars" role="group" aria-label="Машин сонгох">
      <button class="step prev hit" aria-label="Өмнөх машин">${chevron('M15 4 7 12l8 8')}</button>
      <div class="classes" role="group" aria-label="Ангилал"${CLASSES.length > 1 ? '' : ' hidden'}>${CLASSES.map((c) => `<button class="hit" data-class="${c}" aria-label="${c} ангилал">${c}</button>`).join('')}</div>
      ${CAR_IDS.map((id) => `<button class="hit" data-car="${id}">${carName(CARS[id])}</button>`).join('')}
      <button class="step next hit" aria-label="Дараагийн машин">${chevron('m9 4 8 8-8 8')}</button>
    </div>`;
const specRows = `<dl class="specs">${SPECS.map(([label, , , unit]) => `<div class="spec"><dt>${label}</dt><dd class="bar"><span class="fill"><i class="gain"></i><i></i></span></dd><dd class="val"><s hidden></s> <span></span><small>${unit}</small></dd></div>`).join('')}<div class="label">${CLASSES.length > 1 ? 'ижил ангиллын' : 'бусад'} машины үзүүлэлт</div></dl>`;
const paintPicker = (more = '') => `<div class="paint"><span class="label">Өнгө</span><div class="swatches" role="group" aria-label="Өнгө"></div><div class="hue"></div>${more}</div>`;

const html = `
<section class="screen loading" data-screen="loading">
  <svg viewBox="0 0 1000 1000" aria-hidden="true">${arcs.map(([r]) => `<path class="rail" d="${arc(r)}"/>`).join('')}${arcs.map(([r, c]) => `<path class="run" pathLength="1" stroke="${c}" d="${arc(r)}"/>`).join('')}</svg>
  <div class="word"><h1>ХУРД</h1><div class="state" role="progressbar" aria-label="Ачаалалт" aria-valuemin="0" aria-valuemax="100"><span class="pct">0%</span><span>Машин, замыг бэлдэж байна</span></div></div>
</section>

<section class="screen garage" data-screen="garage">
  <div class="title" aria-live="polite"><div class="brand"><div class="maker"></div><div class="class" hidden></div><div class="level" title="Хүчин чадлын түвшин"></div></div><h1 class="name"></h1><div class="meta"></div></div>
  <div class="tools">
    <div class="quality"><span class="label">Дүрсний чанар</span>${seg('quality', QUALITY, 'Дүрсний чанар')}</div>
    <button class="help hit">Удирдлага</button>
  </div>
  ${mapPicker}
  <div class="deck">
    ${carPicker}
    <div class="board hit">
      ${specRows}
      ${paintPicker('<button class="mod hit" aria-expanded="false" aria-controls="tune">Тоноглох</button>')}
      <div class="opts">
        <div><span class="label">Тойргийн тоо</span>${seg('laps', LAPS.map((n) => [n, n]), 'Тойргийн тоо')}</div>
        <div><span class="label">Өрсөлдөгчдийн түвшин</span>${seg('difficulty', DIFFICULTY, 'Өрсөлдөгчдийн түвшин')}</div>
      </div>
      <div class="launch"><button class="btn-main start hit">Уралдах</button><button class="lan hit" hidden>Найзуудтай уралдах</button></div>
    </div>
  </div>
  ${tuneHtml(specRows)}
</section>

<section class="screen lobby" data-screen="lobby">${lobbyHtml({ picker: carPicker, maps: mapPicker, paint: paintPicker(), seg, laps: LAPS.map((n) => [n, n]), difficulty: DIFFICULTY })}</section>

<section class="screen hud" data-screen="race">${hudHtml}</section>

<section class="screen pause" data-screen="pause">
  <div class="slab hit"><h2 class="solo-only">Түр зогссон</h2><h2 class="lan-only">Цэс</h2><p class="sub lan-only">Уралдаан зогсохгүй, үргэлжилж байна.</p>${stripes}
    <div class="menu"><button class="btn-main" data-emit="resume">Үргэлжлүүлэх</button><button class="solo-only" data-emit="restart">Дахин эхлүүлэх</button><button class="solo-only" data-emit="quit">Гараж руу буцах</button><button class="lan-only" data-emit="lanLeave">Уралдаанаас гарах</button></div>
    <label class="vol"><span>Дууны хэмжээ</span><output>80%</output><input type="range" min="0" max="100" value="80"></label>
  </div>
</section>

<section class="screen results" data-screen="results">
  <div class="slab hit"><h2></h2><p class="sub"></p><p class="sub slid"></p>${stripes}
    <table><thead><tr><th>Байр</th><th>Жолооч</th><th>Машин</th><th class="num">Нийт хугацаа</th><th class="num">Зөрүү</th><th class="num">Шилдэг тойрог</th></tr></thead><tbody></tbody></table>
    <div class="acts"><button class="btn-main solo-only" data-emit="restart">Дахин уралдах</button><button class="solo-only" data-emit="quit">Гараж руу буцах</button><button class="btn-main lan-only" data-emit="lanLobby">Өрөө рүү буцах</button><button class="lan-only" data-emit="lanLeave">Гараж руу буцах</button></div>
  </div>
</section>

<dialog aria-labelledby="keys-title"><h2 id="keys-title">Удирдлага</h2>
  <dl class="keys">${KEYS.map(([t, ...k]) => `<div><dt>${t}</dt><dd>${k.map((x) => `<kbd>${ARROWS[x] === undefined ? x : `<span style="display:inline-block;rotate:${ARROWS[x]}deg">↑</span>`}</kbd>`).join('')}</dd></div>`).join('')}</dl>
  <p class="tip">Дрифт: эргэлтэд гар тоормосыг товшоод газаа дарсаар байна. Мөргөвөл оноогоо алдана.</p>
  <p>Тоглоомын удирдлага холбоход шууд ажиллана. Утсан дээр дэлгэцийн товчоор жолоодно.</p>
  <details class="credits"><summary>Загвар, зургийн зохиогчид ба лиценз</summary><pre></pre></details>
  <button class="btn-main close">Ойлголоо</button>
</dialog>
<div class="busy" role="status"><svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="17"/><circle cx="20" cy="20" r="12"/><circle cx="20" cy="20" r="7"/></svg><span></span></div>
<div class="alert hit" role="alert"></div>
<div class="turn">Утсаа хөндлөн эргүүлээд тоглоно уу</div>`;

export function createUI(root) {
  root.innerHTML = html;
  root.querySelector('.credits').addEventListener('toggle', async (e) => { // CC-BY models require their authors to be named in the game
    const files = Object.values(import.meta.glob('/CREDITS*.md', { query: '?raw', import: 'default' }));
    e.target.querySelector('pre').textContent = (await Promise.all(files.map((load) => load()))).join('\n\n');
  }, { once: true });
  const $ = (q) => root.querySelector(q), $$ = (q) => [...root.querySelectorAll(q)];
  const handlers = {};
  const emit = (event, value) => (handlers[event] || []).forEach((fn) => fn(value));
  const press = (list, match) => list.forEach((b) => b.setAttribute('aria-pressed', String(match(b))));

  const screens = $$('.screen'), hud = createHud($('.hud')), lobby = createLobby($('.lobby'), (event, value) => emit(event, value)), help = $('dialog');
  let current = '', resultsWait = 0, resultsTimer = 0;
  /** The HUD stays visible under the pause menu; only the active screen can take focus. */
  function show(name, focus) {
    current = name;
    clearTimeout(resultsTimer);
    help.close();
    tuner.open(false, false);
    lanBusy(false);
    document.activeElement?.blur();
    for (const s of screens) {
      const id = s.dataset.screen;
      s.classList.toggle('on', id === name || (name === 'pause' && id === 'race'));
      s.inert = id !== name;
    }
    if (focus) focus.focus({ preventScroll: true });
  }

  // ---------- LAN ----------
  const lanButton = $('.lan');
  function lanBusy(on) {
    lanButton.setAttribute('aria-disabled', String(on));
    lanButton.textContent = on ? 'Холбогдож байна…' : 'Найзуудтай уралдах';
  }
  lanButton.onclick = () => {
    if (lanButton.getAttribute('aria-disabled') === 'true') return;
    alertUser(''); lanBusy(true);
    emit('lanOpen', { name: savedName() });
  };
  let alertTimer = 0;
  function alertUser(message) {
    clearTimeout(alertTimer);
    $('.alert').textContent = message;
    if (message) alertTimer = setTimeout(alertUser, 8000, '');
  }
  const setLan = (q, on) => $(q).classList.toggle('is-lan', on);

  // ---------- garage ----------
  const choice = { carId: CAR_IDS[0], color: '', tune: STOCK, laps: 3, difficulty: 'normal', track: trackId };
  const lastOfClass = {}; // class -> the car picked there before
  const FULL = Object.fromEntries(Object.entries(UPGRADES).map(([k, part]) => [k, part.options.length - 1]));
  const best = SPECS.map(([, get, , , low]) => (low ? Math.min : Math.max)(...CAR_IDS.map((id) => get(tunedSpec(id, FULL))))); // the bars leave room for upgrades
  const share = (i, car) => { const v = SPECS[i][1](car); return SPECS[i][4] ? best[i] / v : v / best[i]; };
  const same = (a, b) => a.toLowerCase() === b.toLowerCase();

  const tuner = createTune($('.garage'), $('.mod'), {
    onColor: setColor,
    onTune(tune) { choice.tune = tune; paintBuild(); emit('tune', { ...tune }); },
  });
  function setColor(hex) { choice.color = hex; paintBuild(); emit('selectColor', hex); }

  /** Body colour and tune of the chosen car. */
  function paintBuild() {
    const car = CARS[choice.carId], spec = tunedSpec(choice.carId, choice.tune), name = paintName(car, choice.color);
    $('.garage .meta').textContent = `${car.name.match(/\((.*)\)$/)?.[1].concat(' · ') ?? ''}${car.year} он · ${engineText(car.engine)} · ${DRIVE[car.drive]} · ${car.gears.length} араа · ${spec.mass} кг`;
    $('.garage .level').textContent = levelText(choice.tune);
    for (const list of $$('.specs')) list.querySelectorAll('.spec').forEach((row, i) => {
      const [, get, text] = SPECS[i], was = text(get(car)), now = text(get(spec));
      const [gain, base] = row.querySelectorAll('i');
      base.style.transform = `translateX(${(share(i, car) - 1) * 100}%)`;
      gain.style.transform = `translateX(${(share(i, spec) - 1) * 100}%)`;
      row.querySelector('.val span').textContent = now;
      row.querySelector('s').textContent = was; row.querySelector('s').hidden = was === now;
    });
    for (const list of $$('.swatches')) {
      const own = list.querySelector('.mine'), custom = !car.colors.some((c) => same(c.hex, choice.color));
      own.hidden = !custom;
      if (custom) { own.dataset.hex = choice.color; own.style.setProperty('--hex', choice.color); }
    }
    press($$('.swatches button'), (b) => same(b.dataset.hex, choice.color));
    for (const n of $$('.hue')) n.textContent = name;
    tuner.update(choice.carId, choice.color, choice.tune);
  }
  function paintCar() {
    const car = CARS[choice.carId], title = $('.garage .title');
    $('.garage .maker').textContent = car.maker; $('.garage .name').textContent = carName(car);
    $('.garage .class').textContent = car.class; $('.garage .class').hidden = CLASSES.length < 2;
    lastOfClass[car.class] = car.id;
    press($$('[data-class]'), (b) => b.dataset.class === car.class);
    for (const b of $$('[data-car]')) b.hidden = CARS[b.dataset.car].class !== car.class;
    title.classList.remove('swap'); void title.offsetWidth; title.classList.add('swap');
    press($$('[data-car]'), (b) => b.dataset.car === car.id);
    for (const list of $$('.specs')) list.querySelectorAll('.spec').forEach((row, i) => {
      row.querySelectorAll('.tick').forEach((t) => t.remove());
      for (const id of CAR_IDS) if (id !== car.id && CARS[id].class === car.class) {
        const tick = document.createElement('span');
        tick.className = 'tick'; tick.style.left = `${share(i, CARS[id]) * 100}%`; tick.title = carName(CARS[id]);
        row.querySelector('.bar').append(tick);
      }
    });
    const swatch = (name, hex) => {
      const b = document.createElement('button');
      b.className = 'hit'; b.dataset.hex = hex; b.style.setProperty('--hex', hex); b.title = name; b.setAttribute('aria-label', name);
      b.onclick = () => { setColor(b.dataset.hex); if (current === 'lobby') emit('lanUpdate', { color: choice.color }); };
      return b;
    };
    for (const list of $$('.swatches')) {
      const own = swatch('Өөрийн өнгө', ''); own.classList.add('mine');
      list.replaceChildren(...car.colors.map(({ name, hex }) => swatch(name, hex)), own);
    }
    paintBuild();
  }
  function paintOptions() {
    press($$('[data-laps]'), (b) => +b.dataset.laps === choice.laps);
    press($$('[data-difficulty]'), (b) => b.dataset.difficulty === choice.difficulty);
    press($$('.garage [data-track]'), (b) => b.dataset.track === choice.track);
    for (const b of $$('.garage [data-laps]')) b.disabled = !!TRACKS[choice.track].open; // driven once
  }
  function selectCar(id) {
    if (id === choice.carId) return;
    choice.carId = id; choice.color = CARS[id].colors[0].hex; choice.tune = STOCK; // main.js answers with the saved build
    paintCar();
    emit('selectCar', id);
  }
  const step = (d) => selectCar(CAR_IDS[(CAR_IDS.indexOf(choice.carId) + d + CAR_IDS.length) % CAR_IDS.length]);

  $$('[data-car]').forEach((b) => { b.onclick = () => selectCar(b.dataset.car); });
  $$('[data-class]').forEach((b) => { b.onclick = () => { if (CARS[choice.carId].class !== b.dataset.class) selectCar(lastOfClass[b.dataset.class] ?? CAR_IDS.find((id) => CARS[id].class === b.dataset.class)); }; });
  for (const b of $$('[data-track]')) {
    const { open } = TRACKS[b.dataset.track], metres = b.querySelector('.loop').getTotalLength() - (open ? open.runIn + open.runOff : 0);
    b.querySelector('small').textContent = `${comma(metres / 1000, 1)} км`;
  }
  $$('.garage [data-track]').forEach((b) => { b.onclick = () => { if (b.dataset.track === choice.track) return; choice.track = b.dataset.track; paintOptions(); emit('selectTrack', choice.track); }; });
  $$('.prev').forEach((b) => { b.onclick = () => step(-1); });
  $$('.next').forEach((b) => { b.onclick = () => step(1); });
  $$('[data-laps]').forEach((b) => { b.onclick = () => { choice.laps = +b.dataset.laps; paintOptions(); }; });
  $$('[data-difficulty]').forEach((b) => { b.onclick = () => { choice.difficulty = b.dataset.difficulty; paintOptions(); }; });
  const setQuality = (q) => press($$('[data-quality]'), (b) => b.dataset.quality === q);
  $$('[data-quality]').forEach((b) => { b.onclick = () => { setQuality(b.dataset.quality); emit('quality', b.dataset.quality); }; });
  setQuality('high');
  $('.help').onclick = () => help.showModal();
  $('.close').onclick = () => help.close();
  $('.start').onclick = () => emit('start', { ...choice });

  addEventListener('keydown', (e) => {
    if (current === 'garage' && tuner.isOpen()) {
      if (e.code === 'Escape') tuner.open(false);
      return;
    }
    if ((current === 'garage' || current === 'lobby') && !help.open && !e.repeat) {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') step(-1);
      if (e.code === 'ArrowRight' || e.code === 'KeyD') step(1);
    }
    if (current === 'pause' && (e.code === 'ArrowUp' || e.code === 'ArrowDown')) {
      const items = $$('.pause button, .pause input').filter((n) => n.checkVisibility()), i = items.indexOf(document.activeElement);
      items[(i + (e.code === 'ArrowDown' ? 1 : items.length - 1) + items.length) % items.length].focus();
      e.preventDefault();
    }
  });

  // ---------- pause, results ----------
  $$('[data-emit]').forEach((b) => { b.onclick = () => emit(b.dataset.emit); });
  $('.vol input').oninput = (e) => { $('.vol output').textContent = `${e.target.value}%`; emit('volume', e.target.value / 100); };

  function fillResults(race) {
    const list = [...race.entries].sort((a, b) => a.position - b.position), winner = list[0], me = race.player, racing = race.entries.some((e) => !e.finished && !e.left) && !race.over;
    const status = (e) => (e.finished ? formatTime(e.totalTime) : e.left ? 'Гарсан' : race.over ? 'Дуусгаагүй' : 'Уралдаж байна');
    $('.results').classList.toggle('open', !!TRACKS[trackId].open);
    $('.results h2').textContent = me.position === 1 ? 'Түрүүллээ!' : `${me.position}-р байр`;
    $('.results .sub').textContent = `${TRACKS[trackId].name} · ${list.length} машинтай уралдаан${TRACKS[trackId].open ? '' : ` · ${race.laps} тойрог`}${race.isLan && racing ? ' · бусад нь уралдаж байна' : ''}`;
    $('.results .slid').textContent = me.drift.total ? `Дрифт оноо ${points(me.drift.total)} · шилдэг дрифт ${points(me.drift.best)}` : '';
    $('.results tbody').replaceChildren(...list.map((e) => {
      const tr = document.createElement('tr');
      tr.className = e.isPlayer ? 'me' : race.isLan && e.id == null ? 'ai' : '';
      const gap = !e.finished || e === winner ? '–' : `+${(e.totalTime - winner.totalTime).toFixed(3)}`;
      const cells = [e.position, e.name, carName(CARS[e.vehicle.id]), status(e), gap, formatTime(e.bestLap)];
      cells.forEach((c, i) => { const td = document.createElement('td'); td.textContent = c; if (i === 2) td.className = 'car'; if (i > 2) td.className = 'num'; tr.append(td); });
      return tr;
    }));
  }

  return {
    on(event, fn) {
      (handlers[event] ||= []).push(fn);
      // No control without someone to answer it.
      if (event === 'lanOpen') lanButton.hidden = false;
      if (event === 'selectTrack') $('.garage .maps').hidden = false;
    },
    showLoading(p) {
      if (current !== 'loading') show('loading');
      const v = Math.round(Math.min(1, Math.max(0, p)) * 100);
      $('.pct').textContent = `${v}%`;
      $('.state').setAttribute('aria-valuenow', v);
      $$('.run').forEach((a) => { a.style.strokeDashoffset = 1 - v / 100; });
    },
    /** The saved build of the car that was just picked. */
    setBuild({ color, tune }) { choice.color = color; choice.tune = cleanTune(tune); paintBuild(); },
    /** A car or map is loading behind the current screen. */
    showBusy(on) { $('.busy').classList.toggle('on', on); $('.busy span').textContent = on ? 'Ачаалж байна…' : ''; },
    showGarage(settings) {
      Object.assign(choice, settings, { tune: cleanTune(settings.tune) });
      paintCar(); paintOptions();
      show('garage', $('.start'));
    },
    showRace() { hud.reset(); show('race'); },
    updateRace(race, dt) {
      if (current === 'results') { // rivals may still be on track
        resultsWait -= dt;
        if (resultsWait <= 0) { resultsWait = 0.5; fillResults(race); }
      } else hud.update(race, dt);
    },
    /** First call opens the lobby, later calls update it. */
    showLobby(state, myId) {
      lobby.update(state, myId);
      if (current === 'lobby') return;
      show('lobby', lobby.primary);
      if (!savedName() && !matchMedia('(pointer: coarse)').matches) { lobby.nick.focus(); lobby.nick.select(); }
    },
    /** Works on every screen, so a lost connection can be explained in the garage. */
    showLobbyError(message) { lanBusy(false); alertUser(message); },
    showPause(on, { lan = false } = {}) { setLan('.pause', lan); if (on) show('pause', $('[data-emit=resume]')); else show('race'); },
    showResults(race) {
      resultsWait = 0.5;
      setLan('.results', !!race.isLan);
      fillResults(race);
      show('results');
      // Focus late, so a held handbrake key does not press the button.
      resultsTimer = setTimeout(() => $(race.isLan ? '[data-emit=lanLobby]' : '.results [data-emit=restart]').focus({ preventScroll: true }), 900);
    },
  };
}
