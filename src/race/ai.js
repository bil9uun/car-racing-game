// AI drivers: racing line, speed profile, steering, traffic, recovery. No three.js, no DOM.
// Everything here is positive to the LEFT (lateral, curvature, angles); only the final input.steer is flipped (+1 = right).
import { CARS, CAR_IDS } from '../cars/specs.js';
import { upgradeKey } from '../cars/tuning.js';
import { cornering, createVehicle, resetVehicle } from '../physics/vehicle.js';
import { COUNT, FINISH, SEAM, STEP, LENGTH, HALF_WIDTH, sample, deltaS, trackId, wrap } from '../track/trackData.js';

const G = 9.81, RHO = 1.2, MAX_STEER = .55;
const LINE_EDGE = HALF_WIDTH - 1.5; // |lateral| limit of the car centre on the racing line
const PASS_EDGE = HALF_WIDTH - .9; // and while avoiding others
const PLACES = Array.from({ length: 18 }, (_, i) => -5.95 + i * .7); // laterals to choose from between slow cars
/** pace: share of the player's car potential the AI aims for; rubber: how much the pace bends with the gap to the player. */
const DIFFICULTY = { easy: { pace: .86, rubber: .06 }, normal: { pace: .93, rubber: .04 }, hard: { pace: .99, rubber: .02 } };

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const approach = (v, target, step) => (v < target ? Math.min(target, v + step) : Math.max(target, v - step));
const at = (A, s) => { const f = wrap(s) / STEP, i = Math.floor(f) % COUNT; return A[i] + (A[(i + 1) % COUNT] - A[i]) * (f - Math.floor(f)); };

const STOP = 380; // metres after the finish of an open road where the cars come to rest

const lines = {}, profiles = {}; // by track, and by track and car
/** Minimum-curvature line: { offset, curvature } at every track sample. Refined from 48 m knots down to 6 m. */
export function racingLine() {
  if (lines[trackId]) return lines[trackId];
  let m = Math.round(LENGTH / 48), off = new Float64Array(m);
  for (;;) {
    const c = Array.from({ length: m }, (_, i) => sample(i * LENGTH / m)), w = (i) => (i + m) % m;
    const px = (i) => c[i].x + c[i].nx * off[i], pz = (i) => c[i].z + c[i].nz * off[i];
    for (let pass = 0; pass < 400; pass++) for (let i = 0; i < m; i++) {
      if (SEAM >= 0 && Math.abs(deltaS(SEAM * STEP, i * LENGTH / m)) < 3 * LENGTH / m) continue; // the ends of an open road are not neighbours
      // exact minimiser of the squared second differences for this knot, projected on its normal
      const a = w(i - 2), b = w(i - 1), d = w(i + 1), e = w(i + 2);
      const tx = (4 * (px(b) + px(d)) - px(a) - px(e)) / 6 - c[i].x, tz = (4 * (pz(b) + pz(d)) - pz(a) - pz(e)) / 6 - c[i].z;
      off[i] = clamp(tx * c[i].nx + tz * c[i].nz, -LINE_EDGE, LINE_EDGE);
    }
    if (LENGTH / m < 8) break;
    const old = off, n = m; m *= 2;
    off = Float64Array.from({ length: m }, (_, i) => (i % 2 ? (old[(i - 1) / 2] + old[((i + 1) / 2) % n]) / 2 : old[i / 2]));
  }
  const smooth = (A, r) => A.map((_, i) => { let t = 0; for (let k = -r; k <= r; k++) t += A[(i + k + COUNT) % COUNT]; return t / (2 * r + 1); });
  const offset = smooth(Float64Array.from({ length: COUNT }, (_, i) => { const f = i / COUNT * m, j = Math.floor(f); return off[j] + (off[(j + 1) % m] - off[j]) * (f - j); }), 2);
  const P = Array.from(offset, (o, i) => { const c = sample(i * STEP); return [c.x + c.nx * o, c.z + c.nz * o]; });
  const curvature = smooth(Float64Array.from(P, (p, i) => {
    const a = P[(i + COUNT - 2) % COUNT], b = P[(i + 2) % COUNT], ux = p[0] - a[0], uz = p[1] - a[1], vx = b[0] - p[0], vz = b[1] - p[1];
    return 2 * (uz * vx - ux * vz) / (Math.hypot(ux, uz) * Math.hypot(vx, vz) * Math.hypot(ux + vx, uz + vz));
  }), 3);
  return (lines[trackId] = { offset, curvature });
}

