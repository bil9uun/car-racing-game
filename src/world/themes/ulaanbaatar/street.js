// Street furniture and trees: lamps, trolleybus wires, traffic lights, shop signs, street names, bus stops. Places from OpenStreetMap (map.json).
import { Color, InstancedMesh, CylinderGeometry, Matrix4, MeshBasicMaterial } from 'three';
import { signal } from '../../../race/traffic.js';
import * as D from '../../../track/trackData.js';
import { extrude, merge } from '../../../track/trackVisual.js';
import { fbm, random, shared } from '../../lib.js';
import { gantry } from '../../parts.js';
import { spreading } from '../../plants.js';
import { at, box, createAtlas, cyl, paint, sign, T } from '../../shapes.js';
import { createChunks } from './batch.js';
import { ADS, createRoadside, dressFronts } from './details.js';
import map from './map.json';

/** Where real side streets meet the track, metres from the start: [s, name of the street there]. */
const JUNCTIONS = [[472, 'Амарсанаагийн гудамж'], [736, 'Их тойруу'], [1026, 'Чоймболын гудамж'], [1600, 'Цэрэндоржийн гудамж'], [2038, 'Бага тойруу'], [2352, 'Чингисийн өргөн чөлөө'], [2622, 'Их сургуулийн гудамж'], [2938, 'Бага тойруу'], [3322, 'Болгарын гудамж'], [3796, 'Токиогийн гудамж'], [4380, 'Их тойруу']];
/** Generic words, no names of real shops: [text, background, ink]. The keys are those of bake.mjs. */
const SHOPS = {
  pharmacy: ['ЭМИЙН САН', '#0b8f4d', '#fff'], food: ['ХҮНСНИЙ ДЭЛГҮҮР', '#d3202b', '#fff'], cafe: ['КАФЕ', '#4a2c1a', '#f4dcae'], bank: ['БАНК', '#0b4c8c', '#fff'], beauty: ['ҮСЧИН ГОО САЙХАН', '#c2347e', '#fff'], restaurant: ['ЗООГИЙН ГАЗАР', '#f2a71b', '#3a1808'],
  karaoke: ['КАРАОКЕ', '#35206e', '#ffd84a'], books: ['НОМЫН ДЭЛГҮҮР', '#1f4f43', '#fff'], phone: ['ГАР УТАС', '#f4f4f2', '#d3202b'], pawn: ['ЛОМБАРД', '#ffd200', '#111'], buuz: ['БУУЗ ХУУШУУР', '#b3261e', '#ffe9b0'], dentist: ['ШҮДНИЙ ЭМНЭЛЭГ', '#e9f5fb', '#0b77a8'],
  clothes: ['НОЁЛУУР ХУВЦАС', '#23262e', '#e8d7b0'], hotel: ['ЗОЧИД БУУДАЛ', '#7a1f2b', '#f6dfae'], optician: ['ОПТИК', '#1287a8', '#fff'], flowers: ['ЦЭЦЭГ', '#fff0f4', '#c2347e'], gifts: ['БЭЛЭГ ДУРСГАЛ', '#8a5a1c', '#fff'], computer: ['КОМПЬЮТЕР', '#1b2f6b', '#7fe0ff'],
  pub: ['ПАБ', '#1f2a1c', '#f0c45a'], clinic: ['ЭМНЭЛЭГ', '#f3f7f8', '#c4122f'], mall: ['ХУДАЛДААНЫ ТӨВ', '#e8e6e0', '#1b2f6b'], bakery: ['ТАЛХ НАРИЙН БООВ', '#f6e2b8', '#7a3d12'], shop: ['ДЭЛГҮҮР', '#e4572e', '#fff'],
};
const BILLS = [['МОНГОЛ НААДАМ', '#c4122f', '#f2a71b', '#fff6d8'], ['ТАЛЫН САЛХИ', '#1d6fa5', '#9fd0e6', '#fff'], ['СҮҮ, ЦАГААН ИДЭЭ', '#2f7d4f', '#d8ecc8', '#fff'], ['ХОТЫН ОРОЙ', '#2a1f4f', '#e0709a', '#ffe9b0']];
const LENS = ['#ff2a1c', '#ffae1a', '#23f08a'].map((c) => new Color(c)), OFF = [0, 1, 2].map((i) => LENS[i].clone().multiplyScalar(0.05));

