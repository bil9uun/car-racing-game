// Vegetation of the sakura map: tree variants and where they grow.
import * as D from '../../../track/trackData.js';
import { fbm, noise, random, smooth } from '../../lib.js';
import { bamboo, cedar, shrub, spreading } from '../../plants.js';

export const VARIANTS = [
  { kind: 'cherry', size: 15, bark: 0x9a928c, make: () => spreading(3, { height: 8, spread: 5.0, cell: [0, 1, 2, 3], cardSize: 2.0, droop: 0.16 }) },
  { kind: 'cherry', size: 15, bark: 0x9a928c, make: () => spreading(21, { height: 7.4, spread: 5.3, limbs: 6, cell: [0, 1, 2, 3], cardSize: 2.0, droop: 0.2 }) },
  { kind: 'cherry', size: 15, bark: 0x9a928c, make: () => spreading(58, { height: 8.6, spread: 4.8, limbs: 5, cell: [0, 1, 2, 3], cardSize: 2.3, droop: 0.12 }) },
  { kind: 'cedar', size: 20, wide: 0.46, bark: 0x7a5038, make: () => cedar(4, 18) },
  { kind: 'cedar', size: 16, wide: 0.46, bark: 0x7a5038, make: () => cedar(9, 14.5) },
  { kind: 'broad', size: 17, bark: 0x8a8272, make: () => spreading(77, { height: 10.5, spread: 5.2, limbs: 6, cell: 6, cardSize: 2.3, droop: 0.05 }) },
  { kind: 'broad', size: 16, bark: 0x8a8272, make: () => spreading(91, { height: 9, spread: 5.0, limbs: 5, cell: 6, cardSize: 2.3, droop: 0.1 }) },
  { kind: 'bamboo', size: 14, wide: 0.75, bark: 0x7fae3c, plain: true, make: () => bamboo(12, 11.5) },
  { kind: 'shrub', size: 2.8, bark: 0x555544, make: () => shrub(6, 6) },
  { kind: 'azalea', size: 2.8, bark: 0x555544, make: () => shrub(8, 1) },
];

