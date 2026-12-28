// Spoilers for tuned cars, built in code. The boot or roof edge is measured from the model, so they follow every body.
import { BufferAttribute, BufferGeometry, Vector3 } from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { CARS } from './specs.js';

// Factory wings come off when another one is fitted: connected pieces wholly inside the box [lo, hi] that reach above `top`.
const WINGS = {
  supra4: { box: [[-0.7, 0.86, -2.25], [0.7, 1.17, -1.7]], top: 1.1 },
  r34: { box: [[-0.71, 0.96, -2.23], [0.71, 1.23, -1.86]], top: 1.1 },
  rx7: { box: [[-0.67, 0.8, -2.14], [0.67, 1.05, -1.68]], top: 0.98 },
  supra: { box: [[-0.65, 0.77, -2.08], [0.65, 1.11, -1.41]], top: 1.04 },
  gtr: { box: [[-0.79, 0.95, -2.29], [0.79, 1.2, -1.81]], top: 1.1 },
  gt3rs: { box: [[-0.89, 0.85, -2.26], [0.89, 1.4, -1.62]], top: 1.08 },
};
const ROOF = ['lc200', 'lc300']; // the edge is the roof, not a boot: everything is lower
export const CARBON = [0.014, 0.16, 0], STEEL = [0.025, 0.5, 0.6]; // grey, roughness, metalness of the trim material

/** Body meshes with their matrix to car space, and the same geometry without the factory wing. Cached on the template. */
export function bodyOf(template, id) {
  if (template.body) return template.body;
  const { scene } = template, body = [];
  scene.updateMatrixWorld(true);
  scene.getObjectByName('body').traverse(o => { if (o.isMesh) body.push({ name: o.name, mat: o.material.name, m: o.matrixWorld, geo: o.geometry, bare: withoutWing(o, WINGS[id]) }); });
  return (template.body = body);
}
function withoutWing({ geometry, matrixWorld }, wing) {
  if (!wing) return geometry;
  const P = geometry.attributes.position, idx = geometry.index.array, up = new Int32Array(P.count).fill(-1), weld = new Map(), v = new Vector3(), [lo, hi] = wing.box;
  const find = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  for (let i = 0; i < P.count; i++) {
    v.fromBufferAttribute(P, i).applyMatrix4(matrixWorld);
    if (v.x < lo[0] || v.y < lo[1] || v.z < lo[2] || v.x > hi[0] || v.y > hi[1] || v.z > hi[2]) continue;
    const key = `${Math.round(v.x * 2000)},${Math.round(v.y * 2000)},${Math.round(v.z * 2000)}`;
    up[i] = i;
    if (weld.has(key)) up[i] = find(weld.get(key)); else weld.set(key, i);
  }
  for (let t = 0; t < idx.length; t += 3) for (const j of [1, 2]) if (up[idx[t]] >= 0 && up[idx[t + j]] >= 0) up[find(idx[t])] = find(idx[t + j]);
  const fixed = new Set(), tall = new Set();
  for (let t = 0; t < idx.length; t += 3) {
    const tri = [idx[t], idx[t + 1], idx[t + 2]], out = tri.some(i => up[i] < 0);
    for (const i of tri) if (up[i] >= 0) { if (out) fixed.add(find(i)); if (v.fromBufferAttribute(P, i).applyMatrix4(matrixWorld).y > wing.top) tall.add(find(i)); }
  }
  const kept = idx.filter((_, i) => { const a = idx[i - i % 3]; if (up[a] < 0) return true; const r = find(a); return fixed.has(r) || !tall.has(r); });
  if (kept.length === idx.length) return geometry;
  const g = new BufferGeometry();
  for (const k in geometry.attributes) g.setAttribute(k, geometry.attributes[k]);
  g.setIndex(new BufferAttribute(kept, 1));
  g.boundingBox = geometry.boundingBox; g.boundingSphere = geometry.boundingSphere;
  return g;
}

