// Siberian larch: open, tapering crown of rising branches, light green with the first gold of autumn. Grows on slopes that fall to the north.
import { Vector3 } from 'three';
import { fbm, mix, noise, random, smooth } from '../../lib.js';
import { Builder } from '../../plants.js';
import { shore } from './land.js';
import { OVOO } from './props.js';
import * as D from '../../../track/trackData.js';

const V = (x, y, z) => new Vector3(x, y, z);
function larch(seed, height) {
  const b = new Builder(seed), r0 = height * 0.0135, bend = b.R(-0.35, 0.35); b.tube([V(0, -0.6, 0), V(0, 0.2, 0), V(bend * 0.4, height * 0.4, 0), V(bend, height * 0.97, 0)], [r0 * 1.7, r0 * 1.15, r0 * 0.8, 0.015], 8);
  const rows = Math.round(height * 2.1);
  for (let i = 0; i < rows; i++) {
    const t = i / rows, y = height * (0.16 + 0.82 * t), w = (height * 0.150 * Math.pow(1 - t, 0.72) + 0.16) * b.R(0.7, 1.2), n = Math.round(mix(5, 3, t)), x0 = bend * t;
    for (let k = 0; k < n; k++) {
      const a = k / n * 6.283 + i * 2.4 + b.R(-0.5, 0.5), out = V(Math.cos(a), 0, Math.sin(a)), l = w * b.R(0.65, 1.25), rise = mix(0.02, 0.85, t) + b.R(-0.15, 0.15), base = V(x0, y, 0), dir = out.clone().add(V(0, rise, 0)).normalize(), end = base.clone().addScaledVector(dir, l);
      if (l > 0.8) b.tube([base, end], [r0 * 0.24 * (1 - t) + 0.012, 0.008], 3);
      for (const f of l > 1.1 ? [0.22, 0.6] : [0.1]) b.card(base.clone().addScaledVector(dir, l * f), dir.clone().add(V(b.R(-0.25, 0.25), b.R(-0.05, 0.3), b.R(-0.25, 0.25))), Math.max(0.7, l * 0.78), Math.floor(b.r() * 6));
    }
  }
  b.card(V(bend * 0.95, height * 0.92, 0), V(0, 1, 0), 1.0, 0); b.card(V(bend * 0.9, height * 0.88, 0), V(0.15, 1, 0.1), 1.1, 2);
  const c = V(0, height * 0.42, 0), rr = V(height * 0.17, height * 0.6, 0); return { near: b.build(c, rr), mid: b.build(c, rr, 2, 1.35) };
}
export const VARIANTS = [
  { kind: 'larch', size: 17, wide: 0.5, bark: 0x7a5a48, make: () => larch(3, 15) }, { kind: 'larch', size: 14, wide: 0.55, bark: 0x7a5a48, make: () => larch(8, 12) }, { kind: 'larch', size: 19, wide: 0.5, bark: 0x7a5a48, make: () => larch(14, 17) },
  { kind: 'young', size: 7, wide: 0.6, bark: 0x7a5a48, make: () => larch(21, 5.6) }, { kind: 'bush', size: 2.6, bark: 0x6a5a48, make: () => bush(6) },
];
function bush(seed) { const b = new Builder(seed); for (let i = 0; i < 40; i++) { const a = b.R(0, 6.28), e = b.R(0.15, 1.5); b.card(V(Math.cos(a) * 0.15, 0, Math.sin(a) * 0.15), V(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)), b.R(0.7, 1.15), i % 2 ? 6 : 7); } const c = V(0, 0.25, 0), r = V(0.95, 0.9, 0); return { near: b.build(c, r), mid: b.build(c, r, 2, 1.25) }; }

