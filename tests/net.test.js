// Whole LAN races in simulated time: the real client, lobby and race code over a delayed, jittery, stalling network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, percentile, viewError } from './net-helpers.js';
import { CARS } from '../src/cars/specs.js';
import { createVehicle, stepVehicle } from '../src/physics/vehicle.js';
import { resolveCarCollisions } from '../src/physics/collisions.js';
import { LENGTH, deltaS, sample, trackId } from '../src/track/trackData.js';

const THREE = [{ name: 'Бат', carId: 'gtr' }, { name: 'Номин', carId: 'supra', color: '#b3121b' }, { name: 'Тэмүүлэн', carId: 'veyron', color: '#10214f' }];
const speedOf = (v) => Math.hypot(v.vx, v.vz);
const seen = (viewer, owner) => viewer.race.entries.find((e) => e.id === owner.net.id);

/** Runs until everyone saw the end. Follows the true finish moment of every person's car. */
function raceToTheEnd(world, clients) {
  const errors = [], began = world.time, startAt = world.time - world.lobby.race.race.time, before = clients.map((c) => [c.up.bytes, c.down.bytes]);
  const truth = clients.map(() => ({ progress: null, s: 0, at: 0, finish: null })), highest = new Map();
  while (!clients.every((c) => c.sawOver)) {
    assert.ok(world.time - began < 420, 'the race must end');
    world.run(.05);
    clients.forEach((c, i) => {
      const t = truth[i], v = c.race.player.vehicle;
      if (t.finish === null && !c.race.player.finished) {
        t.progress ??= deltaS(0, v.s);
        const ds = t.s === 0 ? 0 : deltaS(t.s, v.s), target = c.race.laps * LENGTH;
        t.progress += ds;
        if (t.progress >= target) t.finish = c.asOf - (t.progress - target) / ds * (c.asOf - t.at) - startAt;
        t.s = v.s; t.at = c.asOf;
        if (speedOf(v) > 30) for (const viewer of clients) if (viewer !== c) errors.push(viewError(viewer, c));
      }
      const e = c.server(); // a lap penalty would throw progress back by a whole lap
      assert.ok(e.progress > (highest.get(e) ?? -100) - 60, 'no lap penalty');
      highest.set(e, Math.max(highest.get(e) ?? -100, e.progress));
    });
  }
  const seconds = world.time - began;
  return { errors, truth, rate: clients.map((c, i) => [c.up.bytes - before[i][0], c.down.bytes - before[i][1]].map((b) => b / seconds / 1000)) };
}
function checkSameResults(world, clients) {
  const strip = (race) => race.results().map(({ name, totalTime, bestLap, lap, finished }) => ({ name, totalTime, bestLap, lap, finished }));
  const official = strip(world.lobby.race.race);
  for (const c of clients) assert.deepEqual(strip(c.race), official);
  return official;
}

for (const [label, network] of [['50 ms with jitter', {}], ['with stalls and lost reports', { stallEvery: 8, drop: .04 }]]) {
  test(`three people and AI, two laps, ${label}`, () => {
    const world = createWorld({ seed: 4, ...network }), clients = world.begin(THREE, { laps: 2 });
    assert.equal(clients[0].race.entries.length, 6);
    const { errors, truth, rate } = raceToTheEnd(world, clients);
    const official = checkSameResults(world, clients);
    clients.forEach((c, i) => {
      const e = c.race.player;
      assert.ok(e.finished && e.lap === 2);
      assert.ok(Math.abs(e.totalTime - truth[i].finish) < .05, `finish ${e.totalTime}, true ${truth[i].finish}`);
      assert.equal(c.events.filter((ev) => ev.entry === e && ev.type === 'lap').length, 1);
      assert.equal(c.events.filter((ev) => ev.entry === e && ev.type === 'finish').length, 1);
      assert.deepEqual(c.errors, []);
    });
    const times = official.filter((r) => r.finished).map((r) => r.totalTime);
    assert.deepEqual(times, [...times].sort((a, b) => a - b));
    if (network.stallEvery) assert.ok(clients.every((c) => c.up.stalls + c.down.stalls > 10));
    const [p50, p95, worst] = [.5, .95, 1].map((p) => percentile(errors, p));
    console.log(`position error above 30 m/s, ${label}: median ${p50.toFixed(2)} m, p95 ${p95.toFixed(2)} m, max ${worst.toFixed(1)} m; per client ${rate[0].map((r) => r.toFixed(1)).join(' KB/s up, ')} KB/s down`);
    assert.ok(p95 < (network.stallEvery ? 5 : .5));
  });
}

