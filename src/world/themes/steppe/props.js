// Where everything stands. Landmarks by distance: 0 Naadam start, 480 ger camp by the river, 1050 horses, 1350 power line, 1500-1900 larches,
// 2230 ovoo on the crest, 2650 sheep and corral, 3000 lake with horses, 3300 granite, 3520 second camp, 3990 standing stones, 4400 camels' pasture view and larches,
// 4900 sheep, 5150 herder's halt, 5510 hairpin with spectators, 5700 festival tents.
import { BufferAttribute, BufferGeometry, Color, CylinderGeometry, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Object3D, PlaneGeometry, ShaderMaterial, Vector3 } from 'three';
import * as D from '../../../track/trackData.js';
import { mix, NOISE, noise, patch, random, shared, smooth } from '../../lib.js';
import { cornerSigns, drift, flags, gantry, grandstand } from '../../parts.js';
import { createScatter } from '../../scatter.js';
import { at, box, createBatch, cyl, paint, sign } from '../../shapes.js';
import { haze, HAZE_FOG } from './light.js';
import { shore } from './land.js';
import { gerGeometry, gerMaterial, loadModels, paintedMaterial, personGeometry, personMaterial, riderGeometry, rockGeometry, stoneMaterial, tentGeometry } from './models.js';
import { signAtlas } from './signs.js';

export const OVOO = { s: 2236, l: -35 };
const DEEL = ['#1d4f9e', '#7a1f2b', '#2f6b47', '#5a3b22', '#8a6a1e', '#3b2f63', '#a8431c', '#26313f', '#c3b7a0', '#0f6f86'], TOWN = ['#c33b2f', '#e8e2d5', '#2d5d9a', '#e2a72e', '#30343c', '#6f8f5a', '#b9c4cc', '#7a3a5a'];
const COATS = ['#5f3a26', '#4a2a1a', '#6e4629', '#8f7450', '#1f1916', '#a8a299', '#6a645d', '#7d5c39', '#3d281b', '#54331f'];
export const CORNERS = [[2210, -1], [2520, -1], [2710, -1], [2950, 1], [3200, 1], [3420, 1], [3720, -1], [3910, -1], [4210, -1], [4810, -1], [5030, 1], [5410, -1], [5510, -1]];

