import * as track from '../src/track/trackData.js';
import { CARS } from '../src/cars/specs.js';
import { createVehicle, stepVehicle } from '../src/physics/vehicle.js';

export const DT = 1 / 120;
export const idle = { throttle: 0, brake: 0, steer: 0, handbrake: false, shiftUp: false, shiftDown: false };
export const keys = (o) => ({ ...idle, ...o });

/** Endless straight along +Z, optionally sloped, all asphalt and without barriers. */
export const flat = (slope = 0) => ({
  BARRIER_OFFSET: Infinity, wrap: (s) => s, surfaceAt: () => 'asphalt',
  sample: (s) => ({ x: 0, y: s * slope, z: s, tx: 0, tz: 1, nx: 1, nz: 0, slope, curvature: 0, heading: 0 }),
  project: (x, z) => ({ s: z, lateral: x, y: z * slope, slope, heading: 0 }),
});

export function run(v, input, seconds, tr, each) {
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    stepVehicle(v, typeof input === 'function' ? input(v, i * DT) : input, DT, tr);
    if (each && each(v, (i + 1) * DT) === false) return (i + 1) * DT;
  }
  return seconds;
}

/** Car already rolling at speed (m/s) with matching wheel spin and gear. */
export function rolling(id, speed, tr = flat()) {
  const v = createVehicle(id, { s: 0, lateral: 0 }, tr);
  v.vz = v.speed = speed; v.demand = 1;
  v.omega = v.phys.radius.map((r) => speed / r);
  const { gears, finalDrive, redlineRpm, wheelRadiusR } = v.spec;
  while (v.gear < gears.length && speed / wheelRadiusR * gears[v.gear - 1] * finalDrive * 30 / Math.PI > redlineRpm * 0.95) v.gear++;
  return v;
}

export const zeroTo100 = (id) => { const v = createVehicle(id, {}, flat()); return run(v, keys({ throttle: 1 }), 15, flat(), (c) => c.speed < 100 / 3.6); };
export const topSpeed = (id) => { const v = rolling(id, CARS[id].topSpeed / 3.6 * 0.7); run(v, keys({ throttle: 1 }), 150, flat()); return v.speed * 3.6; };
export const braking = (id) => { const v = rolling(id, 100 / 3.6); run(v, keys({ brake: 1 }), 10, flat(), (c) => c.speed > 0.1); return v.z; };
/** Steady lateral g at full lock, speed held near `speed` m/s. */
export function lateralG(id, speed) {
  const v = rolling(id, speed); let sum = 0, n = 0;
  run(v, (c) => keys({ steer: 1, throttle: c.speed < speed ? 0.5 : 0 }), 8, flat(), (c, t) => { if (t > 4) { sum += Math.abs(c.yawRate) * Math.hypot(c.vx, c.vz); n++; } });
  return { g: sum / n / 9.81, v };
}

/** Cornering level (g) the bots may ask from a car: its tyre grip with a margin. */
export const pace = (id, top = 0.95) => Math.min(top, top * 0.9 * createVehicle(id).phys.muF);

