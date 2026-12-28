// Usage: node tools/ui-check.mjs [shots|lan|tune|events]   Needs a dev server on 5205 (or PORT=...):
// npx vite --config tools/vite.view.config.js --port 5205 --strictPort --bypass-lock
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
const mode = process.argv[2], base = `http://localhost:${process.env.PORT || 5205}/tools/ui.html?screen=`;
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu'] });
const errors = [], failed = [];
const check = (label, ok, got = '') => { console.log(ok ? 'ok  ' : 'FAIL', label, ok ? '' : JSON.stringify(got)); if (!ok) failed.push(label); };
const open = async (w, h, url) => {
  const p = await b.newPage({ viewport: { width: w, height: h }, hasTouch: w < 1100, isMobile: w < 1100 });
  p.on('pageerror', (e) => errors.push(url + ' ' + e.message)); p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errors.push(url + ' ' + m.text()); });
  await p.goto(base + url); await p.waitForFunction('window.ready'); await p.waitForTimeout(1000);
  return p;
};
if (mode !== 'events' && mode !== 'tune-events') {
  mkdirSync('shots/ui', { recursive: true });
  const screens = ['loading', 'garage', 'garage&bg=dark&car=aventador&track=city', 'garage&car=r34&track=pass&busy=1', 'garage&car=crown&track=steppe', 'help', 'count', 'go', 'race&car=veyron', 'race&bg=dark&track=city', 'race&bg=snow&track=pass', 'drift', 'driftbanked&bg=snow', 'driftlost', 'final', 'wrong', 'pause', 'results'];
  const lan = ['garage', 'connect', 'connect&error=1', 'lobby&n=1&urls=2', 'lobby&n=4', 'lobby&n=6&state=ready&urls=2', 'lobby&as=guest&n=6&noai=1', 'lobby&as=guest&n=3&state=ready&bg=dark&track=steppe', 'lobby&as=guest&n=5&state=race', 'lobby&n=3&error=1', 'lanrace&bg=snow&track=steppe', 'lanpause', 'lanresults', 'lanresults&over=1'];
  if (mode === 'lan') screens.splice(0, 99, ...lan);
  const tune = ['garage&car=lc300', 'garage&car=r34', 'garage&car=laferrari', 'tune', 'tune&tab=power', 'tune&own=1&car=lc300', 'tune&stock=1&tab=power&car=r34', 'lobby&n=6&car=lc300&urls=2', 'lobby&as=guest&n=6&car=r34'];
  if (mode === 'tune') screens.splice(0, 99, ...tune);
  await Promise.all([[1920, 1080], [1366, 768], [1280, 720], [844, 390], [2560, 1440], [1024, 768], [667, 375]].map(async ([w, h]) => {
    for (const s of screens) {
      const p = await open(w, h, s);
      const bad = await p.evaluate(() => {
        const out = [], seen = (e) => e.checkVisibility({ visibilityProperty: true, opacityProperty: true }), name = (e) => e.className || e.tagName + ':' + e.textContent.slice(0, 20);
        const root = document.querySelector('dialog[open]') || document;
        for (const e of root.querySelectorAll('#ui *, dialog[open] *')) {
          if (!seen(e) || e.closest('svg') || !e.childNodes.length || e.closest('.sheet')) continue;
          const text = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()); if (!text) continue;
          const r = document.createRange(); r.selectNodeContents(e); const q = r.getBoundingClientRect();
          if (q.left < 0 || q.top < 0 || q.right > innerWidth + 1 || q.bottom > innerHeight + 1) out.push('off screen: ' + name(e));
          if (e.scrollWidth > e.clientWidth + 1 && e.clientWidth && !/ШШ/.test(e.textContent)) out.push('text wider than box: ' + name(e));
        }
        const over = (sel) => { const els = [...document.querySelectorAll(sel)].filter(seen).map((e) => [e, e.getBoundingClientRect()]); els.forEach(([a, x], i) => els.slice(i + 1).forEach(([c, y]) => { if (x.left < y.right - 1 && y.left < x.right - 1 && x.top < y.bottom - 1 && y.top < x.bottom - 1) out.push('overlap: ' + name(a) + ' / ' + name(c)); })); };
        if (!document.querySelector('.pause.on')) over('.place,.rows,.times,.map,.dial,.count.on,.note.on,.slide.on'); over('.title,.tools,.cars,.board,.garage .maps,.lobby .maps,.seats,.alert'); over('.title,.tools,.seats,.board,.alert,.lobby .cars > *');  over('.board > *,.garage .cars > *'); over('.garage .lan,.garage .cars > *,.garage .maps,.busy'); over('.garage .lan,.garage .cars > *,.garage .maps,.alert'); over('.slab > *'); over('.title,.tune .tabs,.tune .shut,.tune .sheet,.garage .deck'); over('.tune .part,.tune .stock'); over('.tune .tile,.tune .dot');
        for (const e of document.querySelectorAll('.tune .tile span, .tune .now')) if (seen(e) && (e.scrollWidth > e.clientWidth + 1 && e.clientWidth || e.getBoundingClientRect().width > e.parentNode.clientWidth)) out.push('tuning text wider than box: ' + e.textContent);
        const sheet = document.querySelector('.tune .sheet'); if (seen(sheet) && innerHeight > 520 && sheet.scrollHeight > sheet.clientHeight) out.push('note: panel scrolls by ' + (sheet.scrollHeight - sheet.clientHeight));
        return out;
      });
      console.log(`${w}x${h} ${s}: ${bad.length ? bad.join('; ') : 'ok'}`);
      await p.screenshot({ path: `shots/ui/${s.replace(/&\w+=/g, '-')}-${w}x${h}.png` });
      await p.close();
    }
  }));
} else {
  // ---------- tuning ----------
  const t0 = await open(1280, 720, 'garage'), take = () => t0.evaluate('log.splice(0)'), panel = () => t0.isVisible('.tune'), eq = (a, z) => JSON.stringify(a) === JSON.stringify(z);
  const focus = () => t0.evaluate("document.activeElement.id || document.activeElement.className"), val = (i) => t0.locator('.tune .val').nth(i).innerText().then((x) => x.replace(/\s+/g, ' ').trim());
  const stock = { finish: 0, stripes: 0, spoiler: 0, wheels: 0, front: 0, skirts: 0, rear: 0, arches: 0, height: 0, tint: 0, engine: 0, tyres: 0, weight: 0, gearbox: 0, rims: null, glow: null };
  const pick = async (sel) => { await t0.locator(sel).click({ force: true }); return take(); };
  check('panel closed at first, its controls out of reach', !await panel());
  await t0.focus('.mod'); await t0.keyboard.press('Enter'); check('opens from the keyboard, focus on the tab', await panel() && await focus() === 'tab-look', await focus());
  check('rail, maps, tools, start give way', !(await Promise.all(['.garage .cars', '.garage .maps', '.garage .tools', '.garage .start'].map((q) => t0.isVisible(q)))).some(Boolean));
  let got; await t0.waitForTimeout(400);
  got = await pick('[name=tune-finish][value="1"]'); check('one tune event, complete', eq(got, [['tune', { ...stock, finish: 1 }]]), got);
  got = await pick('[name=tune-rims][value="#b98a3e"]'); check('rims colour', eq(got, [['tune', { ...stock, finish: 1, rims: '#b98a3e' }]]), got);
  got = await pick('[name=tune-rims][value=""]'); check('rims back to none is null', eq(got, [['tune', { ...stock, finish: 1 }]]), got);
  got = await pick('[name=tune-wheels][value="4"]'); check('wheels', eq(got, [['tune', { ...stock, finish: 1, wheels: 4 }]]), got); await pick('[name=tune-wheels][value="0"]');
  await t0.fill('[data-own=glow]', '#123456'); got = await take(); check('own glow colour', eq(got, [['tune', { ...stock, finish: 1, glow: '#123456' }]]), got);
  await t0.fill('[data-own=color]', '#2e8b7a'); got = await take(); check('own body colour is selectColor', eq(got, [['selectColor', '#2e8b7a']]), got);
  check('own colour is named', await t0.textContent('#now-color') === 'Өөрийн өнгө');
  await t0.focus('[name=tune-finish]:checked'); await t0.keyboard.press('ArrowRight'); got = await take(); check('arrows move within a group', eq(got.map((e) => [e[0], e[1].finish]), [['tune', 2]]), got);
  await t0.focus('.tune .shut'); for (const k of ['ArrowRight', 'ArrowLeft', 'a', 'd']) await t0.keyboard.press(k); got = await take(); check('arrows, A and D do not switch the car', !got.length, got);
  await t0.focus('#tab-look'); await t0.keyboard.press('ArrowRight'); check('arrows move between tabs', await focus() === 'tab-power' && await t0.isVisible('#tune-power') && !await t0.isVisible('#tune-look'), await focus());
  got = await pick('[name=tune-engine][value="1"]'); check('engine upgrade', got.length === 1 && got[0][1].engine === 1 && got[0][1].finish === 2, got);
  check('600 -> 660', await val(0) === '600 660м.х.', await val(0)); check('+1 by the car name', await t0.textContent('.title .level') === '+1');
  const order = []; await t0.focus('.tune .shut'); for (let i = 0; i < 7; i++) { order.push(await t0.evaluate("document.activeElement.name || document.activeElement.id || document.activeElement.className.split(' ')[0]")); await t0.keyboard.press('Tab'); }
  check('tab order', eq(order, ['shut', 'tab-power', 'tune-engine', 'tune-tyres', 'tune-weight', 'tune-gearbox', 'stock']), order);
  await t0.keyboard.press('Escape'); check('Esc closes, focus back on the button', !await t0.evaluate("document.querySelector('.garage').classList.contains('tuning')") && await focus() === 'mod hit', await focus()); await take();
  await t0.waitForTimeout(400); check('closed panel is hidden', !await panel());
  check('own colour stays chosen in the garage', await t0.isVisible('.garage .swatches .mine[aria-pressed=true]'));
  await t0.click('.garage .next'); got = await take(); check('another car comes with its own build', eq(got.map((e) => e[0]), ['selectCar']) && await t0.textContent('.title .level') === '', got);
  await t0.click('.start'); got = await take(); check('start carries this car’s stock tune', eq(got[0][1].tune, stock), got);
  await t0.click('.garage .prev'); await take(); check('the first car has its build back', await t0.textContent('.title .level') === '+1' && await t0.isVisible('.garage .swatches .mine'));
  await t0.click('.start'); got = await take(); check('start carries the build', got[0][1].tune.engine === 1 && got[0][1].tune.glow === '#123456' && got[0][1].color === '#2e8b7a', got);
  await t0.click('.mod'); await t0.click('.stock'); got = await take(); check('reset: factory paint and stock tune', got.length === 2 && got[0][0] === 'selectColor' && eq(got[1], ['tune', stock]), got);
  await t0.click('.stock', { force: true }); got = await take(); check('reset again does nothing', !got.length, got);
  await t0.click('.shut'); check('close button returns focus', !await t0.evaluate("document.querySelector('.garage').classList.contains('tuning')") && await focus() === 'mod hit', await focus());
  await t0.click('.mod'); await t0.evaluate("ui.showLobby(lobby, 'p0')"); await t0.waitForTimeout(400); check('leaving the garage closes the panel', !await panel());
  check('+N in the lobby', eq(await t0.evaluate("[...document.querySelectorAll('.seat .level')].map((e) => e.textContent)"), ['+5', '', '+9', '', '', '']), await t0.evaluate("[...document.querySelectorAll('.seat .level')].map((e) => e.textContent)"));
  await t0.evaluate("ui.showGarage({ carId: 'gtr', color: '#e8e8e2' }); log.length = 0"); check('back in the garage, closed', !await panel());
  const ph = await open(844, 390, 'tune'); await ph.touchscreen.tap(380, 342); got = await ph.evaluate('log'); check('touch picks an option', got.length === 1 && got[0][1].finish === 0, got); await ph.close(); await t0.close();

  if (mode === 'events') {
  const p = await open(1280, 720, 'garage'), log = () => p.evaluate('log.splice(0)'), say = async (l) => console.log(l, JSON.stringify(await log()));
  await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowLeft'); await p.keyboard.press('ArrowLeft'); await say('keys');
  await p.click('.garage [data-class=S]'); await p.click('.garage [data-class=A]'); await p.click('.garage [data-class=S]'); await p.click('.garage [data-class=S]'); await say('class buttons: back to the last car of the class');
  await p.click('.garage [data-car=aventador]'); await p.click('.next'); await p.click('.prev'); await say('clicks');
  const seen = []; for (let i = 0; i < 16; i++) { await p.keyboard.press('ArrowRight'); seen.push(await p.evaluate("[...document.querySelectorAll('.garage .cars [aria-pressed=true]')].filter((b) => b.checkVisibility()).map((b) => b.textContent).join(' ')")); } console.log('a full round by keys:', seen.join(' | ')); await log();
  await p.click('.garage [data-track=city]'); await p.click('.garage [data-track=city]'); await say('map once');
  await p.click('.swatches button:nth-child(3)'); await p.click('[data-quality=low]'); await say('colour, quality');
  await p.click('[data-laps="5"]'); await p.click('[data-difficulty=hard]'); await p.click('.start'); await say('start');
  await p.evaluate("ui.showGarage({carId:'supra',color:'#E3C51C',laps:1,difficulty:'easy'})"); console.log('focus', await p.evaluate('document.activeElement.textContent'), '| hue', await p.textContent('.hue'));
  await p.keyboard.press('Enter'); await say('start by Enter');
  await p.click('.help'); await p.keyboard.press('ArrowRight'); await p.keyboard.press('Escape'); await say('arrows ignored in help');
  await p.evaluate('ui.showRace()'); await p.keyboard.press('Space'); await p.keyboard.press('ArrowRight'); await say('no events in race');
  await p.evaluate('ui.showPause(true)'); await p.keyboard.press('Enter'); await say('resume');
  await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter'); await say('restart, quit');
  await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowLeft'); await say('volume');
  await p.evaluate('ui.showResults(race)'); await p.waitForTimeout(1000); await p.keyboard.press('Enter'); await p.click('.results [data-emit=quit]'); await say('results restart, quit');

  // ---------- LAN ----------
  const host = await open(1280, 720, 'garage'), hlog = async (l) => console.log(l, JSON.stringify(await host.evaluate('log.splice(0)')));
  await host.keyboard.press('Tab'); await host.click('.lan'); await host.click('.lan', { force: true }); console.log('while connecting:', await host.textContent('.lan')); await hlog('lanOpen once');
  await host.evaluate("ui.showLobbyError('Алдаа')"); console.log('after error:', await host.textContent('.lan'), '|', await host.textContent('.alert'));
  await host.evaluate("ui.showLobby(lobby, 'p0')"); console.log('first visit focus:', await host.evaluate('document.activeElement.tagName'));
  await host.evaluate("window.keys = 0; addEventListener('keydown', () => keys++)");
  await host.fill('.nick input', ''); await host.keyboard.type('Wasd', { delay: 30 });
  await host.evaluate("for (let i = 0; i < 50; i++) { lobby.players[1].ping = i; ui.showLobby(lobby, 'p0'); }"); await host.keyboard.type(' erc ', { delay: 30 }); await host.keyboard.press('ArrowRight');
  console.log('typing: value', JSON.stringify(await host.inputValue('.nick input')), 'keys that leaked to window', await host.evaluate('keys'), 'focus', await host.evaluate('document.activeElement.tagName'));
  await host.waitForTimeout(600); await hlog('name after pause'); await host.keyboard.press('Enter'); await hlog('Enter again sends nothing');
  await host.fill('.nick input', '   '); await host.keyboard.press('Enter'); console.log('blank name restored:', await host.inputValue('.nick input')); await hlog('blank sends nothing');
  await host.keyboard.press('ArrowRight'); await host.click('.lobby .swatches button:nth-child(2)'); await hlog('car, colour');
  await host.click('[data-lan-laps="5"]'); await host.click('[data-lan-difficulty=hard]'); await host.click('[data-lan-ai="0"]'); await host.click('.lobby [data-track=pass]'); await hlog('configure');
  await host.click('.lobby .start', { force: true }); await hlog('blocked start');
  await host.evaluate("lobby.players.forEach((p) => { p.ready = true; }); ui.showLobby(lobby, 'p0')"); await host.click('.lobby .start', { force: true }); await hlog('start');
  await host.evaluate("lobby.hostId = 'p1'; ui.showLobby(lobby, 'p0')"); console.log('host moved: button', await host.textContent('.lobby .start'), 'host controls visible', await host.isVisible('.lobby .host'), 'maps a guest sees', await host.locator('.lobby [data-track]:visible').count()); await host.click('.lobby .start', { force: true }); await hlog('unready');
  await host.evaluate("lobby.state = 'race'; ui.showLobby(lobby, 'p0')"); await host.click('.lobby .start', { force: true }); await hlog('race running, blocked');
  console.log('writes when nothing changes:', await host.evaluate(async () => { let n = 0; const o = new MutationObserver((l) => { n += l.filter((m) => m.type !== 'attributes').length; }); o.observe(document.getElementById('ui'), { subtree: true, childList: true, characterData: true }); for (let i = 0; i < 50; i++) ui.showLobby(lobby, 'p0'); await new Promise((f) => setTimeout(f, 50)); return n; }));
  await host.click('.leave'); await hlog('leave');
  await host.evaluate('ui.showRace(); ui.showPause(true, { lan: true })'); await host.keyboard.press('Enter'); await host.keyboard.press('ArrowDown'); await host.keyboard.press('Enter'); await hlog('LAN menu: resume, leave');
  await host.evaluate('ui.showPause(true)'); await host.keyboard.press('ArrowDown'); await host.keyboard.press('Enter'); await hlog('solo menu still restarts');
  await host.evaluate("race.isLan = true; race.entries[1].name = '<img src=x>'; race.entries[1].id = 'p1'; ui.showRace(); ui.updateRace(race, .1); ui.showResults(race)"); console.log('markup from names:', await host.evaluate("document.querySelectorAll('#ui img').length")); await host.waitForTimeout(1000); await host.keyboard.press('Enter'); await host.click('.results [data-emit=lanLeave]'); await hlog('results: lobby, leave');
  await host.evaluate("race.entries[1].left = true; ui.updateRace(race, 1)"); console.log('live results update:', await host.evaluate("document.querySelector('.results tbody').textContent.includes('img src')"));

  // the minimap follows the active track
  const t = await open(1280, 720, 'race'), pic = () => t.evaluate("document.querySelector('.map canvas').toDataURL().length");
  const first = await pic(); await t.evaluate("import('/src/track/trackData.js').then((m) => { m.setTrack('city'); ui.updateRace(race, .1); })"); const second = await pic(); await t.evaluate("import('/src/track/trackData.js').then((m) => { m.setTrack('sakura'); ui.updateRace(race, .1); })"); console.log('minimap redrawn:', first !== second, 'and back:', first === await pic());
  console.log('map lengths:', await p.evaluate("[...document.querySelectorAll('.garage [data-track]')].map((b) => b.textContent)"), await t.evaluate("import('/src/track/trackData.js').then((m) => Object.keys(m.TRACKS).map((id) => { m.setTrack(id); return Math.round(m.LENGTH); }))"));

  // unchanged state: no DOM writes; live race: layouts and script cost
  const r = await open(1920, 1080, 'race');
  console.log('mutations when nothing changes:', await r.evaluate(async () => { let n = 0; const o = new MutationObserver((l) => { n += l.length; }); o.observe(document.getElementById('ui'), { subtree: true, childList: true, attributes: true, characterData: true }); for (let i = 0; i < 300; i++) ui.updateRace(race, .016); await new Promise((f) => setTimeout(f, 50)); return n; }));
  const l = await open(1920, 1080, 'race&live'), c = await l.context().newCDPSession(l); await c.send('Performance.enable');
  const m = async () => Object.fromEntries((await c.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]));
  const a = await m(); await l.waitForTimeout(4000); const z = await m();
  console.log('live 4 s:', ['LayoutCount', 'LayoutDuration', 'RecalcStyleDuration', 'ScriptDuration'].map((k) => `${k} ${(z[k] - a[k]).toFixed(4)}`).join(', '));

  // which font files really draw the text
  for (const [url, sel] of [['garage', '.start'], ['garage', '.name'], ['pause', '.btn-main'], ['garage', '.opts .label'], ['garage', '.tools .seg']]) {
    const f = await open(1280, 720, url), s = await f.context().newCDPSession(f); await s.send('DOM.enable'); await s.send('CSS.enable');
    await f.evaluate((q) => { document.querySelectorAll(q).forEach((e) => { e.textContent = 'Өө Үү Хурд 123 GT-R'; }); }, sel); await f.waitForTimeout(400);
    const { root } = await s.send('DOM.getDocument'), { nodeId } = await s.send('DOM.querySelector', { nodeId: root.nodeId, selector: sel });
    console.log('fonts', sel, JSON.stringify((await s.send('CSS.getPlatformFontsForNode', { nodeId })).fonts.map((x) => [x.familyName, x.isCustomFont, x.glyphCount]))); await f.close();
  }
  }
}
console.log('errors', errors, 'failed', failed); await b.close();
if (errors.length || failed.length) process.exitCode = 1;
