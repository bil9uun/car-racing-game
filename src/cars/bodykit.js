// Sport body parts for tuned cars: front bumper, side skirts, rear bumper, wide arches. Built in code like the spoilers:
// the outline of every body is measured from the model, so the parts follow it.
import { Vector3 } from 'three';
import { CARS } from './specs.js';
import { bodyOf, CARBON, loft, partsOf, smooth } from './spoilers.js';

const LOW = 0.06, STEP = 0.02, LEVELS = 50; // heights of the measured sections, m
const RAYS = 40; // directions per quarter turn
const CLEAR = 0.095; // nothing hangs lower than this on a car of standard height
const SATIN = [0.02, 0.32, 0]; // darker and glossier than the carbon
const DARK = ['supra', 'gtr', 'm4', 'gt3rs', 'aventador', 'laferrari', 'p1']; // the rear bumper ends in a black diffuser: the new part stays black too
const SKIP = /lens|badge|light|logo|decal|glass|plate/;

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const height = l => LOW + l * STEP;
const blur = (A, r) => A.map((_, i) => { let t = 0, n = 0; for (let k = -r; k <= r; k++) { const v = A[clamp(i + k, 0, A.length - 1)]; t += v; n++; } return t / n; });
const median = A => [...A].sort((a, b) => a - b)[A.length >> 1];

/** Calls line(level, a, b) for every cut of the body with the measured heights; a and b are [x, z]. */
function cutBody(body, line) {
  const p = [new Vector3(), new Vector3(), new Vector3()], top = height(LEVELS - 1);
  for (const { mat, m, geo } of body) {
    if (SKIP.test(mat)) continue;
    const P = geo.attributes.position, idx = geo.index.array;
    for (let t = 0; t < idx.length; t += 3) {
      for (let k = 0; k < 3; k++) p[k].fromBufferAttribute(P, idx[t + k]).applyMatrix4(m);
      const lo = Math.min(p[0].y, p[1].y, p[2].y), hi = Math.max(p[0].y, p[1].y, p[2].y);
      if (lo > top || hi < LOW) continue;
      for (let l = Math.max(0, Math.ceil((lo - LOW) / STEP)); l < LEVELS && height(l) <= hi; l++) {
        const y = height(l), cut = [];
        for (let k = 0; k < 3; k++) { const a = p[k], b = p[(k + 1) % 3]; if ((a.y < y) !== (b.y < y)) { const s = (y - a.y) / (b.y - a.y); cut.push([a.x + (b.x - a.x) * s, a.z + (b.z - a.z) * s]); } }
        if (cut.length === 2) line(l, cut[0], cut[1]);
      }
    }
  }
}

