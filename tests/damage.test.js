// Damage from collisions: where it lands, what it does, and that everybody in a LAN race sees the same.
import test from 'node:test';
import assert from 'node:assert/strict';
import { frontDamage, packDamage, totalDamage, unpackDamage } from '../src/physics/damage.js';
import { resolveCarCollisions } from '../src/physics/collisions.js';
import { createVehicle, resetVehicle, stepVehicle } from '../src/physics/vehicle.js';
import { createGhost, pack, readState, unpack } from '../src/net/sync.js';
import { createTraffic } from '../src/race/traffic.js';
import { BARRIER_OFFSET, sample, setTrack } from '../src/track/trackData.js';

const DT = 1 / 120, FULL = { throttle: 1, brake: 0, steer: 0, handbrake: false, shiftUp: false, shiftDown: false };
const roll = (v, speed) => Object.assign(v, { vx: Math.sin(v.heading) * speed, vz: Math.cos(v.heading) * speed, speed });
test.beforeEach(() => setTrack('sakura'));

test('driving into the back of a car crushes its tail and the own nose', () => {
  const a = roll(createVehicle('gtr', { s: 100 }), 25), b = createVehicle('supra', { s: 100 });
  b.x = a.x + Math.sin(a.heading) * 4.4; b.z = a.z + Math.cos(a.heading) * 4.4; b.heading = a.heading;
  resolveCarCollisions([a, b]);
  assert.ok(a.damage[0] > 0.2 && a.damage[3] + a.damage[4] + a.damage[5] === 0, a.damage.join());
  assert.ok(b.damage[4] > 0.2 && frontDamage(b.damage) === 0, b.damage.join());
});

test('a hard hit on the barrier hurts that side, a light scrape nothing', () => {
  const hit = (angle, speed) => {
    const v = createVehicle('gtr', { s: 100, lateral: BARRIER_OFFSET - 4 }); v.heading += angle; roll(v, speed);
    for (let i = 0; i < 120; i++) stepVehicle(v, { ...FULL, throttle: 0 }, DT);
    return v.damage;
  };
  const hard = hit(0.9, 30); // towards the left
  assert.ok(hard[1] > 0.2 && hard[1] > hard[7], hard.join());
  assert.equal(totalDamage(hit(0.06, 25)), 0);
});

test('a wreck is slower but still drives, and a reset repairs it', () => {
  const run = (damage) => { const v = createVehicle('gtr', { s: 100 }); v.damage.fill(damage); for (let i = 0; i < 5 / DT; i++) stepVehicle(v, FULL, DT); return v; };
  const fresh = run(0), wreck = run(1);
  assert.ok(wreck.speed < fresh.speed * 0.95 && wreck.speed > fresh.speed * 0.6, `${wreck.speed} of ${fresh.speed}`);
  resetVehicle(wreck, 100);
  assert.equal(totalDamage(wreck.damage), 0);
});

test('city traffic is damaged too', () => {
  setTrack('ulaanbaatar');
  const traffic = createTraffic(); traffic.time = 1;
  const c = traffic.near(400, 0, 200, true)[0], f = sample(c.s), v = createVehicle('gtr', { s: c.s - 4, lateral: c.lateral });
  roll(v, 30); v.x = c.x - f.tx * 4.3; v.z = c.z - f.tz * 4.3;
  traffic.step([v]);
  assert.ok(frontDamage(v.damage) > 0 && totalDamage(c.damage) > 0);
});

test('LAN: the damage a car reports is what the others show', () => {
  const damage = [1, 0.4, 0, 0.2, 0, 0, 0.8, 1], back = unpackDamage(packDamage(damage));
  back.forEach((x, i) => assert.ok(Math.abs(x - damage[i]) <= 1 / 30));
  const owner = createVehicle('gtr', { s: 100 }), shown = createVehicle('gtr', { s: 100 }), ghost = createGhost(shown);
  owner.damage = damage;
  const state = unpack(JSON.parse(JSON.stringify(pack(readState(owner, FULL, 1, 0)))));
  ghost.receive(state, 1); ghost.update(1 + DT, DT);
  assert.deepEqual(shown.damage, back);
  shown.damage[4] = 1; shown.vx += 5; ghost.absorb(); // a contact that only this computer has seen
  assert.deepEqual(shown.damage, back);
});
