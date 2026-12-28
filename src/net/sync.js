// Car state on the wire, dead reckoning and remote cars. Used by both the browser and the server.
import { resolveCarCollisions } from '../physics/collisions.js';
import { packDamage, unpackDamage, whole } from '../physics/damage.js';
import { locate, stepVehicle } from '../physics/vehicle.js';
import { project } from '../track/trackData.js';
import { LOCKED } from '../race/race.js';

export const REPORT_STEPS = 4; // physics steps between two reports: 30 Hz
const MAX_AGE = .25; // s a car is predicted beyond its last report
const FIX_TIME = .1; // s, how fast a prediction error fades
const CUT = 15; // m, larger errors are not smoothed

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const norm = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// name, min, max, decimals. t is server time; jumps counts teleports, which viewers must not smooth.
const FIELDS = [
  ['t', 0, 1e9, 4], ['x', -5000, 5000, 3], ['z', -5000, 5000, 3], ['heading', -4, 4, 4], ['vx', -150, 150, 3], ['vz', -150, 150, 3],
  ['yawRate', -15, 15, 4], ['throttle', 0, 1, 2], ['brake', 0, 1, 2], ['steer', -1, 1, 2], ['handbrake', 0, 1, 0], ['gear', -1, 8, 0], ['jumps', 0, 1e6, 0], ['damage', 0, 2 ** 32 - 1, 0],
];

export function readState(v, input, t, jumps) {
  return {
    t, x: v.x, z: v.z, heading: norm(v.heading), vx: v.vx, vz: v.vz, yawRate: v.yawRate,
    throttle: input.throttle || 0, brake: input.brake || 0, steer: input.steer || 0, handbrake: input.handbrake ? 1 : 0, gear: v.gear, jumps, damage: packDamage(v.damage),
  };
}
export const pack = (state) => FIELDS.map(([k, min, max, digits]) => +clamp(state[k], min, max).toFixed(digits));

/** The state in a packed array, or null when anything in it is not a plausible number. */
export function unpack(row) {
  if (!Array.isArray(row) || row.length !== FIELDS.length) return null;
  const state = {};
  for (const [i, [k, min, max, digits]] of FIELDS.entries()) {
    const value = row[i];
    if (typeof value !== 'number' || !(value >= min && value <= max) || (digits === 0 && !Number.isInteger(value))) return null;
    state[k] = value;
  }
  return state.gear === 0 ? null : state;
}

/** Pose `dt` seconds after a report. The path bends with the yaw rate, but not faster than tyres allow. */
export function advance(state, dt) {
  const speed = Math.hypot(state.vx, state.vz), most = 14 / Math.max(speed, 1), bend = clamp(state.yawRate, -most, most);
  const turned = (a) => ({ vx: state.vx * Math.cos(a) + state.vz * Math.sin(a), vz: state.vz * Math.cos(a) - state.vx * Math.sin(a) });
  const middle = turned(bend * dt / 2);
  return { x: state.x + middle.vx * dt, z: state.z + middle.vz * dt, heading: state.heading + state.yawRate * dt, ...turned(bend * dt), yawRate: state.yawRate };
}

export function place(v, { x, z, heading, vx, vz, yawRate }) {
  if (Math.hypot(x - v.x, z - v.z) > 20) v.s = project(x, z).s; // locate() only searches near the old place
  Object.assign(v, { x, z, heading, vx, vz, yawRate });
  locate(v);
  v.drift = v.speed > 2 ? Math.atan2(vx * Math.cos(heading) - vz * Math.sin(heading), v.speed) : 0;
}

/** Puts the car somewhere else while moving: wheels, steering and gear are set to match, so nothing jolts. */
export function placeRolling(v, state, dt) {
  place(v, advance(state, dt));
  v.gear = Math.min(state.gear, v.spec.gears.length);
  v.damage = unpackDamage(state.damage);
  v.shiftTimer = 0;
  v.steerInput = state.steer;
  v.steerAngle = v.speed > 4 ? clamp(Math.atan(v.spec.wheelbase * v.yawRate / v.speed), -.5, .5) : 0;
  v.ax = v.speed * v.yawRate;
  v.omega = v.phys.radius.map((r, i) => (v.speed - v.yawRate * v.phys.wheelX[i]) / r);
}

/** A car driven somewhere else. It runs the normal physics with the reported controls, for wheels, body, smoke and
 *  sound, but its pose is always the predicted one plus an error that fades out. */
export function createGhost(v) {
  let state = null, clock = 0, fix = { x: 0, z: 0, heading: 0 }, kick = { vx: 0, vz: 0, yawRate: 0 }, kickedAt = -1, placed = null, dents = whole(); // dents: as its owner reports them, contacts seen here add nothing
  const predict = (t) => advance(state, clamp(t - state.t, -.1, MAX_AGE));
  return {
    get state() { return state; },
    /** No news for so long that the picture stands still. The real car is somewhere else, so nothing may hit this one. */
    get frozen() { return !!state && clock - state.t > MAX_AGE; },
    /** `t` is the time the car is currently shown at. */
    receive(next, t) {
      if (state && next.t === state.t) return;
      const jumped = state && next.jumps !== state.jumps;
      state = next; clock = t; dents = unpackDamage(state.damage);
      const p = predict(t);
      fix = { x: v.x - p.x, z: v.z - p.z, heading: norm(v.heading - p.heading) };
      if (jumped || Math.hypot(fix.x, fix.z) > CUT) { fix = { x: 0, z: 0, heading: 0 }; placeRolling(v, state, clamp(t - state.t, -.1, MAX_AGE)); }
      if (state.t > kickedAt) kick = { vx: 0, vz: 0, yawRate: 0 }; // the owner has felt the contact by now
    },
    update(t, dt) {
      clock = t;
      if (!state) { stepVehicle(v, LOCKED, dt); return; }
      const gear = Math.min(state.gear, v.spec.gears.length);
      v.autoGears = false;
      if (v.gear !== gear) { v.gear = gear; v.shiftTimer = v.phys.shift; }
      stepVehicle(v, state, dt);
      const p = predict(t), keep = Math.exp(-dt / FIX_TIME);
      fix.x = (fix.x + kick.vx * dt) * keep; fix.z = (fix.z + kick.vz * dt) * keep; fix.heading = (fix.heading + kick.yawRate * dt) * keep;
      placed = { x: p.x + fix.x, z: p.z + fix.z, heading: p.heading + fix.heading, vx: p.vx + kick.vx, vz: p.vz + kick.vz, yawRate: p.yawRate + kick.yawRate };
      place(v, placed);
      v.damage = [...dents];
    },
    /** Contact pushed the car here. Its owner works that out alone; until the news arrives this copy keeps the push,
     *  otherwise it would act like a wall and hit again in every step. */
    absorb() {
      v.damage = [...dents];
      if (!placed || (v.x === placed.x && v.z === placed.z && v.vx === placed.vx && v.vz === placed.vz)) return;
      for (const k of ['x', 'z', 'heading']) fix[k] += v[k] - placed[k];
      for (const k of ['vx', 'vz', 'yawRate']) kick[k] += v[k] - placed[k];
      kickedAt = clock;
    },
  };
}

/** Contact between one real car and ghosts. */
export function collideWithGhosts(v, others) {
  for (const { vehicle, ghost } of others) {
    if (ghost.frozen || Math.abs(vehicle.x - v.x) + Math.abs(vehicle.z - v.z) > 10) continue;
    resolveCarCollisions([v, vehicle]);
    ghost.absorb();
  }
}
