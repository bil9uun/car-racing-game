// Tuning: valid data only, honest figures, rivals and the LAN race use the same upgrades.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CAR_IDS, CARS } from '../src/cars/specs.js';
import { LOOKS, STOCK, UPGRADES, cleanTune, tunedSpec, upgradesOf } from '../src/cars/tuning.js';
import { COMMON, OWN, wheelDesign } from '../src/cars/wheelDesigns.js';
import { createRace } from '../src/race/race.js';
import { createVehicle } from '../src/physics/vehicle.js';
import { flat, keys, lap, run, rolling } from './physics-helpers.js';
import { createWorld } from './net-helpers.js';

const FULL = cleanTune({ engine: 3, tyres: 3, weight: 3, gearbox: 2 });

test('only known values survive', () => {
  for (const bad of [null, 5, 'x', [], { engine: 9 }, { engine: -1 }, { engine: '1' }, { engine: 1.5 }, { rims: 'red' }, { rims: '#12345' }, { glow: 7 }, JSON.parse('{"__proto__":{"engine":3}}')]) assert.deepEqual(cleanTune(bad), STOCK);
  assert.deepEqual(cleanTune({ engine: 2, rims: '#ABCDEF', extra: 1 }), { ...STOCK, engine: 2, rims: '#abcdef' });
  assert.deepEqual(upgradesOf({ engine: 2, spoiler: 3, glow: '#ffffff' }), { ...STOCK, engine: 2 });
});

test('every car has two wheel designs of its own and all the common ones', () => {
  assert.deepEqual(Object.keys(OWN).sort(), [...CAR_IDS].sort());
  const all = [...Object.values(OWN).flat(), ...COMMON];
  assert.equal(new Set(all.map((d) => d.name)).size, all.length);
  assert.equal(new Set(all.map(({ name, ...d }) => JSON.stringify(d))).size, all.length);
  for (const id of CAR_IDS) { assert.equal(wheelDesign(id, 0), null); for (let i = 1; i < LOOKS.wheels.options.length; i++) assert.ok(wheelDesign(id, i)); }
  assert.equal(cleanTune({ wheels: LOOKS.wheels.options.length }).wheels, 0);
});

test('a stock car is untouched and upgrades never slow a car down', () => {
  for (const id of CAR_IDS) {
    assert.equal(tunedSpec(id, STOCK), CARS[id]);
    for (const k in UPGRADES) for (let i = 1; i < UPGRADES[k].options.length; i++) {
      const s = tunedSpec(id, { [k]: i }), b = tunedSpec(id, { [k]: i - 1 });
      assert.ok(s.powerPs >= b.powerPs && s.mass <= b.mass && s.topSpeed >= b.topSpeed && s.zeroTo100 <= b.zeroTo100);
    }
  }
});

test('the figures shown are what the physics delivers, and full upgrades stay drivable', (t) => {
  for (const id of CAR_IDS) {
    const spec = tunedSpec(id, FULL), tr = flat(), v = createVehicle(id, {}, tr, FULL);
    assert.equal(v.spec.powerPs, spec.powerPs);
    const time = run(v, keys({ throttle: 1 }), 15, tr, (c) => c.speed < 100 / 3.6);
    run(v, keys({ throttle: 1 }), 150, tr);
    const stock = lap(id).laps[1], full = lap(id, undefined, undefined, FULL);
    t.diagnostic(`${id}: 0-100 ${time.toFixed(1)} s (shown ${spec.zeroTo100}), top ${(v.speed * 3.6).toFixed(0)} (shown ${spec.topSpeed}), lap ${stock.toFixed(1)} -> ${full.laps[1]?.toFixed(1)} s, hits ${full.hits}`);
    assert.ok(Math.abs(time / spec.zeroTo100 - 1) < 0.12, `${id} 0-100 ${time}, shown ${spec.zeroTo100}`);
    assert.ok(Math.abs(v.speed * 3.6 / spec.topSpeed - 1) < 0.06, `${id} top ${v.speed * 3.6}, shown ${spec.topSpeed}`);
    assert.ok(full.hits === 0 && full.laps[1] < stock - 2, `${id} lap ${full.laps[1]} against ${stock}`);
  }
});

test('solo rivals get the upgrades of the player but keep a stock look', () => {
  const race = createRace({ playerCar: 'prius', playerTune: { ...FULL, spoiler: 3 }, seed: 1 });
  for (const e of race.entries) { assert.equal(e.tune.engine, 3); assert.equal(e.tune.spoiler, e.isPlayer ? 3 : 0); assert.equal(e.vehicle.spec.powerPs, tunedSpec(e.vehicle.id, FULL).powerPs); }
});

test('LAN: everyone simulates the same tuned cars', () => {
  const world = createWorld({ seed: 4 }), clients = world.begin([{ name: 'А', carId: 'gtr', tune: { ...FULL, glow: '#ff0000' } }, { name: 'Б', carId: 'supra', tune: { engine: 77 } }], { laps: 1 });
  const [a, b] = clients.map((c) => c.race.entries.map((e) => [e.name, e.tune, e.vehicle.spec.powerPs]));
  assert.deepEqual(a, b);
  const mine = clients[0].race.entries.find((e) => e.name === 'А'), other = clients[0].race.entries.find((e) => e.name === 'Б');
  assert.ok(mine.tune.engine === 3 && mine.tune.glow === '#ff0000' && mine.vehicle.spec.powerPs === 810);
  assert.deepEqual(other.tune, STOCK);
});
