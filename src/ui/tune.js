// Tuning panel of the garage. ui.js owns the build (body colour and tune); this file shows it and reports changes.
import { CARS } from '../cars/specs.js';
import { cleanTune, COLOURS, effects, LOOKS, STOCK, UPGRADES } from '../cars/tuning.js';
import { COMMON, FIRST_COMMON, wheelDesign, wheelPicture } from '../cars/wheelDesigns.js';

/** Sum of the upgrade numbers, shown as +N. */
export const upgradeLevel = (tune) => { const t = cleanTune(tune); return Object.keys(UPGRADES).reduce((sum, k) => sum + t[k], 0); };
export const levelText = (tune) => { const n = upgradeLevel(tune); return n ? `+${n}` : ''; };

const OWN = 'Өөрийн өнгө';
const NAMES = {
  rims: { '#0b0b0d': 'Хар', '#5a5e62': 'Бараан саарал', '#c9ccce': 'Мөнгөлөг', '#efefed': 'Цагаан', '#b98a3e': 'Алтлаг', '#b0121c': 'Улаан', '#1b4fae': 'Хөх' },
  glow: { '#ff2f6d': 'Ягаан', '#8a3cff': 'Нил ягаан', '#2f7bff': 'Хөх', '#19e0ff': 'Цэнхэр', '#2bff7a': 'Ногоон', '#ffd21a': 'Шар', '#ffffff': 'Цагаан' },
};
const NONE = { rims: 'Үйлдвэрийн', glow: 'Байхгүй' };
/** The colour's name among the car's factory paints. */
export const paintName = (car, hex) => car.colors.find((c) => c.hex.toLowerCase() === hex.toLowerCase())?.name ?? OWN;

const pct = (x) => `${Math.round(Math.abs(x - 1) * 100)}%`;
const EFFECT = {
  engine: (e) => `хүч ${pct(e.power)} их`, tyres: (e) => `барьцалт ${pct(e.grip)} их`,
  weight: (e) => `жин ${pct(e.mass)} бага`, gearbox: (e) => `солих хугацаа ${pct(e.shift)} бага`,
};

const group = (key, name, body) => `<div class="part" role="group" aria-labelledby="part-${key} now-${key}"><div class="head"><span class="label" id="part-${key}">${name}</span><span class="now" id="now-${key}"></span></div>${body}</div>`;
const options = (key, { name, options: list }) => group(key, name, `<div class="tiles">${list.map((t, i) => `<label class="tile"><input type="radio" name="tune-${key}" value="${i}"><span>${t}</span></label>`).join('')}</div>`);
const dot = (key, hex, name) => `<label class="dot${hex ? '' : ' none'}" title="${name}"${hex ? ` style="--hex:${hex}"` : ''}><input type="radio" name="tune-${key}" value="${hex}" aria-label="${name}"></label>`;
const own = (key) => `<label class="dot own" title="Өөр өнгө сонгох"><input type="color" data-own="${key}" aria-label="Өөр өнгө сонгох"></label>`;
const colours = (key, { name, options: list }) => group(key, name, `<div class="dots">${dot(key, '', NONE[key])}${list.map((hex) => dot(key, hex, NAMES[key][hex] ?? hex)).join('')}${own(key)}</div>`);
const wheel = (d, i) => `<label class="wheel" title="${d.name}"><input type="radio" name="tune-wheels" value="${i}" aria-label="${d.name}">${wheelPicture(d)}</label>`;
const wheels = group('wheels', LOOKS.wheels.name, `<div class="racks"><div class="rack"><label class="tile"><input type="radio" name="tune-wheels" value="0"><span>${LOOKS.wheels.options[0]}</span></label><span class="ownwheels"></span><span class="only">зөвхөн энэ машинд</span></div><div class="rack">${COMMON.map((d, i) => wheel(d, FIRST_COMMON + i)).join('')}</div></div>`);
const { finish, stripes, spoiler, front, skirts, rear, arches, height, tint } = LOOKS;

