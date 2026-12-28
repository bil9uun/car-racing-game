// The browser's side of a LAN race: drives the own car, shows the others, takes laps and positions from the server.
import { COUNTDOWN, LOCKED, createEntry, createPresses, createRules, returnToTrack } from '../race/race.js';
import { closeDrift } from '../race/drift.js';
import { stepVehicle } from '../physics/vehicle.js';
import { deltaS, setTrack, wrap } from '../track/trackData.js';
import { REPORT_STEPS, collideWithGhosts, createGhost, pack, placeRolling, readState, unpack } from './sync.js';

/** now(): estimated server clock in seconds. send(message, droppable). receive(message) takes the server's race messages. */
export function createLanRace(start, myId, { now, send }) {
  setTrack(start.track);
  const entries = start.entries.map(({ id, name, carId, color, tune }, i) => {
    const isLocal = id === myId;
    return createEntry(carId, i, { id, name, color, tune, isPlayer: isLocal, isLocal, left: false });
  });
  const mine = entries.findIndex((e) => e.isLocal), player = entries[mine], me = player.vehicle, vehicles = entries.map((e) => e.vehicle);
  const ghosts = entries.map((e) => createGhost(e.vehicle));
  const others = entries.map((e, i) => ({ vehicle: e.vehicle, ghost: ghosts[i] })).filter((o) => o.vehicle !== me);
  const reported = entries.map((e) => e.progress); // progress at the last report
  const rules = createRules({ entries, laps: start.laps }), { race, emit } = rules, once = createPresses();
  let clock = now(), startAt = null, loaded = false, steps = 0;
  let epoch = start.entries[mine].epoch, driving = true, jumps = 0, autoGears = true;

  function drive(input, dt) {
    const shiftUp = once(input, 'shiftUp'), shiftDown = once(input, 'shiftDown'), reset = once(input, 'reset');
    const controls = race.phase === 'countdown' ? LOCKED : { ...input, shiftUp, shiftDown };
    if (driving) {
      if (reset && race.phase !== 'countdown') { returnToTrack(me, vehicles, race.traffic); jumps++; }
      stepVehicle(me, controls, dt);
      collideWithGhosts(me, others);
      race.traffic?.step([me]);
    } else ghosts[mine].update(clock, dt);
    // Also sent while the server drives: that is how it learns that the player is back.
    if (steps++ % REPORT_STEPS === 0 && race.phase === 'racing' && !race.over) send({ type: 'car', epoch, state: pack(readState(me, controls, clock, jumps)) }, true);
  }

  function step(input, dt) {
    if (!loaded) { loaded = true; send({ type: 'loaded', race: start.race }); }
    // Several steps run in one frame, so the clock moves with the steps and is only nudged towards the real one.
    const real = now();
    clock += dt + (real - clock) * .01;
    if (Math.abs(real - clock) > .2) clock = real;
    if (race.phase === 'countdown' && startAt !== null) rules.setCountdown(Math.min(COUNTDOWN, startAt - clock));
    if (race.phase !== 'countdown') race.time = clock - startAt;
    if (race.traffic) race.traffic.time = race.time;

    for (const { ghost } of others) ghost.update(clock, dt);
    drive(input, dt);
    entries.forEach((e, i) => {
      e.progress = reported[i] + deltaS(wrap(reported[i]), e.vehicle.s);
      if (!e.finished && !race.over) { e.totalTime = race.time; e.lapTime = race.time - e.lapStart; }
      rules.notice(e, dt);
      rules.watchDirection(e, dt);
    });
  }

  function receiveCar([carEpoch, position, progress, ...row], i) {
    const state = unpack(row);
    if (!state) return;
    entries[i].position = position;
    reported[i] = progress;
    if (i === mine) {
      if (driving && carEpoch === epoch) return;
      if (driving) { driving = false; autoGears = me.autoGears; }
    }
    ghosts[i].receive(state, clock);
  }

  function receiveLaps(row, i) {
    const e = entries[i], [lap, lapStart, lastLap, bestLap, totalTime, left] = row;
    const newLap = lap > e.lap, finished = totalTime !== null && !e.finished;
    Object.assign(e, { lap, lapStart, lastLap, bestLap, left });
    if (newLap) { emit('lap', e, lastLap); if (lap === start.laps) emit('finalLap', e, lap); }
    if (finished) {
      e.finished = true; e.totalTime = totalTime; e.lapTime = lastLap;
      closeDrift(e.drift);
      emit('finish', e, totalTime);
      if (e === player) race.phase = 'finished';
    }
  }

  function receive(message) {
    if (message.type === 'go') startAt = message.at;
    else if (message.type === 'cars') message.rows.forEach(receiveCar);
    else if (message.type === 'laps') message.rows.forEach(receiveLaps);
    else if (message.type === 'over') race.over = true;
    else if (message.type === 'control') { // the car is ours again, in this state
      const state = unpack(message.state);
      epoch = message.epoch; driving = true; jumps = state.jumps;
      placeRolling(me, state, Math.max(0, Math.min(.5, clock - state.t)));
      me.autoGears = autoGears;
    }
  }

  const { results } = race;
  return Object.assign(race, {
    isLan: true, over: false, player, step, receive,
    results() {
      const list = [...entries].sort((a, b) => a.position - b.position);
      return results(list).map((r, i) => ({ ...r, id: list[i].id, left: list[i].left }));
    },
  });
}
