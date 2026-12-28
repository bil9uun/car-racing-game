// Renders the audio graph offline in Chrome and checks levels and pitch. Nothing is played.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

let browser, page;
before(async () => {
  browser = await chromium.launch({ channel: 'chrome' });
  page = await browser.newPage();
  await page.route('http://audio.test/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/') return route.fulfill({ contentType: 'text/html', body: '<body></body>' });
    route.fulfill({ contentType: 'text/javascript', body: await readFile(new URL('..' + path, import.meta.url)) });
  });
  await page.goto('http://audio.test/');
  await page.evaluate(async () => {
    const { createAudio } = await import('/src/audio/audio.js');
    const { CARS } = await import('/src/cars/specs.js');
    const RATE = 44100;
    window.car = (id, o = {}) => ({
      id, spec: CARS[id], x: 0, z: 0, vx: 0, vz: 0, heading: 0, speed: 0, rpm: 3000, throttle: 1, shifting: false,
      wheels: [0, 1, 2, 3].map(() => ({ slip: 0, surface: 'asphalt' })), ...o,
    });
    /** script(audio, t, frame) runs at 60 Hz. Returns stats of the output and of the signal before the soft clip. */
    window.render = async (seconds, script, analyse) => {
      const ctx = new OfflineAudioContext(2, RATE * seconds, RATE), audio = createAudio(ctx);
      audio.setVolume(1); audio.resume(); // builds the graph; an offline context cannot be resumed before it starts
      const frames = Math.floor(seconds * 60);
      for (let i = 1; i < frames; i++) ctx.suspend(i / 60).then(() => { script(audio, i / 60, i); ctx.resume(); });
      let pre = 0, last = 0;
      const tap = ctx.createAnalyser(); tap.fftSize = 2048; audio.preClip.connect(tap);
      const td = new Float32Array(2048), probe = script;
      script = (...a) => { probe(...a); tap.getFloatTimeDomainData(td); for (const v of td) pre = Math.max(pre, Math.abs(v)); };
      const buf = await ctx.startRendering(), d = buf.getChannelData(0), r = buf.getChannelData(1);
      let peak = 0, bad = 0, sum = 0;
      for (const ch of [d, r]) for (const v of ch) { if (!Number.isFinite(v)) bad++; peak = Math.max(peak, Math.abs(v)); }
      const tail = d.slice(-RATE); for (const v of tail) sum += v * v;
      const out = { pre, peak, bad, rms: Math.sqrt(sum / tail.length) };
      if (analyse) { // strongest partial within +-30 % of the expected frequency, by direct DFT on the last second
        let best = 0;
        for (let f = analyse * .7; f <= analyse * 1.3; f += .5) {
          let re = 0, im = 0;
          for (let i = 0; i < RATE; i += 4) { const w = .5 - .5 * Math.cos(2 * Math.PI * i / RATE), a = 2 * Math.PI * f * i / RATE; re += tail[i] * w * Math.cos(a); im += tail[i] * w * Math.sin(a); }
          const m = Math.hypot(re, im); if (m > best) { best = m; out.freq = f; }
        }
      }
      return out;
    };
  });
});
after(() => browser?.close());

test('firing frequency follows rpm for every engine', async () => {
  const rows = await page.evaluate(async () => {
    const jobs = [];
    for (const [id, cyl] of [['gtr', 6], ['supra', 6], ['aventador', 12], ['veyron', 16], ['crown', 6], ['supra4', 6], ['r34', 6], ['rx7', 4], ['m4', 6], ['gt3rs', 6], ['laferrari', 12], ['p1', 8], ['prius', 4], ['is300', 6], ['lc200', 8], ['lc300', 6]]) {
      for (const rpm of [2000, 4000, id === 'prius' ? 5000 : 6000]) {
        const c = car(id, { rpm }), want = rpm * cyl / 120;
        jobs.push(render(1.6, (a, t) => a.update(null, c, 'chase', 1 / 60), want).then((r) => ({ id, rpm, want, ...r })));
      }
    }
    return Promise.all(jobs);
  });
  console.table(rows);
  for (const r of rows) {
    assert.equal(r.bad, 0);
    assert.ok(r.rms > .02, `${r.id} ${r.rpm} audible`);
    assert.ok(Math.abs(r.freq / r.want - 1) < .03, `${r.id} ${r.rpm} rpm: ${r.freq} Hz, expected ${r.want}`);
  }
});

test('worst-case mix does not clip and contains no NaN', async () => {
  const rows = await page.evaluate(async () => Promise.all(['gtr', 'supra', 'aventador', 'veyron', 'crown', 'supra4', 'r34', 'rx7', 'm4', 'gt3rs', 'laferrari', 'p1', 'prius', 'is300', 'lc200', 'lc300'].map(async (id) => {
    const me = car(id), rivals = ['veyron', 'aventador', 'gtr'].map((k, i) => car(k, { x: 2 - 2 * i, z: 3, rpm: 6000 }));
    const race = { entries: [me, ...rivals].map((vehicle) => ({ vehicle, isPlayer: vehicle === me })) };
    const r = await render(5, (a, t, i) => {
      const cycle = t % 1.2;
      me.rpm = 2500 + 4300 * Math.min(1, cycle); me.throttle = cycle > 1 ? 0 : 1; me.shifting = cycle > 1.1; me.speed = 80;
      if (i === 200) me.rpm = NaN; // bad data must not poison the graph
      me.wheels.forEach((w, k) => { w.slip = 1.6; w.surface = k % 2 ? 'kerb' : 'asphalt'; });
      a.update(race, me, 'chase', 1 / 60);
      if (i % 40 === 0) { a.event({ type: 'hit', entry: race.entries[0], value: 20 }); a.event({ type: 'go' }); }
    });
    return { id, ...r };
  })));
  console.table(rows);
  for (const r of rows) {
    assert.equal(r.bad, 0);
    assert.ok(r.peak < .98, `${r.id} output peak ${r.peak}`);
    assert.ok(r.pre < 1.1, `${r.id} peak before the soft clip ${r.pre}`);
  }
});

test('silent without a car', async () => {
  const r = await page.evaluate(() => { const c = car('gtr'); return render(3, (a, t) => a.update(null, t < 1 ? c : null, 'chase', 1 / 60)); });
  assert.ok(r.rms < 1e-3, `rms ${r.rms}`);
});
