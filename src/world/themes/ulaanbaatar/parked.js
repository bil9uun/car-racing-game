// Cars in the mapped car parks near the avenue, with the light models of the traffic.
import { random } from '../../lib.js';
import { createCarPool } from '../../trafficVisual.js';
import { grid, inside } from './buildings.js';
import map from './map.json';

export function createParked(kit, built) {
  const r = random(47), cars = [];
  for (const p of map.parking) {
    // Rows along the longest side.
    let best = [0, 0, 1]; for (let i = 0; i < p.length; i += 2) { const dx = p[(i + 2) % p.length] - p[i], dz = p[(i + 3) % p.length] - p[i + 1], L = Math.hypot(dx, dz); if (L > best[0]) best = [L, dx / L, dz / L, p[i], p[i + 1]]; }
    const [, tx, tz, x0, z0] = best, hit = (x, z) => inside(p, x, z), reach = 90;
    for (let row = -reach; row <= reach; row += 8.4) for (let a = -reach; a <= reach; a += 2.9) {
      const l = row + 3.2 * Math.sign(row || 1), x = x0 + tx * a - tz * l, z = z0 + tz * a + tx * l; if (r() < 0.3 || !hit(x, z) || !hit(x - tz * 2, z + tx * 2) || !hit(x + tz * 2, z - tx * 2)) continue;
      if (kit.nearest(x, z).d < 18 || built(x, z, 2.6)) continue;
      const q = r(); cars.push({ kind: q < 0.5 ? 0 : q < 0.72 ? 1 : 2, tint: r(), x, y: kit.height(x, z), z, yaw: Math.atan2(-tz, tx) + (r() < 0.5 ? Math.PI : 0) + (r() - 0.5) * 0.08 });
    }
  }
  const near = grid(cars.map((c) => Object.assign([c.x, c.z], { car: c }))), pool = createCarPool(); kit.root.add(pool.root); kit.own({ dispose: pool.dispose });
  kit.onUpdate(({ camera }) => {
    pool.begin(camera); const { x, z } = camera.position;
    for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) for (const { car: c } of near(x + i * 50, z + j * 50)) pool.put(c.kind, c.tint, c.x, c.y, c.z, c.yaw, 0, 0, 0, 0);
    pool.end();
  });
}