test('a silent player is replaced by the AI and gets the car back without a jolt', () => {
  const world = createWorld({ seed: 7 }), [a, b] = world.begin(THREE.slice(0, 2), { laps: 1, aiFill: false });
  world.run(20);
  const entry = b.server(), first = entry.epoch, shown = seen(a, b).vehicle;
  let last = null, step = 0, turn = 0;
  a.onStep = () => {
    if (last) { step = Math.max(step, Math.hypot(shown.x - last.x, shown.z - last.z)); turn = Math.max(turn, Math.abs(Math.sin(shown.heading - last.heading))); }
    last = { x: shown.x, z: shown.z, heading: shown.heading };
  };
  b.hidden = true;
  world.run(1.2);
  assert.equal(entry.driver, null, 'short gaps are forgiven');
  world.run(.6);
  assert.ok(entry.driver, 'taken over');
  assert.ok(entry.epoch > first);
  const from = entry.progress, speeds = [];
  for (let i = 0; i < 60; i++) { world.run(.1); speeds.push(entry.vehicle.speed); }
  assert.ok(entry.progress - from > 120, `the AI keeps racing: ${entry.progress - from} m`);
  for (let i = 1; i < speeds.length; i++) assert.ok(Math.abs(speeds[i] - speeds[i - 1]) < 2.5, `speed step ${speeds[i] - speeds[i - 1]}`);

  // Back again. The own car must continue at the speed and place the server gives it.
  b.hidden = false;
  world.run(2, () => entry.driver === null);
  const mine = b.race.player.vehicle, trace = [];
  b.onStep = () => trace.push([mine.x, mine.z, speedOf(mine)]);
  world.run(1);
  for (let i = 1; i < trace.length; i++) {
    assert.ok(Math.hypot(trace[i][0] - trace[i - 1][0], trace[i][1] - trace[i - 1][1]) < trace[i][2] / 120 + .25, 'own car does not jump');
    assert.ok(Math.abs(trace[i][2] - trace[i - 1][2]) < .6, 'own speed does not jump');
  }
  assert.ok(Math.abs(deltaS(entry.vehicle.s, mine.s)) < 8);
  assert.equal(entry.driver, null, 'the player drives again');
  assert.ok(step < 1.5 && turn < .1, `others see a smooth car: ${step.toFixed(2)} m, ${turn.toFixed(2)} rad per step`);
  world.run(200, () => a.sawOver && b.sawOver);
  checkSameResults(world, [a, b]);
  assert.ok(b.race.player.finished && b.race.player.bestLap > 80);
});

test('a network stuck for seconds costs no lap and gives none', () => {
  const world = createWorld({ seed: 9 }), clients = world.begin(THREE.slice(0, 2), { laps: 1, aiFill: false }), b = clients[1], entry = b.server(), first = entry.epoch;
  for (const when of [15, 40, 60]) world.at(world.time + when, () => { b.up.block(3); b.down.block(2.5); });
  raceToTheEnd(world, clients);
  assert.ok(entry.epoch >= first + 7, 'three times taken over and given back, then the finish');
  checkSameResults(world, clients);
  assert.ok(b.race.player.finished && b.race.player.totalTime > 85);
});