/** Reach of the body around both ends (polar, from a point just past the axle) and along the flanks, at every height. */
function measure(body, id) {
  const { wheelbase, wheelRadiusF, wheelRadiusR } = CARS[id];
  const ends = [1, -1].map(dir => ({ dir, from: dir * (wheelbase / 2 + (dir > 0 ? wheelRadiusF : wheelRadiusR) + 0.07), reach: Array.from({ length: LEVELS }, () => new Float32Array(RAYS + 1)) }));
  const z0 = -wheelbase / 2 - 0.6, nz = Math.ceil((wheelbase + 1.2) / 0.02) + 1, side = Array.from({ length: LEVELS }, () => new Float32Array(nz));
  cutBody(body, (l, a, b) => {
    for (const { dir, from, reach } of ends) {
      const ax = a[0], af = (a[1] - from) * dir, bx = b[0], bf = (b[1] - from) * dir;
      if (af < -0.01 && bf < -0.01) continue;
      const ta = Math.atan2(ax, af), tb = Math.atan2(bx, bf);
      if (Math.abs(ta - tb) > 2) continue; // behind the centre
      const unit = Math.PI / 2 / RAYS;
      for (let i = Math.ceil(Math.min(ta, tb) / unit); i <= Math.max(ta, tb) / unit; i++) {
        if (Math.abs(i) > RAYS) continue;
        const sx = Math.sin(i * unit), sf = Math.cos(i * unit), na = ax * sf - af * sx, nb = bx * sf - bf * sx, s = Math.abs(na - nb) < 1e-9 ? 0 : na / (na - nb);
        const r = (ax + (bx - ax) * s) * sx + (af + (bf - af) * s) * sf;
        if (r > reach[l][Math.abs(i)]) reach[l][Math.abs(i)] = r;
      }
    }
    const [lo, hi] = a[1] < b[1] ? [a, b] : [b, a];
    for (let k = Math.max(0, Math.ceil((lo[1] - z0) / 0.02)); k < nz && z0 + k * 0.02 <= hi[1]; k++) {
      const s = hi[1] - lo[1] < 1e-9 ? 0 : (z0 + k * 0.02 - lo[1]) / (hi[1] - lo[1]), x = Math.abs(lo[0] + (hi[0] - lo[0]) * s);
      if (x > side[l][k]) side[l][k] = x;
    }
  });
  /** Half width of the body at height y and length z. */
  const wide = (y, z) => side[clamp(Math.round((y - LOW) / STEP), 0, LEVELS - 1)][clamp(Math.round((z - z0) / 0.02), 0, nz - 1)];
  return { ends: ends.map(outline), sill: sill(wide, CARS[id]), arches: [1, -1].map(dir => arch(wide, dir, CARS[id])) };
}

/** The lower edge of a bumper: a smooth line in plan with the outward normal, and the height where the bumper ends below. */
function outline({ dir, from, reach }) {
  const most = [], low = [];
  for (let i = 0; i <= RAYS; i++) {
    let far = 0; for (let l = 0; l < LEVELS && height(l) < 0.6; l++) far = Math.max(far, reach[l][i]);
    let l = 0; while (l < LEVELS - 1 && reach[l][i] < far - 0.13) l++; // the first section that belongs to the outer skin
    low.push(height(l));
    most.push(Math.max(reach[l][i], reach[Math.min(LEVELS - 1, l + 1)][i], reach[Math.min(LEVELS - 1, l + 2)][i]));
  }
  const mid = median(low.slice(0, RAYS * 0.75)), y = blur(low.map(v => clamp(v, mid - 0.03, mid + 0.05)), 5), r = blur(most.map((v, i) => median([most[Math.max(0, i - 1)], v, most[Math.min(RAYS, i + 1)]])), 2);
  const at = (A, u) => { const f = Math.min(Math.abs(u), 1) * RAYS, i = Math.min(RAYS - 1, Math.floor(f)); return A[i] + (A[i + 1] - A[i]) * (f - i); };
  const point = u => { const t = u * Math.PI / 2, q = at(r, u); return [Math.sin(t) * q, from + dir * Math.cos(t) * q]; };
  return {
    dir, bottom: Math.max(CLEAR + 0.02, mid),
    /** u: -1..1 from one wheel arch round the bumper to the other. out: metres off the body, y: height. */
    place(u, out, y) {
      const [x, z] = point(u), a = point(Math.max(-1, u - 0.03)), b = point(Math.min(1, u + 0.03)), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const nx = (b[1] - a[1]) / l * -dir, nz = (b[0] - a[0]) / l * dir;
      return [x + nx * out, y, z + nz * out];
    },
    edge: u => Math.max(CLEAR + 0.02, at(y, u)),
    /** How far the body at height y stands behind the outline there (>= 0), so that parts can reach it. */
    gap(u, y) { const l = clamp(Math.round((y - LOW) / STEP), 0, LEVELS - 1); return Math.max(0, at(r, u) - at(reach[l], u)); },
  };
}

