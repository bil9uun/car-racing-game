// Puts the city together: blocks, signs, street furniture, tunnel, arcade, bridges, rail line, landmark, and all light pools.
import {
  AdditiveBlending, BoxGeometry, BufferAttribute, Color, CylinderGeometry, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D,
  ShaderMaterial, SphereGeometry, TorusGeometry,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as D from '../../../track/trackData.js';
import { extrude, merge } from '../../../track/trackVisual.js';
import { NOISE, random, shared } from '../../lib.js';
import { gantry, grandstand } from '../../parts.js';
import { at, box, createBatch, cyl, paint, T } from '../../shapes.js';
import { CROSS, TUNNEL } from './barriers.js';
import { createBuildings, layout, SHOP_H } from './buildings.js';
import { bakeGlow, carsOnly, createCarLights, createMirror, lit } from './light.js';
import { COLUMN_COLORS, createSigns, glowSign, screen, screenMaterial, SHOPS, signMaterial } from './signs.js';

const ARCADE = { from: 3070, to: 3190 }, BRIDGES = [545, 1475, 2420, 3440], GANTRIES = [[440, 1], [1120, -1], [1770, 1], [2900, -1], [3590, 1]];
const RAIL = { x0: 250, z0: -1500, x1: 250, z1: 1500, y: 9.4, width: 8.6 }, HIGHWAY = { x0: -1200, z0: 540, x1: 1800, z1: -660, y: 17.5, width: 15 };
const LANDMARK = { x: -18, z: 1000 }, WARM = '#ffe0ba', NEUTRAL = '#fff3e6';

export async function build(kit) {
  const { root, frame, P, COUNT } = kit, r = random(42), between = (s, a, b) => s > a && s < b;
  const inTunnel = (s) => between(D.wrap(s), TUNNEL.from - 4, TUNNEL.to + 4), inArcade = (s) => between(D.wrap(s), ARCADE.from - 4, ARCADE.to + 4);
  const strip = ({ x0, z0, x1, z1, width }) => ({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, yaw: Math.atan2(x1 - x0, z1 - z0), w: width + 5, d: Math.hypot(x1 - x0, z1 - z0) });
  const stand = D.sample(-32);
  const plan = layout(kit, [strip(RAIL), strip(HIGHWAY), { x: LANDMARK.x, z: LANDMARK.z, yaw: 0, w: 90, d: 90 }, { x: -4, z: 700, yaw: 0, w: 44, d: 640 },
    { x: stand.x - stand.nx * 22, z: stand.z - stand.nz * 22, yaw: stand.heading, w: 16, d: 66 }], (s) => false);
  const atlas = createSigns(kit), batch = createBatch(kit, atlas), { solid, metal, add } = batch;
  const signs = [], screens = [], lampsBox = [], pools = [], glints = [], lamps = [];
  const lamp = (m, w, h, d, x, y, z, color, power) => { const g = paint(box(w, h, d, x, y, z), color, m), c = g.attributes.color; for (let i = 0; i < c.array.length; i++) c.array[i] *= power; lampsBox.push(g); };
  const world = (m, x, y, z) => { const e = T(0, 0, 0); e.multiplyMatrices(m, T(x, y, z)); return e.elements.slice(12, 15); };
  const pool = (x, z, radius, color, power, yaw, stretch) => pools.push({ x, z, r: radius, color, power, yaw, stretch });
  await createBuildings(kit, plan);

  // ---- shop fronts, signs and screens on the facades along the road
  plan.fronts.forEach((b, i) => {
    const f = -b.side, m = T(b.x, b.y, b.z, 0, b.yaw, 0), out = f * b.w / 2, turn = f * Math.PI / 2, n = Math.max(1, Math.floor(b.d / 6.2 + 0.35)), cw = b.d / n, p = D.sample(b.s), dark = inTunnel(b.s);
    const face = (y, z, off = 0.12) => at(m, out + f * off, y, z, 0, turn, 0);
    for (let k = 0; k < n; k++) if (r() < 0.86) { const z = (k - (n - 1) / 2) * cw, id = Math.floor(r() * SHOPS.length); signs.push(glowSign(atlas, 'shop' + id, cw * 0.9, 0.92, face(3.78, z, 0.2), 0.75 + r() * 0.75)); add(solid, m, paint(box(0.18, 1.0, cw * 0.92, out + f * 0.1, 3.78, z), '#1c1d20')); if (r() < 0.32) add(solid, m, paint(box(1.3, 0.07, cw * 0.86, out + f * 0.66, 3.12, z, 0, 0, -f * 0.28), ['#7c1a18', '#1d3b2f', '#c9b48a', '#20304f'][Math.floor(r() * 4)])); }
    if (!dark) pool(p.x + p.nx * b.side * 17, p.z + p.nz * b.side * 17, 10, r() < 0.5 ? '#ffd9ae' : '#e9f2ff', 1.5, b.yaw, Math.max(0.8, b.d / 15));
    if (dark) return;
    // Columns of signs stand out from the wall, towards the drivers.
    const levels = Math.min(3, Math.floor((b.h - SHOP_H - 1) / 6.4));
    for (const end of r() < 0.55 ? [1] : r() < 0.7 ? [-1] : [1, -1]) if (levels > 0 && r() < 0.9) {
      const z = end * (b.d / 2 - 0.9), w = 1.15 + r() * 0.35; let y = SHOP_H + 0.7;
      for (let k = 0, q = 1 + Math.floor(r() * levels); k < q; k++) {
        const id = Math.floor(r() * 20), h = w * 4.4; if (y + h > b.h) break;
        for (const back of [0, Math.PI]) signs.push(glowSign(atlas, 'col' + id, w, h, at(m, out + f * (w / 2 + 0.35), y + h / 2, z + (back ? -0.13 : 0.13), 0, back, 0), 1.0 + r() * 0.9));
        add(solid, m, paint(box(w + 0.08, h + 0.08, 0.24, out + f * (w / 2 + 0.35), y + h / 2, z), '#17181b')); add(metal, m, paint(box(0.4, 0.08, 0.08, out + f * 0.18, y + h * 0.8, z), '#666'), paint(box(0.4, 0.08, 0.08, out + f * 0.18, y + h * 0.2, z), '#666'));
        if (!k) { const [x, , zz] = world(m, out + f * 3, 0, z); pool(x, zz, 8.5, COLUMN_COLORS[id], 1.0); }
        y += h + 0.3;
      }
    }
    const k = r();
    if (k < 0.13 && b.d > 11 && b.h > 21) { const w = b.d * 0.82, h = Math.min(w * 0.6, b.h - 13), y = SHOP_H + 7 + h / 2; screens.push(screen(w, h, face(y, 0, 0.32), r())); add(solid, m, paint(box(0.4, h + 0.5, w + 0.5, out + f * 0.1, y, 0), '#101114')); pool(p.x + p.nx * b.side * 13, p.z + p.nz * b.side * 13, 17, ['#6f8dff', '#ff7fb8', '#7fe6ff'][i % 3], 1.1); }
    else if (k < 0.34 && b.d > 9) { const w = Math.min(b.d * 0.9, 13), h = w * 0.545, y = b.h + 1.6 + h / 2; for (const back of [0, 1]) signs.push(glowSign(atlas, 'ad' + (i % 8), w, h, at(m, out - f * (1.2 + back * 0.5), y, 0, 0, turn + back * Math.PI, 0), 1.15)); add(solid, m, paint(box(0.4, h + 0.3, w + 0.3, out - f * 1.45, y, 0), '#15161a')); for (const z of [-0.35, 0, 0.35]) add(metal, m, paint(box(0.18, 1.8, 0.18, out - f * 1.6, b.h + 0.9, z * w), '#55585c'), paint(box(0.12, h, 0.12, out - f * 2.6, b.h + h / 2, z * w, 0, 0, f * 0.35), '#55585c')); }
  });
  for (const b of plan.back) if (b.h > 105) { const y = b.y + b.h + 5.6; for (const [u, v] of [[-1, -1], [1, 1]]) glints.push({ x: b.x + u * b.w * 0.3, y, z: b.z + v * b.d * 0.3, size: 7, color: '#ff2414', power: 1.6, blink: r() }); }

  // ---- side streets
  plan.streets.forEach(({ s, side }, i) => {
    const p = D.sample(s), dx = p.nx * side, dz = p.nz * side, m = frame(s, 0), lane = [];
    for (let d = 14; d < 150; d += 4) { const x = p.x + dx * d, z = p.z + dz * d; if (d > 24 && kit.nearest(x, z).d < 22) break; kit.splat.stamp(x, z, 8.5, 0, 1); lane.push(d); }
    const end = lane.at(-1) ?? 0;
    for (let d = 28; d < end; d += 26) { const x = p.x + dx * d, z = p.z + dz * d; pool(x, z, 17, NEUTRAL, 2.0); const k = d % 52 ? 5.6 : -5.6; add(metal, m, paint(cyl(0.08, 0.06, 7, side * d, 3.5, k, 6), '#50545a')); lamp(m, 1.1, 0.1, 0.36, side * d, 7, k * 0.8, NEUTRAL, 14); glints.push({ x: x + p.tx * k * 0.8, y: p.y + 6.9, z: z + p.tz * k * 0.8, size: 4, color: NEUTRAL, power: 0.8 }); }
    // Queues waiting at the closed junction.
    for (let k = 0; k < 4; k++) { const d = 32 + k * 9 + r() * 3, away = k % 2, l = away ? -2.4 : 2.4; if (d > end) break; for (const e of [-0.65, 0.65]) glints.push({ x: p.x + dx * d + p.tx * (l + e), y: p.y + 0.72, z: p.z + dz * d + p.tz * (l + e), size: away ? 0.9 : 1.5, color: away ? '#ff1a10' : '#fff1d8', power: away ? 2 : 2.6 }); add(solid, m, paint(box(4.3, 0.75, 1.75, side * (d + (away ? 2.1 : 2.1)), 0.72, l), ['#15171b', '#6b6e73', '#2c1214', '#c5c7c9'][k]), paint(box(2.3, 0.6, 1.5, side * (d + 2.3), 1.32, l), '#0a0b0d')); }
    for (let k = -5; k <= 5; k++) add(solid, m, paint(box(2.6, 0.02, 0.45, side * 15.4, 0.02, k * 1.0), '#b9b9b4'));
    // Signals over the main road: green for the race, red for the side street.
    if (inTunnel(s) || inArcade(s)) return;
    if (i < 16) CROSS.value[i] = D.deltaS(0, s + 9);
    const g = frame(s + 4, side * 13.9); add(metal, g, paint(cyl(0.13, 0.1, 6.4, 0, 3.2, 0, 8), '#8f9499'), paint(box(7.4, 0.1, 0.1, -side * 3.6, 6.1, 0), '#8f9499')); add(solid, g, paint(box(1.3, 0.46, 0.24, -side * 6.6, 6.1, 0), '#1a1c1f'), paint(box(0.42, 0.95, 0.24, 0.3, 2.9, 0), '#1a1c1f'));
    for (const [k, c, w] of [[-1, '#1aff9a', 7], [0, '#3a2a08', 0.6], [1, '#3a0a08', 0.6]]) { const d = paint(cyl(0.155, 0.155, 0.04, -side * 6.6 - k * 0.4, 6.1, -0.13, 14, Math.PI / 2), c, g), a = d.attributes.color.array; for (let q = 0; q < a.length; q++) a[q] *= w; lampsBox.push(d); }
    const [x, y, z] = world(g, -side * 6.6 + 0.4, 6.1, -0.3); glints.push({ x, y, z, size: 2.2, color: '#1aff9a', power: 0.9 });
  });

  // ---- street lamps
  for (let i = 0, s = 14; s < D.LENGTH - 8; s += 29, i++) {
    if (inTunnel(s) || inArcade(s)) continue;
    const side = i % 2 ? 1 : -1, m = frame(s, side * 13.7), p = D.sample(s), color = noise1(s) > 0.5 ? WARM : NEUTRAL, h = 9.4;
    add(metal, m, paint(cyl(0.13, 0.075, h, 0, h / 2, 0, 8), '#4a4e54'), paint(cyl(0.2, 0.17, 0.9, 0, 0.45, 0, 8), '#3c4046'), paint(box(4.4, 0.08, 0.1, -side * 2.1, h + 0.12, 0, 0, 0, -side * 0.05), '#4a4e54'), paint(box(1.15, 0.12, 0.42, -side * 4.2, h + 0.24, 0), '#3a3d42'));
    lamp(m, 1.0, 0.05, 0.34, -side * 4.2, h + 0.15, 0, color, 34);
    const [x, y, z] = world(m, -side * 4.2, h, 0); lamps.push({ s, x, y, z, color }); glints.push({ x, y, z, size: 5.5, color, power: 0.95 }); pool(x, z, 21, color, 6.6);
    if (i % 3 === 0) { add(metal, m, paint(box(0.9, 0.06, 0.06, side * 0.1, 5.2, 0), '#4a4e54')); for (const k of [-1, 1]) add(solid, m, paint(box(0.62, 1.9, 0.03, k * 0.42, 4.2, 0), k > 0 ? '#c7322b' : '#e9e2d2')); } // street banners
  }

  // ---- tunnel
  {
    const a = Math.round(TUNNEL.from / D.STEP), b = Math.round(TUNNEL.to / D.STEP), one = (list, side) => extrude(kit, list, a, b, side, { uLength: 3 });
    const lining = lit(new MeshStandardMaterial({ map: await kit.texture('city/tiles_d.webp'), normalMap: await kit.texture('city/tiles_n.webp', { srgb: false }), roughness: 0.35, side: DoubleSide }), 'lining', {
      up: 40, fColor: 'float tv = vMapUv.y * 3.0; diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.33))) * 1.9 * vec3(1.0, 0.97, 0.9), vec3(0.10), step(5.2, tv)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.09, 0.03), step(2.55, tv) * step(tv, 2.85));',
    });
    root.add(merge([1, -1].flatMap((side) => [one([[13.3, 0, 0], [13.3, 5.2, 5.2 / 3], [13.3, 5.2, 5.2 / 3], [11.2, 6.3, 2.5], [11.2, 6.3, 2.5], [0, 6.3, 6]], side)]), lining));
    const shell = lit(new MeshStandardMaterial({ map: await kit.texture('city/concrete_d.webp'), roughness: 0.85, color: 0xb8b6b0 }), 'shell');
    root.add(merge([1, -1].map((side) => one([[0, 8.3, 0], [15.4, 8.3, 5], [15.4, 8.3, 5], [15.4, 9.2, 5.3], [15.4, 9.2, 5.3], [15.8, 9.2, 5.4], [15.8, 9.2, 5.4], [15.8, -1, 8.8]], side)), shell));
    for (let s = TUNNEL.from + 4; s < TUNNEL.to - 2; s += 7) { const m = frame(s, 0), p = D.sample(s); for (const x of [-4.4, 4.4]) lamp(m, 0.34, 0.06, 4.6, x, 6.16, 0, '#fff0d6', 9); pool(p.x, p.z, 15, '#fff0da', 1.9); }
    for (let s = TUNNEL.from + 14, k = 0; s < TUNNEL.to; s += 28, k++) { const q = world(frame(s, 0), k % 2 ? 4 : -4, 5.6, 0); lamps.push({ s, x: q[0], y: q[1], z: q[2], color: '#ffeacb', reach: 48 }); }
    for (let s = TUNNEL.from + 45; s < TUNNEL.to; s += 60) { const m = frame(s, 0); for (const x of [-1.5, 1.5]) add(metal, m, paint(cyl(0.42, 0.42, 3, x, 5.45, 0, 18, Math.PI / 2), '#8b9096')); for (const side of [1, -1]) signs.push(glowSign(atlas, 'exit', 1.4, 0.7, at(m, side * 13.1, 3.4, 0, 0, -side * Math.PI / 2, 0), 1.6)); }
    for (const [s, dir] of [[TUNNEL.from, -1], [TUNNEL.to, 1]]) { // portals
      const m = frame(s, 0); add(solid, m, paint(box(33, 3.9, 1.1, 0, 8.2, dir * 0.4), '#7f7d77')); for (const x of [-1, 1]) add(solid, m, paint(box(3.4, 9.6, 1.1, x * 14.8, 4, dir * 0.4), '#7f7d77'));
      signs.push(glowSign(atlas, 'tunnel', 14, 1.6, at(m, 0, 8.6, dir * 1.0, 0, dir < 0 ? Math.PI : 0, 0), 1.5)); lamp(m, 26.4, 0.09, 0.09, 0, 6.36, dir * 0.98, '#ff7a30', 5); for (const x of [-1, 1]) lamp(m, 0.09, 5.2, 0.09, x * 13.2, 3.7, dir * 0.98, '#ff7a30', 5);
    }
  }
  // ---- covered arcade: a glazed barrel roof over the road
  {
    const a = Math.round(ARCADE.from / D.STEP), b = Math.round(ARCADE.to / D.STEP), arc = Array.from({ length: 11 }, (_, i) => { const t = Math.PI / 2 * i / 10; return [15.6 * Math.cos(t), 8.4 + 4.4 * Math.sin(t), i]; });
    const glass = lit(new MeshStandardMaterial({ color: 0x9fb4c0, roughness: 0.2, transparent: true, opacity: 0.32, depthWrite: false, side: DoubleSide }), 'canopy', { fEmissive: 'float gb = step(0.94, fract(vUv1.y)) + step(0.97, fract(vUv1.x)); totalEmissiveRadiance += vec3(0.10, 0.075, 0.05); diffuseColor.a = mix(0.30, 0.95, min(1.0, gb)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.06), min(1.0, gb));', vPars: 'varying vec2 vUv1;', vBegin: 'vUv1 = uv;', fPars: 'varying vec2 vUv1;' });
    const roof = merge([1, -1].map((side) => extrude(kit, arc.slice().reverse(), a, b, side, { uLength: 2 })), glass); roof.castShadow = false; root.add(roof);
    for (let s = ARCADE.from, k = 0; s <= ARCADE.to; s += 7.5, k++) {
      const m = frame(s, 0); for (let i = 0; i < 20; i++) { const t = Math.PI * (i + 0.5) / 20; add(metal, m, paint(box(2.46, 0.3, 0.22, 15.6 * Math.cos(t), 8.4 + 4.4 * Math.sin(t), 0, 0, 0, Math.atan2(4.4 * Math.cos(t), -15.6 * Math.sin(t))), '#d9d2c2')); }
      for (const x of [-1, 1]) add(metal, m, paint(cyl(0.2, 0.16, 8.4, x * 15.6, 4.2, 0, 10), '#d9d2c2'));
      for (let x = -12; x <= 12; x += 3) { const y = 8.5 - 0.6 * Math.cos(x / 12 * Math.PI / 2), g = paint(new SphereGeometry(0.27, 10, 8).scale(1, 1.25, 1).translate(x, y - 0.45, 0), k % 2 ? '#ff3210' : '#ffcf8a', m), c = g.attributes.color.array; for (let q = 0; q < c.length; q++) c[q] *= k % 2 ? 1.5 : 2.4; lampsBox.push(g); add(metal, m, paint(box(3, 0.025, 0.025, x, y, 0), '#222')); }
      const p = D.sample(s); pool(p.x, p.z, 18, k % 2 ? '#ffb27a' : '#ffe2b8', 1.35); if (k % 4 === 1) { const q = world(m, k % 8 === 1 ? 5 : -5, 7.6, 0); lamps.push({ s, x: q[0], y: q[1], z: q[2], color: '#ffcf98', reach: 50 }); }
    }
    for (const [s, dir] of [[ARCADE.from - 0.4, -1], [ARCADE.to + 0.4, 1]]) { const m = frame(s, 0); add(solid, m, paint(box(20, 2.9, 0.5, 0, 9.2, 0), '#201012')); signs.push(glowSign(atlas, 'arcade', 19, 2.5, at(m, 0, 9.2, dir * 0.3, 0, dir < 0 ? Math.PI : 0, 0), 1.7)); }
  }
  lamps.sort((a, b) => a.s - b.s);

  // ---- footbridges
  for (const s of BRIDGES) {
    const m = frame(s, 0); add(solid, m, paint(box(37, 0.55, 3.6, 0, 6.35, 0), '#8f9296'), paint(box(37, 0.18, 4.1, 0, 9.5, 0), '#d4d6d8'));
    for (const z of [-1.8, 1.8]) { add(metal, m, paint(box(37, 0.12, 0.12, 0, 7.75, z), '#aeb4ba'), paint(box(37, 0.5, 0.08, 0, 6.8, z), '#5e666e')); for (let x = -18; x <= 18; x += 3) add(metal, m, paint(box(0.1, 3, 0.1, x, 8, z), '#aeb4ba')); lamp(m, 36.6, 0.07, 0.07, 0, 6.6, z * 1.03, '#58c8ff', 3.4); }
    for (const x of [-1, 1]) { add(solid, m, paint(box(2.6, 9.4, 4.2, x * 17.3, 4.7, 0), '#777b80')); lamp(m, 0.08, 7.6, 0.3, x * 15.95, 4.4, 1.2, '#dff1ff', 2.4); }
    for (let x = -15; x <= 15; x += 5) lamp(m, 2.2, 0.06, 0.24, x, 9.36, 0, '#e8f3ff', 7); const p = D.sample(s); pool(p.x, p.z, 17, '#8fd2ff', 0.7);
    signs.push(glowSign(atlas, 'route' + (Math.round(s) % 3), 5.2, 2.55, at(m, 3.4, 7.9, -1.95, 0, Math.PI, 0), 0.75));
  }
  // ---- sign gantries
  GANTRIES.forEach(([s, side], i) => {
    const m = frame(s, 0); add(metal, m, paint(cyl(0.26, 0.2, 8.6, side * 14.2, 4.3, 0, 12), '#8e9398'), paint(box(15, 0.28, 0.28, side * 6.8, 8.2, 0), '#8e9398'), paint(box(15, 0.2, 0.2, side * 6.8, 6.9, 0), '#8e9398'));
    for (const [k, x] of [[i % 3, 5.6], [(i + 1) % 3, 0.4]]) { signs.push(glowSign(atlas, 'route' + k, 4.9, 2.4, at(m, side * x, 7.6, -0.3, 0, Math.PI, 0), 0.85)); add(solid, m, paint(box(5, 2.5, 0.1, side * x, 7.6, -0.2), '#6d7278')); lamp(m, 4.4, 0.05, 0.1, side * x, 8.95, -0.7, '#fff', 4); }
  });
  // ---- start arch
  {
    const m = frame(0.4, 0); for (const x of [-1, 1]) { add(solid, m, paint(box(1.9, 11.4, 2.4, x * 14.4, 5.7, 0), '#15171c')); for (const z of [-1.22, 1.22]) { screens.push(screen(1.5, 8.2, at(m, x * 14.4, 5.4, z * 1.0, 0, z < 0 ? Math.PI : 0, 0), 0.71)); } lamp(m, 0.07, 11, 0.07, x * 13.4, 5.6, -1.24, '#ff4a30', 6); }
    add(solid, m, paint(box(30.7, 3.7, 1.8, 0, 9.6, 0), '#0c0d11')); for (const [z, t] of [[-0.95, Math.PI], [0.95, 0]]) signs.push(glowSign(atlas, 'title', 25.6, 3.13, at(m, 0, 9.6, z, 0, t, 0), 1.5)); for (const y of [7.8, 11.4]) lamp(m, 30.6, 0.08, 0.08, 0, y, -0.95, '#ff4a30', 6);
    gantry(kit, batch); grandstand(kit, batch, r, { front: '#b3122a', trim: '#e8b04a' });
    for (let z = -28; z <= 28; z += 8) lamp(frame(-32, -15.4), 6, 0.08, 0.3, -6, 9.2, z, '#fff3e0', 7); const q = D.sample(-32); pool(q.x - q.nx * 21, q.z - q.nz * 21, 14, '#ffeede', 2.4, q.heading, 2.6);
    const g = frame(16, 0); for (let i = -2; i <= 2; i++) for (const y of [0.3, -0.3]) lamp(g, 0.3, 0.3, 0.02, i * 0.95, 6.1 + y, -0.66, '#ff1e12', 2.2);
  }

  // ---- rail line with a train, and the high road
  const line = ({ x0, z0, x1, z1, y, width }, high) => {
    const L = Math.hypot(x1 - x0, z1 - z0), yaw = Math.atan2(x1 - x0, z1 - z0), o = T(x0, y, z0, 0, yaw, 0), seg = 30;
    for (let d = 0; d < L; d += seg) {
      const [x, , z] = world(o, 0, 0, d + seg / 2); if (kit.nearest(x, z).d > 1000) continue; const m = at(o, 0, 0, d + seg / 2);
      add(solid, m, paint(box(width, 0.5, seg, 0, -0.25, 0), '#7b7a75'), paint(box(width * 0.5, 1.5, seg, 0, -1.2, 0), '#6e6d68')); for (const e of [-1, 1]) add(solid, m, paint(box(0.25, high ? 1.3 : 1.0, seg, e * width / 2, 0.5, 0), '#8c8b85'));
      const [px, , pz] = world(o, 0, 0, d), n = kit.nearest(px, pz); if (n.d > 17.5) { add(solid, at(o, 0, 0, d), paint(box(2, y + 2, 1.7, 0, -(y + 2) / 2 - 1.6, 0), '#75746f'), paint(box(width * 0.86, 1.3, 1.9, 0, -2.2, 0), '#75746f')); }
      if (n.d < 420) pool(x, z, 15, high ? '#ffcf9a' : '#dfeaff', 0.55);
      if (high) { for (const e of [-1, 1]) { add(metal, m, paint(cyl(0.09, 0.06, 7, e * width / 2, 3.5, 0, 6), '#70757a')); lamp(m, 1.3, 0.07, 0.3, e * (width / 2 - 1.2), 7, 0, '#ffc98a', 16); const q = world(m, e * (width / 2 - 1.2), 6.9, 0); glints.push({ x: q[0], y: q[1], z: q[2], size: 4.5, color: '#ffc98a', power: 0.8 }); } }
      else { add(metal, m, paint(box(0.14, 5.6, 0.14, -width / 2, 2.8, 0), '#6b7076'), paint(box(width, 0.12, 0.12, 0, 5.5, 0), '#6b7076')); for (const e of [-1, 1]) add(metal, m, paint(box(0.03, 0.03, seg, e * 2, 5.1, 0), '#222')); lamp(m, 0.08, 0.08, seg, -width / 2 - 0.16, -0.1, 0, '#9fd8ff', 1.6); }
    }
    return { o, L };
  };
  line(HIGHWAY, true); const rail = line(RAIL, false);
  {
    const body = mergeGeometries([paint(box(2.9, 2.9, 19.2, 0, 2.2, 0), '#c9ced3'), paint(box(2.94, 0.5, 19.22, 0, 1.4, 0), '#c23a1e'), paint(box(2.5, 0.35, 18.6, 0, 3.8, 0), '#6b7076')]), windows = paint(mergeGeometries([-1, 1].flatMap((e) => Array.from({ length: 8 }, (_, i) => box(0.04, 1.0, 1.7, e * 1.48, 2.55, -8 + i * 2.28)))), '#fff'), o = new Object3D();
    const wa = windows.attributes.color.array; for (let i = 0; i < wa.length; i += 3) { wa[i] = 2.3; wa[i + 1] = 2.05; wa[i + 2] = 1.7; }
    const trains = [[2, 24, 0], [-2, -21, 900]], n = trains.length * 7, cars = new InstancedMesh(body, lit(new MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.3 }), 'train', { up: 30 }), n), glass = new InstancedMesh(windows, new MeshBasicMaterial({ vertexColors: true }), n);
    for (const mesh of [cars, glass]) { mesh.frustumCulled = false; root.add(mesh); }
    kit.onUpdate(({ time }) => { trains.forEach(([x, v, at0], t) => { for (let i = 0; i < 7; i++) { o.position.set(RAIL.x0 + x, RAIL.y, RAIL.z0 + (((at0 + v * time) % rail.L) + rail.L) % rail.L + (i - 3) * 19.8); o.updateMatrix(); cars.setMatrixAt(t * 7 + i, o.matrix); glass.setMatrixAt(t * 7 + i, o.matrix); } }); cars.instanceMatrix.needsUpdate = glass.instanceMatrix.needsUpdate = true; });
  }

  // ---- landmark: three twisted blades that open into a crown around a tilted halo of light
  {
    const m = T(LANDMARK.x, 0, LANDMARK.z), H = 330, R = (t) => 7 + 30 * (1 - t) ** 2.4 + 34 * t ** 3.2, N = 48;
    for (let b = 0; b < 3; b++) for (let i = 0; i < N; i++) {
      const t0 = i / N, t1 = (i + 1) / N, a = (t) => b * Math.PI * 2 / 3 + t * 2.6, p0 = [Math.sin(a(t0)) * R(t0), t0 * H, Math.cos(a(t0)) * R(t0)], p1 = [Math.sin(a(t1)) * R(t1), t1 * H, Math.cos(a(t1)) * R(t1)], dx = p1[0] - p0[0], dy = p1[1] - p0[1], dz = p1[2] - p0[2], len = Math.hypot(dx, dy, dz);
      const o = new Object3D(); o.position.set((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, (p0[2] + p1[2]) / 2); o.up.set(Math.sin(a(t0)), 0, Math.cos(a(t0))); o.lookAt(p1[0], p1[1], p1[2]); o.updateMatrix();
      add(solid, m, paint(new BoxGeometry(9.5 * (1 - t0 * 0.62), 2.2, len * 1.03).applyMatrix4(o.matrix), '#cfd4da')); const g = paint(new BoxGeometry(0.9, 2.9, len).applyMatrix4(o.matrix), '#ffd2a0', m), c = g.attributes.color.array; for (let q = 0; q < c.length; q++) c[q] *= 2.6; lampsBox.push(g);
    }
    const halo = (radius, tube, y, tilt, color, power) => { const g = paint(new TorusGeometry(radius, tube, 10, 72).rotateX(Math.PI / 2 + tilt).translate(0, y, 0), color, m), c = g.attributes.color.array; for (let q = 0; q < c.length; q++) c[q] *= power; lampsBox.push(g); };
    halo(47, 1.5, H * 0.93, 0.34, '#ffb877', 2.6); halo(31, 0.8, H * 0.80, 0.34, '#ffdcb4', 2); halo(13, 0.6, H * 0.45, -0.2, '#ffb877', 1.8); halo(17, 0.6, H * 0.28, -0.2, '#ffb877', 1.8);
    add(solid, m, paint(cyl(4.2, 1.6, H * 0.9, 0, H * 0.45, 0, 14), '#7d858e')); glints.push({ x: LANDMARK.x, y: H + 6, z: LANDMARK.z, size: 12, color: '#ff2414', power: 2, blink: 0.2 }, { x: LANDMARK.x, y: H * 0.9, z: LANDMARK.z, size: 170, color: '#ffb070', power: 0.16 });
    for (let z = 480; z < 960; z += 32) for (const x of [-15, 11]) { const n = kit.nearest(x, z); kit.splat.stamp(-3, z, 13, 0, 1); if (n.d < 24) continue; const q = T(x, 0, z); add(metal, q, paint(cyl(0.1, 0.07, 9, 0, 4.5, 0, 6), '#50545a')); lamp(q, 1.2, 0.08, 0.4, 0, 9, 0, WARM, 20); glints.push({ x, y: 8.9, z, size: 5, color: WARM, power: 0.9 }); pool(x, z, 22, WARM, 2.6); }
  }

  await furniture({ kit, r, atlas, add, solid, signs, lamp, pool, inTunnel });
  // The ground in the tunnel stays dry.
  for (let s = TUNNEL.from + 3; s < TUNNEL.to - 3; s += 3) for (const l of [-10.5, 10.5]) { const p = D.sample(s); kit.splat.stamp(p.x + p.nx * l, p.z + p.nz * l, 5, 2, 1); }

  // ---- meshes
  const solidMat = lit(new MeshStandardMaterial({ vertexColors: true, roughness: 0.62, side: DoubleSide }), 'solid', { fPars: NOISE, fColor: 'diffuseColor.rgb *= 0.8 + 0.26 * vnoise(vW.xz * 1.1 + vW.y * 0.9);' }), metalMat = lit(new MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.7 }), 'metal');
  chunked(kit, solid, solidMat, true); chunked(kit, metal, metalMat); chunked(kit, signs, signMaterial(atlas)); chunked(kit, screens, screenMaterial()); chunked(kit, lampsBox, new MeshBasicMaterial({ vertexColors: true }));
  createGlints(kit, glints);
  bakeGlow(kit, pools);
  // The road and the ground are lit by the glow map, not by the lights that follow the player.
  const seen = new Set(); root.traverse((o) => { const m = o.isMesh && o.material, k = m && m.customProgramCacheKey?.(); if (k && (k.startsWith('world-road') || k.startsWith('world-ground')) && !seen.has(m)) { seen.add(m); const f = m.onBeforeCompile; m.onBeforeCompile = (s) => { f(s); carsOnly(s); }; } });
  createMirror(kit); createCarLights(kit, lamps);
}
const noise1 = (s) => Math.sin(s * 0.0043 + 1) * 0.5 + 0.5;