test('someone who leaves is marked, the AI drives on, and the host role moves', () => {
  const world = createWorld({ seed: 5 }), [a, b, c] = world.begin(THREE, { laps: 1, aiFill: false });
  world.run(10);
  a.net.leave(); // the host
  world.run(1);
  assert.equal(b.net.lobby.hostId, b.net.id);
  assert.equal(b.net.lobby.state, 'race');
  assert.deepEqual(b.race.entries.map((e) => e.left), b.race.entries.map((e) => e.id === a.net.id));
  const ghost = seen(b, a), from = ghost.progress;
  world.run(5);
  assert.ok(ghost.progress > from + 100);
  world.run(200, () => b.sawOver && c.sawOver);
  assert.ok(b.sawOver && c.sawOver);
  checkSameResults(world, [b, c]);
  assert.equal(b.race.results().find((r) => r.id === a.net.id).left, true);
  world.run(1);
  world.start([b, c], { laps: 1 }); // the new host can start the next race
  assert.equal(c.race.phase, 'racing');
  b.net.leave(); c.net.leave();
  world.run(1);
  assert.equal(world.lobby.race, null);
});

test('people who come during a race wait, then join the next one; late reports of the first race do nothing', () => {
  const world = createWorld({ seed: 6 }), [a, b] = world.begin(THREE.slice(0, 2), { laps: 1 });
  world.run(5);
  const late = world.addClient(THREE[2]);
  world.run(1); late.join(); world.run(1);
  assert.equal(late.race, null);
  assert.equal(late.net.lobby.state, 'race');
  assert.deepEqual(late.net.lobby.players.map((p) => p.inRace), [true, true, false]);
  late.net.start(); a.net.configure({ laps: 9 }); world.run(1);
  assert.equal(late.net.lobby.laps, 1, 'settings are locked during a race');
  world.run(250, () => a.sawOver && b.sawOver);
  world.run(1);
  assert.equal(a.net.lobby.state, 'lobby');
  checkSameResults(world, [a, b]);
  assert.ok(!late.sawOver);

  const oldEpoch = a.race.entries.length && world.lobby.race.startMessage.entries.find((e) => e.id === a.net.id).epoch, oldRace = a.race;
  a.net.start(); world.run(1);
  assert.deepEqual(a.errors, ['notReady']);
  for (const c of [a, b, late]) c.sawOver = false;
  world.start([a, b, late], { laps: 1 });
  assert.notEqual(a.race, oldRace);
  assert.equal(late.race.phase, 'racing');
  world.run(3);
  const entry = a.server(), at = entry.reportedAt;
  a.link.receive(JSON.stringify({ type: 'car', epoch: oldEpoch, state: [world.time, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0] }));
  assert.equal(entry.reportedAt, at);
  raceToTheEnd(world, [a, b, late]);
  checkSameResults(world, [a, b, late]);
});

test('the race starts without someone whose game does not load', () => {
  const world = createWorld({ seed: 8 }), clients = THREE.slice(0, 2).map((p) => world.addClient(p));
  world.run(1); for (const c of clients) { c.join(); world.run(.2); }
  clients[1].hidden = true;
  world.start(clients, { laps: 1, aiFill: false });
  assert.equal(clients[0].race.phase, 'racing');
  world.run(3);
  assert.ok(clients[1].server().driver, 'the AI drives for the missing player');
  clients[1].hidden = false; world.run(1);
  assert.equal(clients[1].server().driver, null);
  assert.equal(clients[1].race.phase, 'racing');
});

test('the race ends 60 s after the first person finishes', () => {
  const world = createWorld({ seed: 2 }), [a, b] = world.begin(THREE.slice(0, 2), { laps: 1, aiFill: false });
  b.input = () => ({ handbrake: true });
  world.run(250, () => a.sawOver && b.sawOver);
  const first = a.race.player.totalTime;
  assert.ok(Math.abs(world.lobby.race.race.time - first - 60) < 1);
  assert.deepEqual(a.race.results().map((r) => r.finished), [true, false]);
  checkSameResults(world, [a, b]);
});

