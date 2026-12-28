// Offline: node src/world/themes/pass/bake.mjs  Writes public/textures/pass/land.bin, relief.webp and light.webp.
// Mountains grow by uplift against stream-power erosion (implicit scheme after Braun & Willett 2013) with a talus limit.
import fs from 'node:fs';
import sharp from 'sharp';
import { setTrack } from '../../../track/trackData.js';
import { createKit } from '../../kit.js';
import { fbm, mix, noise, random, smooth } from '../../lib.js';
import { C, HIGH, LOW, macro, SIZE } from './land.js';
import { SUN } from './sun.js';

setTrack('pass');
const kit = createKit({ sun: { dir: SUN } }, 'pass', null), OUT = new URL('../../../../public/textures/pass/', import.meta.url).pathname;
const FREE = 90; // metres from the road where erosion takes over

function setup(N) {
  const cell = SIZE / N, n2 = N * N, h = new Float32Array(n2), pin = new Uint8Array(n2), up = new Float32Array(n2), tal = new Float32Array(n2);
  for (let j = 0, k = 0; j < N; j++) for (let i = 0; i < N; i++, k++) {
    const x = C.x - SIZE / 2 + (i + 0.5) * cell, z = C.z - SIZE / 2 + (j + 0.5) * cell, n = { ...kit.nearest(x, z) };
    const inside = n.lat > 0, gapA = Math.atan2(z - C.z, x - C.x), da = Math.abs(Math.atan2(Math.sin(gapA - 3.55), Math.cos(gapA - 3.55))); // the valley leaves to the west-south-west
    const m = macro(x, z, { ...n, d: inside ? n.d : Math.min(n.d, 170) }, kit.STEP);
    h[k] = m + (inside ? 0 : 30 * fbm(x / 160, z / 160, 5) * smooth(FREE, 300, n.d) + 420 * fbm(x / 700 + 9, z / 700, 5) * smooth(150, 1100, n.d));
    pin[k] = inside || n.d < FREE || i < 2 || j < 2 || i > N - 3 || j > N - 3 ? 1 : 0;
    const north = smooth(-0.9, 0.7, Math.sin(gapA)), gap = smooth(0.12, 0.75, da);
    up[k] = smooth(FREE, 520, n.d) * mix(0.10, 1, gap) * mix(0.62, 1.12, north) * (0.55 + 0.95 * noise(x / 1300 + 3.3, z / 1300 + 1.7)) * (1 - 0.75 * smooth(3300, 4700, Math.hypot(x - C.x, z - C.z)));
    tal[k] = 1.0 + 0.8 * fbm(x / 420 + 40, z / 420, 3) + 0.25 * noise(x / 60, z / 60);
    if (i < 2 || j < 2 || i > N - 3 || j > N - 3) h[k] = 0;
  }
  return { N, cell, h, pin, up, tal };
}