/** Lower edge of the flank between the wheels: { from, to, x(z), y }. */
function sill(wide, { wheelbase, wheelRadiusF, wheelRadiusR }) {
  const from = -wheelbase / 2 + wheelRadiusR + 0.1, to = wheelbase / 2 - wheelRadiusF - 0.1, n = 40, xs = [], low = [];
  for (let i = 0; i <= n; i++) {
    const z = from + (to - from) * i / n, rows = Array.from({ length: 25 }, (_, l) => wide(height(l), z)), far = Math.max(...rows);
    const l = rows.findIndex(x => x > far - 0.1);
    low.push(height(l)); xs.push(Math.max(rows[l], rows[l + 1] ?? 0, rows[l + 2] ?? 0));
  }
  const line = blur(xs.map((v, i) => median(xs.slice(Math.max(0, i - 2), i + 3))), 3), y = Math.max(CLEAR + 0.015, median(low));
  return { from, to, y, x(z) { const f = clamp((z - from) / (to - from), 0, 1) * n, i = Math.min(n - 1, Math.floor(f)); return line[i] + (line[i + 1] - line[i]) * (f - i); } };
}

/** Edge of the wheel arch as points at even angles from the rear of the opening over the top to the front. */
function arch(wide, dir, { wheelbase, wheelRadiusF, wheelRadiusR }) {
  const R = dir > 0 ? wheelRadiusF : wheelRadiusR, z = dir * wheelbase / 2, n = 40, radii = [];
  const at = (a, r) => wide(R + Math.sin(a) * r, z - Math.cos(a) * r), angle = i => 0.12 + (Math.PI - 0.24) * i / n;
  for (let i = 0; i <= n; i++) {
    const rows = range(26, R * 0.96, R * 0.96 + 0.18), xs = rows.map(r => at(angle(i), r)), far = Math.max(...xs);
    radii.push(rows[xs.findIndex(x => x > far - 0.035)]);
  }
  // Vents behind the wheel open the arch on some cars: the line stays near its usual radius and skin there.
  const usual = median(radii), edge = blur(radii.map((v, i) => clamp(median(radii.slice(Math.max(0, i - 3), i + 4)), usual - 0.03, usual + 0.02)), 3);
  const skin = off => { const xs = edge.map((r, i) => at(angle(i), r + off)), mid = median(xs); return blur(xs.map((_, i) => Math.max(mid - 0.04, median(xs.slice(Math.max(0, i - 2), i + 3)))), 3); };
  return { y: R, z, n, angle, edge, near: skin(0.02), far: skin(0.075) };
}

const range = (n, a, b) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);

/** A shape swept along the bumper: section(u) gives [out, y] points as a closed loop. */
const sweep = (out, end, us, section, finish) => loft(out, us.map(u => section(u).map(([o, y]) => end.place(u, o, y))), finish);

