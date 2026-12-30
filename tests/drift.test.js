// The drift score: what earns points, what loses them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { closeDrift, newDrift, updateDrift } from '../src/race/drift.js';
import { createRace } from '../src/race/race.js';
import { DT, flat, keys, rolling, run } from './physics-helpers.js';

const slide = keys({ steer: 1, throttle: 1, handbrake: true }), hold = keys({ throttle: 1 }), out = keys({ steer: -1, throttle: 1 });
function drive(d, v, input, seconds, tr = flat()) { run(v, input, seconds, tr, (c) => updateDrift(d, c, DT)); }
const drifting = (seconds = 1, speed = 28) => { const v = rolling('supra4', speed), d = newDrift(); drive(d, v, slide, 0.2); drive(d, v, hold, seconds); return { v, d }; };

test('grip driving scores nothing', () => {
  const v = rolling('supra4', 28), d = newDrift();
  drive(d, v, keys({ steer: 1, throttle: 1 }), 3); drive(d, v, keys({ brake: 1, steer: -1 }), 1);
  assert.ok(d.points === 0 && d.total === 0 && !d.outcome);
});
test('a held drift is banked after it ends', () => {
  const { v, d } = drifting(), was = d.points;
  assert.ok(d.sliding && was > 50 && d.total === 0);
  drive(d, v, keys({}), 2.5);
  assert.ok(d.points === 0 && d.total > was && d.best === d.total && d.outcome === 'banked');
});
test('a hit, the grass and a stop lose the running points only', () => {
  for (const spoil of [(v) => { v.impact = 6; }, (v) => { v.wheels[2].surface = v.wheels[3].surface = 'grass'; }, (v) => { v.speed = 0; }]) {
    const { v, d } = drifting(); d.total = 700;
    spoil(v); updateDrift(d, v, DT);
    assert.ok(d.points === 0 && d.total === 700 && d.outcome === 'lost');
  }
});
test('only metres along the track count: circles earn about half', () => {
  const v = rolling('supra4', 18), d = newDrift(), along = newDrift(); let metres = 0;
  drive(d, v, slide, 0.2); run(v, keys({ steer: 1, throttle: 1 }), 6, flat(), (c) => {
    updateDrift(d, c, DT);
    metres += Math.hypot(c.vx, c.vz) * DT; updateDrift(along, { ...c, frame: { tx: c.vx / Math.hypot(c.vx, c.vz), tz: c.vz / Math.hypot(c.vx, c.vz) } }, DT);
  });
  const sum = (x) => x.total + x.points * x.multiplier;
  assert.ok(sum(d) < sum(along) * 0.6, `${sum(d)} of ${sum(along)} over ${metres} m`);
});
test('length and links raise the multiplier up to its limit', () => {
  const { v, d } = drifting(3, 40); assert.ok(d.multiplier >= 2, `x${d.multiplier}`);
  const before = d.metres; drive(d, v, keys({}), 0.6); assert.ok(d.points > 0 && d.link > 0 && d.link < 1);
  v.driftDir = 1; v.drift = -0.5; updateDrift(d, v, DT);
  assert.ok(d.metres > before + 25);
  d.metres = 1e4; updateDrift(d, v, DT); assert.equal(d.multiplier, 5);
});
test('the finish line banks a running drift, and only the player is scored', () => {
  const { d } = drifting(), worth = Math.round(d.points * d.multiplier); closeDrift(d); assert.equal(d.total, worth);
  const race = createRace({ playerCar: 'gtr', playerColor: '#ffffff', seed: 2 });
  for (let i = 0; i < 4 / DT; i++) race.step(keys({}), DT);
  const me = race.player, other = race.entries[0];
  for (const e of [me, other]) { const v = e.vehicle; v.driftDir = 1; v.drift = -0.5; }
  me.vehicle.vx = me.vehicle.frame.tx * 25; me.vehicle.vz = me.vehicle.frame.tz * 25; me.vehicle.speed = 25;
  me.vehicle.throttle = 1; me.vehicle.driftTimer = 1; me.vehicle.heading += 0.5;
  for (let i = 0; i < 30; i++) race.step(keys({ throttle: 1 }), DT);
  assert.ok(me.drift.points > 0 && other.drift.points === 0 && other.drift.total === 0);
});
