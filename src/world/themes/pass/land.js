// Shape of the pass: the inside of the loop (left) falls to a frozen lake, the outside (right) climbs into the mountains.
// Close to the road the ground is computed here; beyond, it comes from the eroded height map made by bake.mjs from the same function.
import { deltaS } from '../../../track/trackData.js';
import { fbm, mix, noise, smooth } from '../../lib.js';

export const LAKE = -24;
/** Height map: SIZE metres square around C, N samples a side, heights scaled into 16 bits. */
export const SIZE = 10240, C = { x: 470, z: 10 }, LOW = -40, HIGH = 1500;
/** Rock cuts on the mountain side: [from, to, height]. The cliff meshes stand in front of them. */
export const CLIFFS = [[640, 770, 9], [905, 1075, 13], [1240, 1430, 12], [1560, 1700, 10], [2215, 2380, 14], [2500, 2660, 12], [2870, 3010, 10], [3130, 3240, 8]];
/** The avalanche gallery. */
export const GALLERY = [1880, 2015];

const near0 = (s) => Math.abs(deltaS(0, s));
const window_ = (s, a, b, soft) => smooth(a - soft, a + soft, s) * (1 - smooth(b - soft, b + soft, s));
const smax = (a, b, k) => { const h = Math.max(0, k - Math.abs(a - b)) / k; return Math.max(a, b) + h * h * k / 4; };
export const cliffAt = (s) => { let h = 0; for (const [a, b, top] of CLIFFS) h = Math.max(h, top * window_(s, a, b, 14)); return h; };

/** 0..1: how alpine the mountain side is at s. The southern part and the start are gentler. */
const alpine = (s) => window_(s, 640, 3050, 160);

/** Valley floor inside the loop: a frozen lake in the west, forested slopes towards the north-east. */
const floor = (x, z) => LAKE - 5 + 70 * smooth(0, 640, (x - 250) * 0.86 + (z + 130) * 0.5 - 40) + 6 * fbm(x / 90, z / 90, 3) * smooth(200, 420, x);

export function macro(x, z, n, step) {
  const { d } = n, s = n.i * step, y = mix(n.y, n.base, smooth(17, 75, d));
  if (d <= 12.9) return n.y - 0.012;
  const start = smooth(230, 420, near0(s)), rough = (fbm(x / 26, z / 26, 3) - 0.44) * smooth(14, 40, d);
  if (n.lat > 0) { // valley side
    const drop = mix(0.6, 3 + 3.5 * noise(s / 70, 4), start), shelf = window_(s, 3540, 3690, 25) * 30;
    const h = y - drop * smooth(12.9, 22, d) - mix(0.34, 0.6, alpine(s)) * Math.max(0, d - 22 - shelf) + rough * 5 * start;
    return smax(h, floor(x, z) + rough * 5 * smooth(250, 400, x), 14);
  }
  const g = window_(s, GALLERY[0], GALLERY[1], 12), bank = Math.max(cliffAt(s), g * 8, start * (0.8 + 4.6 * noise(s / 60, 9) * mix(0.55, 1, alpine(s))));
  const cut = cliffAt(s), flat = mix(62, 0, start), slope = mix(mix(0.05, 0.27, start), 0.72, alpine(s));
  // Behind a cliff mesh the bank starts later, so that it stays hidden; the climb eases off, so that two legs do not meet in a crease.
  return y + bank * smooth(mix(12.9, 15.8, Math.min(1, cut / 4)), mix(21, 22, Math.min(1, cut / 4)), d) + slope * 105 * (1 - Math.exp(-Math.max(0, d - 22 - flat) / 105)) + rough * 9 * start;
}

let map;
const N = 1024, cell = SIZE / N;
/** Loaded by the theme module, so the heights are there before the terrain is built. */
export async function loadLand(url) {
  const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`);
  map = new Uint16Array(await r.arrayBuffer());
}
const px = (i, j) => map[Math.max(0, Math.min(N - 1, j)) * N + Math.max(0, Math.min(N - 1, i))];
/** Eroded height, Catmull-Rom interpolated so that slopes stay continuous. */
export function eroded(x, z) {
  const u = (x - C.x + SIZE / 2) / cell - 0.5, v = (z - C.z + SIZE / 2) / cell - 0.5, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
  const c = (p, q, r, s, t) => q + 0.5 * t * (r - p + t * (2 * p - 5 * q + 4 * r - s + t * (3 * (q - r) + s - p)));
  const row = (k) => c(px(i - 1, k), px(i, k), px(i + 1, k), px(i + 2, k), a);
  return LOW + c(row(j - 1), row(j), row(j + 1), row(j + 2), b) / 65535 * (HIGH - LOW);
}
export const height = (kit, x, z, n) => {
  if (n.d < 34) return macro(x, z, n, kit.STEP);
  const h = eroded(x, z); return n.d > 62 ? h : mix(macro(x, z, n, kit.STEP), h, smooth(34, 62, n.d));
};