/** Top surface of the tail as a height field, and the smoothed line of the boot edge. */
function measureTail(body, id) {
  const { width, length, height } = CARS[id], DX = 0.02, DZ = 0.01, nx = Math.ceil(width / 2 / DX) + 1, nz = 130, z0 = -length / 2 - 0.12;
  const H = new Float32Array(nx * nz).fill(-1), a = new Vector3(), b = new Vector3(), c = new Vector3();
  for (const { mat, m, bare } of body) {
    if (/lens|badge|light|logo|decal/.test(mat)) continue;
    const P = bare.attributes.position, idx = bare.index.array;
    for (let t = 0; t < idx.length; t += 3) {
      a.fromBufferAttribute(P, idx[t]).applyMatrix4(m);
      if (a.z > z0 + nz * DZ + 0.3) continue;
      b.fromBufferAttribute(P, idx[t + 1]).applyMatrix4(m); c.fromBufferAttribute(P, idx[t + 2]).applyMatrix4(m);
      const d = (b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z);
      if (Math.abs(d) < 1e-9) continue;
      const i0 = Math.ceil(Math.min(a.x, b.x, c.x) / DX), i1 = Math.floor(Math.max(a.x, b.x, c.x) / DX);
      const k0 = Math.max(0, Math.ceil((Math.min(a.z, b.z, c.z) - z0) / DZ)), k1 = Math.min(nz - 1, Math.floor((Math.max(a.z, b.z, c.z) - z0) / DZ));
      for (let i = i0; i <= i1; i++) for (let k = k0; k <= k1; k++) {
        const x = i * DX - a.x, z = k * DZ + z0 - a.z, u = (x * (c.z - a.z) - (c.x - a.x) * z) / d, w = ((b.x - a.x) * z - x * (b.z - a.z)) / d;
        if (u < -1e-4 || w < -1e-4 || u + w > 1.0001 || Math.abs(i) >= nx) continue;
        const q = Math.abs(i) * nz + k, y = a.y + u * (b.y - a.y) + w * (c.y - a.y);
        if (y > H[q]) H[q] = y;
      }
    }
  }
  /** Height of the top surface; the lowest of the neighbours, so nothing built on it can float. */
  const at = (x, z) => {
    const i = Math.min(nx - 1, Math.abs(x) / DX), k = Math.min(nz - 1, Math.max(0, (z - z0) / DZ));
    let y = 9; for (const p of [Math.floor(i), Math.ceil(i)]) for (const q of [Math.floor(k), Math.ceil(k)]) { const h = H[p * nz + q]; if (h > 0) y = Math.min(y, h); }
    return y;
  };
  const mean = (x, z) => { // interpolated; empty cells count as the lowest neighbour
    const i = Math.min(nx - 1.001, Math.abs(x) / DX), k = Math.min(nz - 1.001, Math.max(0, (z - z0) / DZ)), a = Math.floor(i), b = Math.floor(k), low = at(x, z);
    const h = (p, q) => { const y = H[p * nz + q]; return y > 0 ? y : low; }, row = p => h(p, b) + (h(p, b + 1) - h(p, b)) * (k - b);
    return row(a) + (row(a + 1) - row(a)) * (i - a);
  };
  // The edge is the outermost point towards up-and-back in every lengthwise slice.
  const edge = [];
  for (let i = 0; i < nx; i++) {
    let best = -9, e = null;
    for (let k = 0; k < 90; k++) { const y = H[i * nz + k], s = y - 0.9 * k * DZ; if (y > height * 0.55 && s > best) { best = s; e = [i * DX, y, z0 + k * DZ]; } }
    if (!e || (edge.length && (Math.abs(e[1] - edge.at(-1)[1]) > 0.05 || Math.abs(e[2] - edge.at(-1)[2]) > 0.09 || e[1] < edge[0][1] - 0.1 || e[2] > edge[0][2] + 0.24))) break;
    edge.push(e);
  }
  const end = edge.at(-1)[0], half = end * (id === 'veyron' ? 0.8 : 1), line = axis => { // least squares: p + q x^2 + r x^4
    const A = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
    for (const e of edge) { const t = (e[0] / end) ** 2, f = [1, t, t * t]; for (let r = 0; r < 3; r++) { for (let s = 0; s < 3; s++) A[r][s] += f[r] * f[s]; A[r][3] += f[r] * e[axis]; } }
    for (let r = 0; r < 3; r++) for (let s = 0; s < 3; s++) if (s !== r) { const k = A[s][r] / A[r][r]; for (let j = r; j < 4; j++) A[s][j] -= k * A[r][j]; }
    const [p, q, r] = A.map((row, j) => row[3] / row[j]);
    return x => { const t = (x / end) ** 2; return p + q * t + r * t * t; };
  };
  return { half, y: line(1), z: line(2), at, mean, roof: height };
}