export async function createProps(kit) {
  const { height, nearest, root, splat } = kit, r = random(77), pick = (a) => a[Math.floor(r() * a.length)], atlas = signAtlas(kit), b = createBatch(kit, atlas), { solid, metal, signs, add } = b;
  const [M, stone] = await Promise.all([loadModels(kit), stoneMaterial(kit)]);
  /** World position beside the track. */
  const spot = (s, l) => { const p = D.sample(s), x = p.x + p.nx * l, z = p.z + p.nz * l; return { x, z, y: height(x, z), toRoad: Math.atan2(-Math.sign(l) * p.nx, -Math.sign(l) * p.nz), heading: p.heading }; };
  const clear = (x, z, d = 15) => nearest(x, z).d > d && shore(x, z) > 3;
  const items = { ger: [], horseStand: [], horseGraze: [], horseWalk: [], horseLook: [], sheepStand: [], sheepGraze: [], goatStand: [], goatGraze: [], uaz: [], moto: [], tent: [], fedora: [], malgai: [], town: [], cheer: [], rider: [], uurga: [], rock: [], pebble: [], slab: [] };
  const put = (kind, x, z, yaw, scale = 1, color, dy = 0) => { items[kind].push({ x, y: height(x, z) + dy, z, yaw, scale, color }); };
  const shade = (x, z, radius, k = 0.55) => splat.stamp(x, z, radius, 2, k), wear = (x, z, radius, k = 0.9) => splat.stamp(x, z, radius, 1, k);

  // ---- people
  const person = (kind, x, z, yaw, dy) => put(kind, x, z, yaw + (r() - 0.5) * 0.7, 0.93 + r() * 0.14, pick(kind === 'town' || kind === 'cheer' ? TOWN : DEEL), dy);
  const crowd = (s0, s1, l0, l1, n) => { for (let i = 0; i < n; i++) { const p = spot(mix(s0, s1, r()), mix(l0, l1, r() ** 1.6)), kind = pick(['fedora', 'malgai', 'town', 'town', 'cheer', 'fedora']); person(kind, p.x, p.z, p.toRoad); shade(p.x, p.z, 0.8, 0.3); } };
  const rider = (x, z, yaw, uurga) => { const k = 0.98 + r() * 0.06, c = pick(COATS), y = height(x, z); items.horseStand.push({ x, y, z, yaw, scale: k, color: c }); items[uurga ? 'uurga' : 'rider'].push({ x, y, z, yaw, scale: k, color: pick(DEEL) }); shade(x, z, 1.6); };

  // ---- animals
  const herd = (kinds, x, z, radius, n, { yaw, spread = 6.28, scale = [0.9, 1.08], colors, gap = 1.6 } = {}) => {
    const at = [];
    for (let i = 0; i < n * 14 && at.length < n; i++) {
      const a = r() * 6.283, d = Math.sqrt(r()) * radius, px = x + Math.cos(a) * d * 1.4, pz = z + Math.sin(a) * d;
      if (!clear(px, pz, 15.5) || at.some(([q, w]) => (q - px) ** 2 + (w - pz) ** 2 < gap * gap)) continue;
      at.push([px, pz]); put(pick(kinds), px, pz, (yaw ?? r() * 6.283) + (r() - 0.5) * spread, mix(scale[0], scale[1], r()), pick(colors)); shade(px, pz, gap * 0.6, 0.35);
    }
  };
  const horses = (x, z, radius, n, o) => herd(['horseGraze', 'horseGraze', 'horseStand', 'horseWalk', 'horseLook', 'horseGraze'], x, z, radius, n, { colors: COATS, gap: 3.4, scale: [0.88, 1.04], spread: 2.4, ...o });
  const flock = (x, z, radius, n) => { herd(['sheepGraze', 'sheepGraze', 'sheepStand'], x, z, radius, n, { colors: ['#1a1310', '#3a2416', '#6b4a2c', '#8a7a66'], gap: 1.15, yaw: r() * 6, spread: 2.6 }); herd(['goatStand', 'goatGraze'], x, z, radius, Math.round(n * 0.16), { colors: ['#ffffff', '#d8d0c8', '#8a8078', '#ffe8d0'], gap: 1.3 }); };

  // ---- camps
  const smoke = [];
  const ger = (x, z, fire, k = 1) => { const yaw = (r() - 0.5) * 0.35; put('ger', x, z, yaw, k); shade(x, z, 5.2 * k, 0.8); wear(x, z - 4 * k, 5, 0.85); if (fire) smoke.push([x, height(x, z) + 3.7 * k, z]); };
  const corral = (x, z, w, d, yaw) => { // horse-high rail fence of peeled poles
    const c = Math.cos(yaw), s = Math.sin(yaw), P = (u, v) => [x + u * c + v * s, z - u * s + v * c], run = (a, q) => { const n = Math.max(1, Math.round(Math.hypot(q[0] - a[0], q[1] - a[1]) / 2.4)); for (let i = 0; i < n; i++) { const A = P(mix(a[0], q[0], i / n), mix(a[1], q[1], i / n)), B = P(mix(a[0], q[0], (i + 1) / n), mix(a[1], q[1], (i + 1) / n)), ya = height(...A), yb = height(...B), len = Math.hypot(B[0] - A[0], B[1] - A[1], yb - ya), ry = Math.atan2(-(B[1] - A[1]), B[0] - A[0]), rz = Math.asin((yb - ya) / len);
      add(solid, null, paint(cyl(0.075, 0.06, 1.75, A[0], ya + 0.62, A[1], 7, (r() - 0.5) * 0.08, 0, (r() - 0.5) * 0.08), '#6d5a43')); for (const h of [0.45, 0.85, 1.25]) { const g = new CylinderGeometry(0.045, 0.055, len + 0.35, 6).rotateZ(Math.PI / 2 + (r() - 0.5) * 0.03).rotateZ(rz).rotateY(ry).translate((A[0] + B[0]) / 2, (ya + yb) / 2 + h, (A[1] + B[1]) / 2); add(solid, null, paint(g, pick(['#8a745a', '#7a664e', '#97836a']))); } } };
    run([-w, -d], [w, -d]); run([w, -d], [w, d]); run([w, d], [-w, d]); run([-w, d], [-w, -d + 2.6]); for (let i = 0; i < 9; i++) wear(...P((r() - 0.5) * 1.6 * w, (r() - 0.5) * 1.6 * d), 7, 0.8);
  };
  const tie = (x, z, yaw) => { const y = height(x, z), m = new Object3D(); m.position.set(x, y, z); m.rotation.y = yaw; m.updateMatrix(); for (const u of [-2.6, 2.6]) add(solid, m.matrix, paint(cyl(0.07, 0.06, 2.4, u, 1.1, 0, 7), '#6d5a43')); add(solid, m.matrix, paint(cyl(0.012, 0.012, 5.2, 0, 2.05, 0, 5, 0, 0, Math.PI / 2), '#d8cdb0')); for (const [i, u] of [-1.7, 0.1, 1.6].entries()) { const X = x + Math.cos(yaw) * u, Z = z - Math.sin(yaw) * u; put('horseStand', X, Z - 0.0, yaw + Math.PI + (i - 1) * 0.12, 0.98, pick(COATS), 0); wear(X, Z, 3, 0.8); } };
  const uaz = (x, z, yaw, color) => { const n = 1.4, y0 = height(x + Math.sin(yaw) * n, z + Math.cos(yaw) * n), y1 = height(x - Math.sin(yaw) * n, z - Math.cos(yaw) * n), o = new Object3D(); o.position.set(x, (y0 + y1) / 2 - 0.03, z); o.rotation.order = 'YXZ'; o.rotation.set(Math.atan2(y1 - y0, 2 * n), yaw, 0); o.updateMatrix(); items.uaz.push({ matrix: o.matrix.clone(), color }); shade(x, z, 3.2, 0.9); };

  { // camp by the river, west of the straight
    const c = spot(480, 46);
    for (const [dx, dz, f, k] of [[0, 0, 1, 1.08], [9.5, 4, 0, 0.95], [-9, 5, 1, 1], [20, -2, 1, 1]]) ger(c.x + dx, c.z + dz, f, k);
    uaz(c.x - 13, c.z - 9, 2.2, '#8a9a86'); put('moto', c.x + 5, c.z - 6, 0.9, 1); shade(c.x + 5, c.z - 6, 1.6); tie(c.x - 24, c.z - 4, 0.3); person('malgai', c.x + 1.5, c.z - 5.2, Math.PI); person('fedora', c.x - 6.5, c.z - 2.5, 2.4); person('town', c.x + 6.2, c.z - 5.5, 4.4);
    corral(c.x + 34, c.z + 22, 13, 9, 0.3); flock(c.x + 34, c.z + 22, 7, 46); horses(300, 120, 26, 15); horses(c.x + 6, c.z + 74, 15, 9);
  }
  { const c = spot(1050, -40); horses(c.x, c.z, 24, 26, { yaw: 0.6 }); const q = spot(1000, -26); rider(q.x, q.z, 0.9, true); }
  { const c = spot(1230, 40); horses(c.x, c.z, 20, 14); }
  { // lone ger with a flock, below the ovoo
    const c = spot(2640, -37); ger(c.x, c.z, 1); ger(c.x - 9, c.z + 3, 0, 0.92); put('moto', c.x + 6, c.z - 3, 2.6, 1); shade(c.x + 6, c.z - 3, 1.6); person('fedora', c.x + 7.2, c.z - 4, 2);
    const q = spot(2490, -36); flock(q.x, q.z, 24, 95); const h = spot(2430, -20); rider(h.x, h.z, h.heading + 0.4, false); corral(c.x + 20, c.z - 16, 10, 8, -0.25);
  }
  horses(618, 300, 17, 11, { yaw: -1.9 }); horses(600, 190, 14, 8, { yaw: -2.4 });
  { // second camp on the right, doors to the road
    const c = spot(3530, -37);
    for (const [dx, dz, f, k] of [[0, 0, 1, 1.1], [-10, 3, 1, 1], [10.5, 2, 0, 0.95], [21, 7, 1, 1], [-22, 8, 0, 1]]) ger(c.x + dx, c.z + dz, f, k);
    uaz(c.x + 15, c.z - 9, 1.2, '#3e5f86'); uaz(c.x - 16, c.z - 7, -2.0, '#b9b4a4'); put('moto', c.x - 4.6, c.z - 6, 0.5, 1); shade(c.x - 4.6, c.z - 6, 1.6); tie(c.x + 30, c.z - 6, -0.2); person('malgai', c.x + 1, c.z - 6, 3.1); person('fedora', c.x - 6, c.z - 7, 1.2); person('malgai', c.x + 11, c.z - 5, 3.4);
    corral(c.x - 38, c.z + 14, 11, 9, 0.2); flock(c.x - 38, c.z + 14, 6, 34); const q = spot(3660, -36); flock(q.x, q.z, 17, 60);
  }
  { const c = spot(4430, -42); horses(c.x, c.z, 24, 20); const q = spot(4640, 36); flock(q.x, q.z, 22, 80); const h = spot(4600, 20); rider(h.x, h.z, h.heading + 1.2, true); }
  { const c = spot(5130, 36); ger(c.x, c.z, 1); put('moto', c.x - 5, c.z - 5, 1.9, 1); uaz(c.x + 8, c.z - 4, 2.7, '#7d8a6a'); corral(c.x + 6, c.z + 20, 12, 8, 0.1); horses(c.x + 6, c.z + 20, 5, 6); person('fedora', c.x - 6.2, c.z - 5.6, 1); }

  // ---- Naadam field at the start
  for (let i = 0; i < 9; i++) { const p = spot(-108 + i * 13, 27 + (i % 2) * 1.5); put('tent', p.x, p.z, (r() - 0.5) * 0.12 - 1.35, 1 + r() * 0.15); shade(p.x, p.z, 3.6, 0.8); wear(p.x, p.z, 8, 0.6); }
  for (let i = 0; i < 9; i++) { const p = spot(-120 + i * 16, 46 + (i % 3) * 4); ger(p.x, p.z, i % 3 === 0, 0.96 + r() * 0.1); }
  for (let i = 0; i < 6; i++) { const p = spot(40 + i * 15, -34 - (i % 2) * 5); ger(p.x, p.z, i % 2 === 0); }
  crowd(-118, -6, 14.6, 20, 120); crowd(8, 150, 14.6, 19, 95); crowd(6, 130, -14.6, -18.5, 85); crowd(5488, 5560, -14.8, -21, 90); crowd(5570, 5800, 14.8, 18, 40);
  for (let i = 0; i < 15; i++) { const p = spot(165 + i * 5.2, 17.5 + r() * 5); rider(p.x, p.z, p.toRoad + (r() - 0.5) * 0.8, i === 4); }
  for (let i = 0; i < 7; i++) { const p = spot(150 + i * 6, -18 - r() * 5); rider(p.x, p.z, p.toRoad + (r() - 0.5) * 0.8, false); }
  for (let i = 0; i < 6; i++) { const p = spot(5590 + i * 14, -30 - (i % 2) * 4); if (i % 2) ger(p.x, p.z, i === 1); else { put('tent', p.x, p.z, 0.4, 1.1); shade(p.x, p.z, 3.6, 0.8); } }
  uaz(...(({ x, z }) => [x, z])(spot(-70, 38)), 0.4, '#8a9a86'); uaz(...(({ x, z }) => [x, z])(spot(60, 25)), 2.9, '#c8c2b2');
  for (let s = -135; s < 170; s += 7) for (const l of [18, 25, 33, 42]) { const p = spot(s, l); wear(p.x, p.z, 9, 0.35); }
  startArch(kit, b); gantry(kit, b, 16); grandstand(kit, b, r, { front: '#174f9b', trim: '#d8a022' });
  for (let s = -172, i = 0; s < 176; s += 9.2, i++) for (const side of [1, -1]) signs.push(sign(atlas, 'ad' + ((i + (side > 0 ? 3 : 0)) % 8), 8.4, 0.72, at(kit.frame(s, side * (D.BARRIER_OFFSET - 0.012), 0.56, side > 0 ? -Math.PI / 2 : Math.PI / 2), 0, 0, 0)));
  { const list = []; for (let s = -150; s <= 172; s += 9.2) for (const side of [1, -1]) if (Math.abs(s - 0.4) > 5 && Math.abs(s - 16) > 3) list.push([s, side]); for (let k = 0; k < 18; k++) list.push([5600 + k * 14, k % 2 ? 1 : -1]); flags(kit, atlas, r, { spots: list }); }
  nationalFlags(kit, atlas, [...Array.from({ length: 6 }, (_, i) => spot(-128 + i * 50, 23)), ...Array.from({ length: 4 }, (_, i) => spot(22 + i * 34, -23)), spot(5505, -26), spot(5545, -24)]);

  // ---- corner signs and road signs
  cornerSigns(kit, b, CORNERS);
  for (const [s, side, name] of [[360, -1, 'road0'], [1980, -1, 'road1'], [3330, -1, 'road2'], [4980, -1, 'road3']]) { const m = kit.frame(s, side * 15.2, 0, 0, true); signs.push(sign(atlas, name, 4.2, 2.1, at(m, 0, 3.3, -0.05, 0, Math.PI, 0))); add(metal, m, paint(box(4.2, 2.1, 0.05, 0, 3.3, 0), '#8d9298'), paint(cyl(0.08, 0.08, 4.6, -1.4, 2.1, 0.07, 8), '#aaa'), paint(cyl(0.08, 0.08, 4.6, 1.4, 2.1, 0.07, 8), '#aaa')); }
  // white guide posts with a red band and stone cairns painted white, on the open stretches
  for (let s = 200; s < 5800; s += 24) for (const side of [1, -1]) { const m = kit.frame(s, side * 12.95, 0); add(solid, m, paint(box(0.13, 1.15, 0.09, 0, 0.5, 0), '#e6e2d8'), paint(box(0.135, 0.16, 0.095, 0, 0.86, 0), '#b3231b')); }

  // ---- ovoo on the crest: stone heap, poles, blue khadag
  {
    const c = spot(OVOO.s, OVOO.l), heap = (x, z, R, n) => { const y0 = height(x, z); for (let i = 0; i < n; i++) { const t = r() ** 0.8, a = r() * 6.283, d = R * (1 - t) * (0.85 + 0.2 * r()), k = (0.24 + 0.32 * r()) * Math.min(1, R / 3 + 0.35), X = x + Math.cos(a) * d, Z = z + Math.sin(a) * d, o = new Object3D(); o.position.set(X, mix(height(X, Z), y0 + R * 0.62, t ** 1.1), Z); o.rotation.set((r() - 0.5) * 1.1, r() * 6.3, (r() - 0.5) * 1.1); o.scale.set(k * 1.2, k * 0.85, k); o.updateMatrix(); items.pebble.push({ matrix: o.matrix.clone() }); } shade(x, z, R * 1.5, 0.9); };
    heap(c.x, c.z, 6.2, 1100); wear(c.x, c.z, 13, 0.7);
    { const y = height(c.x, c.z); add(solid, null, paint(cyl(5.4, 0.5, 3.6, c.x, y + 1.6, c.z, 18), '#6b6357')); }
    { const o = D.sample(OVOO.s); for (let i = 1; i <= 6; i++) for (const k of [-1, 1]) heap(c.x - o.nz * k * (6.6 + i * 2.7), c.z + o.nx * k * (6.6 + i * 2.7), 0.95, 30); } // six small cairns on each side, in line with the road
    const y = height(c.x, c.z), ties = [], poles = [[0, 0, 8.6, 0, 0], [0.6, 0.4, 7, 0.12, 0.1], [-0.7, 0.2, 7.2, -0.13, 0.08], [0.2, -0.7, 6.8, 0.05, -0.16], [-0.4, -0.6, 6.4, -0.1, -0.12], [1.0, -0.2, 6.1, 0.24, -0.05], [-1.1, -0.1, 6, -0.26, 0.02]];
    for (const [dx, dz, h, lx, lz] of poles) { add(solid, null, paint(cyl(0.06, 0.035, h, c.x + dx + lx * h / 2, y + 2.4 + h / 2, c.z + dz + lz * h / 2, 7, lz, 0, -lx), '#6b5238')); for (let i = 0; i < 26; i++) { const t = 0.10 + 0.86 * r() ** 0.8; ties.push([c.x + dx + lx * h * t, y + 2.4 + h * t, c.z + dz + lz * h * t, 1.2 + r() * 1.9]); } }
    khadag(kit, ties, r);
    { const p = spot(OVOO.s - 34, OVOO.l + 9); uaz(p.x, p.z, 1.3, '#8a9a86'); person('malgai', c.x + 1, c.z - 8.4, 0); person('fedora', c.x + 2.2, c.z - 8.7, -0.2); person('town', c.x - 7.2, c.z - 5.2, 1); }
  }
  // ---- standing stones
  { const c = spot(3995, -37); for (const [dx, dz, k, lean] of [[0, 0, 1.35, 0.04], [3.4, 1.2, 1.1, -0.07], [-3.6, 0.8, 1.2, 0.09], [7.0, 2.6, 0.85, 0.02], [-7.2, 2.4, 0.95, -0.12], [1.2, 5.4, 0.7, 0.3]]) { const x = c.x + dx, z = c.z + dz, o = new Object3D(); o.position.set(x, height(x, z) + 0.9 * k, z); o.rotation.set(lean, 0.3 + r() * 0.6, lean * 0.7); o.scale.set(0.42 * k, 1.75 * k, 0.24 * k); o.updateMatrix(); items.slab.push({ matrix: o.matrix.clone() }); shade(x, z, 1.8, 0.9); } }
  // ---- granite outcrops and loose stones
  const outcrop = (x, z, R, n) => { for (let i = 0; i < n; i++) { const a = r() * 6.283, d = R * r() ** 0.7, X = x + Math.cos(a) * d * 1.5, Z = z + Math.sin(a) * d, k = (0.5 + 2.6 * r() ** 2.2) * (1.25 - d / R * 0.7); if (nearest(X, Z).d < 15 + k * 1.4) continue; const o = new Object3D(); o.position.set(X, height(X, Z) + k * 0.12, Z); o.rotation.set((r() - 0.5) * 0.3, r() * 6.3, (r() - 0.5) * 0.3); o.scale.set(k * (0.9 + 0.5 * r()), k * (0.6 + r() * 0.6), k); o.updateMatrix(); items.rock.push({ matrix: o.matrix.clone() }); shade(X, Z, k * 1.7, 0.7); } };
  for (const [s, l, R, n] of [[1420, 48, 12, 22], [2030, -60, 14, 24], [2850, -36, 13, 26], [3060, -30, 11, 24], [3260, -34, 16, 38], [3290, 38, 10, 18], [3840, -46, 14, 26], [4120, 44, 13, 22], [4330, -34, 9, 14], [5270, -44, 12, 20]]) { const p = spot(s, l); outcrop(p.x, p.z, R, n); }
  for (let i = 0; i < 520; i++) { const s = r() * D.LENGTH, l = (r() < 0.5 ? 1 : -1) * (14.4 + r() ** 1.6 * 60), p = spot(s, l), k = 0.10 + 0.32 * r() ** 3; if (Math.min(s, D.LENGTH - s) < 200 || !clear(p.x, p.z, 14)) continue; put('pebble', p.x, p.z, r() * 6.3, k, undefined, k * 0.1); }

  powerLine(kit, b, r);
  smokeColumns(kit, smoke, r);
  jeepTracks(kit, [
    [spot(420, 13.5), spot(440, 30), spot(465, 50), spot(520, 62), { x: 160, z: 160 }, { x: 250, z: 330 }, { x: 230, z: 560 }, { x: 330, z: 760 }, { x: 560, z: 860 }],
    [spot(1000, -13.5), spot(1030, -34), { x: -90, z: 640 }, { x: -170, z: 760 }, { x: -150, z: 960 }, { x: 20, z: 1120 }],
    [spot(2180, -13.5), spot(2205, -30), spot(2250, -27), spot(2330, -40), { x: 980, z: 1010 }, { x: 1090, z: 1130 }],
    [spot(2600, -13.5), spot(2625, -34), spot(2650, -46), { x: 990, z: 430 }, { x: 1080, z: 260 }, { x: 1200, z: 120 }],
    [spot(3440, -13.5), spot(3480, -30), spot(3530, -38), spot(3600, -40), { x: 1080, z: -60 }, { x: 1180, z: 60 }, { x: 1330, z: 160 }],
    [spot(5080, 13.5), spot(5110, 28), spot(5140, 38), { x: 520, z: -640 }, { x: 420, z: -560 }, { x: 180, z: -420 }, { x: 90, z: -330 }, spot(5985, 34)],
  ]);
  b.finish();

  // ---- instances
  const people = personMaterial(), painted = paintedMaterial('painted'), far = (g, n) => [{ geometry: g, far: n }];
  createScatter(kit, { items: items.ger, material: gerMaterial(), lods: [{ geometry: gerGeometry(0), far: 95 }, { geometry: gerGeometry(1), far: 1600 }] });
  createScatter(kit, { items: items.tent, material: paintedMaterial('tent'), lods: far(tentGeometry(), 1200) });
  for (const k of ['fedora', 'malgai', 'town', 'cheer']) createScatter(kit, { items: items[k], material: people, lods: far(personGeometry(k), 260) });
  createScatter(kit, { items: items.rider, material: people, lods: far(riderGeometry(false), 420) }); createScatter(kit, { items: items.uurga, material: people, lods: far(riderGeometry(true), 420) });
  for (const k of ['horseStand', 'horseGraze', 'horseWalk', 'horseLook']) createScatter(kit, { items: items[k], material: M.materials.horse, lods: [{ geometry: M[k], far: 55 }, { geometry: M[k + 'Far'], far: 700 }] });
  for (const k of ['sheepStand', 'sheepGraze']) createScatter(kit, { items: items[k], material: M.materials.sheep, lods: [{ geometry: M[k], far: 38 }, { geometry: M.sheepFar, far: 420 }] });
  for (const k of ['goatStand', 'goatGraze']) createScatter(kit, { items: items[k], material: M.materials.goat, lods: [{ geometry: M[k], far: 30 }, { geometry: M.goatFar, far: 380 }] });
  createScatter(kit, { items: items.uaz, material: M.materials.car, lods: [{ geometry: M.uaz, far: 70 }, { geometry: M.uazFar, far: 600 }] });
  createScatter(kit, { items: items.moto, material: M.materials.bike, lods: far(M.moto, 150) });
  const big = rockGeometry(3, 9), small = rockGeometry(1, 4);
  createScatter(kit, { items: items.rock, material: stone, lods: [{ geometry: big, far: 130 }, { geometry: rockGeometry(2, 9), far: 1200 }] });
  createScatter(kit, { items: items.pebble, material: stone, lods: far(small, 320) });
  createScatter(kit, { items: items.slab, material: stone, lods: far(rockGeometry(3, 31, { flat: 1, rough: 0.5 }), 900) });
  drift(kit, { count: 700, size: 0.007, color: [1.5, 1.35, 1.05], velocity: [-3.2, 0.12, 1.6], density: '0.55' }); // seeds of the feather grass on the wind
  return { items };
}