const jig = Float32Array.from({ length: 65536 }, ((r) => () => 0.65 + 0.7 * r())(random(5))); // breaks up the eight grid directions
/** One receiver per cell by priority flood from the pinned cells, so there are no pits. Returns the order from low to high. */
function flow({ N, cell, h, pin }, rec, order) {
  const n2 = N * N, seen = new Uint8Array(n2), hk = new Float32Array(n2 + 1), hv = new Int32Array(n2 + 1); let hn = 0;
  const push = (v, key) => { let i = ++hn; while (i > 1 && hk[i >> 1] > key) { hk[i] = hk[i >> 1]; hv[i] = hv[i >> 1]; i >>= 1; } hk[i] = key; hv[i] = v; };
  const pop = () => { const r = hv[1], key = hk[hn], v = hv[hn--]; let i = 1; for (;;) { let c = i * 2; if (c > hn) break; if (c < hn && hk[c + 1] < hk[c]) c++; if (hk[c] >= key) break; hk[i] = hk[c]; hv[i] = hv[c]; i = c; } hk[i] = key; hv[i] = v; return r; };
  const nb = [-1, 1, -N, N, -N - 1, -N + 1, N - 1, N + 1];
  for (let k = 0; k < n2; k++) if (pin[k]) { seen[k] = 1; rec[k] = k; const i = k % N, j = (k / N) | 0; if (i > 0 && j > 0 && i < N - 1 && j < N - 1 && nb.some((o) => !pin[k + o])) push(k, h[k]); }
  let c = 0;
  while (hn) {
    const level = hk[1], k = pop(); if (!pin[k]) order[c++] = k;
    for (let q = 0; q < 8; q++) { const m = k + nb[q]; if (m < 0 || m >= n2 || seen[m]) continue; seen[m] = 1; rec[m] = k; push(m, Math.max(h[m], level + 1e-3)); }
  }
  // steepest descent where one exists
  for (let a = 0; a < c; a++) { const k = order[a]; let best = 0; for (let q = 0; q < 8; q++) { const m = k + nb[q], s = (h[k] - h[m]) / (q < 4 ? 1 : 1.4142) * jig[(k * 8 + q) & 65535]; if (s > best && h[m] < h[k]) { best = s; rec[k] = m; } } }
  return c;
}
function erode(g, steps, dt, U) {
  const { N, cell, h, pin, up, tal } = g, n2 = N * N, rec = new Int32Array(n2), order = new Int32Array(n2), area = new Float32Array(n2);
  for (let t = 0; t < steps; t++) {
    const c = flow(g, rec, order); area.fill(cell * cell);
    // The flood order is topological for flood receivers; after steepest descent, sort by height keeps it valid.
    const ord = order.subarray(0, c).slice(); ord.sort((a, b) => h[a] - h[b]);
    for (let a = c - 1; a >= 0; a--) { const k = ord[a]; if (!pin[k]) area[rec[k]] += area[k]; }
    for (let a = 0; a < c; a++) {
      const k = ord[a], r = rec[k], diag = Math.abs(k - r) === 1 || Math.abs(k - r) === N ? 1 : 1.4142, dx = cell * diag;
      const F = dt * Math.sqrt(area[k]) / dx; h[k] = (h[k] + dt * U * up[k] + F * h[r]) / (1 + F);
      h[k] = Math.min(h[k], h[r] + tal[k] * dx);
    }
    if (t % 20 === 0) { let m = 0; for (const v of h) m = Math.max(m, v); console.log(N, t, 'max', m.toFixed(0)); }
  }
}
function refine(a, N) { // bicubic-ish upsample of the free cells with fresh detail
  const b = setup(N), R = N / a.N;
  const at = (i, j) => a.h[Math.max(0, Math.min(a.N - 1, j)) * a.N + Math.max(0, Math.min(a.N - 1, i))];
  for (let j = 0, k = 0; j < N; j++) for (let i = 0; i < N; i++, k++) {
    if (b.pin[k]) continue;
    const wx = (fbm(i / R / 6, j / R / 6, 2) - 0.37) * 1.6, wz = (fbm(i / R / 6 + 50, j / R / 6, 2) - 0.37) * 1.6; // the warp hides the 8-neighbour grid
    const u = (i + 0.5) / R - 0.5 + wx, v = (j + 0.5) / R - 0.5 + wz, p = Math.floor(u), q = Math.floor(v), s = u - p, t = v - q;
    b.h[k] = mix(mix(at(p, q), at(p + 1, q), s), mix(at(p, q + 1), at(p + 1, q + 1), s), t) + (noise(i / 2.3, j / 2.3) - 0.5) * b.cell * 0.5;
  }
  return b;
}
/** Cuts branching gullies down the slopes: octaves of cell noise whose stripes run along the fall line. */
function gullies({ N, cell, h, pin }) {
  const o = h.slice(), hash = (a, b, c) => noise(a * 1.37 + c * 17.7 + 0.5, b * 1.91 + 0.5);
  for (let j = 2; j < N - 2; j++) for (let i = 2; i < N - 2; i++) {
    const k = j * N + i; if (pin[k]) continue;
    let gx = 0, gz = 0; for (let q = -1; q <= 1; q++) { gx += (o[k + q * N + 2] - o[k + q * N - 2]) / (12 * cell); gz += (o[k + q + 2 * N] - o[k + q - 2 * N]) / (12 * cell); }
    const x = i * cell, z = j * cell; let add = 0;
    for (let oct = 0, wave = 210; oct < 4 && wave > cell * 3; oct++, wave *= 0.48) {
      const slope = Math.hypot(gx, gz) + 1e-6, sx = -gz / slope, sz = gx / slope, amp = wave * 0.105 * smooth(0.25, 0.9, slope), u = x / wave, v = z / wave, cu = Math.floor(u), cv = Math.floor(v);
      let c = 0, s = 0, w = 0;
      for (let b = -1; b <= 2; b++) for (let a = -1; a <= 2; a++) {
        const px = cu + a - hash(cu + a, cv + b, oct), pz = cv + b - hash(cu + a, cv + b, oct + 9), dx = u - px, dz = v - pz, k2 = Math.exp(-(dx * dx + dz * dz) * 2.2), ph = (dx * sx + dz * sz) * 6.283;
        c += Math.cos(ph) * k2; s += Math.sin(ph) * k2; w += k2;
      }
      c /= w; s /= w; add += amp * (Math.abs(c) ** 0.8 * Math.sign(c)) ; const t = -s * 6.283 / wave * amp; gx += t * sx * 0.8; gz += t * sz * 0.8;
    }
    h[k] = o[k] + add * edge(k);
  }
  function edge(k) { let m = 1; for (const q of [-12, 12, -12 * N, 12 * N, -6, 6, -6 * N, 6 * N]) if (pin[k + q]) m -= 0.13; return Math.max(0, m); }
}
const T0 = Date.now(), UP = +(process.env.UP ?? 190);
let g = setup(512); erode(g, 230, 0.09, UP);
g = refine(g, 1024); erode(g, 45, 0.02, UP);
if (!process.env.FAST) { g = refine(g, 2048); erode(g, 10, 0.008, UP); }
gullies(g);
console.log('eroded', (Date.now() - T0) / 1000);