// ---- lofted shapes: rings of [x, y, z] with the same number of points, closed around, capped at both ends
export function loft(out, rings, finish) {
  const from = out.pos.length, push = (...p) => { for (const q of p) out.pos.push(...q); for (let i = 0; i < 3; i++) out.finish.push(finish); }, n = rings[0].length;
  for (let r = 1; r < rings.length; r++) for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, [a, b, c, d] = [rings[r - 1][i], rings[r - 1][j], rings[r][j], rings[r][i]];
    push(a, b, c); push(a, c, d);
  }
  const cap = (ring, flip) => { for (let i = 1; i < n >> 1; i++) for (const t of [[i - 1, i, n - 1 - i], [i - 1, n - 1 - i, n - i]]) { const [a, b, c] = t.map(k => ring[k % n]); if (flip) push(a, c, b); else push(a, b, c); } };
  cap(rings[0], true); cap(rings.at(-1), false);
  // Faces must look outwards whichever way the rings ran: the signed volume tells.
  const P = out.pos, [ox, oy, oz] = P.slice(from, from + 3); let volume = 0;
  for (let i = from; i < P.length; i += 9) {
    const [a, b, c, d, e, f, g, h, k] = P.slice(i, i + 9).map((v, j) => v - [ox, oy, oz][j % 3]);
    volume += a * (e * k - f * h) + b * (f * g - d * k) + c * (d * h - e * g);
  }
  if (volume < 0) for (let i = from; i < P.length; i += 9) for (let k = 3; k < 6; k++) [P[i + k], P[i + k + 3]] = [P[i + k + 3], P[i + k]];
}
/** Wing section as [along the chord from the trailing edge, up]: upper side to the nose and back along the lower side. */
const FOIL = (() => {
  const up = [], low = [], N = 11;
  for (let i = 0; i <= N; i++) {
    const s = (1 - Math.cos(Math.PI * i / N)) / 2, c = 1 - s, th = 0.62 * (0.2969 * Math.sqrt(c) - 0.126 * c - 0.3516 * c * c + 0.2843 * c ** 3 - 0.1015 * c ** 4) + 0.006, sag = -0.22 * s * c;
    up.push([s, sag + th]); if (i && i < N) low.unshift([s, sag - th]);
  }
  low.push([0, -0.006]);
  return [...up, ...low];
})();
export const spread = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i / n * 2 - 1));
export const smooth = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };

const BUILD = {
  1(out, tail, roof) { // low lip that grows out of the panel
    const w = tail.half * 0.97, h = roof ? 0.02 : 0.034, back = roof ? 0.045 : 0.02;
    loft(out, spread(48, t => {
      const s = Math.sign(t) * Math.abs(t) ** 0.8, x = s * w, k = 0.12 + 0.88 * (1 - Math.abs(s) ** 7), y = tail.y(x), z = tail.z(x);
      const panel = q => Math.min([-0.05, -0.025, 0, 0.025, 0.05].reduce((sum, e) => sum + tail.mean(x + e * k, z + q) / 5, 0), y + 0.05), f = panel(0.1);
      const on = (q, rise) => [z + q, Math.max(panel(q), f + (y - f) * (1 - q / 0.1)) + rise];
      return [[z + 0.1, f - 0.008], on(0.098, 0.003), on(0.074, 0.004 + h * 0.03 * k), on(0.05, 0.004 + h * 0.18 * k), on(0.026, 0.004 + h * 0.45 * k), [z - back * k, y + h * k], [z - (back + 0.003) * k, y + (h - 0.007) * k], [z + 0.004, y + (h - 0.03) * k - 0.008], [z + 0.015, y - 0.03], [z + 0.03, y - 0.035], [z + 0.07, f - 0.035]].map(([q, p]) => [x, p, q]);
    }), 'paint');
  },
  2(out, tail, roof) { // hoop: a wing whose ends turn down onto the panel
    const w = tail.half * (roof ? 0.9 : 0.93), rise = roof ? 0.075 : 0.125, R = roof ? 0.09 : 0.15, top = tail.y(0) + rise, n = 64;
    loft(out, spread(n, t => {
      // path: straight centre, then an elliptical quarter turn down into the body
      const s = Math.sign(t), u = Math.abs(t), bend = Math.max(0, (u - 0.62) / 0.38), a = bend * Math.PI / 2 * 0.86, straight = w - R;
      const x = s * (bend ? straight + R * Math.sin(a) : straight * u / 0.62), foot = tail.at(w * 0.985, tail.z(w) + 0.1) - 0.03;
      const y = bend ? foot + (top - foot) * (1 - (1 - Math.cos(a)) / (1 - Math.cos(Math.PI / 2 * 0.86))) : top;
      const tx = Math.cos(a), ty = -s * Math.sin(a) * Math.min(1, (top - foot) / R), l = Math.hypot(tx, ty), nx = -ty / l, ny = tx / l;
      const chord = (roof ? 0.15 : 0.155) + 0.045 * smooth(bend), z = tail.z(x) - 0.012 + 0.03 * smooth(bend), A = 0.13 * (1 - bend);
      return FOIL.map(([c, h]) => { const q = c * chord, p = h * chord * 0.85, along = q * Math.cos(A) + p * Math.sin(A), upw = p * Math.cos(A) - q * Math.sin(A) + chord * 0.09; return [x + nx * upw, y + ny * upw, z + along]; });
    }), 'paint');
  },
  3(out, tail, roof, id) { // GT wing on two uprights
    const { width } = CARS[id], w = width * (roof ? 0.4 : 0.44), chord = roof ? 0.2 : 0.25, A = 0.15, ye = tail.y(0), ze = tail.z(0);
    const y = roof ? ye + 0.14 : ye + Math.max(0.2, Math.min(0.29, tail.roof + 0.02 - ye)), z = ze - (roof ? 0.02 : 0.05), px = Math.min(tail.half * 0.62, 0.4);
    const place = ([c, h], k = 1) => { const q = c * chord, p = h * chord * k; return [y + p * Math.cos(A) - q * Math.sin(A), z + q * Math.cos(A) + p * Math.sin(A)]; };
    loft(out, spread(16, t => FOIL.map(p => [t * w, ...place(p, 0.95)])), CARBON);
    loft(out, spread(2, t => [[0.0, 0.0], [0.0, 0.055], [0.014, 0.055], [0.02, 0.0]].map(p => [t * (w - 0.004), ...place(p)])), CARBON); // gurney flap
    for (const s of [-1, 1]) {
      const plate = [[-0.06, 0.1], [0.3, 0.16], [0.9, 0.13], [1.06, 0.06], [1.04, -0.12], [0.75, -0.25], [0.12, -0.28], [-0.07, -0.18]];
      loft(out, [-1, 1].map(e => plate.map(p => [s * w + e * 0.0045, ...place(p)])), CARBON);
      // upright: a thin blade from the lid to the underside of the wing, on a small foot
      const zf = ze + (roof ? 0.07 : 0.1), zb = zf + (roof ? 0.13 : 0.2), foot = [zf, zb].map(q => tail.at(s * px, q) - 0.02), [tb, tf] = [place([0.22, -0.05]), place([0.72, -0.05])];
      const side = e => { const x = s * px + e * 0.006; return [...[0, 0.25, 0.5, 0.75, 1].map(u => [x, foot[0] + (tb[0] - foot[0]) * u, zf + (tb[1] - zf) * smooth(u) ** 1.2]), ...[1, 0.75, 0.5, 0.25, 0].map(u => [x, foot[1] + (tf[0] - foot[1]) * u, zb + (tf[1] - zb) * smooth(u) ** 0.8])]; };
      loft(out, [side(-1), side(1)], STEEL);
      loft(out, [-1, 1].map(e => { const x = s * px + e * 0.028, zs = [0, 0.25, 0.5, 0.75, 1].map(u => zf - 0.015 + (zb - zf + 0.03) * u); return [...zs.map(q => [x, tail.at(x, q) + 0.008, q]), ...zs.reverse().map(q => [x, tail.at(x, q) - 0.02, q])]; }), STEEL);
    }
  },
};