test('the reset button is shown as a cut, once per press', () => {
  const world = createWorld({ seed: 3 }), [a, b] = world.begin(THREE.slice(0, 2), { laps: 1, aiFill: false });
  world.run(6);
  let press = true;
  b.input = () => ({ throttle: .3, reset: press });
  world.run(.3); press = false; world.run(.3);
  assert.equal(b.server().jumps, 1);
  assert.ok(viewError(a, b) < .5);
});

/** Holds a speed and a place across the track. */
function hold(v, speed, lateral) {
  const c = sample(v.s + 12), dx = c.x + c.nx * lateral - v.x, dz = c.z + c.nz * lateral - v.z, a = Math.atan2(dx, dz) - v.heading, more = speed - v.speed;
  return { throttle: Math.min(1, Math.max(0, .2 + more * .5)), brake: Math.min(1, Math.max(0, -more * .2 - .1)), steer: Math.min(1, Math.max(-1, -Math.atan2(Math.sin(a), Math.cos(a)) * 6)) };
}
function pair() {
  const world = createWorld({ seed: 3 }), clients = world.begin([{ carId: 'gtr' }, { carId: 'gtr', color: '#a80f16' }], { laps: 1, aiFill: false });
  const [front, rear] = clients.sort((a, b) => a.race.player.position - b.race.player.position);
  return { world, front, rear, F: front.race.player.vehicle, R: rear.race.player.vehicle };
}

/** The same squeeze on one computer, without a network: strongest velocity change in a step, and yaw rate. */
function squeezeLocally() {
  const cars = [3, -3].map((lateral) => { const v = createVehicle('gtr', { s: 100, lateral }), c = sample(100); v.vx = c.tx * 30; v.vz = c.tz * 30; return v; });
  let change = 0, spin = 0;
  for (let i = 0; i < 1200; i++) {
    const last = cars.map((v) => [v.vx, v.vz]);
    for (const v of cars) stepVehicle(v, hold(v, 30, 0), 1 / 120);
    resolveCarCollisions(cars);
    cars.forEach((v, k) => { change = Math.max(change, Math.hypot(v.vx - last[k][0], v.vz - last[k][1])); spin = Math.max(spin, Math.abs(v.yawRate)); });
  }
  return { change, spin };
}

test('contact side by side pushes both cars apart', () => {
  const { world, front, rear, F, R } = pair(), began = world.time;
  let squeeze = false, change = 0, spin = 0, closest = 9, touched = [false, false];
  front.input = () => hold(F, 30, squeeze ? 0 : 3);
  rear.input = () => hold(R, 30 + Math.max(-10, Math.min(15, deltaS(R.s, F.s) * 2)), squeeze ? 0 : -3); // catches up, then stays level
  world.run(7); squeeze = true; // both want the same piece of road
  [front, rear].forEach((c, i) => {
    const v = c.race.player.vehicle; let last = null;
    c.onStep = () => { if (last) change = Math.max(change, Math.hypot(v.vx - last[0], v.vz - last[1])); last = [v.vx, v.vz]; touched[i] ||= v.impact > 0; spin = Math.max(spin, Math.abs(v.yawRate)); };
  });
  while (world.time < began + 17) { world.run(.05); if (world.time > began + 9) closest = Math.min(closest, Math.abs(F.lateral - R.lateral)); }
  assert.deepEqual(touched, [true, true]);
  assert.ok(closest > F.spec.width - .15, `cars ${closest.toFixed(2)} m apart, ${F.spec.width} m wide`);
  assert.ok(F.lateral > .8 && R.lateral < -.8, 'both gave way');
  const solo = squeezeLocally(), numbers = `velocity change ${change.toFixed(2)} m/s in a step (one computer: ${solo.change.toFixed(2)}), yaw ${spin.toFixed(2)} rad/s (${solo.spin.toFixed(2)})`;
  console.log(numbers);
  assert.ok(change < solo.change * 2 && spin < solo.spin * 2, numbers);
  assert.ok(Math.abs(F.speed - 30) < 3 && Math.abs(R.speed - 30) < 3);
});