export const tuneHtml = (specs) => `<section class="tune" id="tune" aria-labelledby="tune-title">
  <h2 id="tune-title">Тоноглох</h2>
  <button class="shut hit"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>Хаах</button>
  <div class="tabs" role="tablist" aria-label="Тоноглох хэсэг"><button class="hit" role="tab" id="tab-look" aria-controls="tune-look">Гадна</button><button class="hit" role="tab" id="tab-power" aria-controls="tune-power">Хүчин чадал</button></div>
  <div class="sheet hit">
    <div class="page" role="tabpanel" id="tune-look" aria-labelledby="tab-look">
      ${group('color', 'Өнгө', `<div class="dots"><span class="factory"></span>${own('color')}</div>`)}
      ${options('finish', finish)}${options('stripes', stripes)}${wheels}${colours('rims', COLOURS.rims)}${options('front', front)}${options('rear', rear)}${options('skirts', skirts)}${options('arches', arches)}${options('spoiler', spoiler)}${options('height', height)}${options('tint', tint)}${colours('glow', COLOURS.glow)}
    </div>
    <div class="page" role="tabpanel" id="tune-power" aria-labelledby="tab-power" hidden>
      ${specs}
      ${Object.entries(UPGRADES).map(([key, part]) => options(key, part)).join('')}
    </div>
    <button class="stock">Үйлдвэрийн байдалд буцаах</button>
  </div>
</section>`;

/** opener = the «Тоноглох» button. onColor(hex) and onTune(tune) report changes; update() shows a build. */
export function createTune(garage, opener, { onColor, onTune }) {
  const el = garage.querySelector('.tune'), $ = (q) => el.querySelector(q), $$ = (q) => [...el.querySelectorAll(q)];
  const tabs = $$('[role=tab]');
  let build = { car: null, color: '', tune: STOCK };

  function pickTab(tab) {
    for (const t of tabs) {
      t.setAttribute('aria-selected', String(t === tab)); t.tabIndex = t === tab ? 0 : -1;
      document.getElementById(t.getAttribute('aria-controls')).hidden = t !== tab;
    }
    $('.sheet').scrollTo(0, 0);
  }
  tabs.forEach((t, i) => {
    t.onclick = () => pickTab(t);
    t.onkeydown = (e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { const next = tabs[1 - i]; pickTab(next); next.focus(); e.preventDefault(); } };
  });
  pickTab(tabs[0]);

  const isOpen = () => garage.classList.contains('tuning');
  /** Takes focus along only when a person opens or closes it. */
  function open(on, focus = true) {
    if (on === isOpen()) return;
    garage.classList.toggle('tuning', on);
    opener.setAttribute('aria-expanded', String(on));
    if (focus) (on ? tabs.find((t) => t.tabIndex === 0) : opener).focus({ preventScroll: true });
  }
  opener.onclick = () => open(true);
  $('.shut').onclick = () => open(false);

  const change = (key, value) => (key === 'color' ? onColor(value) : onTune({ ...build.tune, [key]: value }));
  el.addEventListener('change', ({ target: t }) => {
    if (t.type !== 'radio') return;
    const key = t.name.slice(5);
    change(key, key === 'color' ? t.value : key in COLOURS ? t.value || null : +t.value);
  });
  el.addEventListener('input', ({ target: t }) => { if (t.type === 'color') change(t.dataset.own, t.value); });
  const factoryPaint = () => build.car.colors.some((c) => c.hex.toLowerCase() === build.color.toLowerCase());
  const isStock = () => factoryPaint() && Object.keys(STOCK).every((k) => build.tune[k] === STOCK[k]);
  $('.stock').onclick = () => {
    if (isStock()) return;
    if (!factoryPaint()) onColor(build.car.colors[0].hex);
    onTune({ ...STOCK });
  };

  return {
    open, isOpen,
    update(carId, color, tune) {
      const car = CARS[carId], fx = effects(tune);
      if (car !== build.car) {
        $('.factory').innerHTML = car.colors.map(({ hex, name }) => dot('color', hex, name)).join('');
        $('.ownwheels').innerHTML = [1, 2].map((i) => wheel(wheelDesign(carId, i), i)).join('');
      }
      build = { car, color, tune };
      const values = { ...tune, color };
      for (const r of $$('input[type=radio]')) r.checked = r.value.toLowerCase() === String(values[r.name.slice(5)] ?? '').toLowerCase();
      for (const c of $$('input[type=color]')) {
        const key = c.dataset.own, hex = values[key];
        const custom = !!hex && !$$(`[name=tune-${key}]`).some((r) => r.checked);
        c.value = hex ?? '#ffffff';
        c.parentNode.classList.toggle('on', custom);
        c.parentNode.style.setProperty('--hex', custom ? hex : '');
        $(`#now-${key}`).textContent = custom ? OWN : key === 'color' ? paintName(car, color) : hex ? NAMES[key][hex] ?? hex : NONE[key];
      }
      $('#now-wheels').textContent = tune.wheels ? wheelDesign(carId, tune.wheels).name : '';
      for (const key in UPGRADES) $(`#now-${key}`).textContent = tune[key] ? EFFECT[key](fx) : '';
      $('.stock').setAttribute('aria-disabled', String(isStock()));
    },
  };
}