/** Festival gate: blue pillars with gold ornaments and an upturned beam. */
function startArch(kit, b) {
  const m = kit.frame(0.4, 0), { solid, signs, add, atlas } = b, blue = '#1b54a8', gold = '#d79a1c', red = '#b3261e', white = '#efe9dc';
  for (const s of [-1, 1]) {
    add(solid, m, paint(box(2.3, 0.7, 2.3, s * 14.9, 0.2, 0), '#8d8778'), paint(box(1.5, 8.2, 1.5, s * 14.9, 4.5, 0), blue));
    for (const y of [0.85, 3.4, 6.0, 8.3]) add(solid, m, paint(box(1.72, 0.34, 1.72, s * 14.9, y, 0), gold), paint(box(1.62, 0.14, 1.62, s * 14.9, y + 0.26, 0), red));
    for (const y of [2.1, 4.7, 7.15]) for (const f of [-1, 1]) signs.push(sign(atlas, 'ulzii', 1.1, 1.1, at(m, s * 14.9, y, f * 0.765, 0, f < 0 ? Math.PI : 0, 0)));
  }
  add(solid, m, paint(box(31.6, 2.5, 0.9, 0, 9.75, 0), blue), paint(box(31.9, 0.22, 1.05, 0, 8.52, 0), gold), paint(box(31.9, 0.22, 1.05, 0, 10.98, 0), gold));
  add(solid, m, paint(box(20, 0.5, 0.8, 0, 11.3, 0), red), paint(box(20.2, 0.14, 0.95, 0, 11.6, 0), gold), paint(box(11, 0.5, 0.7, 0, 11.9, 0), blue), paint(box(11.2, 0.14, 0.85, 0, 12.2, 0), gold)); // stepped cornice
  add(solid, m, paint(cyl(2.05, 2.05, 0.7, 0, 13.0, 0, 40, Math.PI / 2), gold), paint(cyl(1.85, 1.85, 0.8, 0, 13.0, 0, 40, Math.PI / 2), white));
  for (const f of [-1, 1]) signs.push(sign(atlas, 'ulzii', 2.1, 2.1, at(m, 0, 13.0, f * 0.42, 0, f < 0 ? Math.PI : 0, 0)));
  for (const f of [-1, 1]) signs.push(sign(atlas, 'title', 26, 2.2, at(m, 0, 9.75, f * 0.47, 0, f < 0 ? Math.PI : 0, 0)));
}

