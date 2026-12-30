// Checks shared by the physics test files (not a test file itself).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as track from '../src/track/trackData.js';
import { CARS } from '../src/cars/specs.js';
import { corners, createVehicle } from '../src/physics/vehicle.js';
import { braking, flat, idle, keyboardBot, keys, lap, lateralG, latencyPilot, pace, pilotLaps, rolling, run, speedProfile, topSpeed, zeroTo100 } from './physics-helpers.js';

const NUMBERS = ['x', 'y', 'z', 'heading', 'pitch', 'roll', 'vx', 'vz', 'speed', 'yawRate', 'rpm', 'gear', 'throttle', 'brake', 'steerAngle', 's', 'lateral', 'ax', 'ay', 'drift', 'impact'];
export function assertFinite(v) {
  for (const k of NUMBERS) assert.ok(Number.isFinite(v[k]), `${v.id}.${k} = ${v[k]}`);
  assert.equal(v.wheels.length, 4);
  for (const w of v.wheels) for (const k of ['spin', 'steer', 'compression', 'slip']) assert.ok(Number.isFinite(w[k]), `${v.id} wheel ${k}`);
}
export const outermost = (v) => Math.max(...corners(v).map(([x, z]) => Math.abs(track.project(x, z, v.s).lateral)));
/** Car at s with a given speed, aimed `angle` radians left of the track direction. */
export function launched(id, s, lateral, speed, angle) {
  const v = createVehicle(id, { s, lateral });
  v.heading += angle; v.vx = Math.sin(v.heading) * speed; v.vz = Math.cos(v.heading) * speed; v.speed = speed;
  v.omega = v.phys.radius.map((r) => speed / r); v.gear = 5; v.demand = 1;
  return v;
}