const FRONT = {
  1(out, end) { // body-coloured lip with a thin black blade under it
    const us = range(64, -0.97, 0.97), fade = u => smooth((1 - Math.abs(u)) / 0.12);
    sweep(out, end, us, u => { const y = end.edge(u), k = 0.25 + 0.75 * fade(u); return [[-0.03, y + 0.075], [0.006, y + 0.06], [0.02 * k, y + 0.03], [0.04 * k, y + 0.008], [0.042 * k, y - 0.004], [0.01, y - 0.008], [-0.05, y - 0.006], [-0.06, y + 0.03]]; }, 'paint');
    sweep(out, end, us, u => { const y = end.edge(u) - 0.008, k = 0.3 + 0.7 * fade(u); return [[-0.1, y + 0.002], [0.062 * k, y + 0.002], [0.064 * k, y - 0.006], [-0.1, y - 0.009]]; }, SATIN);
  },
  2(out, end) { // splitter with end plates, canards and stays
    const us = range(64, -0.98, 0.98), y = end.bottom - 0.012, deep = u => 0.062 + 0.045 * smooth((1 - Math.abs(u)) / 0.35);
    sweep(out, end, us, u => { const e = end.edge(u); return [[-0.03, e + 0.09], [0.008, e + 0.075], [0.02, e + 0.04], [0.026, e + 0.01], [0.026, y], [-0.02, y - 0.004], [-0.06, y], [-0.06, e + 0.04]]; }, 'paint');
    sweep(out, end, us, u => [[-0.16, y], [deep(u) - 0.006, y + 0.001], [deep(u), y - 0.005], [deep(u) - 0.004, y - 0.011], [-0.16, y - 0.012]].concat([[-0.17, y - 0.006]]), CARBON);
    for (const s of [-1, 1]) {
      // upright at the rear end of the splitter
      sweep(out, end, range(10, s * 0.8, s * 0.985), u => { const t = (Math.abs(u) - 0.8) / 0.185, d = deep(u); return [[d - 0.007, y - 0.008], [d - 0.007, y + 0.012 + 0.075 * smooth(t * 1.3)], [d, y + 0.012 + 0.075 * smooth(t * 1.3)], [d, y - 0.008]]; }, CARBON);
      // canards: two blades that rise towards the wheel
      for (const [from, to, base, wide] of [[0.68, 0.95, 0.13, 0.075], [0.75, 0.95, 0.215, 0.055]]) sweep(out, end, range(14, s * from, s * to), u => {
        const t = (Math.abs(u) - from) / (to - from), h = end.bottom + base + 0.075 * t ** 1.6, g = end.gap(u, h), w = wide * Math.sin(Math.PI * Math.min(1, t * 0.62 + 0.04)) ** 0.8;
        return [[-g - 0.03, h + 0.003], [w - g, h + 0.008], [w - g + 0.002, h + 0.016], [w - g - 0.003, h + 0.016], [w - g - 0.006, h + 0.012], [-g - 0.03, h - 0.004]];
      }, CARBON);
    }
  },
};

/** 1, or down to 0 behind a low tail pipe, where the bumper skin has to stay open. */
const openAt = (end, u, pipes) => { const x = end.place(u, 0, 0)[0]; return pipes.reduce((k, e) => (e.y < end.edge(u) + 0.17 ? Math.min(k, smooth((Math.abs(e.x - x) - 0.075) / 0.045)) : k), 1); };
const REAR = {
  1(out, end, pipes, skin) { // body-coloured lip and four fins
    const us = range(64, -0.97, 0.97), fade = u => smooth((1 - Math.abs(u)) / 0.12);
    sweep(out, end, us, u => { const y = end.edge(u), k = 0.25 + 0.75 * fade(u), h = openAt(end, u, pipes); return [[-0.03, y + 0.07 * h], [0.005, y + 0.055 * h], [0.016 * k, y + 0.03 * h], [0.034 * k, y + 0.006 * h], [0.032 * k, y - 0.008], [0.005, y - 0.012], [-0.06, y - 0.01], [-0.06, y + 0.03 * h]]; }, skin);
    fins(out, end, [-0.3, -0.1, 0.1, 0.3], pipes, 0.028, 0.045);
  },
  2(out, end, pipes, skin) { // full-width diffuser with a shelf, deep fins and corner blades
    const us = range(64, -0.97, 0.97), y = end.bottom - 0.01, deep = u => 0.03 + 0.045 * smooth((1 - Math.abs(u)) / 0.3);
    sweep(out, end, us, u => { const e = end.edge(u) - y, h = openAt(end, u, pipes); return [[-0.03, y + (e + 0.085) * h], [0.006, y + (e + 0.07) * h], [0.016, y + (e + 0.04) * h], [0.02, y + (e + 0.01) * h], [0.02, y], [-0.03, y - 0.004], [-0.07, y], [-0.07, y + (e + 0.04) * h]]; }, skin);
    sweep(out, end, us, u => [[-0.2, y - 0.004], [deep(u) - 0.006, y + 0.003], [deep(u), y - 0.004], [deep(u) - 0.004, y - 0.011], [-0.2, y - 0.016], [-0.21, y - 0.01]], CARBON);
    fins(out, end, [-0.45, -0.3, -0.15, 0, 0.15, 0.3, 0.45], pipes, 0.085, 0.06);
    for (const s of [-1, 1]) sweep(out, end, range(10, s * 0.68, s * 0.96), u => { const t = (Math.abs(u) - 0.68) / 0.28, d = deep(u), h = y + 0.02 + 0.08 * smooth(1 - t); return [[d - 0.007, y - 0.008], [d - 0.007, h], [d, h], [d, y - 0.008]]; }, CARBON);
  },
};
/** Upright fins under the rear bumper at the given x (m); those behind a tail pipe are left out. */
function fins(out, end, xs, pipes, back, drop) {
  const middle = end.place(0, 0, 0)[2];
  for (const x of xs) {
    if (pipes.some(e => Math.abs(e.x - x) < 0.09 && e.y < end.bottom + 0.05)) continue;
    const top = end.bottom + 0.02, low = Math.max(CLEAR, end.bottom - drop), z = q => middle - q; // q: metres behind the bumper
    loft(out, [-0.004, 0.004].map(e => [[x + e, top, z(-0.32)], [x + e, top, z(-0.1)], [x + e, top, z(back - 0.03)], [x + e, end.bottom - 0.01, z(back)], [x + e, low, z(back - 0.03)], [x + e, low, z(-0.1)], [x + e, low + 0.01, z(-0.32)], [x + e, end.bottom, z(-0.34)]]), CARBON);
  }
}

