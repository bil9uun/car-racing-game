// Snow-laden conifers and where they stand.
import { Quaternion, Vector3 } from 'three';
import * as D from '../../../track/trackData.js';
import { fbm, mix, noise, random, smooth } from '../../lib.js';
import { Builder } from '../../plants.js';
import { C, eroded, GALLERY, LAKE } from './land.js';

const V = (x, y, z) => new Vector3(x, y, z), UP = V(0, 1, 0);
/** Spruce with whorls of drooping branches. The cards lie flat across the branch, so snow rests on their upper side. */
function spruce(seed, height, radius, { droop = 1, gaps = 0.1, base = 0.05 } = {}) {
  const b = new Builder(seed), r0 = height * 0.014, bend = V(b.R(-0.02, 0.02) * height, 0, b.R(-0.02, 0.02) * height), axis = (y) => bend.clone().multiplyScalar((y / height) ** 2).setY(y);
  b.tube([V(0, -0.8, 0), axis(height * 0.35), axis(height * 0.7), axis(height * 0.97)], [r0 * 1.3, r0, r0 * 0.5, 0.02], 7);
  const flat = (p, dir, size, cell, twist = 0) => {
    dir.normalize(); const q = new Quaternion().setFromUnitVectors(UP, dir), side = V(dir.z, 0, -dir.x).normalize().applyQuaternion(q.invert());
    b.cards.push({ p, dir, size, cell, roll: Math.atan2(side.z, side.x) + twist });
  };
  let y = height * base, a = b.R(0, 6.28);
  while (y < height * 0.965) {
    const t = y / height, w = radius * Math.pow(1 - t, 0.98) * (0.92 + 0.08 * Math.sin(y * 3)) + 0.16, n = t > 0.8 ? 5 : 7; a += 2.4;
    for (let k = 0; k < n; k++) {
      if (b.r() < gaps * (1 - t)) continue;
      const an = a + k / n * 6.283 + b.R(-0.25, 0.25), l = w * b.R(0.72, 1.14), slope = mix(-0.62 * droop, 0.12, t ** 2) + b.R(-0.13, 0.13), out = V(Math.cos(an), slope, Math.sin(an));
      flat(axis(y).addScaledVector(out, l * 0.06), out, l * 1.06, b.r() < 0.75 ? [0, 1, 2, 3][Math.floor(b.r() * 4)] : 5, b.R(-0.3, 0.3));
      // Hanging green twigs below the snowy pads give the crown its depth.
      if (l > 0.6 && b.r() < 0.75) { const f = b.R(0.35, 0.72); flat(axis(y).addScaledVector(out, l * f), V(Math.cos(an) * 0.5, -1, Math.sin(an) * 0.5), Math.min(1.5, l * 0.6), b.r() < 0.5 ? 6 : 4, b.R(-0.9, 0.9)); }
    }
    y += mix(0.52, 0.24, t) * height / 17;
  }
  b.card(axis(height * 0.95), UP, height * 0.055, 7); b.card(axis(height * 0.95), V(0.1, 1, 0), height * 0.055, 3);
  for (let i = b.cards.length - 1; i > 0; i--) { const j = Math.floor(b.r() * (i + 1)); [b.cards[i], b.cards[j]] = [b.cards[j], b.cards[i]]; } // the coarser LODs keep every n-th card
  const c = V(0, height * 0.42, 0), r = V(radius, height * 0.6, 0);
  return { near: b.build(c, r), mid: b.build(c, r, 2, 1.32), shadow: b.build(c, r, 4, 1.75) };
}

export const VARIANTS = [
  { kind: 'tall', size: 22, wide: 0.50, bark: 0x6a5444, make: () => spruce(4, 21, 4.4) },
  { kind: 'tall', size: 19, wide: 0.54, bark: 0x6a5444, make: () => spruce(17, 18, 4.1, { gaps: 0.16 }) },
  { kind: 'tall', size: 17, wide: 0.42, bark: 0x6a5444, make: () => spruce(31, 16, 2.9, { droop: 1.25 }) },
  { kind: 'mid', size: 13, wide: 0.62, bark: 0x6a5444, make: () => spruce(52, 12, 3.2, { base: 0.03 }) },
  { kind: 'mid', size: 11, wide: 0.74, bark: 0x6a5444, make: () => spruce(77, 10, 3.2, { gaps: 0.2, base: 0.03 }) },
  { kind: 'small', size: 5.5, wide: 0.8, bark: 0x6a5444, make: () => spruce(90, 4.6, 1.75, { base: 0.02 }) },
];

