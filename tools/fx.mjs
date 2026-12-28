// FX / camera / input checks and screenshots. Needs: npx vite --config tools/vite.view.config.js --port 5206 --strictPort
import { chromium } from 'playwright';
const URL = 'http://localhost:5206/tools/fx.html';
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu'] });
const errors = [];
const open = async (options) => {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text()); });
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(URL);
  await page.waitForFunction('window.ready', null, { timeout: 30000 });
  return page;
};
const page = await open({ viewport: { width: 1600, height: 900 } });
const check = (name, ok, extra = '') => console.log(`${ok ? 'ok  ' : 'FAIL'} ${name} ${extra}`);

const track = await import('../src/track/trackData.js');
let bend = 0, hill = 0;
for (let s = 0; s < track.LENGTH; s += 5) {
  if (Math.abs(track.sample(s).curvature) > Math.abs(track.sample(bend).curvature)) bend = s;
  if (Math.abs(track.sample(s).slope) > Math.abs(track.sample(hill).slope)) hill = s;
}
console.log(`sharpest bend s=${bend} k=${track.sample(bend).curvature.toFixed(4)}, steepest s=${hill} slope=${track.sample(hill).slope.toFixed(3)}`);
const drift = { s0: 40, seconds: 3, speed: 22, lateral: 0, drift: 0.55, slip: [0.8, 1.7], throttle: 1 };
const shots = {
  'drift-chase': drift,
  'drift-side': { ...drift, view: [3, 9, 2.2, 5] },
  'drift-sun': { ...drift, sunAhead: true },
  'skids': { ...drift, seconds: 5, speed: 18, weave: 3, slip: [1.25, 1.6], view: [16, 1, 6, 8] },
  'dust': { s0: 40, seconds: 2.5, speed: 30, lateral: 9.8, slip: [0.7, 0.9], view: [7, -6, 2.4, 3] },
  'sparks': { s0: 40, seconds: 1.55, speed: 35, lateral: -11.3, impactAt: 1.45, view: [6.5, 4.5, 1.8, 0] },
  'petals': { s0: 40, seconds: 3, speed: 65, lateral: 0 },
  'mode-chase': { s0: 560, seconds: 2, speed: 38, lateral: 1, mode: 'chase' },
  'mode-far': { s0: 560, seconds: 2, speed: 38, lateral: 1, mode: 'far' },
  'mode-hood': { s0: 560, seconds: 2, speed: 38, lateral: 1, mode: 'hood' },
  'mode-cockpit': { s0: 560, seconds: 2, speed: 38, lateral: 1, mode: 'cockpit' },
};
Object.assign(shots, {
  'bend-chase': { s0: bend - 40, seconds: 1.5, speed: 27, lateral: 0, mode: 'chase' },
  'bend-far': { s0: bend - 40, seconds: 1.5, speed: 27, lateral: 0, mode: 'far' },
  'hill-skids': { ...drift, s0: hill - 50, seconds: 4, speed: 22, view: [9, 7, 4, 6] },
  'hill-petals': { s0: hill - 90, seconds: 2.5, speed: 45, lateral: 0, view: [9, 7, 2.5, 2] },
});
const only = process.argv[2];
for (const [name, p] of Object.entries(shots)) {
  if (only && !name.startsWith(only)) continue;
  await page.evaluate((p) => window.fxTest.run(p), p);
  await page.screenshot({ path: `shots/fx/${name}.png` });
}

for (const [id, mode] of [['supra', 'chase'], ['aventador', 'far']]) {
  if (only && !'real'.startsWith(only)) continue;
  const state = await page.evaluate((p) => window.fxTest.real(p), { id, mode, speed: 28, steer: -0.8, seconds: 1.2 });
  console.log('real', id, JSON.stringify(state));
  await page.screenshot({ path: `shots/fx/real-${id}.png` });
}