/** Lofted shapes as [{ mat: 'paint' | 'trim', geo }], ready to hang next to the body meshes. */
export function partsOf(out, body) {
  const paint = body.find(b => b.mat === 'paint'), inverse = paint.m.clone().invert(), parts = [];
  for (const mat of ['paint', 'trim']) {
    const pick = out.finish.map((f, i) => i).filter(i => (out.finish[i] === 'paint') === (mat === 'paint'));
    if (!pick.length) continue;
    const pos = new Float32Array(pick.flatMap(i => out.pos.slice(i * 3, i * 3 + 3))), raw = new BufferGeometry().setAttribute('position', new BufferAttribute(pos, 3));
    const geo = toCreasedNormals(raw, 0.6), N = geo.attributes.normal, color = new Float32Array(pick.length * 4), uv = new Float32Array(pick.length * 2);
    pick.forEach((i, j) => {
      const f = out.finish[i], open = 0.8 + 0.2 * N.getY(j);
      if (f === 'paint') color.set([1, 1, 1, open], j * 4);
      else { color.set([f[0], f[0], f[0], open], j * 4); uv.set([(f[1] * 31 + 0.5) / 32, (f[2] * 31 + 0.5) / 32], j * 2); }
    });
    geo.setAttribute('color', new BufferAttribute(color, 4)); geo.setAttribute('uv', new BufferAttribute(uv, 2));
    geo.applyMatrix4(inverse);
    parts.push({ mat, geo });
  }
  return parts;
}

/** { parts: [{ mat: 'paint' | 'trim', geo }], bare: { meshName: geometry } }. Geometry is in the space of the body meshes; shared by all cars of the model. */
export function spoilerFor(template, id, kind) {
  const cache = (template.spoilers ??= {});
  if (cache[kind]) return cache[kind];
  const body = bodyOf(template, id), tail = (template.tail ??= measureTail(body, id)), out = { pos: [], finish: [] };
  BUILD[kind](out, tail, ROOF.includes(id), id);
  const parts = partsOf(out, body);
  return (cache[kind] = { parts, bare: Object.fromEntries(body.filter(b => b.bare !== b.geo).map(b => [b.name, b.bare])) });
}