/** A shape swept along both sills: section(z, t) gives [out, y] points, t runs 0..1 from the rear wheel to the front one. */
function alongSills(out, sill, n, a, b, section, finish) {
  for (const s of [-1, 1]) loft(out, range(n, a, b).map(t => { const z = sill.from + (sill.to - sill.from) * t; return section(z, t).map(([o, y]) => [s * (sill.x(z) + o), y, z]); }), finish);
}
const ends = t => smooth(Math.min(t, 1 - t) / 0.08);
const SKIRTS = {
  1(out, m) {
    const y = m.sill.y;
    alongSills(out, m.sill, 40, 0, 1, (z, t) => { const k = 0.2 + 0.8 * ends(t); return [[-0.03, y + 0.085], [0.003, y + 0.07], [0.012 * k, y + 0.035], [0.034 * k, y + 0.008], [0.034 * k, y - 0.008], [0.005, y - 0.012], [-0.06, y - 0.01], [-0.06, y + 0.03]]; }, 'paint');
    alongSills(out, m.sill, 40, 0, 1, (z, t) => { const k = 0.3 + 0.7 * ends(t); return [[-0.08, y - 0.01], [0.046 * k, y - 0.009], [0.046 * k, y - 0.017], [-0.08, y - 0.019]]; }, SATIN);
  },
  2(out, m) { // wide blade that turns up in front of the rear wheel
    const y = m.sill.y - 0.006, wide = t => (0.05 + 0.035 * (1 - t)) * (0.35 + 0.65 * smooth(Math.min(t * 1.5, 1 - t) / 0.1));
    alongSills(out, m.sill, 40, 0, 1, (z, t) => { const k = 0.2 + 0.8 * ends(t); return [[-0.03, y + 0.1], [0.004, y + 0.085], [0.014 * k, y + 0.045], [0.022 * k, y + 0.01], [0.02 * k, y - 0.004], [0, y - 0.006], [-0.06, y - 0.004], [-0.06, y + 0.04]]; }, 'paint');
    alongSills(out, m.sill, 40, 0, 1, (z, t) => [[-0.1, y], [wide(t) - 0.005, y + 0.002], [wide(t), y - 0.004], [wide(t) - 0.004, y - 0.01], [-0.1, y - 0.011], [-0.105, y - 0.005]], CARBON);
    alongSills(out, m.sill, 12, 0.03, 0.22, (z, t) => { const k = (t - 0.03) / 0.19, h = y + 0.012 + 0.085 * smooth(1 - k); return [[wide(t) - 0.008, y - 0.007], [wide(t) - 0.008, h], [wide(t) - 0.001, h], [wide(t) - 0.001, y - 0.007]]; }, CARBON);
  },
};

