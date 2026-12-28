// Contact sheets of the sport body parts. Usage: node tools/kit-shots.mjs <port> <out.jpg> <tune json> <view,view..> [high|race] [id...]
// Views: front, side, rear, low, tail. Also prints the lowest point, bad numbers and triangle count of the added parts.
import { chromium } from 'playwright';
import sharp from 'sharp';
const [port, out, tune, views, detail = 'high', ...only] = process.argv.slice(2), W = 640, H = 360;
const VIEW = { front: { p: [3.6, 1.1, 5.4], t: [0, 0.45, 0.6], f: 30 }, side: { p: [7.5, 0.9, 0], t: [0, 0.55, 0], f: 34 }, rear: { p: [-3.6, 1.1, -5.4], t: [0, 0.45, -0.6], f: 30 }, low: { p: [1.7, 0.5, 4.6], t: [0.35, 0.35, 1.8], f: 30 }, tail: { p: [1.5, 0.45, -4.8], t: [0.2, 0.35, -1.8], f: 30 }, arch: { p: [3.4, 0.9, 3], t: [0.8, 0.4, 0.9], f: 28 }, top: { p: [0.01, 9, 0.02], t: [0, 0, 0], f: 34 } };
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu'] }), p = await b.newPage({ viewport: { width: W, height: H } });
p.on('pageerror', e => console.log('pageerror', e.stack)); p.on('console', m => { if (m.type() === 'error') console.log(m.text().slice(0, 300)); });
await p.goto(`http://localhost:${port}/tools/cars.html`); await p.waitForFunction('window.ready', null, { timeout: 60000 });
await p.evaluate(() => document.getElementById('ui').remove());
const ids = only.length ? only : await p.evaluate(() => window.cars.ids), list = views.split(','), cols = list.length > 1 ? list.length : 4, shots = [];
for (const id of ids) {
  const info = await p.evaluate(([id, detail, tune]) => {
    const { T, show, list, specs } = window.cars, t = performance.now(); show(id, detail, specs[id].colors.find(c => !/^#[0-3]/.test(c.hex))?.hex, tune);
    const ms = performance.now() - t, r = {}, v = new T.Vector3(), root = list()[0].v.root; root.updateMatrixWorld(true);
    root.traverse(o => { if (!['front', 'skirts', 'rear', 'arches'].includes(o.name) || !o.isMesh) return; const P = o.geometry.attributes.position, k = r[o.name] ??= { low: 9, wide: 0, tris: 0, bad: 0 }; k.tris += P.count / 3; for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld); if (!Number.isFinite(v.x + v.y + v.z)) k.bad++; k.low = Math.min(k.low, v.y); k.wide = Math.max(k.wide, Math.abs(v.x)); } });
    return Object.entries(r).map(([n, k]) => `${n} low ${k.low.toFixed(3)} wide ${k.wide.toFixed(2)}/${(specs[id].width / 2).toFixed(2)} tris ${k.tris}${k.bad ? ' BAD ' + k.bad : ''}`).join(' | ') + ` ${ms.toFixed(0)} ms`;
  }, [id, detail, JSON.parse(tune)]);
  console.log(id.padEnd(10), info);
  for (const view of list) { await p.evaluate(s => window.cars.draw(s), VIEW[view]); shots.push(await p.screenshot()); }
}
await sharp({ create: { width: W * cols, height: H * Math.ceil(shots.length / cols), channels: 3, background: '#000' } }).composite(shots.map((input, i) => ({ input, left: i % cols * W, top: Math.floor(i / cols) * H }))).jpeg({ quality: 86 }).toFile(out);
await b.close();