/** Grip and power of a car, from the physics set-up. Factors found by driving the real model at the limit. */
export function abilities(id, tune) {
  const { phys, spec } = createVehicle(id, {}, undefined, tune), top = spec.topSpeed / 3.6;
  const grip = (v) => phys.muF * (G + .5 * RHO * phys.cla * v * v / spec.mass) * .9;
  return {
    top, grip, // braking and driving
    corner: (v) => grip(v) * cornering(v),
    drive: (v) => Math.min((spec.drive === 'AWD' ? .95 : .62) * phys.muR * G, .86 * spec.powerPs * 735.5 / spec.mass / Math.max(v, 1)) - .5 * RHO * phys.cda * v * v / spec.mass,
  };
}

/** Fastest speed at every track sample. limit: corners + braking on the racing line; middle: the same for a car
 *  that keeps its distance from the track centre (off the line); lap: limit + engine power. */
export function speedProfile(id, tune) {
  const key = `${trackId}/${id}/${upgradeKey(tune)}`;
  if (profiles[key]) return profiles[key];
  const { curvature } = racingLine(), car = abilities(id, tune);
  const slope = Array.from({ length: COUNT }, (_, i) => sample(i * STEP).slope);
  const spare = (v, k) => Math.sqrt(Math.max(.05, 1 - (v * v * Math.abs(k) / car.corner(v)) ** 2)); // friction circle
  const cornerAndBrake = (bends) => {
    const limit = Float64Array.from(bends, (k) => {
      let v = 60;
      for (let i = 0; i < 12; i++) v = (v + Math.min(car.top, Math.sqrt(car.corner(v) / Math.max(Math.abs(k), 1e-5)))) / 2;
      return v;
    });
    if (SEAM >= 0) limit.fill(0, Math.round((FINISH + STOP) / STEP), SEAM);
    for (let i = 2 * COUNT; i > 0; i--) { // backwards, twice round
      const a = (i - 1) % COUNT, b = i % COUNT, v = limit[b];
      limit[a] = Math.min(limit[a], Math.sqrt(v * v + 2 * STEP * (car.grip(v) * .85 * spare(v, bends[b]) + G * slope[a])));
    }
    return limit;
  };
  const limit = cornerAndBrake(curvature), middle = cornerAndBrake(Float64Array.from(curvature, (_, i) => sample(i * STEP).curvature));
  const lap = limit.slice();
  for (let i = 0; i < 2 * COUNT; i++) {
    const a = i % COUNT, b = (i + 1) % COUNT, v = lap[a];
    lap[b] = Math.min(lap[b], Math.sqrt(Math.max(25, v * v + 2 * STEP * (Math.min(car.drive(v), car.grip(v) * spare(v, curvature[a])) - G * slope[a]))));
  }
  return (profiles[key] = { limit, middle, lap });
}

/** Ideal lap time on the active track, seconds. */
const lapTime = (id, tune) => speedProfile(id, tune).lap.subarray(0, Math.ceil(FINISH / STEP)).reduce((t, v) => t + STEP / v, 0);
/** Of [{ carId, tune }] the one with the slowest lap: the pace reference when several people race. */
export const slowest = (people) => [...people].sort((a, b) => lapTime(b.carId, b.tune) - lapTime(a.carId, a.tune))[0];

const CLASSES = ['C', 'A', 'B', 'S'];
/** Opponents for a car, fastest first: its own class, then the cars of the neighbouring classes with the closest lap times. */
export function rivals(id, count) {
  const steps = (o) => Math.abs(CLASSES.indexOf(CARS[o].class) - CLASSES.indexOf(CARS[id].class)), gap = (o) => Math.abs(lapTime(o) - lapTime(id));
  const field = [...CAR_IDS].sort((a, b) => steps(a) - steps(b) || gap(a) - gap(b));
  return field.slice(0, count).sort((a, b) => lapTime(a) - lapTime(b));
}

