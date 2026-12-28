// The landmarks that a plain extruded footprint does not show: Government Palace, Sükhbaatar statue, Blue Sky and Central towers. Seen from the road, so simple.
import { MeshStandardMaterial, SphereGeometry } from 'three';
import { patch } from '../../lib.js';
import { box, cyl, merged, paint, T } from '../../shapes.js';

const ball = (rx, ry, rz, x, y, z) => new SphereGeometry(1, 14, 10).scale(rx, ry, rz).translate(x, y, z);

export function createLandmarks(kit, walls) {
  const stone = [], bronze = [], add = (list, m, color, ...geos) => geos.forEach((g) => list.push(paint(g, color).applyMatrix4(m)));

  // Government Palace: colonnade, steps and the hall with the seated Chinggis Khaan. Local -Z looks at the square.
  const y = kit.height(11, 98) - 0.3, palace = T(11.2, y, 98.5, 0, 0.124, 0);
  for (let x = -62; x <= 62; x += 4.75) if (Math.abs(x) > 19) add(stone, palace, '#f1eee6', cyl(0.75, 0.68, 19, x, 11.5, -5, 14));
  for (const k of [-1, 1]) add(stone, palace, '#ece8de', box(47, 3, 9, k * 42, 22.4, -2.2), box(48, 0.7, 10, k * 42, 24.1, -2.4));
  for (let i = 0; i < 9; i++) add(stone, palace, i % 2 ? '#cfcac0' : '#dad6cc', box(134 - i * 1.2, 0.24, 13 - i * 0.9, 0, 0.12 + i * 0.24, -6 + i * 0.45));
  add(stone, palace, '#f3f0e8', box(40, 3.2, 14, 0, 26.6, -3), box(42, 0.8, 15.4, 0, 28.5, -3), box(3, 24, 3, -18.5, 13.5, -8), box(3, 24, 3, 18.5, 13.5, -8));
  for (const x of [-11, 11]) add(stone, palace, '#f3f0e8', cyl(0.9, 0.8, 23, x, 13.5, -8.5, 16));
  add(bronze, palace, '#6d5a3c', box(7, 3.4, 5, 0, 4, -6), box(6, 5.2, 1.2, 0, 8, -3.6), ball(2, 2.6, 1.6, 0, 8.2, -5.4), ball(0.95, 1.15, 1, 0, 11.7, -5.6), box(5.2, 1.5, 3.2, 0, 6.2, -6.6), cyl(0.7, 0.55, 3.4, -2.2, 7.4, -6.4, 10, 0.7), cyl(0.7, 0.55, 3.4, 2.2, 7.4, -6.4, 10, 0.7));
  const at = (x, z) => { const c = Math.cos(0.124), s = Math.sin(0.124); return [11.2 + x * c + z * s, 98.5 - x * s + z * c]; };
  walls.prism([at(-17, 1), at(17, 1), at(17, 8), at(-17, 8)], y + 2, 23, 2, '#9ab6c4', 0.2);

  // Sükhbaatar on his horse, on a granite plinth in the middle of the square.
  const s = T(0, kit.height(0, 0) - 0.1, 0, 0, 0.124, 0);
  add(stone, s, '#b7b0a6', box(14, 0.5, 14, 0, 0.25, 0), box(11, 0.5, 11, 0, 0.7, 0), box(4.6, 7, 7, 0, 4.4, 0), box(5.4, 0.6, 7.8, 0, 8, 0));
  add(bronze, s, '#8d8477', ball(0.85, 1.0, 2.0, 0, 11, 0), cyl(0.65, 0.4, 2, 0, 12.2, -2, 10, -0.7), ball(0.35, 0.45, 0.85, 0, 13.1, -3), cyl(0.2, 0.08, 1.8, 0, 10.6, 2.3, 8, -0.5), ball(0.5, 0.95, 0.42, 0, 12.7, 0.1), ball(0.32, 0.4, 0.34, 0, 14, 0), cyl(0.15, 0.13, 1.7, 0.75, 13.7, -0.4, 8, -0.6, 0, -0.4));
  for (const [x, z, tilt] of [[-0.45, -1.4, -0.7], [0.45, -1.4, 0], [-0.45, 1.4, 0.15], [0.45, 1.4, -0.15]]) add(bronze, s, '#8d8477', cyl(0.16, 0.26, 2.5, x, 9.5, z, 8, tilt));

  // Blue Sky tower: a sail, straight in the south and curved towards the top in the north.
  const base = kit.height(-79, -270) - 0.5, H = 105, N = 30;
  for (let i = 0; i < N; i++) {
    const deep = 49 * (1 - 0.72 * (i / N) ** 2.4), ring = [];
    for (let k = 0; k <= 8; k++) ring.push([-86 + 0.13 * deep * k / 8 - 5.5 * Math.sin(k / 8 * Math.PI), -294 + deep * k / 8]);
    for (let k = 8; k >= 0; k--) ring.push([-74 + 0.13 * deep * k / 8 + 5.5 * Math.sin(k / 8 * Math.PI), -294 + deep * k / 8]);
    walls.prism(ring.reverse(), base + H * i / N, H / N, 2, '#5aa5dc', 0.1);
  }
  // Central Tower stands on the western half of its footprint, next to the square.
  walls.prism([[-150, -104], [-150, -66], [-192, -70], [-192, -108]], kit.height(-170, -88), 107, 2, '#9ab6c4', 0.6);

  merged(kit, stone, patch(new MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), 'ub-stone'));
  merged(kit, bronze, patch(new MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.35 }), 'ub-bronze'));
}