/** Vending machines, bicycles' worth of clutter and people with umbrellas on the pavements. */
async function furniture({ kit, r, add, solid, signs, atlas, lamp, pool, inTunnel }) {
  const { frame, root } = kit;
  for (let s = 40; s < D.LENGTH; s += 38 + r() * 70) {
    const side = r() < 0.5 ? 1 : -1; if (inTunnel(s) || (side < 0 && D.deltaS(-32, s) < 45 && D.deltaS(-32, s) > -45)) continue;
    const n = 2 + Math.floor(r() * 3), m = frame(s, side * 18.75), p = D.sample(s);
    for (let i = 0; i < n; i++) { const z = (i - n / 2) * 1.12; add(solid, m, paint(box(0.75, 1.86, 1.04, 0, 0.98, z), ['#b8161b', '#e8ebee', '#0d4fb4'][i % 3])); signs.push(glowSign(atlas, 'vend' + ((i + Math.floor(s)) % 4), 1.0, 1.8, at(m, -side * 0.39, 0.98, z, 0, -side * Math.PI / 2, 0), 1.35)); }
    pool(p.x + p.nx * side * 16.8, p.z + p.nz * side * 16.8, 5.5, '#d8ecff', 1.7);
  }
  for (let s = 26; s < D.LENGTH; s += 9 + r() * 10) for (const side of [1, -1]) if (!inTunnel(s) && r() < 0.5) { const m = frame(s, side * 14.9); add(solid, m, paint(box(0.9, 0.55, 2.4, 0, 0.27, 0), '#6d6b66'), paint(new SphereGeometry(0.62, 7, 5).scale(0.7, 0.75, 1.8).translate(0, 0.72, 0), '#14261a')); }
  // People: coat, legs, head and an umbrella; many umbrellas are clear plastic.
  const count = 620, o = new Object3D(), c = new Color(), person = mergeGeometries([
    paint(cyl(0.2, 0.15, 0.78, 0, 1.08, 0, 7), '#fff'), paint(cyl(0.075, 0.07, 0.74, -0.09, 0.37, 0.06, 5, 0.16), '#1b1d22'), paint(cyl(0.075, 0.07, 0.74, 0.09, 0.37, -0.06, 5, -0.16), '#1b1d22'), paint(new SphereGeometry(0.115, 8, 6).scale(0.9, 1.15, 1).translate(0, 1.62, 0), '#c79a7a'), paint(new SphereGeometry(0.125, 8, 5, 0, 6.3, 0, 1.7).translate(0, 1.65, -0.01), '#15110f'), paint(cyl(0.05, 0.045, 0.5, 0.2, 1.2, 0.12, 5, -0.8), '#fff')]);
  const canopy = new SphereGeometry(0.58, 8, 4, 0, Math.PI * 2, 0, 1.12).scale(1, 0.75, 1).translate(0.12, 1.62, 0.05), stick = cyl(0.012, 0.012, 0.9, 0.12, 1.6, 0.1, 4);
  const spots = []; for (let i = 0; spots.length < count && i < 6000; i++) { const s = r() * D.LENGTH, side = r() < 0.5 ? 1 : -1; if (inTunnel(s) || (side < 0 && Math.abs(D.deltaS(-32, s)) < 40)) continue; spots.push([s, side * (15.7 + r() * 2.7)]); }
  const bodies = new InstancedMesh(person, lit(new MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), 'people'), count), umbrellas = new InstancedMesh(mergeGeometries([canopy, stick]), lit(new MeshStandardMaterial({ roughness: 0.25, side: DoubleSide }), 'umbrellas'), count);
  spots.forEach(([s, l], i) => { const p = D.sample(s), k = 0.92 + r() * 0.14; o.position.set(p.x + p.nx * l, p.y, p.z + p.nz * l); o.rotation.y = p.heading + (r() < 0.5 ? 0 : Math.PI) + (r() - 0.5) * 0.7; o.scale.setScalar(k); o.updateMatrix(); bodies.setMatrixAt(i, o.matrix); bodies.setColorAt(i, c.set(['#23262d', '#3b4152', '#6b5a48', '#8d8f94', '#1c2b3a', '#5b2230', '#b7ab98'][Math.floor(r() * 7)])); umbrellas.setMatrixAt(i, o.matrix); umbrellas.setColorAt(i, c.set(['#dfe8ee', '#dfe8ee', '#dfe8ee', '#16181d', '#20304f', '#8e1b22', '#d9a514'][Math.floor(r() * 7)])); });
  for (const m of [bodies, umbrellas]) { m.frustumCulled = false; m.castShadow = false; root.add(m); }
}