/** rubber: false gives a steady pace that does not depend on race.player. */
export function createDriver(entry, { difficulty = 'normal', playerCar = entry.vehicle.id, playerTune = entry.tune, skill = .5, random = Math.random, rubber = true }) {
  const me = entry.vehicle, level = DIFFICULTY[difficulty], line = racingLine();
  const { limit: own, middle } = speedProfile(me.id, entry.tune), reference = speedProfile(playerCar, playerTune).lap;
  const phase = random() * 6.28, habit = (random() - .5) * .8; // habit: metres off the ideal line
  const input = { throttle: 0, brake: 0, steer: 0, handbrake: false, shiftUp: false, shiftDown: false };
  let shift = null, lastBase = 0; // current lateral offset from the racing line; line offset one step ago
  let lastWay = 0, passing = null, passLeft = false; // car being passed and the chosen side
  let stuck = 0, reversing = 0, tries = 0, clock = 0;
  const stats = { unstuck: 0, resets: 0 };

  /** The easiest way through the rows of slow cars ahead: lateral position for the next row and the speed that leaves time for every move. */
  function wayThrough(slow, want) {
    const rows = [];
    for (const o of slow.map((o) => ({ o, ds: deltaS(me.s, o.s) })).sort((a, b) => a.ds - b.ds)) {
      if (o.ds < (me.spec.length + o.o.spec.length) / 2) continue; // beside or behind me
      const row = rows.at(-1); if (row && o.ds - row.ds < 14) row.cars.push(o.o); else rows.push({ ds: o.ds, cars: [o.o] });
    }
    if (!rows.length) return null;
    // Backwards from the last row: cheapest cost to go from every place. Quick sideways moves are dear.
    let next = null;
    for (let r = rows.length - 1; r >= 0; r--) {
      const row = rows[r]; row.cost = PLACES.map((l) => {
        let block = 0; for (const o of row.cars) block = Math.max(block, (me.spec.width + o.spec.width) / 2 + .75 - Math.abs(l - o.lateral));
        return (block > .2 ? 1e3 : block > 0 ? block * 20 : 0) + Math.abs(l - want) * .02;
      });
      if (next) { row.to = []; const d = next.ds - row.ds; row.cost = row.cost.map((c, i) => { let best = Infinity; next.cost.forEach((n, j) => { const m = PLACES[i] - PLACES[j], x = n + m * m * 12 / d; if (x < best) { best = x; row.to[i] = j; } }); return c + best; }); }
      next = row;
    }
    let at = 0, best = Infinity, from = me.lateral, cap = Infinity;
    rows[0].cost.forEach((c, i) => { const m = PLACES[i] - me.lateral, x = c + m * m * 12 / Math.max(6, rows[0].ds) + (passing === 'way' && Math.abs(PLACES[i] - lastWay) < .4 ? -.6 : 0); if (x < best) { best = x; at = i; } });
    lastWay = PLACES[at]; passing = 'way';
    let place = at, before = 0;
    for (const row of rows) { // speed relative to the row that leaves time for the move, reached by braking until the row before it
      const gap = Math.max(1, row.ds - before - 5), u = gap / (.3 + Math.abs(PLACES[place] - from) / 4.4);
      if (Math.abs(PLACES[place] - from) > .8) cap = Math.min(cap, row.cars[0].speed + Math.sqrt(u * u + 2 * 5 * Math.max(0, before - 4)));
      from = PLACES[place]; before = row.ds; place = row.to?.[place] ?? place;
    }
    return { lateral: PLACES[at], cap };
  }

  /** Where to drive across the track, and how fast at most, given the cars around. free: speed without traffic. */
  function traffic(race, want, free) {
    let lo = -PASS_EDGE, hi = PASS_EDGE, cap = Infinity, edge = PASS_EDGE, hazard = null;
    const v = me.speed;
    const slow = race.traffic?.near(me.s, 12, 14 + v * 3.2, true) ?? [], way = slow.length ? wayThrough(slow, want) : null;
    if (way) { want = way.lateral; cap = way.cap; }
    for (const o of [...race.entries.map((e) => e.vehicle), ...slow]) {
      if (o === me) continue;
      const ds = deltaS(me.s, o.s), closing = v - o.speed, side = me.lateral - o.lateral; // side > 0: I am left of it
      const turned = Math.abs(Math.sin(o.heading - sample(o.s).heading)); // a spun car blocks more of the road
      const room = (me.spec.width + o.spec.width + turned * 2.8) / 2 + (closing > 12 ? 1.4 : .55), length = (me.spec.length + o.spec.length) / 2;
      const rush = Math.max(0, -closing - 3); // a much faster car behind counts as alongside a second early: no cutting in
      if (ds < -length - 2 - rush || ds > length + 8 + Math.max(0, closing) * 3 + v * .15) continue;
      if (Math.abs(ds) < length + 1 || (ds < 0 && rush)) { // alongside: leave space on that side
        if (side > 0) lo = Math.max(lo, Math.min(o.lateral + room, PASS_EDGE)); else hi = Math.min(hi, Math.max(o.lateral - room, -PASS_EDGE));
        if (ds > length - .8 && Math.abs(side) < room - .6) cap = Math.min(cap, o.speed - 1);
        continue;
      }
      if (ds < 0 || (o.inner && way)) continue;
      if (way) { // between slow cars a rival ahead is followed; it is passed where the ways part
        if (Math.abs(side) < room - .3 || Math.abs(want - o.lateral) < room - .3) cap = Math.min(cap, Math.max(0, o.speed) + Math.sqrt(2 * 5 * Math.max(0, ds - length - 1.5)));
        continue;
      }
      if (Math.abs(want - o.lateral) < room || Math.abs(side) < room || (ds < length + 25 && side * (want - o.lateral) < 0)) { // it is in my way, or between me and my line: choose a side
        const left = o.lateral + room, right = o.lateral - room;
        if (o.speed < 5 && left > edge && right < -edge) { edge = HALF_WIDTH + 2; lo = -edge; hi = edge; } // blocked road: use the grass
        const canLeft = left <= edge, canRight = right >= -edge;
        const cost = (l) => Math.abs(me.lateral - l) + .5 * Math.abs(want - l) - (passing === o && passLeft === (l === left) ? 2 : 0); // stick to a choice
        const goLeft = canLeft && (!canRight || cost(left) < cost(right));
        if (ds < length + 45) { passing = o; passLeft = goLeft; }
        if (free > o.speed + 1.5) { if (goLeft) lo = Math.max(lo, left); else if (canRight) hi = Math.min(hi, right); }
        if (closing > 12 && (canLeft || canRight) && !(hazard?.far < ds - length - 1.5)) hazard = { lateral: goLeft ? left : right, far: ds - length - 1.5, speed: Math.max(0, o.speed) };
        if (Math.abs(side) < room - (closing > 12 ? .8 : .4)) cap = Math.min(cap, Math.max(0, o.speed) + Math.sqrt(2 * 5 * Math.max(0, ds - length - 1.5)));
      }
    }
    if (way) { // neighbours keep me out of the free lane: brake until there is room, but too late to brake means lean on the neighbour
      let lateral = lo <= hi ? clamp(want, lo, hi) : me.lateral, late = false;
      for (const o of slow) {
        const far = deltaS(me.s, o.s) - (me.spec.length + o.spec.length) / 2 - 1.5, touch = (me.spec.width + o.spec.width) / 2 + .35;
        if (far < -1 || Math.abs(lateral - o.lateral) > touch) continue;
        const safe = o.speed + Math.sqrt(2 * 6 * Math.max(0, far));
        if (v > safe + 1 && Math.abs(want - o.lateral) > touch) late = true;
        cap = Math.min(cap, safe);
      }
      if (late) lateral = want;
      else if (Math.abs(lateral - want) > .6 && cap < slow[0].speed + 3) cap = slow[0].speed - 4; // wedged between two rows: fall back to get out
      return { lateral, cap, edge };
    }
    if (lo <= hi) return { lateral: clamp(want, lo, hi), cap, edge };
    if (!hazard) return { lateral: me.lateral, cap, edge }; // no gap: hold position
    cap = Math.min(cap, hazard.speed + Math.sqrt(2 * 6 * Math.max(0, hazard.far))); // a slow car ahead and others beside: brake, and steer round it only at the last moment
    return { lateral: hazard.far < (v - hazard.speed) * .9 ? hazard.lateral : me.lateral, cap, edge };
  }

  function paceNow(race) {
    const gap = rubber && !entry.isPlayer ? entry.progress - race.player.progress : 0; // > 0: ahead of the player
    const bend = -level.rubber * clamp(gap / 300, -.6, 1);
    const lapse = .012 * (1 - skill) * (1 + Math.sin(me.s / 170 + phase));
    return { ref: level.pace * (1 - .05 * (1 - skill)) + bend - lapse, own: Math.min(1, level.pace + .06) - .03 * (1 - skill) - lapse };
  }

  function update(race, dt) {
    const v = Math.max(0, me.speed), c = sample(me.s);
    let off = me.heading - c.heading; off = Math.atan2(Math.sin(off), Math.cos(off));
    clock += dt;

    // Recovery: reverse out, and after two failed tries go back to the track centre
    if (reversing > 0) {
      reversing -= dt;
      input.throttle = 0; input.brake = .7; input.steer = clamp(off * 2, -1, 1);
      return input;
    }
    const parked = SEAM >= 0 && entry.finished; // slowing down or standing in the run-off
    stuck = Math.abs(me.speed) < 2 && !parked ? stuck + dt : Math.max(0, stuck - dt);
    if (stuck > 1.6) {
      stuck = 0;
      if (++tries > 2 || Math.abs(off) > 2) { resetVehicle(me, me.s, clearLateral(race)); tries = 0; stats.resets++; shift = null; }
      else { reversing = 1.4; stats.unstuck++; }
    } else if (v > 15) tries = 0;

    // Speed without traffic. Off the racing line the corners are tighter, so move towards the centreline limit.
    const ahead = 7 + v * .42, base = at(line.offset, me.s + ahead);
    if (shift === null) { shift = me.lateral - base; lastBase = base; }
    const look = me.s + v * .12, pace = paceNow(race), offLine = clamp((Math.abs(shift - habit) - .5) / 3, 0, 1);
    const best = at(own, look), corner = best + Math.min(0, at(middle, look) - best) * offLine;
    const free = Math.min(corner * pace.own, at(reference, look) * pace.ref);

    // Lateral plan: slower moves when the tyres are already busy cornering
    const plan = traffic(race, clamp(base + habit, -LINE_EDGE, LINE_EDGE), free);
    const busy = Math.min(1, v * v * Math.abs(c.curvature) / 11 / cornering(v));
    shift = approach(shift, plan.lateral - base, dt * (1.2 + Math.min(v, 40) * .07) * (1 - .5 * busy) + Math.abs(base - lastBase));
    lastBase = base;
    const lateral = clamp(base + shift, -plan.edge, plan.edge);

    // Steering: pure pursuit of the point ahead, from the direction of travel, plus yaw damping
    const p = sample(me.s + ahead), dx = p.x + p.nx * lateral - me.x, dz = p.z + p.nz * lateral - me.z;
    const alpha = Math.atan2(dx, dz) - me.heading - me.drift * .35, bend = 2 * Math.sin(alpha) / Math.hypot(dx, dz);
    const L = me.spec.wheelbase, angle = Math.atan(L * bend) + (bend * v - me.yawRate) * .12 + bend * v * v * .005;
    const lock = Math.min(MAX_STEER, L * me.phys.muF * cornering(v) * G / Math.max(v * v, 1) + .136); // what steer = 1 gives at this speed
    input.steer = clamp(-angle / lock, -1, 1);

    // Speed
    let target = Math.min(free, plan.cap);
    if (v > 20 && Math.abs(angle) > lock * 1.15) target = Math.min(target, v - 2); // front tyres are at the limit: slow down
    if (Math.abs(me.lateral) > HALF_WIDTH + 1) target = Math.min(target, 28);
    if (Math.abs(off) > .6) target = Math.min(target, 12);
    const error = target - v;
    input.throttle = clamp(.25 + error * .5, 0, 1);
    input.brake = error < -.6 ? clamp((-error - .6) * .35, 0, Math.sqrt(Math.max(.1, 1 - (bend * v * v / 11 / cornering(v)) ** 2))) : 0; // keep grip for turning
    if (input.brake > 0) input.throttle = 0;
    input.handbrake = parked && target < 1;
    if (input.handbrake) input.throttle = input.brake = 0;
    input.throttle *= clamp(1.25 - Math.abs(me.drift) * 4, .2, 1); // breathe off when the tail moves
    return input;
  }

  function clearLateral(race) {
    const others = [...race.entries.map((e) => e.vehicle), ...(race.traffic?.near(me.s, 9, 9) ?? [])];
    const free = (l) => others.every((o) => o === me || Math.abs(deltaS(me.s, o.s)) > 6 || Math.abs(o.lateral - l) > 2.4);
    return [0, 3.5, -3.5].find(free) ?? 0;
  }

  return { update, stats, skill };
}
