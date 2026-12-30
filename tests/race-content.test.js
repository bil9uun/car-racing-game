// Every track with every car class: the AI finishes cleanly and the opponents fit the player's car.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRace } from '../src/race/race.js';
import { racingLine, rivals, speedProfile } from '../src/race/ai.js';
import { CARS, CAR_IDS } from '../src/cars/specs.js';
import { COUNT, TRACKS, setTrack } from '../src/track/trackData.js';

const DT = 1 / 120;

for (const track of Object.keys(TRACKS)) {
  test(`clean races on ${track} with every car`, () => {
    CAR_IDS.forEach((playerCar, i) => {
      const race = createRace({ playerCar, track, laps: 1, difficulty: ['easy', 'normal', 'hard'][i % 3], seed: 20 + i });
      const barrier = new Map(race.entries.map((e) => [e, 0])), label = (e) => `${track}: ${e.vehicle.id} against ${playerCar}`;
      while (race.time < 200 && race.entries.some((e) => !e.finished)) {
        race.step(race.phase === 'countdown' ? {} : race.player.driver.update(race, DT), DT);
        for (const ev of race.events) if (ev.type === 'hit') {
          assert.ok(ev.value < (race.traffic ? 12 : 10), `${label(ev.entry)} hit at ${ev.value.toFixed(1)} m/s`);
          if (Math.abs(ev.entry.vehicle.lateral) > 9.5) barrier.set(ev.entry, barrier.get(ev.entry) + 1);
        }
        race.events.length = 0;
        for (const e of race.entries) assert.ok(race.time < 5 || e.finished || e.vehicle.speed > 5, `${label(e)} was stuck`);
      }
      for (const e of race.entries) {
        assert.ok(e.finished, `${label(e)} did not finish`);
        assert.deepEqual(e.driver.stats, { unstuck: 0, resets: 0 }, label(e));
        assert.ok(barrier.get(e) <= 2, `${label(e)}: ${barrier.get(e)} barrier hits`);
      }
      const times = race.entries.map((e) => e.totalTime);
      assert.ok(Math.max(...times) - Math.min(...times) < 20, `${track}, ${playerCar}: a close race`);
    });
  });
}

test('racing lines and speeds belong to the active track', () => {
  const line = racingLine, seen = {};
  for (const track of ['sakura', 'city', 'sakura', 'pass']) {
    setTrack(track);
    assert.equal(line().offset.length, COUNT);
    assert.equal(speedProfile('gtr').lap.length, COUNT);
    seen[track] ??= line();
    assert.equal(line(), seen[track]);
  }
  setTrack('sakura');
});

test('opponents come from the same class first, then from the next one', () => {
  setTrack('sakura');
  for (const id of CAR_IDS) {
    const field = rivals(id, 5), same = field.filter((o) => CARS[o].class === CARS[id].class);
    assert.equal(new Set(field).size, 5);
    assert.equal(same.length, 4);
    const [other] = field.filter((o) => !same.includes(o));
    assert.ok(['CA', 'AC', 'AB', 'BA', 'BS', 'SB'].includes(CARS[id].class + CARS[other].class), `${id} meets ${other}`);
  }
});
