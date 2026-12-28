// Two real browsers race each other over the LAN address. Usage: node tools/lan.mjs <http://LAN-IP:port/> [track] [maxSeconds] [second track]
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
const [url, track = 'sakura', max = '60', second] = process.argv.slice(2), out = 'shots/lan';
mkdirSync(out, { recursive: true });
const args = ['--use-angle=metal', '--enable-gpu', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'];
const errors = [], names = ['Болд', 'Сараа'], cars = (process.env.CARS ?? 'gtr,aventador').split(',');
// TUNED=1: both drive a fully upgraded car with a look of their own.
const builds = process.env.TUNED && Object.fromEntries(cars.map((id, i) => [id, { color: ['#1f7a4d', '#6a2bd9'][i], tune: { finish: i + 1, stripes: 1 + i, spoiler: 3 - i, height: 0, tint: 2, engine: 3, tyres: 3, weight: 3, gearbox: 2, rims: '#b98a3e', glow: ['#19e0ff', '#ff2f6d'][i] } }]));
const seats = await Promise.all(names.map(async (name, i) => {
  const browser = await chromium.launch({ channel: 'chrome', args });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e) => errors.push(`${name} PAGE ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`${name} ${m.text()}`));
  if (builds) await page.addInitScript((b) => { localStorage.setItem('hurd.builds', JSON.stringify(b)); }, builds);
  await page.goto(`${url}?debug`);
  await page.waitForFunction('window.__game?.mode === "garage"', null, { timeout: 30000 });
  for (let k = 0; k < 40 && await page.evaluate('__game.settings.carId') !== cars[i]; k++) { await page.keyboard.press('ArrowRight'); await page.waitForTimeout(120); }
  return { browser, page, name };
}));
const both = (fn) => Promise.all(seats.map(fn)), shot = (n) => both((s, i) => s.page.screenshot({ path: `${out}/${n}-${i}.jpg`, type: 'jpeg', quality: 80 }));
for (const { page, name } of seats) {
  await page.locator('button', { hasText: 'Найзуудтай уралдах' }).first().click();
  await page.waitForFunction('__game.mode === "lobby"', null, { timeout: 8000 });
  await page.locator('.nick input').fill(name); await page.keyboard.press('Enter');
}
const [host, guest] = seats.map((s) => s.page);
await host.locator(`.lobby [data-track="${track}"]`).click();
await host.locator('[data-lan-laps="1"]').click();
await host.waitForTimeout(800);
await guest.locator('.lobby .launch button').click();
await host.waitForTimeout(3500);
await shot('lobby');
async function race(tag, seconds) {
  await host.locator('.lobby .launch button').click();
  await both((s) => s.page.waitForFunction('__game.mode === "race"', null, { timeout: 40000 }));
  await both((s) => s.page.evaluate(() => {
    const T = __game.trackData;
    window.__pilot = () => {
      const v = __game.race.player.vehicle, c = T.sample(v.s + 8 + Math.abs(v.speed) * 0.35), dh = Math.atan2(c.x - v.x, c.z - v.z) - v.heading, err = Math.atan2(Math.sin(dh), Math.cos(dh));
      let vmax = 200;
      for (let d = 0; d < 260; d += 6) vmax = Math.min(vmax, Math.sqrt(9.5 / Math.max(Math.abs(T.sample(v.s + d).curvature), 1e-4) + 16 * d));
      return { keys: { ArrowLeft: err > 0.03, ArrowRight: err < -0.03, ArrowUp: v.speed < vmax - 1, ArrowDown: v.speed > vmax + 2 }, mode: __game.mode };
    };
    window.__state = () => ({ t: Date.now(), phase: __game.race.phase, time: +__game.race.time.toFixed(2), cars: __game.race.entries.map((e) => ({ n: e.name, x: e.vehicle.x, z: e.vehicle.z, v: e.vehicle.speed, p: e.position, lap: e.lap, tt: e.totalTime, f: e.finished })) });
    let n = 0, t = performance.now(); window.__fps = [];
    const f = (x) => { n++; if (x - t > 2000) { __fps.push(Math.round(n * 1000 / (x - t))); n = 0; t = x; } requestAnimationFrame(f); }; requestAnimationFrame(f);
  }));
  const looks = await both((s) => s.page.evaluate('JSON.stringify(__game.race.entries.map((e) => [e.name, e.carId ?? e.vehicle.id, e.color, e.tune]))'));
  console.log(tag, 'same cars and tunes on both:', looks[0] === looks[1], looks[0]);
  const until = Date.now() + seconds * 1000, held = [{}, {}]; let next = Date.now() + 1500, n = 0; const errs = [];
  const drive = async (s, i) => {
    while (Date.now() < until) {
      const st = await s.page.evaluate('window.__pilot()');
      if (st.mode !== 'race') break;
      for (const k in st.keys) if (!!held[i][k] !== st.keys[k]) { held[i][k] = st.keys[k]; await s.page.keyboard[st.keys[k] ? 'down' : 'up'](k); }
      await s.page.waitForTimeout(20);
    }
    for (const k in held[i]) if (held[i][k]) await s.page.keyboard.up(k);
  };
  const watch = async () => {
    while (Date.now() < until && await host.evaluate('__game.mode') === 'race') {
      if (Date.now() > next) {
        next += 6000; n++;
        const [a, b] = await both((s) => s.page.evaluate('__state()'));
        // Compare every car as seen by both players, corrected for the moment each was read.
        const d = a.cars.map((c, i) => Math.max(0, Math.hypot(c.x - b.cars[i].x, c.z - b.cars[i].z) - Math.abs(c.v) * Math.abs(a.t - b.t) / 1000));
        errs.push(Math.max(...d));
        console.log(`${tag} ${a.phase} t=${a.time}/${b.time} diff(m) ${d.map((x) => x.toFixed(1)).join(' ')} | ${a.cars.map((c) => `P${c.p}`).join(' ')} vs ${b.cars.map((c) => `P${c.p}`).join(' ')}`);
        if (n <= 4) await shot(`${tag}-${n}`);
      }
      await host.waitForTimeout(100);
    }
  };
  await Promise.all([...seats.map(drive), watch()]);
  await host.waitForTimeout(1500);
  const modes = await both((s) => s.page.evaluate('__game.mode'));
  console.log(tag, 'modes', modes, 'fps', JSON.stringify(await both((s) => s.page.evaluate('__fps.slice(1,8)'))));
  return modes;
}
const modes = await race('r1', +max);
if (modes.every((m) => m === 'results')) {
  await host.waitForTimeout(4000); await shot('results');
  const order = await both((s) => s.page.evaluate('__game.race.entries.map(e=>[e.name,e.position,e.finished&&+e.totalTime.toFixed(3)]).sort((a,b)=>a[1]-b[1])'));
  console.log('same result on both:', JSON.stringify(order[0]) === JSON.stringify(order[1]), JSON.stringify(order[0]));
  if (second) { // back to the lobby together and race again on another map
    await both((s) => s.page.locator('[data-emit="lanLobby"]').locator('visible=true').first().click());
    await both((s) => s.page.waitForFunction('__game.mode === "lobby"', null, { timeout: 8000 }));
    await host.locator(`.lobby [data-track="${second}"]`).click();
    await host.waitForTimeout(800);
    await guest.locator('.lobby .launch button').click();
    await host.waitForTimeout(1500);
    await race('r2', 30);
  }
}
console.log('errors', [...new Set(errors)]);
await both((s) => s.browser.close());
