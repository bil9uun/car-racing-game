// Menu and camera checks on a production build. Usage: node tools/smoke.mjs <url>
import { chromium } from 'playwright'; import { mkdirSync } from 'node:fs';
mkdirSync('shots/smoke', { recursive: true });
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu'] });
const p = await b.newPage({ viewport: { width: 1600, height: 900 } }); const errors = [];
p.on('pageerror', (e) => errors.push('PAGE ' + e.message)); p.on('console', (m) => m.type() === 'error' && errors.push(m.text())); p.on('response', (r) => r.status() >= 400 && errors.push(r.status() + r.url()));
const shot = (n) => p.screenshot({ path: `shots/smoke/${n}.jpg`, type: 'jpeg', quality: 80 });
const text = () => p.evaluate(() => document.getElementById('ui').innerText.replace(/\s+/g, ' ').slice(0, 160));
await p.goto(process.argv[2] + '?debug'); const start = p.locator('button', { hasText: 'Уралдах' }).first(); await start.waitFor({ timeout: 30000 });
const cars = new Set(); // step through all of them, back to the first
for (let i = 0, id; i < 40 && !cars.has(id = await p.evaluate("__game.settings.carId")); i++) { await p.waitForTimeout(1200); cars.add(id); await shot('garage-' + id); await p.keyboard.press('ArrowRight'); }
console.log('cars', cars.size, [...cars].join(' '));
await p.waitForTimeout(500); await start.click(); await p.waitForTimeout(5000);
await p.keyboard.down('ArrowUp'); await p.waitForTimeout(3000);
for (const m of ['chase', 'far', 'hood', 'cockpit']) { await shot('cam-' + m); await p.keyboard.press('c'); await p.waitForTimeout(700); }
await p.keyboard.press('Escape'); await p.waitForTimeout(500); await shot('pause'); console.log('PAUSE', await text());
await p.keyboard.press('Escape'); await p.waitForTimeout(500); console.log('RESUMED', await text());
await p.keyboard.press('Escape'); await p.waitForTimeout(300); await p.locator('button', { hasText: /ахин/ }).locator('visible=true').first().click(); await p.waitForTimeout(1500); await shot('restart'); console.log('RESTART', await text());
await p.keyboard.press('Escape'); await p.waitForTimeout(300); await p.locator('button', { hasText: /араж/ }).locator('visible=true').first().click(); await p.waitForTimeout(1500); await shot('quit'); console.log('QUIT', await text());
console.log('errors', errors); await b.close();