if (!only) {
  // Cost: 6 cars all smoking, pools full.
  const perf = await page.evaluate((p) => {
    const t = window.fxTest.run({ ...p, cars: 6, seconds: 8, speed: 30 }).slice(120).sort((a, b) => a - b);
    const { renderer, fx } = window.fxTest;
    renderer.info.autoReset = true;
    window.fxTest.render(); const on = renderer.info.render.calls;
    fx.group.visible = false; window.fxTest.render(); const off = renderer.info.render.calls;
    fx.group.visible = true;
    return { mean: t.reduce((a, b) => a + b) / t.length, p99: t[Math.floor(t.length * 0.99)], calls: on - off };
  }, drift);
  check('fx.update < 1 ms (6 cars)', perf.p99 < 1, `mean ${perf.mean.toFixed(3)} p99 ${perf.p99.toFixed(3)}`);
  check('fx draw calls <= 5', perf.calls <= 5, String(perf.calls));

  // Camera: clearance over a lap, and the same result at 30 and 144 Hz.
  await page.evaluate((s) => { window.bend = s; }, bend);
  const cam = await page.evaluate(async () => {
    const { project, BARRIER_OFFSET, LENGTH } = await import('/src/track/trackData.js');
    const t = window.fxTest, out = { minHeight: 99, maxLateral: 0 };
    for (const mode of ['chase', 'far', 'hood', 'cockpit']) for (const lateral of [11.5, -11.5]) for (let s = 0; s < LENGTH; s += 40) {
      t.run({ s0: s, seconds: 0.5, speed: 60, lateral, drift: 0.5, mode, dt: 1 / 30 });
      const p = project(t.camera.position.x, t.camera.position.z);
      out.minHeight = Math.min(out.minHeight, t.camera.position.y - p.y);
      if (mode === 'chase' || mode === 'far') out.maxLateral = Math.max(out.maxLateral, Math.abs(p.lateral));
    }
    const at = (hz) => { t.run({ s0: window.bend - 45, seconds: 2, speed: 30, lateral: 0, dt: 1 / hz }); return [...t.camera.position.toArray(), t.camera.fov]; };
    const a = at(30), b = at(150);
    return { ...out, limit: BARRIER_OFFSET, diff: Math.max(...a.map((x, i) => Math.abs(x - b[i]))) };
  });
  check('camera above road', cam.minHeight > 0.5, cam.minHeight.toFixed(2));
  check('camera inside barriers', cam.maxLateral < cam.limit, cam.maxLateral.toFixed(2));
  check('30 vs 150 Hz', cam.diff < 0.2, cam.diff.toFixed(3));

  // Input.
  await page.evaluate(() => { const b = document.createElement('button'); b.id = 'b'; document.body.appendChild(b); b.focus(); });
  await page.keyboard.down('ArrowUp');
  check('arrows work with a focused button', (await page.evaluate(() => window.fxTest.input.read().throttle)) === 1);
  await page.keyboard.up('ArrowUp');
  check('setActive(true) blurs it', await page.evaluate(() => { window.fxTest.input.setActive(true); const ok = document.activeElement === document.body; document.getElementById('b').remove(); return ok; }));
  const read = () => page.evaluate(() => window.fxTest.input.read());
  await read();
  for (const [key, field, value] of [['ArrowUp', 'throttle', 1], ['KeyW', 'throttle', 1], ['ArrowDown', 'brake', 1], ['KeyS', 'brake', 1],
    ['ArrowRight', 'steer', 1], ['KeyD', 'steer', 1], ['ArrowLeft', 'steer', -1], ['KeyA', 'steer', -1], ['Space', 'handbrake', true]]) {
    await page.keyboard.down(key); const held = (await read())[field]; await page.keyboard.up(key); const after = (await read())[field];
    check(`hold ${key}`, held === value && !after, `${held} -> ${after}`);
  }
  for (const [key, field] of [['KeyE', 'shiftUp'], ['KeyQ', 'shiftDown'], ['KeyR', 'reset'], ['KeyC', 'camera'], ['Escape', 'pause']]) {
    await page.keyboard.press(key); const a = (await read())[field], b = (await read())[field];
    await page.keyboard.down(key); await read(); await page.keyboard.down(key); const repeat = (await read())[field]; await page.keyboard.up(key);
    check(`edge ${key}`, a === true && b === false && repeat === false);
  }
  await page.keyboard.down('ArrowUp'); await page.evaluate(() => dispatchEvent(new Event('blur')));
  check('blur releases', (await read()).throttle === 0); await page.keyboard.up('ArrowUp');
  const prevented = await page.evaluate(() => ['ArrowUp', 'Space'].map((code) => !dispatchEvent(new KeyboardEvent('keydown', { code, cancelable: true }))));
  check('preventDefault arrows/space', prevented.every(Boolean));
  const meta = await page.evaluate(() => { dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyR', metaKey: true })); return window.fxTest.input.read().reset; });
  check('Cmd+R ignored', meta === false);
  const pad = await page.evaluate(() => {
    const buttons = Array.from({ length: 17 }, () => ({ value: 0, pressed: false }));
    const fake = { mapping: 'standard', connected: true, axes: [0.08, 0, 0, 0], buttons };
    Object.defineProperty(navigator, 'getGamepads', { value: () => [null, fake], configurable: true });
    dispatchEvent(new Event('blur'));
    const read = () => window.fxTest.input.read();
    const dead = read().steer;
    fake.axes[0] = -1; buttons[7].value = 0.42; buttons[6].value = 0.3; buttons[5].value = 1;
    const a = read(), b = read();
    fake.axes[0] = 0.56;
    return { dead, a, b, half: read().steer };
  });
  check('gamepad', pad.dead === 0 && pad.a.steer === -1 && pad.a.throttle === 0.42 && pad.a.brake === 0.3 && pad.a.shiftUp && !pad.b.shiftUp && pad.half > 0.2 && pad.half < 0.5, `half ${pad.half.toFixed(2)}`);

  const phone = await open({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  await phone.evaluate(() => { window.fxTest.run({ s0: 40, seconds: 1, speed: 20, lateral: 0 }); window.keep = setInterval(() => { window.last = window.fxTest.input.read(); if (window.last.camera) window.sawCamera = true; }, 30); });
  await phone.waitForSelector('.touch-controls:not([hidden])', { timeout: 3000 });
  const box = await phone.locator('[data-k=up]').boundingBox();
  const cdp = await phone.context().newCDPSession(phone);
  const points = [{ x: box.x + 20, y: box.y + 20 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points });
  await phone.waitForTimeout(100);
  const held = await phone.evaluate('window.last.throttle');
  await phone.screenshot({ path: 'shots/fx/touch.png' });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await phone.waitForTimeout(100);
  check('touch throttle', held === 1 && (await phone.evaluate('window.last.throttle')) === 0);
  await phone.locator('[data-k=camera]').tap(); await phone.waitForTimeout(100);
  check('touch camera edge', await phone.evaluate('window.sawCamera === true'));
  await phone.evaluate(() => window.fxTest.input.setActive(false)); await phone.waitForTimeout(500);
  check('touch hidden on pause while still reading', await phone.locator('.touch-controls').isHidden());
  await phone.evaluate(() => window.fxTest.input.setActive(true)); await phone.waitForTimeout(300);
  check('touch back on resume', await phone.locator('.touch-controls').isVisible());
  await phone.evaluate('clearInterval(window.keep)'); await phone.waitForTimeout(800);
  check('touch hidden outside race', await phone.locator('.touch-controls').isHidden());
}
// The game's own render pipeline.
{
  const real = await open({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
  await real.goto(URL + '?pipeline'); await real.waitForFunction('window.ready');
  for (const name of ['drift-chase', 'sparks', 'skids']) {
    if (only && !name.startsWith(only)) continue;
    await real.evaluate((p) => window.fxTest.run(p), shots[name]);
    await real.screenshot({ path: `shots/fx/pipeline-${name}.png` });
  }
  if (!only) {
    await real.evaluate((p) => window.fxTest.run({ ...p, cars: 6, seconds: 4 }), drift);
    console.log('pipeline 1080p x1.5, 6 cars smoking:', JSON.stringify(await real.evaluate(() => window.fxTest.cost())));
  }
}
console.log('console errors/warnings:', errors.length ? errors.slice(0, 8) : 'none');
await browser.close();