/** National flags on tall poles. */
function nationalFlags(kit, atlas, list) {
  const g = new PlaneGeometry(3.6, 1.8, 14, 4).translate(1.85, 0, 0), uv = g.attributes.uv, [u, v, w, h] = atlas.cells.mongol; for (let i = 0; i < uv.count; i++) uv.setXY(i, u + uv.getX(i) * w, v + uv.getY(i) * h);
  const wind = 2.67, cloth = new InstancedMesh(g, patch(new MeshStandardMaterial({ map: atlas.tex, roughness: 0.75, side: DoubleSide }), 'nation', { vBegin: 'float fx = position.x, fp = instanceMatrix[3].z * 0.31; transformed.z += fx * (sin(uTime * 4.2 + fp - fx * 2.1) * 0.10 + sin(uTime * 2.3 + fp - fx * 0.9 + position.y) * 0.08); transformed.y -= fx * fx * 0.028;' }), list.length);
  const poles = new InstancedMesh(new CylinderGeometry(0.05, 0.09, 11, 8).translate(0, 5.5, 0), patch(new MeshStandardMaterial({ color: 0xd8d8d4, roughness: 0.35, metalness: 0.5 }), 'poles'), list.length), o = new Object3D();
  list.forEach((p, i) => { o.position.set(p.x, p.y, p.z); o.rotation.set(0, 0, 0); o.updateMatrix(); poles.setMatrixAt(i, o.matrix); o.position.y += 9.95; o.rotation.y = wind; o.updateMatrix(); cloth.setMatrixAt(i, o.matrix); });
  cloth.castShadow = cloth.receiveShadow = poles.castShadow = true; cloth.frustumCulled = poles.frustumCulled = false; kit.root.add(cloth, poles);
}