export function plant(kit, plants) {
  const r = random(31), { box, center, height, nearest, splat } = kit, { larch, young, bush } = plants.kinds, pick = (a) => a[Math.floor(r() * a.length)];
  const tint = () => { const gold = smooth(0.55, 1, r()), b = 0.62 + 0.26 * r(); return [b * mix(0.92, 1.75, gold), b * mix(1.0, 1.18, gold), b * mix(0.95, 0.6, gold)]; };
  const grove = (x, z) => fbm(x / 210 + 31, z / 210 + 17, 3);
  // Named groves beside the road: [s, lateral, radius, count]
  const put = (kind, x, z, k, n) => { plants.add(pick(kind), x, height(x, z, n) - 0.1, z, k, tint()); splat.stamp(x, z, 5 * k, 0, 0.55); splat.stamp(x, z, 3.2 * k, 2, 0.45); };
  const o = D.sample(OVOO.s), ox = o.x + o.nx * OVOO.l, oz = o.z + o.nz * OVOO.l;
  const free = (x, z) => (x - ox) ** 2 + (z - oz) ** 2 > 70 ** 2;
  for (const [s, l, R, n] of [[1530, -52, 34, 60], [1690, -44, 26, 42], [1840, -60, 38, 66], [1640, 58, 30, 34], [1960, 66, 34, 40], [3120, -58, 26, 34], [3330, 62, 32, 44], [4260, -66, 34, 52], [4480, 62, 34, 46], [4790, -50, 26, 36], [4900, -66, 34, 44], [5330, 52, 30, 36], [850, -92, 34, 32]]) {
    const p = D.sample(s), cx = p.x + p.nx * l, cz = p.z + p.nz * l;
    for (let i = 0; i < n; i++) { const a = r() * 6.283, d = R * Math.sqrt(r()) * (0.7 + 0.5 * noise(a * 2, s)), x = cx + Math.cos(a) * d * 1.5, z = cz + Math.sin(a) * d, m = { ...nearest(x, z) }; if (m.d < 19 || shore(x, z) < 8 || !free(x, z)) continue; put(r() < 0.8 ? larch : young, x, z, 0.75 + r() * 0.5, m); }
  }
  for (let i = 0, got = 0; i < 30000 && got < 1500; i++) {
    const x = box.x + 10 + r() * (box.w - 20), z = box.z + 10 + r() * (box.h - 20), f = grove(x, z); if (f < 0.47) continue;
    const m = { ...nearest(x, z) }; if (m.d < 95 || shore(x, z) < 25 || !free(x, z)) continue;
    const north = (height(x, z - 14) - height(x, z + 14)) / 28; if (r() > smooth(0.01, 0.10, north) + 0.02) continue;
    got++; put(larch, x, z, 0.8 + r() * 0.5, m);
  }
  for (let i = 0, got = 0; i < 90000 && got < 9000; i++) {
    const a = r() * 6.283, rad = 900 + r() ** 0.8 * 2300, x = center.x + Math.sin(a) * rad, z = center.z + Math.cos(a) * rad; if (x > box.x && x < box.x + box.w && z > box.z && z < box.z + box.h) continue;
    const f = grove(x * 0.6, z * 0.6); if (f < 0.40) continue; const north = (height(x, z - 25) - height(x, z + 25)) / 50; if (r() > smooth(0.06, 0.20, north)) continue;
    got++; plants.add(pick(larch), x, height(x, z) - 0.3, z, 1 + r() * 0.5, tint().map((v) => v * 0.9));
  }
  // Willow scrub along the water.
  for (let i = 0, got = 0; i < 60000 && got < 420; i++) { const x = 200 + r() * 460, z = -560 + r() * 1220, e = shore(x, z); if (e < 1 || e > 13 || noise(x / 26, z / 26) < 0.5 || nearest(x, z).d < 24) continue; got++; const b = 0.9 + 0.4 * r(); plants.add(pick(bush), x, height(x, z) - 0.05, z, 0.8 + r() * 1.3, [b, b, b]); splat.stamp(x, z, 1.6, 2, 0.6); }
}