/** Upper faces of the cards carry the snow, undersides are shaded needles. The numbers undo the warm ambient of the shared leaf shader. */
export const LEAF = /* glsl */ `
  { vec3 wf = inverseTransformDirection(fn, viewMatrix); float white = smoothstep(0.25, 0.55, min(diffuseColor.r, diffuseColor.b));
    vec3 needle = mix(diffuseColor.rgb, vec3(0.035, 0.055, 0.045), 0.45) * vec3(1.02, 0.95, 0.66);
    diffuseColor.rgb = mix(needle, diffuseColor.rgb * vec3(0.86, 0.95, 1.04), white * mix(0.22, 1.0, smoothstep(-0.55, 0.12, wf.y))); }
`;

/** clear: [x, z, radius] kept free for buildings, pylons and views. Splat channel 0: woods, 2: hollow under a tree. */
export function plant(kit, plants, clear) {
  const r = random(77), { box, nearest, splat } = kit, { tall, mid, small } = plants.kinds, pick = (a) => a[Math.floor(r() * a.length)];
  const blocked = (x, z) => clear.some(([a, b, k]) => (x - a) ** 2 + (z - b) ** 2 < k * k);
  const woods = (x, z) => fbm(x / 150 + 4, z / 150 + 9, 3);
  const steep = (x, z) => Math.hypot(eroded(x + 8, z) - eroded(x - 8, z), eroded(x, z + 8) - eroded(x, z - 8)) / 16;
  // The terrain mesh cuts sharp crests, so trees there sit at the height of their surroundings.
  const settle = (x, z, y) => Math.min(y, (eroded(x + 11, z) + eroded(x - 11, z)) / 2 + 0.6, (eroded(x, z + 11) + eroded(x, z - 11)) / 2 + 0.6);
  const put = (v, x, y, z, k) => { const b = 0.9 + 0.2 * r(); plants.add(v, x, y - 0.25, z, k, [b * (0.96 + 0.06 * r()), b, b * (0.98 + 0.05 * r())]); };
  // Woods around the circuit.
  for (let i = 0, got = 0; i < 90000 && got < 7400; i++) {
    const x = box.x + 6 + r() * (box.w - 12), z = box.z + 6 + r() * (box.h - 12), n = { ...nearest(x, z) }, s = n.i * D.STEP;
    if (n.d < 17.5 || blocked(x, z)) continue;
    const y = kit.height(x, z, n), left = n.lat > 0; if (y < LAKE + 1.2 && left) continue;
    let k = smooth(0.38, 0.47, woods(x, z));
    if (left) k *= mix(smooth(30, 75, n.d), 1, smooth(0.58, 0.68, noise(s / 85, 31))) * 0.9; // the valley side stays open
    else if (n.d < 26) k *= smooth(0.45, 0.6, noise(s / 60, 12));
    if (Math.abs(D.deltaS(0, s)) < 260 && n.d < 62) k *= 0.0;
    if (!left && s > GALLERY[0] - 8 && s < GALLERY[1] + 8 && n.d < 34) k = 0;
    if (steep(x, z) > 1.0 + 0.2 * r()) k *= 0.06;
    if (r() > Math.max(k, !left && n.d > 60 ? 0.12 : 0.03)) continue;
    got++; const q = r(); put(pick(q < 0.62 ? tall : q < 0.9 ? mid : small), x, n.d > 60 ? settle(x, z, y) : y, z, 0.78 + r() * 0.5);
    splat.stamp(x, z, 6, 0, 0.5); splat.stamp(x, z, 2.6, 2, 0.6);
  }
  // Young trees at the foot of the banks.
  for (let s = 0; s < D.LENGTH; s += 3.1) for (const side of [1, -1]) {
    if (Math.abs(D.deltaS(0, s)) < 260 || noise(s / 45 + side * 9, 3) < 0.55 || r() < 0.45 || (s > GALLERY[0] - 8 && s < GALLERY[1] + 8)) continue;
    const p = D.sample(s), l = side * (18 + r() * 5), x = p.x + p.nx * l, z = p.z + p.nz * l, n = { ...nearest(x, z) }; if (blocked(x, z) || n.d < 17) continue;
    put(pick(r() < 0.6 ? small : mid), x, kit.height(x, z, n), z, 0.6 + r() * 0.6);
  }
  // Mountainsides, impostors only; thinner towards the tree line.
  for (let i = 0, got = 0; i < 260000 && got < 26000; i++) {
    const a = r() * 6.283, rad = 560 + r() ** 0.7 * 1750, x = C.x + Math.sin(a) * rad, z = C.z + Math.cos(a) * rad;
    if (x > box.x && x < box.x + box.w && z > box.z && z < box.z + box.h) continue;
    const y = eroded(x, z), k = smooth(0.36, 0.46, woods(x * 0.8, z * 0.8)) * (1 - smooth(170, 350, y + 120 * (noise(x / 90, z / 90) - 0.5)));
    if (r() > k || steep(x, z) > 0.95 + 0.25 * r()) continue;
    got++; put(pick(r() < 0.7 ? tall : mid), x, settle(x, z, y), z, 0.85 + r() * 0.5);
  }
}