export const FLARE = [0, 0.028, 0.045]; // m the arches stand out; the wheels follow, see visualTuning.js
/** section(k) gives [radial, out, blend] points: radial from the edge of the opening outwards, blend 0..1 from the skin at the edge to the skin above it. */
function alongArches(out, m, section, finish) {
  for (const a of m.arches) for (const s of [-1, 1]) loft(out, range(a.n, 0, a.n).map(i => {
    const k = 0.35 + 0.65 * smooth(Math.min(i, a.n - i) / 7);
    return section(k).map(([r, o, up]) => { const R = a.edge[i] + r, x = a.near[i] + (a.far[i] - a.near[i]) * up + o; return [s * x, Math.max(CLEAR, a.y + Math.sin(a.angle(i)) * R), a.z - Math.cos(a.angle(i)) * R]; });
  }), finish);
}
const ARCHES = {
  1(out, m) { const w = FLARE[1]; alongArches(out, m, k => [[0.085, -0.012, 1], [0.07, 0.002, 1], [0.045, w * 0.45 * k, 0.5], [0.018, w * 0.95 * k, 0], [0, w * k, 0], [-0.006, w * 0.9 * k, 0], [-0.006, -0.03, 0], [0.03, -0.03, 0]], 'paint'); },
  2(out, m) { // bolted-on black arches
    const w = FLARE[2];
    alongArches(out, m, k => [[0.078, -0.012, 1], [0.076, 0.007, 1], [0.052, 0.012 + w * 0.2 * k, 0.6], [0.036, w * 0.85 * k, 0.2], [0.004, w * k, 0], [-0.008, w * 0.94 * k, 0], [-0.008, -0.03, 0], [0.03, -0.03, 0]], SATIN);
    for (const a of m.arches) for (const s of [-1, 1]) for (let i = 4; i < a.n; i += 8) { // bolt heads
      const R = a.edge[i] + 0.064, x = a.near[i] + (a.far[i] - a.near[i]) * 0.8, y = a.y + Math.sin(a.angle(i)) * R, z = a.z - Math.cos(a.angle(i)) * R;
      loft(out, [0, 0.016].map(o => range(5, 0, 5 / 6).map(q => [s * (x + o), y + 0.007 * Math.sin(q * 6.2832), z + 0.007 * Math.cos(q * 6.2832)])), [0.4, 0.3, 1]);
    }
  },
};

const BUILD = { front: (out, m, kind) => FRONT[kind](out, m.ends[0]), rear: (out, m, kind, pipes, id) => REAR[kind](out, m.ends[1], pipes, DARK.includes(id) ? SATIN : 'paint'), skirts: (out, m, kind) => SKIRTS[kind](out, m), arches: (out, m, kind) => ARCHES[kind](out, m) };

/** Parts of one kind ('front' | 'skirts' | 'rear' | 'arches') as [{ mat, geo }], in the space of the body meshes. Shared by all cars of the model. */
export function kitFor(template, id, part, kind) {
  const cache = (template.kit ??= {}), key = part + kind;
  if (cache[key]) return cache[key];
  const body = bodyOf(template, id), shape = (template.shape ??= measure(body, id)), out = { pos: [], finish: [] };
  const pipes = [];
  template.scene.traverse(o => { if (o.name.startsWith('exhaust_')) pipes.push(o.position); });
  BUILD[part](out, shape, kind, pipes, id);
  return (cache[key] = partsOf(out, body));
}
