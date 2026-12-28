// City traffic on maps with `traffic: true`. No three.js, no DOM. Where every car is follows from the race time alone,
// so the server and all browsers agree without a message. Pushes from a collision are local and fade out.
import { resolveCarCollisions } from '../physics/collisions.js';
import { whole } from '../physics/damage.js';
import { FINISH, LENGTH, SEAM, TRACKS, deltaS, sample, trackId, wrap } from '../track/trackData.js';

export const KINDS = [
  { length: 4.46, width: 1.75, height: 1.49, mass: 1350 }, // hatchback
  { length: 4.85, width: 1.84, height: 1.45, mass: 1550 }, // saloon
  { length: 4.95, width: 1.97, height: 1.88, mass: 2500 }, // off-roader
  { length: 9.2, width: 2.45, height: 3.0, mass: 8500 }, // city bus
];
const hash = (a, b) => { const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return n - Math.floor(n); };

/** Queues at the kerbs that stop and go in waves. at(k, t): metres driven by car k at time t. */
const GAP = 11.5, WAVE = 0.35, PACE = 2.2, late = (k, n) => 6 * Math.sin(k / n * Math.PI * 8);
const JAM = (lateral, dir, seed) => ({
  lateral: () => lateral, dir, seed, inner: false, gap: GAP, reach: 34, keep: () => true, buses: 0.13,
  at: (k, t, n) => { const p = t + late(k, n); return dir * PACE * (p - Math.sin(WAVE * p) / WAVE); },
});
/** Traffic light over the queue lane at s for driving direction dir (1 or -1): 0 red, 1 amber, 2 green. It follows the wave of the cars that pass it, so they stand at red. */
export function signal(s, dir, t) {
  const n = Math.floor(LENGTH / GAP), phase = WAVE * (t + late((s - dir * PACE * t) / (LENGTH / n), n)), c = ((phase % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  return c < 0.75 || c > 5.75 ? 0 : c > 5.1 ? 1 : 2;
}
/** Slow cars in the four racing lanes, in rows. Every row leaves at least one lane free, next to or the same as the free lane of the row before: there is always a way through, but it winds. */
const LANES = [-5.25, -1.75, 1.75, 5.25], ROW = 56;
let rows = [];
function layRows(n) {
  let way = 1; rows = [];
  for (let k = 0; k < n; k++) {
    const old = way, turn = hash(k, 71); way = turn < 0.4 ? old - 1 : turn < 0.8 ? old + 1 : old; if (way < 0) way = 1; else if (way > 3) way = 2;
    const other = [0, 1, 2, 3].filter((l) => l !== way && l !== old); // the lane that was free is always closed, so that one has to steer
    rows.push(way === old ? other.filter((l) => hash(k, 80 + l) < 0.75) : [old, ...other.filter((l) => hash(k, 80 + l) < 0.6)]);
  }
}
const FLOW = LANES.map((lateral, lane) => ({
  lateral: () => lateral, dir: 1, seed: 9 + lane, inner: true, gap: ROW, reach: 6, buses: 0, jitter: 7,
  // The grid stays clear. On an open road nobody comes from behind, and the last cars start where the field catches them before the finish.
  keep: (s, k) => { const d = deltaS(0, s); return rows[k].includes(lane) && (SEAM >= 0 ? s > 130 && s < FINISH * 0.84 : d < -110 || d > 130); },
  at: (k, t) => 9 * t + 5 * (1 - Math.cos(0.3 * t)), // one speed for all, so the ways through never close
}));

/** The traffic of the active track, or null. Set `time` (race time, s) before asking for cars. */
export function createTraffic() {
  if (!TRACKS[trackId].traffic) return null;
  // the queues stand so close to the slow cars that there is no straight way past between them
  const lanes = [JAM(9, -1, 1), JAM(-9, 1, 2), ...FLOW].map((lane) => ({ ...lane, n: Math.floor(LENGTH / lane.gap), cars: [] }));
  layRows(Math.floor(LENGTH / ROW));
  const traffic = { time: 0, near, step };

  function make(lane, k) {
    const gap = LENGTH / lane.n, s0 = k * gap + (hash(k, lane.seed) - 0.5) * (lane.jitter ?? 1.4);
    if (!lane.keep(s0, k)) return null;
    // never two buses in a row: there would not be room for them
    const pick = hash(k, lane.seed + 20), kind = k % 2 && hash(k, lane.seed + 40) < lane.buses * 2 ? 3 : pick < 0.45 ? 0 : pick < 0.75 ? 1 : 2, spec = KINDS[kind];
    return {
      key: lane.seed * 1000 + k, kind, tint: hash(k, lane.seed + 60), inner: lane.inner, spec, phys: { cgZ: 0, iz: spec.mass * (spec.length ** 2 + spec.width ** 2) / 12 },
      lane, k, s0, frame: {}, impact: 0, damage: whole(), push: null, stamp: null,
    };
  }
  /** Moves a car to where it is at the current time. */
  function pose(c) {
    if (c.stamp === traffic.time) return c;
    const { lane, k } = c, t = traffic.time, s = c.s0 + lane.at(k, t, lane.n) - lane.at(k, 0, lane.n), lateral = lane.lateral(k), p = sample(s), v = (lane.at(k, t + 0.05, lane.n) - lane.at(k, t - 0.05, lane.n)) * 10;
    if (c.push) {
      const dt = Math.max(0, t - c.stamp), slow = Math.exp(-2.5 * dt), back = Math.exp(-0.5 * dt), q = c.push;
      for (const a of ['x', 'z', 'h']) q[a] = (q[a] + q['v' + a] * dt) * back;
      for (const a of ['vx', 'vz', 'vh']) q[a] *= slow;
      if (Math.hypot(q.x, q.z) + Math.abs(q.h) + Math.hypot(q.vx, q.vz) < 0.02) c.push = null;
    }
    const q = c.push ?? { x: 0, z: 0, h: 0, vx: 0, vz: 0, vh: 0 };
    c.stamp = t; c.s = wrap(s); c.lateral = lateral; c.y = p.y; c.slope = p.slope * lane.dir; c.rolled = s * lane.dir;
    c.base = { x: p.x + p.nx * lateral, z: p.z + p.nz * lateral, h: p.heading + (lane.dir < 0 ? Math.PI : 0), vx: p.tx * v, vz: p.tz * v, vh: 0 };
    c.x = c.base.x + q.x; c.z = c.base.z + q.z; c.heading = c.base.h + q.h; c.vx = c.base.vx + q.vx; c.vz = c.base.vz + q.vz; c.yawRate = q.vh;
    c.speed = Math.abs(v);
    return c;
  }
  /** Cars between `behind` and `ahead` metres of track position s; inner: only those in the racing lanes. */
  function near(s, behind, ahead, inner = false) {
    const out = [];
    for (const lane of lanes) {
      if (inner && !lane.inner) continue;
      const { n } = lane, gap = LENGTH / n, middle = s - lane.at(0, traffic.time, n), from = Math.floor((middle - behind - lane.reach) / gap), to = Math.min(from + n - 1, Math.ceil((middle + ahead + lane.reach) / gap));
      for (let i = from; i <= to; i++) {
        const k = ((i % n) + n) % n, c = lane.cars[k] === undefined ? (lane.cars[k] = make(lane, k)) : lane.cars[k];
        if (!c) continue;
        const d = deltaS(s, pose(c).s);
        if (lane.inner && SEAM >= 0 && c.s > FINISH + 200) continue; // gone before the place where the racing cars stop
        if (d >= -behind && d <= ahead) out.push(c);
      }
    }
    return out;
  }
  /** Contact with the given racing cars. */
  function step(vehicles) {
    for (const v of vehicles) for (const c of near(v.s, 12, 12)) {
      if (Math.abs(c.x - v.x) + Math.abs(c.z - v.z) > 14) continue;
      const { x, z, vx, vz, yawRate } = c, { s, lateral, y, speed } = c;
      resolveCarCollisions([v, c]);
      if (c.x !== x || c.z !== z || c.vx !== vx || c.vz !== vz || c.yawRate !== yawRate) {
        const b = c.base; c.push = { x: c.x - b.x, z: c.z - b.z, h: c.heading - b.h, vx: c.vx - b.vx, vz: c.vz - b.vz, vh: c.yawRate };
      }
      Object.assign(c, { s, lateral, y, speed });
    }
  }
  return traffic;
}