/** Ceremonial scarves, mostly sky blue, tied to the ovoo poles. */
function khadag(kit, ties, r) {
  const n = ties.length, g = new PlaneGeometry(1, 0.17, 10, 1).translate(0.5, 0, 0), o = new Object3D(), c = new Color();
  const mesh = new InstancedMesh(g, patch(new MeshStandardMaterial({ roughness: 0.55, side: DoubleSide }), 'khadag', {
    vBegin: 'float kx = position.x, kp = instanceMatrix[3].y * 9.0 + instanceMatrix[3].x * 5.0; transformed.y -= kx * kx * 0.7; transformed.z += kx * (sin(uTime * 5.5 + kp - kx * 5.0) * 0.16 + sin(uTime * 2.7 + kp) * 0.16); transformed.y += kx * sin(uTime * 4.0 + kp - kx * 4.0) * 0.10;',
    fEmissive: 'totalEmissiveRadiance += diffuseColor.rgb * 0.22;',
  }), n);
  ties.forEach(([x, y, z, len], i) => { o.position.set(x, y, z); o.rotation.set((r() - 0.5) * 0.8, 2.67 + (r() - 0.5) * 1.1, -0.35 * r()); o.scale.set(len, 1, len); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix); const k = r(); mesh.setColorAt(i, c.set(k < 0.82 ? '#1f7fe0' : k < 0.9 ? '#f2ede0' : k < 0.95 ? '#e8b52a' : '#2f9a58')); });
  mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false; kit.root.add(mesh);
}