export function createStreet(kit, fronts, built) {
  const r = random(5), names = [...new Set(JUNCTIONS.map((j) => j[1]))], stopNames = [...new Set(map.stops.map((q) => q[2]))];
  const atlas = createAtlas(kit, 2048, ({ g, cell, text }) => {
    Object.entries(SHOPS).forEach(([key, [t, back, ink]], i) => cell(key, (i % 4) * 512, Math.floor(i / 4) * 100, 512, 96, (w, h) => { g.fillStyle = back; g.fillRect(0, 0, w, h); text(t, w / 2, h / 2 + 4, 60, ink, w - 40); }));
    const blue = (t, name, x, y, W, H, px) => cell(name, x, y, W, H, (w, h) => { g.fillStyle = '#0a4ea2'; g.fillRect(0, 0, w, h); g.strokeStyle = '#fff'; g.lineWidth = 5; g.strokeRect(6, 6, w - 12, h - 12); text(t, w / 2, h / 2 + 3, px, '#fff', w - 44, 700); });
    names.forEach((t, i) => blue(t, t, (i % 3) * 682, 610 + Math.floor(i / 3) * 104, 676, 98, 56));
    stopNames.forEach((t, i) => blue(t || 'Автобусны буудал', 'stop' + t, (i % 4) * 512, 1030 + Math.floor(i / 4) * 72, 508, 68, 36));
    [['start', 'УЛААНБААТАР'], ['finish', 'БАРИА']].forEach(([name, t], i) => cell(name, 0, 1390 + i * 154, 2048, 150, (w, h) => { g.fillStyle = '#c4122f'; g.fillRect(0, 0, w, h); text(t, w / 2, h / 2 + 6, 120, '#ffd84a', w - 60); }));
    BILLS.slice(0, ADS).forEach(([t, a, c, ink], i) => cell('ad' + i, i * 512, 1704, 508, 340, (w, h) => {
      const sky = g.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, a); sky.addColorStop(1, c); g.fillStyle = sky; g.fillRect(0, 0, w, h);
      g.fillStyle = a; g.globalAlpha = 0.55; g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w; x += 16) g.lineTo(x, h * (0.72 - 0.13 * Math.sin(x * 0.013 + i * 2) - 0.05 * Math.sin(x * 0.041 + i))); g.lineTo(w, h); g.fill(); g.globalAlpha = 1;
      g.fillStyle = ink; g.beginPath(); g.arc(w * 0.8, h * 0.27, 34, 0, 7); g.fill(); text(t, w / 2, h * 0.56, 62, ink, w - 50);
    }));
  });
  const b = createChunks(kit, atlas), GREY = '#8f959a';
  for (const [name, s] of [['start', 16], ['finish', D.FINISH]]) {
    const m = kit.frame(s, 0); gantry(kit, b, s);
    b.signs.push(sign(atlas, name, 26, 1.9, at(m, 0, 8.4, -0.42, 0, Math.PI, 0))); b.add(b.metal, m, paint(box(26.2, 2.1, 0.08, 0, 8.4, -0.36), '#70757a'));
  }
  for (const s of [D.WALLS.back - 0.4, D.FINISH + D.WALLS.front + 0.4]) for (let i = -4; i <= 4; i++) b.add(b.solid, kit.frame(s, i * 1.95), paint(box(1.93, 1, 0.6, 0, 0.5, 0), i % 2 ? '#c4122f' : '#e8e6e0')); // road closed, the queues pass beside it

  // Lamps on both sides, one arm over the road.
  const junction = (s, m) => JUNCTIONS.some(([j]) => Math.abs(D.deltaS(j, s)) < m), count = Math.round(D.LENGTH / 32);
  for (let i = 0; i < count; i++) for (const side of [1, -1]) {
    const s = (i + (side > 0 ? 0 : 0.5)) * D.LENGTH / count; if (junction(s, 9) || [16, D.FINISH].some((g) => Math.abs(D.deltaS(g, s)) < 5)) continue;
    const m = kit.frame(s, side * 13.7);
    b.add(b.metal, m, paint(cyl(0.12, 0.07, 9.2, 0, 4.6, 0, 8), GREY), paint(cyl(0.05, 0.05, 3.2, -side * 1.5, 9.4, 0, 6, 0, 0, side * 1.4), GREY));
    b.add(b.solid, m, paint(box(0.9, 0.12, 0.34, -side * 3.2, 9.7, 0), '#c9cbcc'), paint(cyl(0.2, 0.2, 0.6, 0, 0.3, 0, 8), '#7b7d7e'));
    b.add(b.glow, m, paint(box(0.7, 0.03, 0.24, -side * 3.2, 9.63, 0), '#ffd9a0'));
    b.add(b.metal, m, paint(cyl(0.03, 0.03, 4.6, -side * 2.3, 5.95, 0, 5, 0, 0, Math.PI / 2), GREY));
  }
  // Trolleybus wires over the queues.
  const from = kit.SEAM - kit.COUNT, to = kit.SEAM - 1, wires = [];
  for (const side of [1, -1]) for (const l of [9.9, 10.5]) wires.push(extrude(kit, [[l - 0.014, 5.86, 0], [l, 5.89, 0], [l + 0.014, 5.86, 0]], from, to, side));
  const lines = merge(wires, new MeshBasicMaterial({ color: 0x191b1d })); lines.castShadow = false; kit.root.add(lines);

  for (const [s, name] of JUNCTIONS) {
    const m = kit.frame(s - 60, -13.6);
    b.add(b.metal, m, paint(cyl(0.13, 0.11, 6.9, 0, 3.4, 0, 8), GREY), paint(cyl(0.07, 0.07, 6.4, 3.2, 6.7, 0, 6, 0, 0, Math.PI / 2), GREY), paint(box(6.4, 1.1, 0.06, 3.6, 6.2, -0.1), GREY));
    b.signs.push(sign(atlas, name, 6.3, 0.95, at(m, 3.6, 6.2, -0.14, 0, Math.PI, 0)));
  }
  // Traffic lights. side: 1 = left of the road, for the oncoming traffic. The outer heads stop the queue; the racing lanes have a green wave.
  const heads = [];
  for (const s0 of map.signals) for (const side of [1, -1]) {
    const s = s0 + side * -(JUNCTIONS.some(([j]) => Math.abs(j - s0) < 25) ? 19 : 7), m = kit.frame(s, side * 13.5), k = -side;
    b.add(b.metal, m, paint(cyl(0.11, 0.09, 6.4, 0, 3.2, 0, 8), GREY), paint(cyl(0.06, 0.06, 8.6, k * 4.3, 6.3, 0, 6, 0, 0, Math.PI / 2), GREY));
    for (const [x, y, free] of [[0, 3.4], [3.3, 6.3], [8.3, 6.3, true]]) {
      b.add(b.solid, m, paint(box(0.36, 1.05, 0.26, k * x, y, side * 0.16), '#15171a'), paint(box(0.62, 1.32, 0.03, k * x, y, side * 0.03), '#1d2023'));
      heads.push({ s, dir: -side, free, lens: [0, 1, 2].map((i) => at(m, k * x, y + 0.32 - i * 0.32, side * 0.3, Math.PI / 2, 0, 0)), state: -1 });
    }
  }
  const lenses = new InstancedMesh(new CylinderGeometry(0.13, 0.13, 0.04, 14), new MeshBasicMaterial(), heads.length * 3), M = new Matrix4(); lenses.material.color.setScalar(3); lenses.frustumCulled = false;
  heads.forEach((h, i) => h.lens.forEach((m, k) => { lenses.setMatrixAt(i * 3 + k, M.copy(m)); lenses.setColorAt(i * 3 + k, OFF[k]); })); kit.root.add(lenses);
  kit.onUpdate(() => heads.forEach((h, i) => {
    const state = h.free ? 2 : signal(h.s, h.dir, shared.uTraffic.value); if (state === h.state) return;
    h.state = state; for (let k = 0; k < 3; k++) lenses.setColorAt(i * 3 + k, k === state ? LENS[k] : OFF[k]); lenses.instanceColor.needsUpdate = true;
  }));
  for (const [s, side, name] of map.stops) { // local -X of the matrix points away from the road
    const m = at(kit.frame(s, side * 16.2, 0), 0, 0, 0, 0, side < 0 ? 0 : Math.PI, 0);
    b.add(b.metal, m, ...[-3, 0, 3].map((z) => paint(box(0.08, 2.5, 0.08, -0.9, 1.25, z), '#4a5a68')), paint(box(2, 0.1, 6.6, -0.1, 2.55, 0), '#3b6f9c')); b.add(b.glass, m, paint(box(0.03, 1.5, 6, -0.93, 1.35, 0), '#3a4a50'));
    b.add(b.solid, m, paint(box(0.4, 0.08, 4.4, -0.6, 0.5, 0), '#8a5a33'), paint(cyl(0.22, 0.26, 0.75, 0.2, 0.38, 3.9, 9), '#55606a')); b.add(b.glow, m, paint(box(0.3, 0.04, 4, -0.2, 2.48, 0), '#cfe0ff'));
    b.signs.push(sign(atlas, 'stop' + name, 4.2, 0.56, at(m, 0.92, 2.88, 0, 0, Math.PI / 2, 0)));
  }
  dressFronts(b, fronts); createRoadside(kit, b, built);
  // Shop signs on the ground floors that face the road: mapped shops on the nearest front, other words here and there.
  const row = fronts.filter((f) => f.height >= 5.5 || f.length > 11), used = new Map(), words = Object.keys(SHOPS), hang = (f, i, n, key) => {
    const wide = Math.min(7.4, f.length / n * 0.84), x = ((i + 0.5) / n - 0.5) * f.length, h = wide / 5.8, m = T(f.x, f.y, f.z, 0, f.yaw, 0);
    b.ads.push(sign(atlas, key, wide, h, at(m, x, 3.45, 0.2))); b.add(b.solid, m, paint(box(wide + 0.1, h + 0.1, 0.3, x, 3.45, 0.02), '#54585c'));
  }, places = (f) => Math.max(1, Math.floor(f.length / 8.5)), along = (f, s) => D.deltaS(f.s, s) * f.side; // local +X of a front points along the road on the left side, against it on the right
  for (const [key, s, side] of map.shops) {
    let best = null; for (const f of row) { if (f.side !== side) continue; const off = Math.max(0, Math.abs(D.deltaS(f.s, s)) - f.length / 2) + f.d * 0.2; if (off < 16 && (!best || off < best.off)) best = { f, off }; }
    if (!best) continue;
    const { f } = best, n = places(f), taken = used.get(f) ?? used.set(f, new Set()).get(f), want = Math.max(0, Math.min(n - 1, Math.floor((along(f, s) / f.length + 0.5) * n)));
    for (const i of [want, want + 1, want - 1]) if (i >= 0 && i < n && !taken.has(i)) { taken.add(i); hang(f, i, n, key); break; }
  }
  for (const f of row) { const n = places(f), taken = used.get(f); for (let i = 0; i < n; i++) if (!taken?.has(i) && r() < 0.3) hang(f, i, n, words[Math.floor(r() * words.length)]); }
  b.finish();
}

