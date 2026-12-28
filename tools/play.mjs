// Plays the real game with real key events. Usage: node tools/play.mjs <url> <carId> <laps:1|3|5> <maxSeconds> [outDir] [track]
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
const [url, id = 'gtr', laps = '1', max = '200', out = 'shots/play', track = 'sakura'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu', '--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
const errors = [];
p.on('pageerror', (e) => errors.push('PAGE ' + e.message));
p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
p.on('requestfailed', (r) => errors.push('REQ ' + r.url()));
// BUILD='{"color":"#1f7a4d","tune":{...}}' drives a tuned car.
if (process.env.BUILD) await p.addInitScript((b) => { localStorage.setItem('hurd.builds', b); }, `{"${id}":${process.env.BUILD}}`);
const t0 = Date.now();
await p.goto(url);
await p.waitForFunction('window.__game?.mode === "garage"', null, { timeout: 60000 }).catch(() => {});
console.log('load ms', Date.now() - t0);
for (let i = 0; i < 40 && await p.evaluate('window.__game?.settings.carId') !== id; i++) { await p.keyboard.press('ArrowRight'); await p.waitForTimeout(300); }
await p.waitForTimeout(1500);
await p.screenshot({ path: `${out}/${track}-${id}-garage.png` });
await p.locator(`.garage [data-track="${track}"]`).click();
const lapButton = p.locator(`.garage [data-laps="${laps}"]`); if (await lapButton.isEnabled()) await lapButton.click(); // an open road has no laps
await p.locator('button', { hasText: /Уралд|Эхл/ }).first().click();
await p.waitForFunction('window.__game.mode === "race"', null, { timeout: 60000 });
await p.evaluate(async () => {
  const T = window.__game.trackData;
  window.__pilot = () => {
    const v = __game.race.player.vehicle, c = T.sample(v.s + 8 + Math.abs(v.speed) * 0.35);
    const dh = Math.atan2(c.x - v.x, c.z - v.z) - v.heading, err = Math.atan2(Math.sin(dh), Math.cos(dh));
    let vmax = 200;
    for (let d = 0; d < 260; d += 6) { const k = Math.abs(T.sample(v.s + d).curvature); vmax = Math.min(vmax, Math.sqrt(9.5 / Math.max(k, 1e-4) + 2 * 8 * d)); }
    return { l: err > 0.03, r: err < -0.03, up: v.speed < vmax - 1, down: v.speed > vmax + 2, mode: __game.mode, sp: v.speed, s: v.s, lap: __game.race.player.lap, pos: __game.race.player.position, phase: __game.race.phase };
  };
  let n = 0, t = performance.now(), worst = 0, lastF = t; window.__fps = [];
  const f = (x) => { n++; worst = Math.max(worst, x - lastF); lastF = x; if (x - t > 2000) { __fps.push([Math.round(n * 1000 / (x - t)), Math.round(worst)]); n = 0; t = x; worst = 0; } requestAnimationFrame(f); };
  requestAnimationFrame(f);
});
const held = {};
const set = async (k, on) => { if (!!held[k] !== on) { held[k] = on; await (on ? p.keyboard.down(k) : p.keyboard.up(k)); } };
const start = Date.now(); let shot = 0, st;
while (Date.now() - start < +max * 1000) {
  st = await p.evaluate('window.__pilot()');
  if (st.mode !== 'race') break;
  await set('ArrowLeft', st.l); await set('ArrowRight', st.r); await set('ArrowUp', st.up); await set('ArrowDown', st.down);
  const t = (Date.now() - start) / 1000;
  if (t > shot * 8 + 1) { shot++; await p.screenshot({ path: `${out}/${track}-${id}-${String(shot).padStart(2, '0')}.png` }); console.log(`${t.toFixed(0)}s ${(st.sp * 3.6).toFixed(0)}km/h s=${st.s.toFixed(0)} lap${st.lap} P${st.pos} ${st.phase}`); }
  await p.waitForTimeout(20);
}
for (const k of Object.keys(held)) await set(k, false);
await p.waitForTimeout(1200);
await p.screenshot({ path: `${out}/${track}-${id}-end.png` });
console.log('end mode', await p.evaluate('__game.mode'), 'info', JSON.stringify(await p.evaluate('({calls:__game.renderer.info.render.calls,tris:__game.renderer.info.render.triangles,geo:__game.renderer.info.memory})')));
console.log('fps,worstFrameMs', JSON.stringify(await p.evaluate('__fps')));
console.log('errors', [...new Set(errors)].slice(0, 15));
await b.close();
