// The server's side of a LAN race: clock, AI cars, laps, positions and who drives which car.
import { COUNTDOWN, LOCKED, aiGrid, createEntry, createRules, dealSkills } from '../src/race/race.js';
import { createDriver, slowest } from '../src/race/ai.js';
import { upgradesOf } from '../src/cars/tuning.js';
import { stepVehicle } from '../src/physics/vehicle.js';
import { resolveCarCollisions } from '../src/physics/collisions.js';
import { BARRIER_OFFSET, deltaS, project, setTrack } from '../src/track/trackData.js';
import { REPORT_STEPS, createGhost, pack, readState, unpack } from '../src/net/sync.js';

const STEP = 1 / 120, CARS_IN_RACE = 6;
const LOAD_LIMIT = 8, LEAD_IN = 4, SILENCE = 1.5, AFTER_FIRST = 60; // s
const TOP_SPEED = 135; // m/s, a little more than the fastest tuned car
let epochs = 0; // every change of driver in any race gets its own number, so late reports never match

/** people: [{ id, name, carId, color, tune }]. now(): monotonic seconds. send(message, id?) goes to everyone in the race or to one person. */
export function createServerRace({ number, people, track, laps, difficulty, aiFill, now, send, random = Math.random }) {
  setTrack(track); // one race at a time, so the active track can be global
  const { carId: reference, tune: level } = slowest(people);
  const line = aiGrid(aiFill ? CARS_IN_RACE - people.length : 0, reference, people, random);
  const waiting = [...people], shuffled = people.map(() => waiting.splice(Math.floor(random() * waiting.length), 1)[0]);
  const entries = [...line, ...shuffled].map(({ id = null, name, carId, color, tune = upgradesOf(level) }, i) => createEntry(carId, i, { id, name, color, tune, left: false, epoch: ++epochs, jumps: 0, loaded: id === null }));
  const skill = dealSkills(line.length, random);
  for (const e of entries) {
    e.ghost = createGhost(e.vehicle);
    e.driver = e.id === null ? createDriver(e, { difficulty, playerCar: reference, playerTune: level, random, skill: skill(), rubber: false }) : null; // null: a person drives
  }
  const rules = createRules({ entries, laps }), { race } = rules;
  const createdAt = now();
  let startAt = null, clock = 0, steps = 0, over = false;

  const present = () => entries.filter((e) => e.id !== null && !e.left);
  const find = (id) => entries.find((e) => e.id === id);
  const stateOf = (e) => (!e.driver && e.ghost.state) || readState(e.vehicle, e.input ?? LOCKED, clock, e.jumps);
  const sendCars = () => send({ type: 'cars', rows: entries.map((e) => [e.epoch, e.position, +e.progress.toFixed(2), ...pack(stateOf(e))]) });
  const sendLaps = () => send({ type: 'laps', rows: entries.map((e) => [e.lap, e.lapStart, e.lastLap, e.bestLap, e.finished ? e.totalTime : null, e.left]) });

  function takeOver(e) {
    if (e.driver) return;
    e.epoch = ++epochs;
    // The car is shown ahead of its last report. That stretch is driven distance, not a shortcut.
    if (race.phase !== 'countdown' && !over) rules.follow(e, e.vehicle.s, race.time, clock - e.reportedAt, Infinity);
    e.lead = 0;
    e.vehicle.autoGears = true;
    e.driver = createDriver(e, { difficulty, random, skill: .7, rubber: false });
  }
  function handBack(e) {
    e.epoch = ++epochs;
    e.ghost.receive(readState(e.vehicle, e.input, clock, e.jumps), clock);
    e.driver = null;
    e.reportedAt = clock; e.heardAt = now();
    send({ type: 'control', epoch: e.epoch, state: pack(e.ghost.state) }, e.id);
  }

  /** A person's car, as its own computer sees it. */
  function report(id, epoch, row) {
    const e = find(id), state = unpack(row);
    if (!e || !state || race.phase === 'countdown' || over || e.finished || e.left) return;
    const age = now() - state.t;
    if (age < -.25) return;
    if (e.driver) { if (age < .5) handBack(e); return; } // the person is back
    const elapsed = state.t - e.reportedAt;
    if (epoch !== e.epoch || elapsed <= 0 || state.gear > e.vehicle.spec.gears.length) return;
    // Impossible jumps are ignored. If they go on, the car falls silent and the server sends its own state back.
    const { s, lateral } = project(state.x, state.z), reach = TOP_SPEED * elapsed + 5;
    if (Math.abs(lateral) > BARRIER_OFFSET || Math.abs(deltaS(e.prevS, s)) > reach) return;
    rules.follow(e, s, state.t - startAt, elapsed, reach);
    e.reportedAt = state.t; e.heardAt = now(); e.jumps = state.jumps;
    e.ghost.receive(state, clock);
  }

  function step() {
    clock += STEP;
    if (race.phase === 'countdown') rules.setCountdown(Math.min(COUNTDOWN, startAt - clock));
    const locked = race.phase === 'countdown';
    if (!locked) race.time = clock - startAt;
    if (race.traffic) race.traffic.time = race.time;
    race.dt = STEP;
    for (const e of entries) if (!e.driver && !locked && now() - e.heardAt > SILENCE) takeOver(e);

    for (const e of entries) {
      if (!e.driver) continue;
      const resets = e.driver.stats.resets;
      e.input = locked ? LOCKED : e.driver.update(race, STEP);
      if (e.driver.stats.resets > resets) e.jumps++;
    }
    for (const e of entries) if (e.driver) stepVehicle(e.vehicle, e.input, STEP); else e.ghost.update(clock, STEP);
    resolveCarCollisions(entries.filter((e) => e.driver || !e.ghost.frozen).map((e) => e.vehicle));
    for (const e of entries) if (!e.driver) e.ghost.absorb();
    race.traffic?.step(entries.filter((e) => e.driver).map((e) => e.vehicle)); // people meet the traffic on their own computers

    if (!over) {
      for (const e of entries) if (e.driver) rules.follow(e, e.vehicle.s, race.time, STEP); else e.lead = deltaS(e.prevS, e.vehicle.s);
      rules.rank();
      if (race.events.some((ev) => ev.type === 'lap' || ev.type === 'finish')) sendLaps();
      for (const ev of race.events) if (ev.type === 'finish') takeOver(ev.entry); // from now on there is one driver: the server
      if (!locked) checkOver();
    }
    race.events.length = 0;
    if (steps++ % REPORT_STEPS === 0) sendCars();
  }

  function checkOver() {
    const racing = present(), first = Math.min(...racing.filter((e) => e.finished).map((e) => e.totalTime)); // Infinity if none
    if (racing.some((e) => !e.finished) && race.time < first + AFTER_FIRST) return;
    over = true;
    for (const e of entries) takeOver(e); // the cars roll on behind the results
    sendCars(); sendLaps(); send({ type: 'over' });
  }

  function tick() {
    if (startAt === null) {
      if (!present().every((e) => e.loaded) && now() - createdAt < LOAD_LIMIT) return;
      clock = now();
      startAt = clock + LEAD_IN;
      for (const e of entries) { e.reportedAt = startAt; e.heardAt = startAt; }
      send({ type: 'go', at: startAt });
    }
    if (now() - clock > .5) clock = now(); // the computer was asleep: skip, do not catch up
    while (clock + STEP <= now()) step();
  }

  return {
    race, tick, report,
    get over() { return over; },
    startMessage: { type: 'start', race: number, track, laps, difficulty, entries: entries.map((e) => ({ id: e.id, name: e.name, carId: e.vehicle.id, color: e.color, tune: e.tune, epoch: e.epoch })) },
    has: (id) => !!find(id) && !find(id).left,
    loaded(id, race) { const e = find(id); if (e && race === number) e.loaded = true; },
    leave(id) {
      const e = find(id);
      if (!e || e.left) return;
      e.left = true;
      takeOver(e);
      sendLaps();
    },
  };
}