const { N, cell, h } = g;
{ // round the crests near the road, where the terrain mesh is too coarse for a knife edge
  const w = new Float32Array(N * N), R = 640 / cell, mid = N / 2; let list = [];
  for (let j = Math.floor(mid - 1.4 * R); j < mid + 1.4 * R; j++) for (let i = Math.floor(mid - 1.4 * R); i < mid + 1.4 * R; i++) { const x = C.x - SIZE / 2 + (i + 0.5) * cell, z = C.z - SIZE / 2 + (j + 0.5) * cell, d = kit.nearest(x, z).d, k = smooth(40, 60, d) * (1 - smooth(120, 230, d)); if (k > 0) { w[j * N + i] = k; list.push(j * N + i); } }
  for (let t = 0; t < Math.round(260 / cell); t++) { const o = h.slice(); for (const k of list) h[k] = o[k] + w[k] * ((o[k - 1] + o[k + 1] + o[k - N] + o[k + N]) / 4 - o[k]); }
}
{ // light smoothing removes single-cell noise
  const o = h.slice(); for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) { const k = j * N + i; if (!g.pin[k]) h[k] = o[k] * 0.5 + (o[k - 1] + o[k + 1] + o[k - N] + o[k + N]) * 0.125; }
}
// ---- 1024 heights
{ const M = 1024, R = N / M, b = new Uint16Array(M * M); for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { let s = 0; for (let q = 0; q < R; q++) for (let p = 0; p < R; p++) s += h[(j * R + q) * N + i * R + p]; b[j * M + i] = Math.max(0, Math.min(65535, Math.round((s / R / R - LOW) / (HIGH - LOW) * 65535))); } fs.writeFileSync(OUT + 'land.bin', Buffer.from(b.buffer)); }
// ---- relief: normal xz in rg, hollow/ridge in b; light: sun visibility in r, sky visibility in g
const rel = Buffer.alloc(N * N * 3), lit = Buffer.alloc(N * N * 3), H = (i, j) => h[Math.max(0, Math.min(N - 1, Math.round(j))) * N + Math.max(0, Math.min(N - 1, Math.round(i)))];
const bil = (x, y) => { const i = Math.max(0, Math.min(N - 2, Math.floor(x))), j = Math.max(0, Math.min(N - 2, Math.floor(y))), a = x - i, b = y - j, k = j * N + i; return (h[k] * (1 - a) + h[k + 1] * a) * (1 - b) + (h[k + N] * (1 - a) + h[k + N + 1] * a) * b; };
// blurred copy for curvature
const blur = (() => { const r = Math.round(40 / cell), t = new Float32Array(N * N), o = new Float32Array(N * N); for (let j = 0; j < N; j++) { let s = 0; for (let i = -r; i < N; i++) { if (i + r < N) s += h[j * N + i + r]; if (i - r - 1 >= 0) s -= h[j * N + i - r - 1]; if (i >= 0) t[j * N + i] = s / (Math.min(N - 1, i + r) - Math.max(0, i - r) + 1); } } for (let i = 0; i < N; i++) { let s = 0; for (let j = -r; j < N; j++) { if (j + r < N) s += t[(j + r) * N + i]; if (j - r - 1 >= 0) s -= t[(j - r - 1) * N + i]; if (j >= 0) o[j * N + i] = s / (Math.min(N - 1, j + r) - Math.max(0, j - r) + 1); } } return o; })();
const sl = Math.hypot(...SUN), sd = SUN.map((v) => v / sl), flat = Math.hypot(sd[0], sd[2]), tanSun = sd[1] / flat, ux = sd[0] / flat, uz = sd[2] / flat;
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
  const k = j * N + i, gx = (H(i - 1, j) - H(i + 1, j)) / (2 * cell), gz = (H(i, j - 1) - H(i, j + 1)) / (2 * cell), l = Math.hypot(gx, 1, gz);
  rel[k * 3] = Math.round(127.5 + 127.5 * gx / l); rel[k * 3 + 1] = Math.round(127.5 + 127.5 * gz / l); rel[k * 3 + 2] = Math.max(0, Math.min(255, 128 + (h[k] - blur[k]) * 4));
  let sun = 1; for (let t = 2; t < 420; t += 1 + t * 0.03) { const e = bil(i + ux * t, j + uz * t) - h[k] - t * cell * tanSun; sun = Math.min(sun, 0.5 - e / (cell * 0.35 * t * 0.12 + 3)); if (sun <= 0) break; }
  let sky = 0; for (let a = 0; a < 8; a++) { const cx = Math.cos(a * 0.7854), cz = Math.sin(a * 0.7854); let m = 0; for (const t of [2, 5, 11, 24, 50, 100]) m = Math.max(m, (H(i + cx * t, j + cz * t) - h[k]) / (t * cell)); sky += 1 - m / Math.hypot(1, m); }
  lit[k * 3] = 255 * Math.max(0, Math.min(1, sun)); lit[k * 3 + 1] = 255 * sky / 8; lit[k * 3 + 2] = 0;
}
await sharp(rel, { raw: { width: N, height: N, channels: 3 } }).webp({ quality: 88 }).toFile(OUT + 'relief.webp');
await sharp(lit, { raw: { width: N, height: N, channels: 3 } }).resize(1024).webp({ quality: 82 }).toFile(OUT + 'light.webp');
// preview
const pv = Buffer.alloc(N * N * 3);
for (let k = 0; k < N * N; k++) { const nx = rel[k * 3] / 127.5 - 1, nz = rel[k * 3 + 1] / 127.5 - 1, ny = Math.sqrt(Math.max(0, 1 - nx * nx - nz * nz)), d = Math.max(0, nx * sd[0] + ny * sd[1] + nz * sd[2]) * lit[k * 3] / 255, v = 60 + 170 * d + (lit[k * 3 + 1] - 128) * 0.2; pv[k * 3] = Math.min(255, v); pv[k * 3 + 1] = Math.min(255, v); pv[k * 3 + 2] = Math.min(255, v + 20); }
if (process.env.PREVIEW) await sharp(pv, { raw: { width: N, height: N, channels: 3 } }).resize(1400).jpeg({ quality: 88 }).toFile(process.env.PREVIEW);
console.log('done', (Date.now() - T0) / 1000);