export const VARIANTS = [
  { kind: 'elm', size: 12, bark: 0x8a8272, make: () => spreading(77, { height: 7.2, spread: 3.9, limbs: 6, cell: 6, cardSize: 1.8, droop: 0.05 }) },
  { kind: 'elm', size: 11, bark: 0x8a8272, make: () => spreading(91, { height: 6.4, spread: 3.6, limbs: 5, cell: 6, cardSize: 1.8, droop: 0.1 }) },
  { kind: 'poplar', size: 14, wide: 0.6, bark: 0x9a958a, make: () => spreading(35, { height: 9.6, spread: 2.7, limbs: 6, cell: 6, cardSize: 1.7, droop: 0 }) },
];
/** Mapped trees, then more where the map has none: along the pavements and in the parks. lawn, lot(x, z): is it a park, a car park? built(x, z, m): is a building closer than m? */
export function plant(kit, plants, lawn, lot, built) {
  const r = random(12), { height, nearest, splat, box: area } = kit, { data, width, height: rows } = splat.texture.image, { elm, poplar } = plants.kinds, known = new Set(), key = (x, z) => Math.floor(x / 9) * 4096 + Math.floor(z / 9);
  const mask = (x, z, c) => data[(Math.floor((z - area.z) / area.h * rows) * width + Math.floor((x - area.x) / area.w * width)) * 4 + c] / 255;
  const put = (list, x, z, k) => { const b = 0.7 + 0.35 * r(); plants.add(list[Math.floor(r() * list.length)], x, height(x, z) - 0.05, z, k, [b * (0.85 + 0.4 * r()), b, b * 0.75]); splat.stamp(x, z, 3.6 * k, 2, 0.6); known.add(key(x, z)); };
  const open = (x, z, m) => mask(x, z, 0) < 0.2 && mask(x, z, 1) < 0.5 && !built(x, z, m), alone = (x, z) => { for (const a of [-9, 0, 9]) for (const b of [-9, 0, 9]) if (known.has(key(x + a, z + b))) return false; return true; };
  const within = (x, z) => x > area.x && x < area.x + area.w && z > area.z && z < area.z + area.h, kindAt = (x, z) => (fbm(x / 160, z / 160, 2) < 0.5 ? elm : poplar);
  for (let i = 0; i < map.trees.length; i += 2) { const x = map.trees[i] + r() - 0.5, z = map.trees[i + 1] + r() - 0.5, d = nearest(x, z).d; if (within(x, z) && d > 15.4 && !built(x, z, 1.2)) put(kindAt(x, z), x, z, (d < 20 ? 0.62 : 0.75) + r() * 0.35); }
  for (const side of [1, -1]) for (let s = 0; s < D.LENGTH; s += 13 + r() * 9) {
    if ([16, D.FINISH].some((g) => Math.abs(D.deltaS(g, s)) < 8) || JUNCTIONS.some(([j]) => Math.abs(D.deltaS(j, s)) < 24) || map.stops.some(([q]) => Math.abs(D.deltaS(q, s)) < 8)) continue;
    const p = D.sample(s), l = side * (16.3 + r() * 0.8), x = p.x + p.nx * l, z = p.z + p.nz * l; if (nearest(x, z).d > 15 && alone(x, z) && open(x, z, 3)) put(kindAt(x, z), x, z, 0.7 + r() * 0.35);
  }
  for (let i = 0, got = 0; i < 60000 && got < 1500; i++) {
    const x = area.x + 5 + r() * (area.w - 10), z = area.z + 5 + r() * (area.h - 10), park = lawn(x, z); if ((!park && r() > 0.08) || lot(x, z)) continue;
    if (nearest(x, z).d < 19 || !alone(x, z) || !open(x, z, 3.5)) continue; got++; put(r() < 0.6 ? elm : poplar, x, z, 0.8 + r() * 0.5);
  }
}
