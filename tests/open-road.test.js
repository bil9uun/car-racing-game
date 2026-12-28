// Ulaanbaatar: a road from A to B instead of a loop, with city traffic.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRace } from '../src/race/race.js';
import { createTraffic, signal } from '../src/race/traffic.js';
import { createVehicle, stepVehicle } from '../src/physics/vehicle.js';
import { FINISH, LENGTH, SEAM, STEP, WALLS, beyondEnd, deltaS, gridSlot, project, sample, setTrack } from '../src/track/trackData.js';
import { createWorld } from './net-helpers.js';

const DT = 1 / 120, FULL = { throttle: 1, brake: 0, steer: 0, handbrake: false, shiftUp: false, shiftDown: false };
test.beforeEach(() => setTrack('ulaanbaatar'));
test.after(() => setTrack('sakura'));

test('the road is one piece from the run-in to the run-off and never turns back', () => {
  const from = -(LENGTH - SEAM * STEP) + 1;
  for (let s = from, a = { ...sample(s) }; s < SEAM * STEP - 4; s += 2) {
    const b = { ...sample(s + 2) }, step = Math.hypot(b.x - a.x, b.z - a.z);
    assert.ok(step > 1.9 && step < 2.1, `gap of ${step} m at ${s}`);
    assert.ok(b.tx < -0.9, `runs east at ${s}`); assert.ok(Math.abs(b.curvature) < 1 / 300);
    a = b;
  }
  for (const s of [10, 2000, FINISH, FINISH + WALLS.front]) { const p = sample(s); assert.ok(Math.abs(deltaS(s, project(p.x, p.z).s)) < 0.1); }
  assert.equal(beyondEnd(0), 0); assert.equal(beyondEnd(gridSlot(5).s), 0);
});

test('the two ends of the road are not joined: strips built from the samples stop there', () => {
  const start = { ...sample(SEAM * STEP) }, next = sample(SEAM * STEP + 1); // exactly on the sample, where rounding once gave the other end
  assert.ok(Math.hypot(start.x - next.x, start.z - next.z) < 1.1);
});

test('every row of slow cars leaves a way through that can be reached from the row before', () => {
  const traffic = createTraffic(), lanes = [-5.25, -1.75, 1.75, 5.25], rows = [];
  for (const c of traffic.near(LENGTH / 2, LENGTH / 2, LENGTH / 2, true)) (rows[Math.floor(c.k)] ??= []).push(c.lateral);
  let from = null, turns = 0, count = 0;
  for (const row of rows) {
    if (!row) { from = null; continue; }
    const open = lanes.map((l, i) => i).filter((i) => !row.includes(lanes[i]) && (!from || from.some((j) => Math.abs(i - j) <= 1)));
    assert.ok(open.length, 'closed'); if (from && !from.some((j) => open.includes(j))) turns++;
    from = open; count++;
  }
  assert.ok(count > 50 && turns > count * 0.3, `${turns} forced lane changes in ${count} rows`);
  const all = traffic.near(LENGTH / 2, LENGTH / 2, LENGTH / 2), narrow = 1.75;
  for (let l = -9; l <= 9; l += 0.05) assert.ok(all.filter((c) => Math.abs(c.lateral - l) < (c.spec.width + narrow) / 2).length > 20, `straight way through at ${l}`);
});

test('nobody drives off either end', () => {
  for (const [s, turn] of [[FINISH + 300, 0], [-60, Math.PI]]) {
    const v = createVehicle('gtr', { s: s < 0 ? s + LENGTH : s }); v.heading += turn; let hit = 0;
    for (let i = 0; i < 12 / DT; i++) { stepVehicle(v, FULL, DT); hit = Math.max(hit, v.impact); }
    assert.ok(hit > 5, 'reached the wall');
    assert.equal(beyondEnd(v.s), 0); assert.ok(Math.abs(v.speed) < 3);
  }
});

test('one run from start to finish, whatever number of laps was chosen, and the cars stop behind the finish', () => {
  const race = createRace({ playerCar: 'gtr', track: 'ulaanbaatar', laps: 5, seed: 3 });
  assert.equal(race.laps, 1);
  while (race.time < 150 && race.entries.some((e) => !e.finished)) race.step(race.phase === 'countdown' ? {} : race.player.driver.update(race, DT), DT);
  for (const e of race.entries) assert.ok(e.finished && e.totalTime > 50, e.name);
  for (let i = 0; i < 40 / DT; i++) race.step({}, DT);
  for (const e of race.entries) assert.ok(e.vehicle.s > FINISH + 200 && beyondEnd(e.vehicle.s) === 0 && Math.abs(e.vehicle.speed) < 0.5, `${e.vehicle.id} at ${e.vehicle.s - FINISH}`);
});