/** Wooden 35 kV line that crosses the circuit twice. */
function powerLine(kit, { solid, metal, add }, r) {
  const wires = [], A = [-820, 1325], B = [1760, -94], L = Math.hypot(B[0] - A[0], B[1] - A[1]), n = Math.round(L / 62), dx = (B[0] - A[0]) / L, dz = (B[1] - A[1]) / L, yaw = Math.atan2(dx, dz); let prev = null;
  for (let i = 0; i <= n; i++) {
    let k = i / n * L, x = A[0] + dx * k, z = A[1] + dz * k; if (kit.nearest(x, z).d < 17) { k += 20; x = A[0] + dx * k; z = A[1] + dz * k; }
    const o = new Object3D(); o.position.set(x, kit.height(x, z), z); o.rotation.y = yaw; o.updateMatrix(); const m = o.matrix, wood = '#5f4c39';
    for (const s of [-1, 1]) add(solid, m, paint(cyl(0.17, 0.12, 11.6, s * 1.5, 5, 0, 8, 0, 0, s * 0.035), wood)); add(solid, m, paint(box(6.2, 0.2, 0.2, 0, 10.2, 0), wood), paint(cyl(0.05, 0.05, 6.6, 0, 7.2, 0, 5, 0, 0, 0.5), wood), paint(cyl(0.05, 0.05, 6.6, 0, 7.2, 0, 5, 0, 0, -0.5), wood));
    for (const u of [-2.8, 0, 2.8]) add(solid, m, paint(cyl(0.07, 0.07, 0.5, u, 9.85, 0, 7), '#6f8f8a'));
    const top = [-2.8, 0, 2.8].map((u) => new Vector3(u, 9.6, 0).applyMatrix4(m)); if (prev) top.forEach((q, j) => wires.push([prev[j], q])); prev = top;
  }
  const pos = [], idx = [];
  for (const [a, q] of wires) for (let i = 0; i <= 12; i++) { const t = i / 12, p = a.clone().lerp(q, t), o = pos.length / 3; p.y -= 4 * 1.1 * t * (1 - t); pos.push(p.x, p.y + 0.016, p.z, p.x, p.y - 0.016, p.z); if (i < 12) idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setIndex(idx); g.computeVertexNormals(); kit.root.add(new Mesh(g, new MeshStandardMaterial({ color: 0x17181b, roughness: 0.8, side: DoubleSide })));
}

/** Thin smoke from the stove pipes: soft billboards that rise, lean with the wind and thin out. */
function smokeColumns(kit, list, r) {
  const N = 64, n = list.length * N, g = new InstancedBufferGeometry(), at4 = new Float32Array(n * 4), seed = new Float32Array(n);
  list.forEach(([x, y, z], i) => { const w = r(); for (let k = 0; k < N; k++) { at4.set([x, y, z, (k + r() * 0.6) / N], (i * N + k) * 4); seed[i * N + k] = w + r() * 0.2; } });
  g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('at', new InstancedBufferAttribute(at4, 4)); g.setAttribute('seed', new InstancedBufferAttribute(seed, 1)); g.instanceCount = n;
  const m = new Mesh(g, new ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uTime: shared.uTime, grain: shared.grain },
    vertexShader: `attribute vec4 at; attribute float seed; uniform float uTime; varying vec2 vQ; varying float vA, vS; varying vec3 vP;
      void main() { float t = fract(at.w + uTime * 0.045), h = t * 15.0; vec3 p = at.xyz + vec3(-0.55 * h * (0.4 + t), h * (1.0 - 0.35 * t), 0.28 * h * (0.4 + t)) + vec3(sin(h * 0.5 + seed * 40.0 - uTime * 0.3), 0.0, cos(h * 0.43 + seed * 23.0 - uTime * 0.27)) * h * 0.05;
        float s = 0.13 + 1.5 * t; vec4 v = viewMatrix * vec4(p, 1.0); v.xy += position.xy * s; vQ = position.xy; vS = at.w * 7.0 + seed; vA = smoothstep(0.0, 0.05, t) * pow(1.0 - t, 1.5) * 0.17; vP = p; gl_Position = projectionMatrix * v; }`,
    fragmentShader: NOISE + `varying vec2 vQ; varying float vA, vS; varying vec3 vP;
      void main() { float d = length(vQ), n = vnoise(vQ * 1.8 + vS * 31.0) * 0.7 + vnoise(vQ * 4.3 + vS * 13.0) * 0.3; float a = smoothstep(1.0, 0.1, d + (n - 0.5) * 0.8) * vA; if (a < 0.004) discard;
        vec3 dir = vP - cameraPosition; float back = pow(max(dot(normalize(dir), vec3(0.9156, 0.2241, -0.3333)), 0.0), 6.0); vec3 c = mix(vec3(0.60, 0.60, 0.64), vec3(1.5, 1.2, 0.85), back * 0.7 + 0.12);
        float f = 1.0 - exp(-pow(length(dir) * 0.00023, 2.0)); gl_FragColor = vec4(mix(c, ${haze('dir')}, f), a); }`,
  }));
  m.frustumCulled = false; m.renderOrder = 9; kit.root.add(m);
}

