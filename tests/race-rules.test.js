// Lap counting, positions, countdown, reset. Vehicles are moved by hand where the rule itself is under test.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRace } from '../src/race/race.js';
import { LENGTH, deltaS, sample } from '../src/track/trackData.js';
import { resetVehicle } from '../src/physics/vehicle.js';

const DT = 1 / 120, IDLE = { throttle: 0, brake: 0, steer: 0, handbrake: true };
const started = (options) => {
  const race = createRace({ playerCar: 'gtr', laps: 3, opponents: 0, seed: 1, ...options });
  while (race.phase === 'countdown') race.step(IDLE, DT);
  race.events.length = 0;
  return race;
};
/** Drags the player along the track centre by `distance` metres at `speed`, one physics step at a time. */
function drag(race, distance, speed = 90) {
  const n = Math.ceil(Math.abs(distance) / (speed * DT));
  for (let i = 0; i < n; i++) { resetVehicle(race.player.vehicle, race.player.vehicle.s + distance / n); race.step(IDLE, DT); }
}

test('countdown: 3-2-1-go, inputs locked, player last on the grid', () => {
  const race = createRace({ playerCar: 'supra', laps: 2, seed: 1 }), s0 = race.entries.map((e) => e.vehicle.s), seen = [];
  assert.equal(race.player.position, 6);
  assert.equal(new Set(race.entries.map((e) => e.vehicle.id)).size, 5) /* its own class and one neighbour */;
  assert.equal(new Set(race.entries.map((e) => e.name)).size, 6);
  let steps = 0;
  while (race.phase === 'countdown') { race.step({ throttle: 1, brake: 0, steer: 0 }, DT); steps++; }
  for (const e of race.events) if (e.type === 'count' || e.type === 'go') seen.push(e.type === 'go' ? 'go' : e.value);
  assert.deepEqual(seen, [3, 2, 1, 'go']);
  assert.ok(Math.abs(steps - 360) <= 1);
  assert.equal(race.time, 0);
  race.entries.forEach((e, i) => assert.ok(Math.abs(deltaS(s0[i], e.vehicle.s)) < .05, 'car moved during the countdown'));
});

test('laps count only full forward laps, with correct times', () => {
  const race = started();
  drag(race, 20); // over the start line for the first time: still lap 1
  assert.equal(race.player.lap, 1);
  drag(race, LENGTH - 30);
  assert.equal(race.player.lap, 1);
  drag(race, 30);
  assert.equal(race.player.lap, 2);
  assert.ok(Math.abs(race.player.lastLap - (LENGTH + 12) / 90) < .3, `lap time ${race.player.lastLap}`);
  assert.equal(race.player.bestLap, race.player.lastLap);
  drag(race, LENGTH); drag(race, LENGTH);
  assert.equal(race.phase, 'finished');
  assert.deepEqual(race.events.map((e) => e.type), ['lap', 'lap', 'finalLap', 'finish']);
  assert.ok(race.results()[0].finished);
});

test('reversing, swinging over the line and shortcuts do not count', () => {
  const race = started();
  drag(race, 30);
  for (let i = 0; i < 6; i++) { drag(race, -60); drag(race, 60); }
  assert.equal(race.player.lap, 1);
  drag(race, -LENGTH * 1.5); drag(race, LENGTH * 1.5); // a lap and a half backwards, then forwards again
  assert.equal(race.player.lap, 1);
  for (let i = 1; i <= 8; i++) { resetVehicle(race.player.vehicle, race.player.vehicle.s + LENGTH / 4); race.step(IDLE, DT); } // jumps
  assert.equal(race.player.lap, 1);
  assert.ok(race.player.progress < 100, `progress ${race.player.progress}`);
});

test('wrong way is flagged after a moment and cleared', () => {
  const race = started(), v = race.player.vehicle, turn = () => { const c = sample(v.s); v.heading = c.heading + Math.PI; v.vx = -20 * c.tx; v.vz = -20 * c.tz; };
  for (let i = 0; i < 60; i++) { turn(); race.step({ throttle: 1 }, DT); }
  assert.equal(race.player.wrongWay, false);
  for (let i = 0; i < 90; i++) { turn(); race.step({ throttle: 1 }, DT); }
  assert.equal(race.player.wrongWay, true);
  resetVehicle(v, v.s); race.step({ throttle: 1 }, DT);
  assert.equal(race.player.wrongWay, false);
});

test('player reset: back to the centre, once per press', () => {
  const race = started(), v = race.player.vehicle;
  for (let i = 0; i < 400; i++) race.step({ throttle: 1, steer: .3 }, DT);
  const s = v.s, held = { throttle: 0, reset: true };
  race.step(held, DT);
  assert.ok(Math.abs(v.lateral) < .05 && Math.abs(v.speed) < .1 && Math.abs(deltaS(s, v.s)) < .5);
  for (let i = 0; i < 120; i++) race.step({ throttle: 1, reset: true }, DT);
  assert.ok(v.speed > 3, 'a held button must not reset again');
});
