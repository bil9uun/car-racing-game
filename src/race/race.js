// Race rules: grid, countdown, progress, laps, positions, results. No three.js, no DOM.
import { CARS } from '../cars/specs.js';
import { cleanTune, upgradesOf } from '../cars/tuning.js';
import { createVehicle, stepVehicle, resetVehicle } from '../physics/vehicle.js';
import { resolveCarCollisions } from '../physics/collisions.js';
import { FINISH, SEAM, LENGTH, deltaS, gridSlot, sample, setTrack } from '../track/trackData.js';
import { createDriver, rivals } from './ai.js';
import { closeDrift, newDrift, updateDrift } from './drift.js';
import { createTraffic } from './traffic.js';

const NAMES = ['Тэмүүлэн', 'Бат-Эрдэнэ', 'Ганзориг', 'Номин', 'Мөнхбат', 'Анужин', 'Энхжин', 'Дөлгөөн', 'Сүхбат', 'Золбоо'];
export const COUNTDOWN = 3;
export const LOCKED = { throttle: 0, brake: 0, steer: 0, handbrake: true, shiftUp: false, shiftDown: false };

export const randomFrom = (seed) => () => { // mulberry32
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const pickFrom = (list, random) => list.splice(Math.floor(random() * list.length), 1)[0];

export function createEntry(carId, slot, extra) {
  const vehicle = createVehicle(carId, gridSlot(slot), undefined, extra.tune), s = vehicle.s;
  return {
    vehicle, lap: 1, position: slot + 1, lapTime: 0, lastLap: null, bestLap: null, totalTime: 0, finished: false, wrongWay: false,
    progress: deltaS(0, s), // metres since the start line, unwrapped; negative on the grid
    prevS: s, lapStart: 0, wrongTimer: 0, hitTimer: 0, wasShifting: false, drift: newDrift(), ...extra, // drift: scored for the player only
  };
}

/** Names and colours of the AI cars. taken: [{ carId, color }] of the people; reference: the car the AI is measured against. */
export function aiGrid(count, reference, taken, random) {
  const names = [...NAMES];
  return rivals(reference, count).map((carId) => {
    const all = CARS[carId].colors.map((c) => c.hex), free = all.filter((hex) => !taken.some((t) => t.carId === carId && t.color === hex));
    return { carId, name: pickFrom(names, random), color: pickFrom(free.length ? free : all, random) };
  });
}

/** AI skills, evenly spread and dealt at random. */
export function dealSkills(count, random) {
  const skills = Array.from({ length: count }, (_, i) => i / Math.max(1, count - 1));
  return () => pickFrom(skills, random);
}

/** Returns true once per press of a button, in case one input object is fed to several steps. */
export function createPresses() {
  const held = {};
  return (input, k) => { const fire = !!input[k] && !held[k]; held[k] = !!input[k]; return fire; };
}

/** Reset button: the nearest free place across the track, standing still. */
export function returnToTrack(v, vehicles, traffic) {
  const manual = !v.autoGears;
  const free = (lat) => [...vehicles, ...(traffic?.near(v.s, 9, 9) ?? [])].every((o) => o === v || Math.abs(deltaS(v.s, o.s)) > 6 || Math.abs(o.lateral - lat) > 2.6);
  resetVehicle(v, v.s, [0, 3, -3, 5.5, -5.5].find(free) ?? 0);
  if (manual) v.autoGears = false;
}

/** The rules shared by the solo race, the LAN server and the LAN client. */
export function createRules({ entries, laps }) {
  if (SEAM >= 0) laps = 1; // an open road is driven once, from the start line to the finish
  const race = { phase: 'countdown', countdown: COUNTDOWN, time: 0, laps, entries, events: [], results, traffic: createTraffic() }; // traffic: null on tracks without it
  const emit = (type, entry = null, value = 0) => race.events.push({ type, entry, value });
  emit('count', null, COUNTDOWN);

  function setCountdown(value) {
    const before = Math.ceil(race.countdown - 1e-9);
    race.countdown = Math.max(0, value);
    const left = Math.ceil(race.countdown - 1e-9); // the margin absorbs rounding of 1/120 s steps
    if (left === 0) { race.countdown = 0; race.phase = 'racing'; emit('go'); }
    else if (left < before) emit('count', null, left);
  }

  /** Hit and gear change events, and the drift score of the player. */
  function notice(e, dt) {
    const v = e.vehicle;
    e.hitTimer -= dt;
    if (v.impact > 1 && e.hitTimer <= 0) { emit('hit', e, v.impact); e.hitTimer = .25; }
    if (v.shifting && !e.wasShifting) emit('shift', e, v.gear);
    e.wasShifting = v.shifting;
    if (e.isPlayer && race.phase === 'racing' && !e.finished) updateDrift(e.drift, v, dt);
  }

  /** Advances e to track position s, reached at race time `now` after `dt` seconds. A jump forward beyond `reach` metres costs a lap. */
  function follow(e, s, now, dt, reach = 5) {
    let ds = deltaS(e.prevS, s);
    if (ds > reach) ds -= LENGTH; // a jump forward can only be a shortcut: it costs a lap instead of gaining distance
    e.prevS = s;
    e.progress += ds;
    if (race.phase === 'countdown' || e.finished) return;

    e.totalTime = now;
    e.lapTime = now - e.lapStart;
    // progress must reach the NEXT multiple of the lap length, so crossing the line again after reversing counts nothing
    if (e.progress >= (e.lap - 1) * LENGTH + FINISH) {
      const t = now - (ds > 0 ? Math.min(1, (e.progress - (e.lap - 1) * LENGTH - FINISH) / ds) : 0) * dt;
      e.lastLap = t - e.lapStart; e.lapStart = t;
      e.bestLap = Math.min(e.bestLap ?? Infinity, e.lastLap);
      if (e.lap === laps) {
        e.finished = true; e.totalTime = t; e.lapTime = e.lastLap;
        closeDrift(e.drift);
        emit('finish', e, t);
      } else {
        e.lap++; e.lapTime = now - t;
        emit('lap', e, e.lastLap);
        if (e.lap === laps) emit('finalLap', e, e.lap);
      }
    }
  }

  function watchDirection(e, dt) {
    if (race.phase === 'countdown' || e.finished) { e.wrongWay = false; return; }
    const v = e.vehicle, c = sample(v.s), facing = Math.cos(v.heading - c.heading), along = v.vx * c.tx + v.vz * c.tz;
    e.wrongTimer = facing < -.2 || along < -3 ? e.wrongTimer + dt : 0;
    e.wrongWay = e.wrongTimer > 1;
  }

  // lead: metres a LAN car is thought to have driven since its last report
  const reached = (e) => e.progress + (e.lead ?? 0);
  function order() {
    return [...entries].sort((a, b) => (a.finished && b.finished ? a.totalTime - b.totalTime : a.finished ? -1 : b.finished ? 1 : reached(b) - reached(a)));
  }
  function rank() { order().forEach((e, i) => { e.position = i + 1; }); }

  /** Classification now. totalTime is null for cars still on track. */
  function results(list = order()) {
    return list.map((e, i) => ({
      position: i + 1, name: e.name, isPlayer: e.isPlayer, carId: e.vehicle.id, color: e.color,
      finished: e.finished, totalTime: e.finished ? e.totalTime : null, bestLap: e.bestLap, lap: e.lap,
    }));
  }
  return { race, emit, setCountdown, notice, follow, watchDirection, rank };
}

export function createRace({ playerCar, playerColor, playerTune, track = 'sakura', laps = 3, difficulty = 'normal', opponents = 5, seed = Math.floor(Math.random() * 1e9) }) {
  setTrack(track);
  const random = randomFrom(seed);
  const entries = aiGrid(opponents, playerCar, [{ carId: playerCar, color: playerColor }], random)
    .map(({ carId, name, color }, i) => createEntry(carId, i, { name, isPlayer: false, color, tune: upgradesOf(playerTune) })); // rivals keep up with a tuned car
  const player = createEntry(playerCar, opponents, { name: 'Та', isPlayer: true, color: playerColor ?? CARS[playerCar].colors[0].hex, tune: cleanTune(playerTune) });
  entries.push(player);
  const skill = dealSkills(opponents, random);
  for (const e of entries) e.driver = createDriver(e, { difficulty, playerCar, playerTune, random, skill: e.isPlayer ? .7 : skill() });

  const vehicles = entries.map((e) => e.vehicle), once = createPresses();
  const { race, setCountdown, notice, follow, watchDirection, rank } = createRules({ entries, laps });
  Object.assign(race, { player, step });

  function playerControls(input) {
    const shiftUp = once(input, 'shiftUp'), shiftDown = once(input, 'shiftDown'), reset = once(input, 'reset');
    if (race.phase === 'countdown') return LOCKED;
    if (player.finished) return player.driver.update(race, race.dt);
    if (reset) returnToTrack(player.vehicle, vehicles, race.traffic);
    return { ...input, shiftUp, shiftDown };
  }

  function step(input, dt) {
    race.dt = dt;
    if (race.phase === 'countdown') setCountdown(race.countdown - dt); else race.time += dt;
    if (race.traffic) race.traffic.time = race.time;

    const controls = entries.map((e) => (e.isPlayer ? playerControls(input) : race.phase === 'countdown' ? LOCKED : e.driver.update(race, dt)));
    entries.forEach((e, i) => stepVehicle(e.vehicle, controls[i], dt));
    resolveCarCollisions(vehicles);
    race.traffic?.step(vehicles);
    for (const e of entries) { notice(e, dt); follow(e, e.vehicle.s, race.time, dt); watchDirection(e, dt); }
    if (player.finished && race.phase === 'racing') { race.phase = 'finished'; player.vehicle.autoGears = true; } // the AI takes over
    rank();
  }
  return race;
}
