// Race HUD. Per-frame work is canvas only; text nodes are written only when their value changes.
import { totalDamage } from '../physics/damage.js';
import { FINISH, LENGTH, SEAM, STEP, sample, trackId } from '../track/trackData.js';

const INK = '#1d2456', AZALEA = '#dc1f5f', YELLOW = '#ffc21a', SKY = '#58b7f0', MIST = '#e3eaf7';
const BANDS = [[0.925, AZALEA], [0.855, YELLOW], [0.785, SKY]];
const A0 = Math.PI * 0.75, SWEEP = Math.PI * 1.5;
const COUNT_RINGS = [[92, AZALEA], [82, YELLOW], [72, SKY]];

const pad = (n, l = 2) => String(n).padStart(l, '0');
/** 83.456 -> "1:23.456"; empty values -> dash. */
export function formatTime(t, digits = 3) {
  if (!(t > 0) || !Number.isFinite(t)) return '–';
  const unit = 10 ** digits, n = Math.floor(t * unit + 1e-6), s = Math.floor(n / unit);
  return `${Math.floor(s / 60)}:${pad(s % 60)}.${pad(n % unit, digits)}`;
}

/** "Supra RZ (A80)" -> "Supra RZ"; the chassis code is shown with the details. */
export const carName = (car) => car.name.replace(/\s*\(.*\)$/, '');

/** 12345 -> "12 345" */
export const points = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, '\u2009');

export const hudHtml = `
  <div class="place">
    <div><div class="label">Байр</div><div class="big"><span data-k="pos"></span><span class="of" data-k="cars"></span></div></div>
    <div class="lap"><div class="label" data-k="lapLabel"></div><div class="big"><span data-k="lap"></span><span class="of" data-k="laps"></span></div></div>
  </div>
  <div class="rows"></div>
  <div class="times">
    <div class="now" data-k="now"></div>
    <div class="loops"><span>Сүүлийн тойрог</span><b data-k="last"></b></div>
    <div class="loops"><span>Шилдэг тойрог</span><b data-k="best"></b></div>
    <div><span>Дрифт оноо</span><b data-k="total"></b></div>
    <div><span>Эвдрэл</span><b data-k="harm"></b></div>
  </div>
  <div class="map"><canvas></canvas><canvas></canvas></div>
  <div class="dial"><canvas></canvas><div class="speed" data-k="speed"></div><div class="unit">км/ц</div><div class="gear" data-k="gear"></div></div>
  <div class="count" aria-live="assertive"><svg viewBox="0 0 200 200"><circle class="face" cx="100" cy="100" r="99"/>
    ${COUNT_RINGS.map(([r, c]) => `<circle class="ring" cx="100" cy="100" r="${r}" stroke="${c}"/>`).join('')}</svg><b data-k="count"></b></div>
  <div class="note" role="status"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M18 21V9.500a5.500 5.500 0 0 0-11 0V16M2.500 11.500 7 16l4.500-4.500"/></svg><span data-k="note"></span></div>
  <div class="slide"><b class="times-x" data-k="mult"></b><div><div class="sum" data-k="chain"></div><div class="what" data-k="what"></div></div><i></i></div>`;