/** Merges geometries by 240 m squares, so the view frustum can drop most of them. */
function chunked(kit, list, material, cast = false) {
  const cells = new Map(); for (const g of list) { const p = g.attributes.position.array, k = Math.floor(p[0] / 240) + ',' + Math.floor(p[2] / 240); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(g.index ? g.toNonIndexed() : g); }
  for (const part of cells.values()) { const m = new Mesh(mergeGeometries(part), material); m.castShadow = cast; m.receiveShadow = false; kit.root.add(m); }
}

/** Soft halos in the damp air, always facing the camera. */
function createGlints(kit, list) {
  const n = list.length, g = new InstancedBufferGeometry(), a = new Float32Array(n * 4), b = new Float32Array(n * 4), c = new Color();
  list.forEach((q, i) => { a.set([q.x, q.y, q.z, q.size], i * 4); c.set(q.color); b.set([c.r * q.power, c.g * q.power, c.b * q.power, q.blink ?? -1], i * 4); });
  g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('a', new InstancedBufferAttribute(a, 4)); g.setAttribute('b', new InstancedBufferAttribute(b, 4)); g.instanceCount = n;
  const m = new Mesh(g, new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { uTime: shared.uTime },
    vertexShader: `attribute vec4 a, b; uniform float uTime; varying vec2 q; varying vec3 k;
      void main(){ q = position.xy; vec4 v = viewMatrix * vec4(a.xyz, 1.0); float d = length(v.xyz); v.xyz -= normalize(v.xyz) * min(0.8, a.w * 0.25); v.xy += position.xy * a.w * 0.5;
        float on = b.a < 0.0 ? 1.0 : 0.35 + 0.65 * smoothstep(0.2, 0.9, sin(uTime * 2.2 + b.a * 6.28) * 0.5 + 0.5); k = b.rgb * on * exp(-d * 0.0011) * smoothstep(2.0, 14.0, d); gl_Position = projectionMatrix * v; }`,
    fragmentShader: 'varying vec2 q; varying vec3 k; void main(){ float r = dot(q, q), w = max(0.0, 1.0 - r); gl_FragColor = vec4(k * (w * w * w * 0.16 + 0.9 * exp(-r * 90.0)), 1.0); }',
  }));
  m.frustumCulled = false; kit.root.add(m);
}