test('a rear-end hit passes speed on like in the solo game', () => {
  const { world, front, rear, F, R } = pair();
  let before = null, hits = [false, false];
  front.input = () => (hits[0] ? {} : hold(F, 15, 0));
  rear.input = () => (hits[1] ? {} : world.time < began + 4 ? { handbrake: true } : hold(R, 40, 0));
  const began = world.time;
  front.onStep = () => { hits[0] ||= F.impact > 0; }; rear.onStep = () => { if (R.impact > 0) hits[1] = true; };
  while (!hits[0] && !hits[1] && world.time < began + 20) { before = [F.speed, R.speed]; world.run(1 / 60); }
  assert.ok(before[1] - before[0] > 15, `closing at ${(before[1] - before[0]).toFixed(1)} m/s`);
  world.run(.25);
  assert.ok(hits[0] && hits[1]);
  assert.ok(F.speed - R.speed < .45 * (before[1] - before[0]), `they part at ${(F.speed - R.speed).toFixed(1)} m/s`);
  assert.ok(F.speed > before[0] + 5 && R.speed < before[1] - 5);
  assert.ok(F.speed + R.speed < before[0] + before[1] + 2, 'no energy from nothing');
});

test('a car right behind a silent one is not held back by its frozen picture', () => {
  for (const follower of ['person', 'AI']) {
    const { world, front, rear, F, R } = pair();
    front.input = () => hold(F, 45, 0);
    rear.input = () => hold(R, 45 + Math.max(-10, Math.min(20, (deltaS(R.s, F.s) - 7) * 2)), 0);
    world.run(9);
    const entry = rear.server();
    if (follower === 'AI') { rear.net.leave(); world.run(.5); }
    const car = follower === 'AI' ? entry.vehicle : R, gap = deltaS(car.s, F.s);
    assert.ok(gap > 4.6 && gap < 14 && car.speed > 35, `${follower}: gap ${gap}, speed ${car.speed}`);
    front.hidden = true;
    const from = car.s, speed = car.speed;
    world.run(1.4);
    const driven = deltaS(from, car.s);
    assert.ok(driven > speed * 1.4 * .85, `${follower}: ${driven.toFixed(1)} m driven at ${speed.toFixed(1)} m/s`);
  }
});

test('the host picks the track; everyone races on it against cars of the same class', () => {
  const world = createWorld({ seed: 13 }), clients = world.begin([{ name: 'А', carId: 'crown' }, { name: 'Б', carId: 'rx7', color: '#a30f1a' }], { laps: 1, track: 'city' });
  assert.equal(clients[1].net.lobby.track, 'city');
  assert.equal(world.lobby.race.startMessage.track, 'city');
  assert.equal(trackId, 'city');
  const ai = clients[0].race.entries.filter((e) => e.id === null).map((e) => CARS[e.vehicle.id].class);
  assert.deepEqual(ai, ['A', 'A', 'A', 'A']);
  raceToTheEnd(world, clients);
  checkSameResults(world, clients);
});

test('AI cars always get a colour, even when people took all of them', () => {
  for (const count of [4, 5]) {
    const world = createWorld({ seed: 1 }), [first] = world.begin(CARS.veyron.colors.slice(0, count).map(({ hex }) => ({ carId: 'veyron', color: hex })), { laps: 1 });
    assert.equal(first.race.entries.length, 6);
    for (const e of first.race.entries) assert.match(e.color ?? 'none', /^#[0-9a-f]{6}$/);
  }
});
