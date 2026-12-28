// Relief on the buildings that face the avenue (balconies, entrances, roofs), and what stands beside them: fences, billboards, monuments.
import { SphereGeometry } from 'three';
import * as D from '../../../track/trackData.js';
import { random } from '../../lib.js';
import { at, box, cyl, paint, sign, T } from '../../shapes.js';
import map from './map.json';

const BOARDS = ['#8f9aa0', '#a5866a', '#c9c3b4', '#6f8791', '#b9a27e', '#d8d4c8', '#7e5a45'], TRIM = '#4c4f52', GLASS = '#10161b';
export const ADS = 4;

/** Fronts are the walls from createBuildings(); their local +Z looks at the road. */
export function dressFronts(b, fronts) {
  const r = random(31), pick = (list) => list[Math.floor(r() * list.length)];
  for (const f of fronts) {
    if (f.d > 58 || f.length > 170) continue;
    const m = T(f.x - Math.sin(f.yaw) * 0.12, f.y, f.z - Math.cos(f.yaw) * 0.12, 0, f.yaw, 0), base = f.y0 - f.y, top = base + f.H, L = f.length, plain = f.style !== 2;
    // The same grid of windows as in the facade shader.
    const wide = f.style === 1 ? 3.1 : 2.9, n = Math.max(1, Math.floor(L / wide)), floors = Math.max(1, Math.floor((f.H - 0.6) / 3.3)), fh = (f.H - 0.6) / floors, X = (i) => ((i + 0.5) / n - 0.5) * L, cw = L / n;
    if (plain) {
      b.add(b.solid, m, paint(box(L + 0.5, 0.28, 0.5, 0, top - 0.1, 0.12), f.color), paint(box(L + 0.24, 0.16, 0.3, 0, top - 0.36, 0.06), f.color), paint(box(L + 0.1, 1.5, 0.16, 0, -0.15, 0.05), '#77726a'));
      for (const k of [-1, 1]) b.add(b.solid, m, paint(cyl(0.06, 0.06, top - 0.5, k * (L / 2 - 0.25), top / 2 - 0.1, 0.16, 6), '#8d9296'));
      if (f.style === 0 && floors > 1) b.add(b.solid, m, paint(box(L, 0.18, 0.14, 0, base + fh - 0.05, 0.05), f.color));
    }
    if (plain && floors > 3 && n > 3) {
      const every = f.style === 1 ? 3 : 4, first = 1 + Math.floor(r() * (every - 1)), open = r() < 0.3;
      for (let i = first; i < n - 1; i += every) for (let k = 2; k < floors; k++) { // shop signs hang below
        const x = X(i), y = base + k * fh, w = cw * 0.94, board = r() < 0.5 ? f.color : pick(BOARDS);
        b.add(b.solid, m, paint(box(w, 0.14, 1.15, x, y, 0.55), '#a7a297'), paint(box(w, 1.0, 0.06, x, y + 0.55, 1.08), board), ...[-1, 1].map((q) => paint(box(0.06, 1.0, 1.05, x + q * (w / 2 - 0.03), y + 0.55, 0.55), board)));
        if (open && r() < 0.6) { if (r() < 0.5) b.add(b.solid, m, paint(box(w * 0.7, 0.5, 0.03, x, y + 1.5, 0.95), pick(['#d8dde0', '#b8493c', '#3f6f9a', '#e2c46a']))); continue; } // washing
        b.add(b.glass, m, paint(box(w - 0.06, fh - 1.35, 1.0, x, y + 1.05 + (fh - 1.35) / 2, 0.54), GLASS));
        b.add(b.solid, m, paint(box(w, 0.12, 1.12, x, y + fh - 0.24, 0.55), '#cfcabd'), ...[-1, 0, 1].map((q) => paint(box(0.06, fh - 1.35, 0.05, x + q * (w / 2 - 0.03), y + 1.05 + (fh - 1.35) / 2, 1.06), '#dcd9d0')));
      }
    }
    if (plain) for (let i = 0; i < n; i++) if (r() < 0.16) { // air conditioners
      const k = 2 + Math.floor(r() * (floors - 2)); if (k >= floors) continue;
      b.add(b.solid, m, paint(box(0.82, 0.56, 0.32, X(i) + cw * 0.36, base + k * fh + 0.35, 0.2), '#dfe1df'), paint(cyl(0.2, 0.2, 0.02, X(i) + cw * 0.36 - 0.12, base + k * fh + 0.35, 0.37, 10, Math.PI / 2), '#6b6f72'));
    }
    if (L > 12) { // entrance with steps and a canopy
      const x = X(Math.floor(n * (0.2 + 0.6 * r())));
      b.add(b.solid, m, paint(box(3.4, 0.2, 1.8, x, 2.85, 0.9), pick(['#5d6468', '#7b3a30', '#3c566b', '#8a8478'])), paint(box(3.2, 0.16, 1.5, x, 0.1, 0.75), '#9a958b'), paint(box(2.7, 0.16, 1.1, x, 0.26, 0.55), '#a39e93'), paint(box(2.3, 2.5, 0.14, x, 1.4, 0.1), TRIM));
      b.add(b.glass, m, paint(box(0.95, 2.2, 0.06, x - 0.52, 1.42, 0.17), GLASS), paint(box(0.95, 2.2, 0.06, x + 0.52, 1.42, 0.17), GLASS)); b.add(b.glow, m, paint(box(0.5, 0.05, 0.5, x, 2.73, 0.9), '#ffcf8e'));
    }
    // Roof: stair heads, vents, aerials.
    const roof = top - 0.7, deep = -4 - r() * 3;
    for (let x = -L / 2 + 4; x < L / 2 - 4; x += 7 + r() * 11) {
      const q = r();
      if (q < 0.3) b.add(b.solid, m, paint(box(3.2, 2.4, 3, x, roof + 1.2, deep - 1), f.color), paint(box(3.6, 0.16, 3.4, x, roof + 2.45, deep - 1), TRIM));
      else if (q < 0.6) b.add(b.solid, m, paint(box(0.9, 1.5, 0.9, x, roof + 0.75, deep), '#a8a196'), paint(box(1.1, 0.12, 1.1, x, roof + 1.55, deep), '#6d6a64'));
      else if (q < 0.8) b.add(b.metal, m, paint(box(1.9, 1.1, 1.1, x, roof + 0.7, deep), '#b9bec0'));
      else b.add(b.metal, m, paint(cyl(0.035, 0.025, 4.6, x, roof + 2.3, deep, 5), '#8f959a'), ...[3.4, 3.9, 4.4].map((y) => paint(box(1.3 - (y - 3.4) * 0.5, 0.03, 0.03, x, roof + y, deep), '#8f959a')));
    }
  }
}

