// Car-to-car contact: oriented boxes in the ground plane, impulse with light restitution and friction.
import { applyImpulse, containVehicle, corners, locate, pointResponse } from './vehicle.js';
import { hurt } from './damage.js';

const RESTITUTION = 0.2, FRICTION = 0.25;

const inside = (v, [px, pz]) => {
  const dx = px - v.x, dz = pz - v.z, sh = Math.sin(v.heading), ch = Math.cos(v.heading);
  return Math.abs(dx * sh + dz * ch) <= v.spec.length / 2 + 0.01 && Math.abs(dx * ch - dz * sh) <= v.spec.width / 2 + 0.01;
};

/** Smallest overlap as { depth, nx, nz } with the normal pointing from a to b, or null. */
function overlap(a, b, ca, cb) {
  let best = null;
  for (const v of [a, b]) for (const [ax, az] of [[Math.sin(v.heading), Math.cos(v.heading)], [Math.cos(v.heading), -Math.sin(v.heading)]]) {
    const pa = ca.map(([x, z]) => x * ax + z * az), pb = cb.map(([x, z]) => x * ax + z * az);
    const sign = (b.x - a.x) * ax + (b.z - a.z) * az < 0 ? -1 : 1;
    const depth = sign > 0 ? Math.max(...pa) - Math.min(...pb) : Math.max(...pb) - Math.min(...pa);
    if (depth <= 0) return null;
    if (!best || depth < best.depth) best = { depth, nx: ax * sign, nz: az * sign };
  }
  return best;
}

export function resolveCarCollisions(vehicles, track) {
  const moved = new Set();
  for (let i = 0; i < vehicles.length; i++) for (let j = i + 1; j < vehicles.length; j++) {
    const a = vehicles[i], b = vehicles[j];
    const reach = (Math.hypot(a.spec.length, a.spec.width) + Math.hypot(b.spec.length, b.spec.width)) / 2;
    if ((a.x - b.x) ** 2 + (a.z - b.z) ** 2 > reach * reach) continue;
    const ca = corners(a), cb = corners(b), o = overlap(a, b, ca, cb);
    if (!o) continue;
    const { nx, nz, depth } = o;
    const points = [...ca.filter((p) => inside(b, p)), ...cb.filter((p) => inside(a, p))];
    if (!points.length) points.push([(a.x + b.x) / 2, (a.z + b.z) / 2]);
    const px = points.reduce((t, p) => t + p[0], 0) / points.length, pz = points.reduce((t, p) => t + p[1], 0) / points.length;

    const na = pointResponse(a, px, pz, nx, nz), nb = pointResponse(b, px, pz, nx, nz), closing = na.speed - nb.speed;
    if (closing > 0) {
      const jn = closing * (1 + RESTITUTION) / (na.invMass + nb.invMass), tx = nz, tz = -nx;
      const ta = pointResponse(a, px, pz, tx, tz), tb = pointResponse(b, px, pz, tx, tz);
      const jt = Math.max(-FRICTION * jn, Math.min(FRICTION * jn, (ta.speed - tb.speed) / (ta.invMass + tb.invMass)));
      const jx = nx * jn + tx * jt, jz = nz * jn + tz * jt;
      applyImpulse(a, -jx, -jz, px, pz);
      applyImpulse(b, jx, jz, px, pz);
      a.impact = Math.max(a.impact, closing); b.impact = Math.max(b.impact, closing);
      hurt(a, px, pz, jn / a.spec.mass); hurt(b, px, pz, jn / b.spec.mass);
    }
    const share = b.spec.mass / (a.spec.mass + b.spec.mass);
    a.x -= nx * depth * share; a.z -= nz * depth * share;
    b.x += nx * depth * (1 - share); b.z += nz * depth * (1 - share);
    moved.add(a).add(b);
  }
  for (const v of moved) { locate(v, track); containVehicle(v, track); }
}