/** Wheel ruts across the grass, as a ribbon on the ground. Catmull-Rom through the points. */
function jeepTracks(kit, list) {
  const pos = [], uv = [], idx = [], cat = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3), U = [-1, -0.62, -0.3, 0, 0.3, 0.62, 1];
  for (const p of list) {
    const line = []; for (let i = 0; i < p.length - 1; i++) { const q = [-1, 0, 1, 2].map((k) => p[Math.max(0, Math.min(p.length - 1, i + k))]), n = Math.ceil(Math.hypot(q[2].x - q[1].x, q[2].z - q[1].z) / 2.2); for (let j = 0; j < n; j++) line.push([cat(...q.map((v) => v.x), j / n), cat(...q.map((v) => v.z), j / n)]); }
    let s = 0;
    line.forEach(([x, z], i) => {
      const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l, o = pos.length / 3; s += l / 2;
      for (const u of U) { const X = x + nx * u * 1.9, Z = z + nz * u * 1.9; pos.push(X, kit.height(X, Z) + 0.035, Z); uv.push(u, s); }
      if (i % 2 === 0) kit.splat.stamp(x, z, 3.4, 1, 0.5);
      if (i < line.length - 1) for (let k = 0; k < U.length - 1; k++) { const c = o + k, d = c + U.length; idx.push(c, c + 1, d, c + 1, d + 1, d); }
    });
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); g.setIndex(idx); g.computeVertexNormals();
  { const n = g.attributes.normal.array; for (let i = 0; i < n.length; i += 3) if (n[i + 1] < 0) { n[i] *= -1; n[i + 1] *= -1; n[i + 2] *= -1; } }
  const m = new Mesh(g, patch(new MeshStandardMaterial({ color: 0xffffff, roughness: 1, transparent: true, depthWrite: false, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }), 'ruts', {
    vPars: 'varying vec2 vR;', vBegin: 'vR = uv;', fPars: NOISE + 'varying vec2 vR;',
    fColor: `float rn = vnoise(vW.xz * 1.3) * 0.6 + vnoise(vW.xz * 4.7) * 0.4, rut = smoothstep(0.24, 0.06, abs(abs(vR.x) - 0.42 + (rn - 0.5) * 0.10));
      diffuseColor.rgb = mix(vec3(0.27, 0.205, 0.125), vec3(0.36, 0.285, 0.18), rn); diffuseColor.a = rut * (0.55 + 0.6 * rn) * smoothstep(1.0, 0.8, abs(vR.x));` + HAZE_FOG,
  }));
  m.receiveShadow = true; m.renderOrder = 4.5; kit.root.add(m);
}