test('traffic is dense, leaves the grid free, never overlaps and depends on the time only', () => {
  const a = createTraffic(), b = createTraffic(), all = (t, time) => { t.time = time; return t.near(LENGTH / 2, LENGTH / 2, LENGTH / 2); };
  assert.ok(all(a, 0).length > 500);
  all(a, 31); all(b, 90); // different histories
  const pose = (c) => [c.key, c.x, c.z, c.heading], byKey = (list) => new Map(list.map((c) => [c.key, pose(c)]));
  assert.deepEqual(byKey(all(a, 60)).get(1010), byKey(all(b, 60)).get(1010));
  for (const time of [0, 7, 33, 80]) {
    const lanes = {}; for (const c of all(a, time)) (lanes[c.lateral] ??= []).push(c);
    for (const list of Object.values(lanes)) list.sort((p, q) => p.s - q.s).forEach((c, i) => {
      const next = list[i + 1]; if (next) assert.ok(next.s - c.s > (c.spec.length + next.spec.length) / 2 + 0.5, `overlap at ${c.s} after ${time} s`);
    });
    if (time === 0) for (let i = 0; i < 6; i++) { const g = gridSlot(i); for (const c of a.near(g.s, 20, 20)) assert.ok(Math.abs(c.lateral - g.lateral) > 5); }
  }
});

test('traffic lights are red where the queue stands and green where it moves', () => {
  setTrack('ulaanbaatar');
  const traffic = createTraffic(), seen = [0, 0, 0];
  for (let time = 0; time < 200; time += 1.7) {
    traffic.time = time;
    for (const c of traffic.near(2300, 1500, 1500)) {
      if (c.inner) continue;
      const state = signal(c.s, c.lateral < 0 ? 1 : -1, time); seen[state]++;
      assert.ok(state === 2 ? c.speed > 0.4 : state === 0 ? c.speed < 1.2 : true, `light ${state} at ${c.speed} m/s`);
    }
  }
  assert.ok(seen[2] > seen[0] && seen[0] > 1000 && seen[1] > 500, seen.join());
});

test('a car that hits the queue pushes it, and the queue recovers', () => {
  const race = createRace({ playerCar: 'gtr', track: 'ulaanbaatar', opponents: 0, seed: 1 }), v = race.player.vehicle, idle = { ...FULL, throttle: 0 };
  while (race.phase === 'countdown') race.step(idle, DT);
  const c = race.traffic.near(400, 0, 40).find((o) => !o.inner && o.lateral < 0), f = sample(c.s - 7);
  Object.assign(v, { x: f.x + f.nx * c.lateral, z: f.z + f.nz * c.lateral, heading: f.heading, vx: f.tx * 15, vz: f.tz * 15, speed: 15, s: c.s - 7, lateral: c.lateral });
  let pushed = 0, hit = 0;
  for (let i = 0; i < 1 / DT; i++) { race.step(idle, DT); hit = Math.max(hit, v.impact); if (c.push) pushed = Math.max(pushed, Math.hypot(c.push.x, c.push.z)); }
  assert.ok(hit > 3 && pushed > 0.2, `hit ${hit}, pushed ${pushed}`);
  v.x += f.nx * 10; v.z += f.nz * 10; v.vx = v.vz = 0;
  for (let i = 0; i < 25 / DT; i++) { race.step({ ...idle, handbrake: true }, DT); race.traffic.near(c.s, 20, 20); }
  assert.equal(c.push, null);
});

test('LAN: two people finish the road and see the same traffic', () => {
  const world = createWorld({ seed: 5 }), clients = world.begin([{ name: 'А' }, { name: 'Б', carId: 'supra' }], { track: 'ulaanbaatar', laps: 3 });
  let compared = 0;
  world.run(200, () => {
    const [p, q] = clients.map((c) => c.race);
    if (p.phase === 'racing' && q.phase === 'racing' && p.time > 20 && !compared) {
      const [a, b] = [p, q].map((r) => { const t = createTraffic(); t.time = r.time; return t.near(1000, 30, 30); });
      assert.ok(Math.abs(p.time - q.time) < 0.1); assert.deepEqual(a.map((c) => c.key), b.map((c) => c.key));
      a.forEach((c, i) => assert.ok(Math.hypot(c.x - b[i].x, c.z - b[i].z) < 1.5)); compared++;
    }
    return clients.every((c) => c.race.player.finished);
  });
  assert.ok(compared);
  for (const c of clients) assert.ok(c.race.laps === 1 && c.race.player.finished);
});