export function createRoadside(kit, b, built) {
  const r = random(83), { height, nearest } = kit;
  // Fences and garden walls of the map.
  for (const [wall, ...p] of map.fences) for (let i = 0; i + 3 < p.length; i += 2) {
    const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], L = Math.hypot(dx, dz), n = Math.max(1, Math.round(L / 2.6)), yaw = Math.atan2(-dz, dx);
    for (let k = 0; k < n; k++) {
      const x = p[i] + dx * (k + 0.5) / n, z = p[i + 1] + dz * (k + 0.5) / n; if (nearest(x, z).d < 17.5 || built(x, z, 0.3)) continue;
      const m = T(x, height(x, z), z, 0, yaw, 0), w = L / n;
      if (wall) b.add(b.solid, m, paint(box(w + 0.02, 1.9, 0.24, 0, 0.9, 0), '#b7ac98'), paint(box(w + 0.02, 0.1, 0.36, 0, 1.9, 0), '#8d867a'));
      else b.add(b.metal, m, paint(cyl(0.045, 0.045, 1.7, -w / 2, 0.8, 0, 6), '#3d5a4a'), ...[0.25, 1.45].map((y) => paint(box(w, 0.05, 0.04, 0, y, 0), '#3d5a4a')), ...Array.from({ length: 9 }, (_, q) => paint(box(0.025, 1.5, 0.025, (q - 4) * w / 9, 0.85, 0), '#3d5a4a')));
    }
  }
  // Monuments: a bust on a granite block.
  for (const [x, z] of map.statues) {
    if (built(x, z, 1.5)) continue;
    const q = nearest(x, z), t = kit.P[q.i], m = T(x, height(x, z), z, 0, Math.atan2(t.x - x, t.z - z), 0), ball = (a, c, d, y) => new SphereGeometry(1, 12, 9).scale(a, c, d).translate(0, y, 0);
    b.add(b.solid, m, paint(box(3.2, 0.3, 3.2, 0, 0.1, 0), '#aaa49a'), paint(box(1.3, 2.6, 1.1, 0, 1.5, 0), '#7f6a5f'), paint(box(1.6, 0.2, 1.4, 0, 2.85, 0), '#8d776b'));
    b.add(b.metal, m, paint(ball(0.62, 0.45, 0.36, 3.2), '#6d5a3c'), paint(cyl(0.2, 0.17, 0.4, 0, 3.6, 0, 9), '#6d5a3c'), paint(ball(0.29, 0.37, 0.32, 3.98), '#6d5a3c'));
  }
  // Billboards on poles, turned to the traffic.
  for (let s = 210, i = 0; s < D.FINISH; s += 250 + r() * 160, i++) {
    for (const [side, ahead] of [[-1, 0], [1, 0], [-1, 30], [1, 30], [-1, 60], [1, 60]]) {
      const p = D.sample(s + ahead), l = side * 21.5, x = p.x + p.nx * l, z = p.z + p.nz * l; if (built(x, z, 5)) continue;
      const m = kit.frame(s + ahead, l, 0, side * 0.32, true);
      b.add(b.metal, m, paint(cyl(0.3, 0.24, 7, 0, 3.5, 0.25, 10), '#6d7478'), paint(box(8.4, 4.6, 0.4, 0, 8.6, 0.15), '#3a3f43')); b.ads.push(sign(b.atlas, 'ad' + i % ADS, 8, 4.2, at(m, 0, 8.6, -0.08, 0, Math.PI, 0))); break;
    }
  }
}
