// Complete headless races. The player's car is driven by the same AI that takes over after the finish.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRace } from '../src/race/race.js';
import { createDriver } from '../src/race/ai.js';
import { CAR_IDS } from '../src/cars/specs.js';
import { createVehicle, stepVehicle } from '../src/physics/vehicle.js';
import { LENGTH, deltaS, gridSlot } from '../src/track/trackData.js';

const DT = 1 / 120;

function run(options, controls = (race) => race.player.driver.update(race, DT)) {
  const race = createRace({ laps: 2, ...options }), stat = new Map(race.entries.map((e) => [e, { barrier: 0, slow: 0, worst: 0 }]));
  let lastFinisher = 0;
  while (race.time < 300 && race.entries.some((e) => !e.finished && !(e.isPlayer && options.idle))) {
    race.step(race.phase === 'countdown' ? {} : controls(race), DT);
    for (const ev of race.events) {
      if (ev.type === 'hit' && Math.abs(ev.entry.vehicle.lateral) > 9.5) stat.get(ev.entry).barrier++;
      if (ev.type === 'hit') stat.get(ev.entry).worst = Math.max(stat.get(ev.entry).worst, ev.value);
      if (ev.type === 'finish') assert.ok(ev.value >= lastFinisher - DT && (lastFinisher = ev.value), 'finish order');
    }
    race.events.length = 0;
    const byPlace = [...race.entries].sort((a, b) => a.position - b.position);
    byPlace.forEach((e, i) => {
      assert.equal(e.position, i + 1);
      const next = byPlace[i + 1];
      if (next && !e.finished) assert.ok(!next.finished && e.progress >= next.progress, 'positions follow progress');
      if (race.time > 5 && !e.finished && e.vehicle.speed < 5) stat.get(e).slow += DT;
      assert.ok(Number.isFinite(e.vehicle.x + e.vehicle.speed));
    });
  }
  return { race, stat };
}

for (const [i, playerCar] of CAR_IDS.entries()) {
  test(`2-lap race with the player in the ${playerCar}`, () => {
    const { race, stat } = run({ playerCar, difficulty: ['easy', 'normal', 'hard', 'normal'][i % 4], seed: 11 + i });
    for (const e of race.entries) {
      assert.ok(e.finished, `${e.vehicle.id} finished`);
      assert.ok(e.totalTime > 170 && e.totalTime < (playerCar === 'prius' ? 285 : 260), `${e.totalTime}`);
      assert.ok(e.bestLap <= e.lastLap && e.bestLap > 80);
      assert.equal(stat.get(e).slow, 0, `${e.vehicle.id} was stuck`);
      assert.deepEqual(e.driver.stats, { unstuck: 0, resets: 0 });
      assert.ok(stat.get(e).barrier <= 2, `${e.vehicle.id} barrier hits ${stat.get(e).barrier}`);
    }
    const r = race.results();
    assert.deepEqual(r.map((x) => x.position), [1, 2, 3, 4, 5, 6]);
    assert.ok(r[4].totalTime - r[0].totalTime < 25, 'the first five stay in touch');
  });
}

test('opponents get past a player who never starts', () => {
  const { race, stat } = run({ playerCar: 'gtr', seed: 3, idle: true }, () => ({ handbrake: true }));
  for (const e of race.entries) if (!e.isPlayer) { assert.ok(e.finished, `${e.vehicle.id} finished`); assert.ok(stat.get(e).worst < 8, `hit at ${stat.get(e).worst} m/s`); }
  assert.equal(race.player.position, 6);
});

test('difficulty orders lap times for every car', () => {
  const rows = [];
  for (const id of CAR_IDS) {
    const row = { car: id };
    for (const difficulty of ['easy', 'normal', 'hard']) {
      const vehicle = createVehicle(id, gridSlot(0)), entry = { vehicle, progress: 0, isPlayer: true }, race = { entries: [entry], player: entry };
      const driver = createDriver(entry, { difficulty, skill: .5, random: () => .5 });
      let t = 0, progress = deltaS(0, vehicle.s), prev = vehicle.s, start = 0;
      while (progress < 2 * LENGTH && t < 300) { // flying lap
        stepVehicle(vehicle, driver.update(race, DT), DT); t += DT;
        progress += deltaS(prev, vehicle.s); prev = vehicle.s;
        if (progress < LENGTH) start = t;
      }
      row[difficulty] = +(t - start).toFixed(1);
    }
    rows.push(row);
    assert.ok(row.easy > row.normal + 2 && row.normal > row.hard + 2, JSON.stringify(row));
  }
  console.table(rows);
});