// Driver: pure pursuit on the centre line, speed limited by curvature with a braking pass.
export function speedProfile(mu) {
  const n = track.COUNT, out = new Float64Array(n);
  for (let i = 0; i < n; i++) out[i] = Math.min(150, Math.sqrt(mu * 9.81 / Math.max(1e-4, Math.abs(track.sample(i * track.STEP).curvature))));
  for (let i = 2 * n - 1; i >= 0; i--) out[i % n] = Math.min(out[i % n], Math.sqrt(out[(i + 1) % n] ** 2 + 2 * 8 * track.STEP));
  return out;
}
export function bot(v, profile) {
  const a = track.sample(v.s + 5 + Math.max(0, v.speed) * 0.35);
  let e = Math.atan2(a.x - v.x, a.z - v.z) - v.heading; e = Math.atan2(Math.sin(e), Math.cos(e));
  const want = profile[Math.floor(track.wrap(v.s + v.speed * 0.1) / track.STEP) % track.COUNT];
  return keys({ steer: Math.max(-1, Math.min(1, -e * 6)), throttle: Math.max(0, Math.min(1, (want - v.speed) * 0.5)), brake: Math.max(0, Math.min(1, (v.speed - want) * 0.4)) });
}
const KEY_LEAD = (v) => track.sample(v.s).curvature * v.speed * 6 * 0.25;
/** The same driver on a keyboard: every key fully on or off. */
export function keyboardBot(v, profile) {
  const i = bot(v, profile), aim = i.steer + v.yawRate * 6 * 0.25 - KEY_LEAD(v); // people release the key before the car has finished turning
  return keys({ steer: Math.abs(aim) < 0.15 ? 0 : Math.sign(aim), throttle: i.throttle > 0.1 ? 1 : 0, brake: i.brake > 0.5 ? 1 : 0 });
}
/** Standing first lap and flying second lap from the pole slot (an open road: once to the finish), with the largest lateral offset and hit count. */
export function lap(id, mu = pace(id), drive = bot, tune = null) {
  const v = createVehicle(id, track.gridSlot(0), track, tune), profile = speedProfile(mu), marks = [];
  let last = v.s, wide = 0, hits = 0, vmax = 0, slide = 0, driven = v.s - track.LENGTH; // 0 at the start line
  run(v, (c) => drive(c, profile), 400, track, (c, t) => {
    driven += track.deltaS(last, c.s); last = c.s;
    wide = Math.max(wide, Math.abs(c.lateral)); vmax = Math.max(vmax, c.speed * 3.6); slide = Math.max(slide, Math.abs(c.drift)); if (c.impact) hits++;
    if (driven >= (marks.length && track.FINISH) + Math.max(0, marks.length - 1) * track.LENGTH) marks.push(t);
    return marks.length < (track.SEAM < 0 ? 3 : 2);
  });
  return { laps: marks.slice(1).map((t, i) => t - marks[i]), wide, hits, vmax, slide };
}
/** Pilot of tools/play.mjs: on/off arrow keys, look-ahead aim with a 0.03 rad dead band, 25 ms key polling, delayed reaction. */
export function latencyPilot(latency) {
  const queue = Array(Math.round(latency / DT)).fill(idle); let held = idle, n = 0;
  return (v) => {
    if (n++ % 3 === 0) {
      const c = track.sample(v.s + 8 + Math.abs(v.speed) * 0.35);
      const dh = Math.atan2(c.x - v.x, c.z - v.z) - v.heading, err = Math.atan2(Math.sin(dh), Math.cos(dh));
      let vmax = 200;
      for (let d = 0; d < 260; d += 6) vmax = Math.min(vmax, Math.sqrt(9.5 / Math.max(Math.abs(track.sample(v.s + d).curvature), 1e-4) + 16 * d));
      held = keys({ steer: err > 0.03 ? -1 : err < -0.03 ? 1 : 0, throttle: v.speed < vmax - 1 ? 1 : 0, brake: v.speed > vmax + 2 ? 1 : 0 });
    }
    queue.push(held);
    return queue.shift();
  };
}
/** Two laps with that pilot (or any driver), paved up to the barriers so that only the steering counts, not the drag of the grass: times, top speed and rear slip on the main straight, body slip, wall contact. */
const paved = { ...track, surfaceAt: () => 'asphalt' };
export function pilotLaps(id, drive) {
  const v = createVehicle(id, track.gridSlot(0)), marks = []; let last = v.s, driven = v.s - track.LENGTH, vmax = 0, slide = 0, hits = 0, slipping = 0, onStraight = 0;
  run(v, drive, 400, paved, (c, t) => {
    driven += track.deltaS(last, c.s); last = c.s;
    if (c.impact) hits++;
    if (c.s > 100 && c.s < 850 && marks.length) { vmax = Math.max(vmax, c.speed * 3.6); slide = Math.max(slide, Math.abs(c.drift)); onStraight++; if (Math.max(c.wheels[2].slip, c.wheels[3].slip) > 1) slipping++; }
    if (driven >= marks.length * track.LENGTH) marks.push(t);
    return marks.length < 3;
  });
  return { laps: marks.slice(1).map((t, i) => t - marks[i]), vmax, slide, hits, slipping: slipping / onStraight };
}