/** Decides what grows where. Splat channels: 0 forest floor, 1 petals, 2 tree occlusion, 3 rapeseed. */
export function plant(kit, plants) {
  const r = random(2024), { box, center: CENTER, height, nearest, splat } = kit, { stamp } = splat;
  const { cherry, cedar, broad, bamboo, shrub, azalea } = plants.kinds;
  const pick = (a) => a[Math.floor(r() * a.length)];
  const near0 = (s, a) => Math.abs(D.deltaS(0, s)) < a;
  // [s, lateral, radius] kept clear for buildings and gates (see props.js).
  const clear = [[-32, -24, 38], [-50, 24, 48], [2160, 16, 9], [2160, -16, 9], [640, 26, 9], [3480, -30, 10], [700, 34, 13], [728, 40, 12], [760, 33, 12], [1330, 36, 13], [1362, 44, 12], [1960, 34, 12], [2010, 42, 13], [2460, -36, 13], [2700, 32, 12], [3180, -38, 13], [3680, 35, 13], [4120, 36, 13], [4155, 42, 11]]
    .map(([s, l, k]) => { const p = D.sample(s); return [p.x + p.nx * l, p.z + p.nz * l, k]; });
  const blocked = (x, z) => clear.some(([a, b, k]) => (x - a) ** 2 + (z - b) ** 2 < k * k);
  const forest = (x, z) => fbm(x / 170 + 11, z / 170 + 5, 3), rape = (x, z) => smooth(0.60, 0.65, noise(x / 130 + 71, z / 130 + 13)) * (1 - smooth(0.36, 0.42, forest(x, z)));
  splat.fill(3, (x, z) => { const v = rape(x, z); return v > 0 ? v * smooth(15, 21, nearest(x, z).d) : 0; });
  const put = (v, x, z, scale, color, n) => {
    plants.add(v, x, height(x, z, n), z, scale, color);
    const k = plants.models[v].kind;
    if (k === 'cherry') { stamp(x, z, 8.5 * scale, 1, 0.75); stamp(x, z, 3.2, 2, 0.6); } else if (k === 'shrub' || k === 'azalea') stamp(x, z, 1.3, 2, 0.7); else { stamp(x, z, 6, 0, 0.6); stamp(x, z, 4.5, 2, 0.45); }
  };
  const blossom = () => { const t = r(), b = 0.94 + 0.14 * r(); return [b * 1.02, b * (1.14 - 0.17 * t), b * (1.12 - 0.09 * t)]; };
  const green = () => { const b = 0.75 + 0.45 * r(); return [b * (0.8 + 0.45 * r()), b, b * (0.7 + 0.3 * r())]; };
  // Cherry avenues: [from, to, sides, spacing]
  for (const [a, b, sides, gap] of [[-430, -185, [1, -1], 8.5], [185, 520, [1, -1], 9], [560, 800, [-1], 9.5], [960, 1230, [1], 9], [1420, 1620, [1, -1], 9.5], [1880, 2090, [-1], 9], [2230, 2420, [1, -1], 9], [2640, 2860, [1], 9.5], [2960, 3150, [1], 9], [3290, 3440, [-1, 1], 9], [3560, 3800, [1, -1], 9], [3960, 4180, [1], 9]])
    for (const side of sides) for (let s = a; s < b; s += gap * (0.85 + r() * 0.35)) {
      if (r() < 0.08) continue;
      const p = D.sample(s), l = side * (16.2 + r() * 2.2), x = p.x + p.nx * l, z = p.z + p.nz * l;
      if (!blocked(x, z)) put(pick(cherry), x, z, 0.88 + r() * 0.42, blossom());
      if (r() < 0.55) { const l2 = side * (25 + r() * 7), x2 = p.x + p.nx * l2, z2 = p.z + p.nz * l2; if (!blocked(x2, z2) && nearest(x2, z2).d > 20) put(pick(cherry), x2, z2, 0.8 + r() * 0.4, blossom()); }
    }
  // Low planting right behind the barriers.
  for (let s = 0; s < D.LENGTH; s += 2.2) for (const side of [1, -1]) {
    if (near0(s, 175) || noise(s / 60 + side * 9, 3) < 0.42) continue;
    const p = D.sample(s), l = side * (14.3 + r() * 2.4), x = p.x + p.nx * l, z = p.z + p.nz * l; if (blocked(x, z)) continue;
    const az = noise(s / 90, side * 5 + 40) > 0.6;
    put(pick(az ? azalea : shrub), x, z, 0.6 + r() * 0.75, az ? [1.1, 0.42 + r() * 0.15, 0.78] : green());
  }
  // Woods near the track.
  let guard = 0;
  for (let i = 0; i < 26000 && guard < 4300; i++) {
    const x = box.x + 20 + r() * (box.w - 40), z = box.z + 20 + r() * (box.h - 40), f = forest(x, z), n = { ...nearest(x, z) };
    if (n.d < 19.5 || blocked(x, z)) continue;
    const s = n.i * D.STEP, dense = smooth(0.40, 0.47, f), lone = 0.02;
    if (r() > Math.max(dense, lone)) continue;
    // Sight line from the start straight to the volcano.
    if (z > 0 && Math.abs(x - 20) < 34 && z > 470) continue;
    guard++;
    const type = noise(x / 90 + 3, z / 90 + 60);
    if (n.d < 55 && noise(s / 110, 21) > 0.68) put(pick(bamboo), x, z, 0.85 + r() * 0.4, [0.95 + 0.2 * r(), 1, 0.8], n);
    else if (dense < 0.4 && r() < 0.35) put(pick(cherry), x, z, 0.9 + r() * 0.4, blossom(), n);
    else if (type > 0.46) put(pick(cedar), x, z, 0.75 + r() * 0.5, green().map((v) => v * 0.95), n);
    else if (type > 0.40 && r() < 0.6) put(pick(cherry), x, z, 0.9 + r() * 0.35, blossom(), n);
    else put(pick(broad), x, z, 0.8 + r() * 0.5, green(), n);
  }
  // Hillside forests, impostors only.
  for (let i = 0, got = 0; i < 90000 && got < 15000; i++) {
    const a = r() * 6.283, rad = 620 + r() ** 0.8 * 1500, x = CENTER.x + Math.sin(a) * rad, z = CENTER.z + Math.cos(a) * rad * 1.1;
    if (x > box.x && x < box.x + box.w && z > box.z && z < box.z + box.h) continue;
    const f = forest(x * 0.8, z * 0.8); if (f < 0.4) continue;
    got++; const t = noise(x / 160 + 3, z / 160 + 60), k = 1 + r() * 0.5;
    if (t > 0.5) put(pick(cedar), x, z, k, green().map((v) => v * 0.9)); else if (t > 0.42) put(pick(cherry), x, z, k * 1.15, blossom()); else put(pick(broad), x, z, k, green());
  }
}