/** Every per-car check; called once per class from its own test file. */
export function carTests(id) {
  const spec = CARS[id];
  test(`${id}: straight-line performance`, (t) => {
    const accel = zeroTo100(id), top = topSpeed(id), stop = braking(id);
    t.diagnostic(`0-100 ${accel.toFixed(2)} s, top ${top.toFixed(0)} km/h, 100-0 ${stop.toFixed(1)} m`);
    assert.ok(Math.abs(accel / spec.zeroTo100 - 1) < 0.1, `0-100 in ${accel}`);
    assert.ok(Math.abs(top / spec.topSpeed - 1) < 0.05, `top speed ${top}`);
    assert.ok(stop > 28 && stop < (spec.class === 'C' ? 43 : 40), `braking ${stop}`);
  });

  test(`${id}: stands still on the grid, across a slope and with the handbrake on throttle`, () => {
    const grid = createVehicle(id, track.gridSlot(3)), start = { ...grid };
    run(grid, idle, 10, track);
    assert.ok(Math.hypot(grid.x - start.x, grid.z - start.z) < 0.01 && Math.abs(grid.heading - start.heading) < 1e-3);
    assert.equal(grid.speed, 0);
    const hill = createVehicle(id, {}, flat(0.08)); hill.heading = 1;
    run(hill, idle, 10, flat(0.08));
    assert.ok(Math.hypot(hill.x, hill.z) < 0.01);
    const held = createVehicle(id, track.gridSlot(0)), z = held.z;
    run(held, keys({ throttle: 1, handbrake: true }), 3, track);
    assert.ok(Math.abs(held.z - z) < 0.05 && held.rpm > spec.redlineRpm * 0.6);
  });

  test(`${id}: comes to rest after braking without jitter`, () => {
    const v = rolling(id, 20), tr = flat();
    run(v, (c) => keys({ brake: c.speed > 0.2 ? 1 : 0, steer: 0.5 }), 6, tr);
    const { x, z, heading } = v;
    run(v, idle, 3, tr);
    assert.ok(Math.hypot(v.x - x, v.z - z) < 1e-6 && v.heading === heading && v.speed === 0);
  });

  test(`${id}: steer +1 turns right`, () => {
    const v = rolling(id, 20);
    run(v, keys({ steer: 1, throttle: 0.2 }), 1, flat());
    assert.ok(v.heading < -0.2 && v.x < 0 && v.steerAngle < 0 && v.yawRate < 0 && v.ax < 0);
    assert.ok(v.roll < 0); // leans left, right side up
  });

  test(`${id}: steady lateral grip`, (t) => {
    for (const speed of [15, 25, 40]) {
      const { g } = lateralG(id, speed);
      t.diagnostic(`${g.toFixed(2)} g at ${speed} m/s`);
      assert.ok(g > (spec.class === 'C' ? 0.75 : spec.class === 'A' ? 0.85 : 0.94) && g < 1.7, `${g} g at ${speed} m/s`);
    }
  });

  test(`${id}: reverse from standstill and back to first`, () => {
    const v = createVehicle(id, {}, flat());
    run(v, keys({ brake: 1 }), 3, flat());
    assert.ok(v.gear === -1 && v.speed < -3 && v.speed > -15.5, `reverse ${v.speed}`);
    run(v, keys({ throttle: 1 }), 4, flat());
    assert.ok(v.gear > 0 && v.speed > 8);
  });

  test(`${id}: full-lock key steering at 150 km/h`, () => {
    // Hold, release, then flick both ways, off and on throttle
    for (const throttle of [0, 1]) for (const pattern of [() => 1, (t) => (t < 1.5 ? 1 : 0), (t) => (Math.floor(t / 0.7) % 2 ? 1 : -1)]) {
      const v = rolling(id, 150 / 3.6); let worst = 0;
      run(v, (c, t) => keys({ steer: pattern(t), throttle }), 5, flat(), (c) => { worst = Math.max(worst, Math.abs(c.drift)); });
      assert.ok(worst < (spec.drive === 'AWD' ? 0.4 : 0.6), `body slip ${worst}`);
      run(v, keys({ throttle }), 2, flat());
      assert.ok(Math.abs(v.drift) < 0.05 && Math.abs(v.yawRate) < 0.1, `does not settle: ${v.drift}`);
    }
  });

  test(`${id}: handbrake drift can be caught`, (t) => {
    const v = rolling(id, 90 / 3.6), tr = flat(); let peak = 0;
    run(v, keys({ steer: 1, handbrake: true }), 0.9, tr, (c) => { peak = Math.max(peak, Math.abs(c.drift)); });
    // Steer into the slide like a keyboard player
    run(v, (c) => keys({ steer: Math.abs(c.drift) > 0.08 ? -Math.sign(c.drift) : 0, throttle: 0.5 }), 4, tr, (c) => { peak = Math.max(peak, Math.abs(c.drift)); });
    t.diagnostic(`peak body slip ${(peak * 57.3).toFixed(0)} deg`);
    assert.ok(peak > 0.25 && peak < 1.4, `peak ${peak}`);
    assert.ok(Math.abs(v.drift) < 0.1 && v.speed > 5, `end drift ${v.drift}, speed ${v.speed}`);
  });

  test(`${id}: throttle holds a drift, lifting or countersteer ends it`, (t) => {
    const travel = (v) => Math.atan2(v.vx, v.vz);
    for (const side of [1, -1]) for (const kmh of [65, 100, 145]) {
      const drifting = () => { const v = rolling(id, kmh / 3.6); run(v, keys({ steer: side, handbrake: true, throttle: 1 }), 0.5, flat()); return v; };
      const v = drifting(); let turned = 0, last = travel(v), least = 9, most = 0;
      const before = v.speed;
      run(v, (c, s) => keys({ steer: s < 1 ? side : 0, throttle: 1 }), 2.5, flat(), (c, s) => {
        const d = last - travel(c); turned += Math.atan2(Math.sin(d), Math.cos(d)); last = travel(c);
        if (s > 0.3) { least = Math.min(least, c.drift * side); most = Math.max(most, Math.abs(c.drift)); }
      });
      t.diagnostic(`${side * kmh} km/h: ${(least * 57.3).toFixed(0)}-${(most * 57.3).toFixed(0)} deg, path turned ${(turned * side * 57.3).toFixed(0)} deg, speed ${(before * 3.6).toFixed(0)} -> ${(v.speed * 3.6).toFixed(0)}`);
      assert.ok(least > 0.25 && most < 0.9, `body slip ${least} to ${most}`);
      assert.ok(turned * side > 0.5 && v.speed > before * 0.6, `turned ${turned}, speed ${v.speed}`);
      for (const [name, input] of [['lift', {}], ['countersteer', { steer: -side, throttle: 1 }]]) {
        const c = drifting(); let over = 0;
        run(c, (x, s) => keys(name === 'countersteer' && x.drift * side < 0.1 ? { throttle: 1 } : input), 2.5, flat(), (x) => { over = Math.min(over, x.drift * side); });
        assert.ok(Math.abs(c.drift) < 0.06 && Math.abs(c.yawRate) < 0.15 && over > -0.2, `${name}: slip ${c.drift}, yaw ${c.yawRate}, swung to ${over}`);
      }
    }
  });

  test(`${id}: a short handbrake tap is enough to start a drift`, () => {
    for (const speed of [18, 28, 40]) {
      const v = rolling(id, speed);
      run(v, (c, s) => keys({ steer: 1, throttle: 1, handbrake: s < 0.1 }), 1.2, flat());
      assert.ok(v.drift > 0.25, `body slip ${v.drift} at ${speed} m/s`);
    }
  });

  test(`${id}: grass and barriers are never the fast way`, (t) => {
    const grass = { ...flat(), surfaceAt: () => 'grass' }, v = createVehicle(id, {}, grass);
    run(v, keys({ throttle: 1 }), 25, grass);
    const fast = rolling(id, 50, grass); run(fast, keys({ throttle: 1 }), 3, grass);
    assert.ok(v.speed * 3.6 > 45 && v.speed * 3.6 < 110, `grass top speed ${v.speed * 3.6}`);
    assert.ok(fast.speed < 50 * 0.85, `${fast.speed} m/s after 3 s on grass`);
    track.setTrack('city'); // paved up to the barrier
    try {
      const after = [5, 30].map((deg) => {
        const w = launched(id, 100, 6, 50, deg * Math.PI / 180); let first = 0;
        run(w, keys({ throttle: 1, steer: -1 }), 5, track, (c) => { if (c.impact && !first) first = Math.hypot(c.vx, c.vz); });
        assert.ok(w.speed * 3.6 < 100, `rides the wall at ${w.speed * 3.6} km/h`);
        return first;
      });
      t.diagnostic(`grass ${(v.speed * 3.6).toFixed(0)} km/h, barrier hit at 180: 5 deg ${(after[0] * 3.6).toFixed(0)}, 30 deg ${(after[1] * 3.6).toFixed(0)}`);
      assert.ok(after[1] < after[0] - 8);
    } finally { track.setTrack('sakura'); }
  });

  test(`${id}: barrier hits stay inside and finite`, () => {
    for (const kmh of [210, 300, 400]) for (const deg of [5, 20, 45, 90, 135]) for (const side of [-1, 1]) for (const s of [100, 900, 1700, 2600]) {
      const v = launched(id, s, side * 4, kmh / 3.6, side * deg * Math.PI / 180); let hit = 0;
      run(v, keys({ throttle: 1, steer: -side }), 3, track, (c) => {
        hit = Math.max(hit, c.impact); assert.ok(outermost(c) <= track.BARRIER_OFFSET + 0.02, `outside at ${kmh} km/h ${deg} deg`);
      });
      assertFinite(v);
      if (deg > 5) assert.ok(hit > 0); // a shallow aim into a left-hand bend may not reach the wall in 3 s
      if (deg === 5) assert.ok(v.speed > 15, `stuck at ${v.speed}`);
    }
  });

  test(`${id}: gets away from the barrier again`, () => {
    const along = launched(id, 100, 11, 15, 0.05); // scraping, then steering off
    run(along, keys({ throttle: 1, steer: -1 }), 1.5, track);
    run(along, keys({ throttle: 1, steer: 1 }), 2, track);
    assert.ok(along.lateral < 9 && along.speed > 13, `still at ${along.lateral}, ${along.speed} m/s`);
    const nose = createVehicle(id, { s: 100, lateral: 8 }); nose.heading += Math.PI / 2;
    run(nose, keys({ throttle: 1 }), 2, track);
    const stuckAt = nose.lateral;
    run(nose, keys({ brake: 1 }), 2.5, track);
    assert.ok(nose.lateral < stuckAt - 3, `reversed to ${nose.lateral}`);
  });

  test(`${id}: 60 s of random input`, () => {
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const v = createVehicle(id, track.gridSlot(0)); let input = idle;
    run(v, (c, t) => {
      if (rnd() < 0.03) input = { throttle: rnd() < 0.7 ? 1 : rnd(), brake: rnd() < 0.2 ? 1 : 0, steer: Math.round(rnd() * 2 - 1), handbrake: rnd() < 0.1, shiftUp: rnd() < 0.1, shiftDown: rnd() < 0.1 };
      return input;
    }, 60, track, (c) => { assertFinite(c); assert.ok(outermost(c) <= track.BARRIER_OFFSET + 0.02); });
  });

  for (const map of Object.keys(track.TRACKS)) test(`${id}: driver bot laps ${map}`, (t) => {
    track.setTrack(map);
    try {
      const r = lap(id), k = lap(id, pace(id, 0.8), keyboardBot);
      t.diagnostic(`${map}: standing ${r.laps[0]?.toFixed(1)} s, flying ${r.laps[1]?.toFixed(1)} s, on/off keys ${k.laps[1]?.toFixed(1)} s, max ${r.vmax.toFixed(0)} km/h`);
      for (const x of [r, k]) assert.ok(x.laps.length === (track.SEAM < 0 ? 2 : 1) && x.hits === 0 && x.wide < track.HALF_WIDTH + 1, `wide ${x.wide}, hits ${x.hits}`);
    } finally { track.setTrack('sakura'); }
  });

  test(`${id}: laps cleanly with on/off keys, and brakes hard while turning`, (t) => {
    const r = lap(id, pace(id, 0.8), keyboardBot);
    t.diagnostic(`keyboard flying lap ${r.laps[1]?.toFixed(1)} s, body slip ${r.slide.toFixed(2)}`);
    assert.ok(r.laps.length === 2 && r.hits === 0 && r.wide < track.HALF_WIDTH && r.slide < 0.35);
    for (const kmh of [150, 245]) {
      const v = rolling(id, kmh / 3.6); let slide = 0;
      const watch = (c) => { slide = Math.max(slide, Math.abs(c.drift)); };
      run(v, keys({ brake: 1, steer: 1 }), 2, flat(), watch);
      run(v, idle, 2, flat(), watch);
      assert.ok(slide < 0.35 && Math.abs(v.drift) < 0.05, `body slip ${slide} at ${kmh} km/h`);
    }
  });

  test(`${id}: on/off keys with reaction delay do not weave on the straight`, (t) => {
    const profile = speedProfile(pace(id, 0.8)), clean = pilotLaps(id, (v) => keyboardBot(v, profile));
    for (const latency of [0.05, 0.1, 0.15]) {
      const r = pilotLaps(id, latencyPilot(latency));
      t.diagnostic(`${latency * 1000} ms: straight ${r.vmax.toFixed(0)} of ${clean.vmax.toFixed(0)} km/h, body slip ${r.slide.toFixed(2)}, flying lap ${r.laps[1]?.toFixed(1)} of ${clean.laps[1].toFixed(1)} s`);
      assert.equal(r.laps.length, 2);
      assert.ok(r.vmax > clean.vmax * 0.85, `only ${r.vmax} km/h`);
      assert.ok(r.slide < 0.15 && r.slipping < (latency > 0.1 && spec.mass > 2000 ? 0.17 : 0.1), // the heavy off-roaders squirm a little under slow hands
        `body slip ${r.slide}, rear tyres past the limit ${r.slipping}`);
      for (const i of [0, 1]) assert.ok(r.laps[i] < clean.laps[i] * 1.1, `lap ${r.laps[i]}`);
    }
  });
}
