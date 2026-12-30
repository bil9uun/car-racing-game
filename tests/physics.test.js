import test from 'node:test';
import assert from 'node:assert/strict';
import * as track from '../src/track/trackData.js';
import { CAR_IDS, CARS } from '../src/cars/specs.js';
import { cornering, createVehicle, resetVehicle, stepVehicle } from '../src/physics/vehicle.js';
import { resolveCarCollisions } from '../src/physics/collisions.js';
import { DT, flat, idle, keys, lateralG, rolling, run } from './physics-helpers.js';
import { assertFinite, launched, outermost } from './physics-suite.js';

test('manual shifting: one shift per press, then no automatic upshift', () => {
  const v = createVehicle('gtr', {}, flat());
  run(v, keys({ throttle: 1, shiftUp: true }), 0.5, flat());
  assert.equal(v.gear, 2); assert.equal(v.autoGears, false);
  run(v, keys({ throttle: 1 }), 10, flat());
  assert.equal(v.gear, 2); assert.ok(v.rpm <= CARS.gtr.redlineRpm);
  run(v, keys({ shiftDown: true }), 0.1, flat());
  assert.equal(v.gear, 2, 'a downshift past the redline is refused');
});

test('grass slows the car and grips less', () => {
  const on = launched('gtr', 100, 0, 40, 0), off = launched('gtr', 100, 10, 40, 0);
  for (const v of [on, off]) run(v, idle, 2, track);
  assert.ok(off.speed < on.speed - 1 && off.surface === 'grass' && off.wheels[0].surface === 'grass');
});

test('reset puts the car back at rest', () => {
  const v = launched('veyron', 500, 3, 80, 0.3); run(v, keys({ throttle: 1 }), 2, track);
  resetVehicle(v, 300, -2);
  assert.ok(v.speed === 0 && v.s === 300 && v.lateral === -2 && Math.abs(track.project(v.x, v.z, v.s).lateral + 2) < 0.1);
});

test('car collisions: separate, keep momentum, lose energy, set impact', () => {
  const a = launched('gtr', 100, 0, 50, 0), b = launched('supra', 104, 0.4, 20, 0);
  const momentum = () => a.vz * a.spec.mass + b.vz * b.spec.mass, energy = () => a.spec.mass * (a.vx ** 2 + a.vz ** 2) + b.spec.mass * (b.vx ** 2 + b.vz ** 2);
  const p = momentum(), e = energy();
  resolveCarCollisions([a, b]);
  assert.ok(Math.abs(momentum() - p) < 1e-6 * p && energy() < e && a.impact > 20 && b.impact > 20 && b.vz > a.vz);
});

test('a pack pushed against the barrier stays inside', () => {
  const cars = ['gtr', 'supra', 'aventador', 'veyron', 'crown', 'gt3rs'].map((id, i) => launched(id, 100 + (i % 3) * 5, 2 + (i % 2) * 3, 60, 0.4));
  for (let i = 0; i < 6 / DT; i++) {
    for (const v of cars) stepVehicle(v, keys({ throttle: 1, steer: -1 }), DT);
    resolveCarCollisions(cars);
    for (const v of cars) { assertFinite(v); assert.ok(outermost(v) <= track.BARRIER_OFFSET + 0.02, `${v.id} at ${outermost(v)}`); }
  }
});

test('specs: complete cars in display order', () => {
  assert.deepEqual(CAR_IDS, ['prius', 'is300', 'lc200', 'lc300', 'crown', 'supra4', 'r34', 'rx7', 'supra', 'gtr', 'm4', 'gt3rs', 'aventador', 'laferrari', 'p1', 'veyron']);
  for (const id of CAR_IDS) {
    const c = CARS[id];
    assert.ok(c.id === id && 'CABS'.includes(c.class) && c.colors.length >= 4 && c.name && c.maker && c.engine);
    assert.ok(c.gears.every((g, i) => i === 0 || g < c.gears[i - 1]));
    // the torque curve delivers the rated power and torque
    const curve = createVehicle(id).phys.torque, ps = Math.max(...curve.map(([rpm, nm]) => rpm * nm / 7023.5));
    assert.ok(Math.abs(ps / c.powerPs - 1) < 0.05, `${id} ${ps} PS`);
    assert.equal(Math.max(...curve.map((p) => p[1])), c.torqueNm);
  }
});

test('the keys turn the car: on grip and in a drift', () => {
  const turn = (v, input, seconds) => { let sum = 0, last = Math.atan2(v.vx, v.vz); run(v, input, seconds, flat(), (c) => { const now = Math.atan2(c.vx, c.vz), d = last - now; sum += Math.atan2(Math.sin(d), Math.cos(d)); last = now; }); return sum * 57.3; };
  for (const id of ['prius', 'gtr', 'lc200']) {
    assert.ok(turn(rolling(id, 100 / 3.6), keys({ steer: 1, throttle: 1 }), 1) > 18, id);
    const drift = (steer) => { const v = rolling(id, 100 / 3.6); run(v, keys({ steer: 1, handbrake: true, throttle: 1 }), 0.4, flat()); return turn(v, keys({ steer, throttle: 1 }), 2); };
    const [into, none, counter] = [1, 0, -0.5].map(drift);
    assert.ok(into > none + 15 && none > counter + 25, `${id}: ${into} ${none} ${counter}`);
  }
});

test('cars differ: roll, agility and downforce', () => {
  const roll = (id) => Math.abs(lateralG(id, 20).v.roll);
  assert.ok(roll('crown') > roll('gtr') * 1.5 && roll('gt3rs') < roll('gtr'));
  const turnIn = (id) => { const v = launched(id, 100, 0, 20, 0); run(v, keys({ steer: 1 }), 0.25, flat()); return Math.abs(v.yawRate); };
  assert.ok(turnIn('rx7') > turnIn('crown') * 1.3, `${turnIn('rx7')} ${turnIn('crown')}`);
  assert.ok(lateralG('gt3rs', 65).g / cornering(65) > lateralG('gt3rs', 15).g / cornering(15) + 0.25);
});