export function createHud(el) {
  const text = {}, node = {};
  for (const n of el.querySelectorAll('[data-k]')) node[n.dataset.k] = n;
  const put = (k, v) => { if (text[k] !== v) { text[k] = v; node[k].textContent = v; } };
  /** Rubik has no tabular digits, so moving numbers get one fixed-width slot per character. */
  const putSlots = (k, v) => {
    const old = text[k];
    if (old === v) return;
    text[k] = v;
    if (old?.length !== v.length) node[k].replaceChildren(...[...v].map((c) => { const s = document.createElement('span'); s.className = c >= '0' && c <= '9' ? 'digit' : ''; s.textContent = c; return s; }));
    else for (let i = 0; i < v.length; i++) if (v[i] !== old[i]) node[k].children[i].textContent = v[i];
  };
  const toggle = (n, cls, on) => { const k = cls + n.className.split(' ')[0]; if (text[k] !== on) { text[k] = on; n.classList.toggle(cls, on); } };

  const rowsEl = el.querySelector('.rows'), countEl = el.querySelector('.count'), noteEl = el.querySelector('.note'), slideEl = el.querySelector('.slide'), linkEl = slideEl.querySelector('i'), gearEl = node.gear;
  const rings = [...el.querySelectorAll('.ring')];
  const [trackCanvas, dotCanvas] = el.querySelectorAll('.map canvas');
  const dialCanvas = el.querySelector('.dial canvas'), dial = dialCanvas.getContext('2d'), dots = dotCanvas.getContext('2d');
  const face = document.createElement('canvas');
  let rows = [], spec = null, rpmMax = 1, drawnRpm = -1, mapFn = null, mapPx = 1, mapTrack = '';
  let phase = '', lap = 0, noteLeft = 0, goLeft = 0, slow = 0, dirty = true;

  function fit(canvas) {
    const dpr = Math.min(devicePixelRatio || 1, 2), w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    canvas.width = w; canvas.height = h;
    return [w, h];
  }

  function drawStatic() {
    // dial face
    const [w] = fit(dialCanvas), R = w / 2, c = face.getContext('2d');
    face.width = face.height = w;
    rpmMax = Math.ceil((spec.redlineRpm + 400) / 1000) * 1000;
    const angle = (rpm) => A0 + SWEEP * rpm / rpmMax;
    c.translate(R, R);
    c.fillStyle = '#fff'; c.beginPath(); c.arc(0, 0, R, 0, 7); c.fill();
    c.strokeStyle = 'rgb(29 36 86 / .22)'; c.lineWidth = R * 0.014; c.beginPath(); c.arc(0, 0, R * 0.993, 0, 7); c.stroke();
    c.lineWidth = R * 0.056;
    for (const [r] of BANDS) {
      c.strokeStyle = MIST; c.beginPath(); c.arc(0, 0, r * R, A0, angle(spec.redlineRpm)); c.stroke();
      c.strokeStyle = '#f7c3d4'; c.beginPath(); c.arc(0, 0, r * R, angle(spec.redlineRpm), A0 + SWEEP); c.stroke();
    }
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `italic 800 ${R * 0.135}px Rubik`;
    for (let rpm = 0; rpm <= rpmMax; rpm += 500) {
      const a = angle(rpm), x = Math.cos(a), y = Math.sin(a), major = rpm % 1000 === 0;
      c.strokeStyle = c.fillStyle = rpm >= spec.redlineRpm ? AZALEA : INK;
      c.lineWidth = R * (major ? 0.02 : 0.01);
      c.beginPath(); c.moveTo(x * R * 0.735, y * R * 0.735); c.lineTo(x * R * (major ? 0.68 : 0.7), y * R * (major ? 0.68 : 0.7)); c.stroke();
      if (major) c.fillText(rpm / 1000, x * R * 0.585, y * R * 0.585);
    }
    drawnRpm = -1;

    mapTrack = trackId;
    // track map: seen from above with +Z up, +X points left
    const [mw, mh] = fit(trackCanvas), t = trackCanvas.getContext('2d');
    fit(dotCanvas);
    mapPx = mw / trackCanvas.clientWidth;
    const pts = Array.from({ length: 400 }, (_, i) => { const p = sample((SEAM < 0 ? 0 : SEAM * STEP + 1) + i / 400 * (SEAM < 0 ? LENGTH : LENGTH - STEP - 2)); return [-p.x, -p.z]; });
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), m = 9 * mapPx;
    const k = Math.min((mw - 2 * m) / (x1 - x0), (mh - 2 * m) / (y1 - y0));
    const oy = mh - m - (y1 - y0) * k;
    mapFn = (x, z) => [m + (-x - x0) * k, oy + (-z - y0) * k];
    const path = new Path2D();
    pts.forEach(([x, y], i) => path[i ? 'lineTo' : 'moveTo'](m + (x - x0) * k, oy + (y - y0) * k));
    if (SEAM < 0) path.closePath();
    const lw = Math.max(3, mw / mapPx / 42) * mapPx;
    t.lineJoin = 'round';
    t.strokeStyle = INK; t.lineWidth = lw * 2.2; t.stroke(path);
    t.strokeStyle = '#fff'; t.lineWidth = lw; t.stroke(path);
    for (const at of SEAM < 0 ? [0] : [0, FINISH]) {
      const s = sample(at), [sx, sy] = mapFn(s.x, s.z), [a, b] = Math.abs(s.tx) > Math.abs(s.tz) ? [0.45, 1.6] : [1.6, 0.45];
      t.fillStyle = AZALEA; t.fillRect(sx - lw * a, sy - lw * b, lw * 2 * a, lw * 2 * b);
    }
    dirty = false;
  }

  function drawDial(rpm) {
    if (Math.abs(rpm - drawnRpm) < rpmMax * 0.002) return;
    drawnRpm = rpm;
    const w = dialCanvas.width, R = w / 2, end = A0 + SWEEP * Math.min(1, Math.max(0.001, rpm / rpmMax));
    dial.clearRect(0, 0, w, w);
    dial.drawImage(face, 0, 0);
    dial.lineWidth = R * 0.056;
    for (const [r, color] of BANDS) { dial.strokeStyle = color; dial.beginPath(); dial.arc(R, R, r * R, A0, end); dial.stroke(); }
    dial.strokeStyle = INK; dial.lineWidth = R * 0.03;
    dial.beginPath(); dial.moveTo(R + Math.cos(end) * R * 0.74, R + Math.sin(end) * R * 0.74); dial.lineTo(R + Math.cos(end) * R * 0.965, R + Math.sin(end) * R * 0.965); dial.stroke();
  }

  function drawDot(e) {
    const [x, y] = mapFn(e.vehicle.x, e.vehicle.z), r = (e.isPlayer ? 6 : e.id ? 5 : 4) * mapPx;
    dots.beginPath(); dots.arc(x, y, r, 0, 7);
    dots.fillStyle = e.isPlayer ? YELLOW : e.color; dots.fill();
    dots.lineWidth = (e.isPlayer ? 2.5 : 1.5) * mapPx; dots.strokeStyle = INK; dots.stroke();
  }

  addEventListener('resize', () => { dirty = true; });
  Promise.all(['italic 800 20px Rubik', 'italic 900 20px Rubik'].map((f) => document.fonts.load(f, 'Ө0'))).then(() => { dirty = true; });

  return {
    /** Forget everything from the previous race. */
    reset() {
      rowsEl.replaceChildren(); rows = [];
      phase = ''; lap = 0; noteLeft = goLeft = slow = 0; dirty = true;
      toggle(countEl, 'on', false); toggle(noteEl, 'on', false); toggle(slideEl, 'on', false);
    },
    update(race, dt) {
      const me = race.player, v = me.vehicle;
      if (spec !== v.spec) { spec = v.spec; dirty = true; }
      if (dirty || mapTrack !== trackId) { drawStatic(); el.classList.toggle('open', SEAM >= 0); }
      if (!rows.length) {
        rowsEl.classList.toggle('lan', !!race.isLan);
        rows = race.entries.map((entry) => {
          const row = document.createElement('div');
          const ai = race.isLan && entry.id == null;
          row.className = entry.isPlayer ? 'row me' : ai ? 'row ai' : 'row';
          row.innerHTML = '<b></b><i></i><span></span><em></em>';
          const [num, chip, name, gap] = row.children;
          chip.style.setProperty('--hex', entry.color); name.textContent = entry.name;
          rowsEl.append(row);
          return { entry, row, num, gap, position: 0, text: '' };
        });
      }

      // dial
      drawDial(v.rpm);
      putSlots('speed', String(Math.round(Math.abs(v.speed) * 3.6)));
      put('gear', v.gear < 0 ? 'R' : v.gear === 0 ? 'N' : String(v.gear));
      toggle(gearEl, 'hot', v.rpm >= spec.redlineRpm * 0.97);

      // map
      dots.clearRect(0, 0, dotCanvas.width, dotCanvas.height);
      for (const e of race.entries) if (!e.isPlayer) drawDot(e);
      drawDot(me);

      // place, laps, times
      put('pos', String(me.position)); put('cars', `/${race.entries.length}`);
      if (SEAM < 0) { put('lapLabel', 'Тойрог'); put('lap', String(Math.min(Math.max(me.lap, 1), race.laps))); put('laps', `/${race.laps}`); }
      else { put('lapLabel', 'Үлдсэн зам'); put('lap', (Math.max(0, FINISH - me.progress) / 1000).toFixed(1).replace('.', ',')); put('laps', ' км'); }
      putSlots('now', me.lapTime > 0 ? formatTime(me.lapTime, 1) : '0:00.0');
      put('last', formatTime(me.lastLap)); put('best', formatTime(me.bestLap));

      // drift: the running chain, then for a moment what became of it
      const d = me.drift, running = d.points >= 1, over = !running && d.outcomeLeft > 0;
      put('total', points(d.total));
      put('harm', `${Math.round(totalDamage(v.damage) * 100)}%`);
      if (running) {
        put('mult', `×${d.multiplier}`); putSlots('chain', points(d.points));
        put('what', d.sliding ? `Дрифт ${Math.round(d.angle * 57.3)}°` : 'Дахин гулсаж холбоорой');
        linkEl.style.transform = `scaleX(${Math.max(0, d.link).toFixed(3)})`;
      } else if (over) {
        putSlots('chain', `${d.outcome === 'lost' ? '−' : '+'}${points(d.outcomePoints)}`);
        put('what', d.outcome === 'lost' ? 'Оноогоо алдлаа' : 'Дрифт оноо нэмэгдлээ');
      }
      toggle(slideEl, 'on', running || over); toggle(slideEl, 'over', over); toggle(slideEl, 'lost', over && d.outcome === 'lost');

      // standings: order at once, gaps to the player four times a second
      for (const r of rows) {
        if (r.position === r.entry.position) continue;
        r.position = r.entry.position;
        r.num.textContent = r.position;
        r.row.style.transform = `translateY(${(r.position - 1) * 2.35}rem)`;
      }
      slow -= dt;
      if (slow <= 0) {
        slow = 0.25;
        for (const r of rows) {
          if (r.entry === me || race.phase === 'countdown') continue;
          const gap = (me.progress - r.entry.progress) / Math.max(15, Math.abs(v.speed)); // progress: metres raced, from race.js
          const t = r.entry.left ? 'гарсан' : `${gap < 0 ? '−' : '+'}${Math.abs(gap).toFixed(1)}`;
          if (r.text !== t) { r.text = t; r.gap.textContent = t; }
        }
      }

      // countdown and notices
      if (phase === 'countdown' && race.phase === 'racing') goLeft = 1.2;
      if (lap && me.lap > lap && me.lap === race.laps) noteLeft = 3.5;
      phase = race.phase; lap = me.lap;
      goLeft -= dt; noteLeft -= dt;
      const n = phase === 'countdown' ? Math.ceil(race.countdown) : 0;
      if (n > 0) { put('count', String(n)); } else if (goLeft > 0) put('count', 'Явлаа!');
      if (text.rings !== n) { text.rings = n; rings.forEach((r, i) => { r.style.opacity = i < n ? 1 : 0; }); }
      toggle(countEl, 'go', n <= 0); toggle(countEl, 'on', n > 0 || goLeft > 0);
      const wrong = me.wrongWay && phase === 'racing';
      if (wrong) put('note', 'Буруу чиглэл'); else if (noteLeft > 0) put('note', 'Сүүлийн тойрог');
      toggle(noteEl, 'bad', wrong); toggle(noteEl, 'on', (wrong || noteLeft > 0) && goLeft <= 0);
    },
  };
}
