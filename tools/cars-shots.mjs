// Usage: node tools/cars-shots.mjs [port] [id...] ['?env=env']  Checks geometry and writes shots/cars/<id>.<detail>.jpg sheets.
import { chromium } from 'playwright';
import sharp from 'sharp';
import { mkdirSync } from 'node:fs';
const [port = 5201, ...only] = process.argv.slice(2).filter(a => !a.startsWith('?')), query = process.argv.find(a => a.startsWith('?')) ?? '', out = new URL('../shots/cars/', import.meta.url).pathname, W = 960, H = 540;
mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu'] });
const p = await b.newPage({ viewport: { width: W, height: H } });
p.on('console', m => { if (['error', 'warning'].includes(m.type())) console.log(m.type(), m.text().slice(0, 300)); }); p.on('pageerror', e => console.log('pageerror', e.stack));
await p.goto(`http://localhost:${port}/tools/cars.html${query}`); await p.waitForFunction('window.ready', null, { timeout: 20000 });
await p.evaluate(() => { document.getElementById('ui').remove(); });
const IDS = only.length ? only : await p.evaluate(() => window.cars.ids);
const sheet = async (name, shots) => {
  const ims = [];
  for (const s of shots) { await p.evaluate(s => window.cars.draw(s), s); ims.push(await p.screenshot()); }
  await sharp({ create: { width: W * 2, height: H * Math.ceil(ims.length / 2), channels: 3, background: '#000' } }).composite(ims.map((input, i) => ({ input, left: i % 2 * W, top: (i >> 1) * H }))).jpeg({ quality: 88 }).toFile(out + name);
};
for (const id of IDS) for (const detail of ['high', 'race']) {
  const info = await p.evaluate(([id, detail]) => {
    const { T, show, count, list, specs, draw } = window.cars; show(id, detail); draw({ p: [4, 1.5, 6], t: [0, 0.5, 0] });
    const root = list()[0].v.root, r = x => +x.toFixed(3), size = new T.Box3(), wheels = {};
    const box = o => new T.Box3().setFromObject(o, true);
    root.traverse(o => { if (/^wheel_..$/.test(o.name)) { const b = box(o), c = b.getCenter(new T.Vector3()), h = o.getWorldPosition(new T.Vector3()); wheels[o.name] = { hub: h.toArray().map(r), off: [r(c.y - h.y), r(c.z - h.z)], bottom: r(b.min.y) }; } });
    const z = {}; root.traverse(o => { if (o.isMesh && /light/.test(o.material.name)) z[o.material.name] = r(box(o).getCenter(new T.Vector3()).z); });
    root.traverse(o => { if (o.name === 'body') size.copy(box(o)); });
    return { ...count(), wheelbase: r(wheels.wheel_FL.hub[2] - wheels.wheel_RL.hub[2]) + '/' + specs[id].wheelbase, size: size.getSize(new T.Vector3()).toArray().map(r), lights: z, wheels, exhausts: list()[0].v.exhausts.map(e => e.toArray().map(r)) };
  }, [id, detail]);
  console.log(id, detail, JSON.stringify(info));
  const h = info.wheels, f = h.wheel_FL.hub, q = h.wheel_FR.hub, rr = h.wheel_RR.hub;
  await sheet(`${id}.${detail}.jpg`, [
    { p: [4.2, 1.5, 6.2], t: [0, 0.5, 0.1] }, { p: [-4.2, 1.5, -6.2], t: [0, 0.5, -0.1], brake: 1 },
    { p: [9, 1, 0], t: [0, 0.55, 0], spin: 0.4 }, { p: [-9, 1, 0], t: [0, 0.55, 0], spin: 0.4 },
    { p: [3, 0.7, 2.6], t: f, steer: 0.45, spin: 0.2 }, { p: [-3, 0.6, 1], t: q, steer: 0.45, spin: 1.1 },
    { p: [-3, 0.55, rr[2] - 0.5], t: rr }, { p: [0, 0.9, -5], t: [0, 0.6, -2], f: 26, brake: 0 },
    { p: [0.9, 0.9, 5], t: [0.4, 0.5, 2], f: 26 }, { p: [1.8, 1.3, -4.7], t: [0.2, 0.6, 0] }, // a rival from 5 m behind
  ]);
}
for (const id of IDS) for (const input of [{ throttle: 1, brake: 0, steer: 0.4 }, { throttle: 0, brake: 0, steer: 0 }])
  console.log('drive', id, JSON.stringify(await p.evaluate(([id, input]) => window.cars.drive(id, 3, input), [id, input])));
// brake lamps off/on, game cockpit camera, glass in fog
const pairs = [];
for (const id of IDS) {
  await p.evaluate(id => window.cars.show(id), id);
  for (const brake of [0, 1]) { await p.evaluate(s => window.cars.draw(s), { p: [-1.4, 0.9, -5], t: [-0.2, 0.6, -2], f: 22, brake }); pairs.push(await p.screenshot()); }
  console.log(id, await p.evaluate(id => window.cars.cockpit(id), id)); pairs.push(await p.screenshot());
  await p.evaluate(id => { window.cars.show(id); window.cars.fog(0.12); }, id); await p.evaluate(s => window.cars.draw(s), { p: [6, 2, 9], t: [0, 0.5, 0], f: 24 }); pairs.push(await p.screenshot());
  await p.evaluate(() => window.cars.fog(0));
}
await sharp({ create: { width: W * 4, height: H * IDS.length, channels: 3, background: '#000' } }).composite(pairs.map((input, i) => ({ input, left: i % 4 * W, top: (i >> 2) * H }))).jpeg({ quality: 88 }).toFile(out + 'brake-cockpit-fog.jpg');
await p.evaluate(() => { window.cars.grid(); });
console.log('six cars', JSON.stringify(await p.evaluate(() => ({ ...window.cars.count(), frame: window.cars.draw({ p: [8, 4, 9], t: [0, 0, -2], f: 40 }) }))));
await p.screenshot({ path: out + 'six.jpg', type: 'jpeg' });
// GPU cost of six race cars at 1080p, with and without the cars
await p.setViewportSize({ width: 1920, height: 1080 }); await p.waitForTimeout(500);
console.log('frame ms with 6 cars', await p.evaluate(() => window.cars.frameMs()), 'without', await p.evaluate(() => { window.cars.list().forEach(c => { c.v.root.visible = false; }); return window.cars.frameMs(); }));
await b.close();
