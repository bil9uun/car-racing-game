// Tyre smoke and grass dust, skid marks, clods, sparks and cherry petals. 5 draw calls, everything pooled.
import { Group } from 'three';
import { CARS } from '../cars/specs.js';
import { frontDamage } from '../physics/damage.js';
import { BARRIER_OFFSET, sample, trackId } from '../track/trackData.js';
import { createPool } from './particles.js';
import { createSkids } from './skids.js';

// [front, rear] slip where marks and smoke start. Fronts sit well above 1 in any full-lock keyboard
// corner (understeer), so they need more before they show.
const SLIP_SKID = [1.3, 1.15], SLIP_SMOKE = [1.6, 1.25];
// What flies up on each map: dust colour, loose bits (two colours) and whether blossom lies on the road.
const GROUND = {
  sakura: { dust: [0.55, 0.43, 0.27], bits: [[0.09, 0.17, 0.035], [0.11, 0.07, 0.035]], petals: true },
  steppe: { dust: [0.62, 0.5, 0.32], bits: [[0.22, 0.19, 0.06], [0.16, 0.1, 0.05]] },
  pass: { dust: [0.9, 0.94, 1], bits: [[0.8, 0.86, 0.95], [0.6, 0.66, 0.75]] },
};
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const rand = (a, b) => a + Math.random() * (b - a);

export function createFx(scene) {
  const smoke = createPool(4000, 'smoke');
  const clods = createPool(700, 'debris');
  const sparks = createPool(600, 'debris', { additive: true, stretch: 0.022 });
  const petals = createPool(700, 'petal');
  const skids = createSkids();
  const pools = [smoke, clods, sparks, petals];
  const group = new Group();
  group.name = 'fx';
  group.add(skids.mesh, smoke.mesh, clods.mesh, sparks.mesh, petals.mesh);
  // n8ao re-renders transparent meshes to keep AO off them. Only the smoke is big enough to need that.
  for (const mesh of [skids.mesh, clods.mesh, sparks.mesh, petals.mesh]) mesh.userData.treatAsOpaque = true;
  scene.add(group);

  const cars = []; // per-car state by index: vehicles may be interpolated copies
  const frame = {};
  let time = 0, sun = null;

  const makeWheel = () => ({ x: 0, z: 0, smoke: 0, dust: 0, mark: false, a: {}, b: {} });
  const makeCar = () => ({ live: false, x: 0, z: 0, petals: 0, steam: 0, cooldown: 0, wheels: [0, 1, 2, 3].map(makeWheel) });

  const findSun = (o) => { if (!sun && o.isDirectionalLight) sun = o; };
  function light() {
    if (!sun) scene.traverse(findSun);
    if (!sun) return;
    for (const pool of pools) {
      const u = pool.uniforms;
      u.uSunDir.value.subVectors(sun.position, sun.target.position).normalize();
      u.uSunColor.value.copy(sun.color).multiplyScalar(Math.min(sun.intensity, 4) * 0.45);
    }
  }

  function burstSparks(v, spec, strength, vehicles) {
    const fx = Math.sin(v.heading), fz = Math.cos(v.heading);
    sample(v.s, frame);
    let x, z, nx, nz; // contact point and the direction sparks fly away from it
    const side = v.lateral < 0 ? -1 : 1;
    if (Math.abs(v.lateral) > BARRIER_OFFSET - spec.length * 0.5 - 0.4) {
      const off = side * BARRIER_OFFSET - v.lateral;
      x = v.x + frame.nx * off; z = v.z + frame.nz * off; nx = -side * frame.nx; nz = -side * frame.nz;
    } else {
      let near = null, best = 49;
      for (let i = 0; i < vehicles.length; i++) {
        const o = vehicles[i], d = (o.x - v.x) ** 2 + (o.z - v.z) ** 2;
        if (o !== v && d > 0.01 && d < best) { best = d; near = o; }
      }
      const dx = near ? (near.x - v.x) * 0.5 : fx * spec.length * 0.5, dz = near ? (near.z - v.z) * 0.5 : fz * spec.length * 0.5;
      x = v.x + dx; z = v.z + dz; const l = Math.hypot(dx, dz) || 1; nx = -dx / l; nz = -dz / l;
    }
    const ground = v.y + 0.02, count = Math.min(90, 12 + strength * 7);
    for (let i = 0; i < count; i++) {
      const out = rand(0.5, 5), along = rand(0.25, 0.85), spread = rand(-2.5, 2.5), heat = rand(0.5, 1.4);
      sparks.spawn(
        x + rand(-0.2, 0.2), v.y + rand(0.25, 0.7), z + rand(-0.2, 0.2), ground,
        v.vx * along + nx * out + nz * spread, rand(0.2, 4.5), v.vz * along + nz * out - nx * spread,
        time - Math.random() * 0.03, rand(0.25, 0.9), rand(0.012, 0.028), 0, 14 * heat, 6 * heat, 1.6 * heat, 1);
    }
    if (strength > 5) for (let i = 0; i < Math.min(40, strength * 2); i++) { // broken plastic and glass
      const out = rand(0.5, 4), along = rand(0.2, 0.8), spread = rand(-3, 3), shade = Math.random() < 0.3 ? 0.7 : 0.03;
      clods.spawn(
        x + rand(-0.4, 0.4), v.y + rand(0.3, 0.8), z + rand(-0.4, 0.4), ground,
        v.vx * along + nx * out + nz * spread, rand(1, 4.5), v.vz * along + nz * out - nx * spread,
        time, rand(0.6, 1.4), rand(0.03, 0.1), 0, shade, shade, shade, 1);
    }
  }

  /** Smoke from under the bonnet of a car with a crushed front. */
  function engineSmoke(car, v, spec, dt, density) {
    const power = v.damage ? clamp01((frontDamage(v.damage) - 0.45) / 0.55) : 0;
    if (!power) return;
    car.steam += dt * (10 + 22 * power) * density;
    const n = Math.floor(car.steam), sin = Math.sin(v.heading), cos = Math.cos(v.heading);
    car.steam -= n;
    for (let i = 0; i < n; i++) {
      const ahead = spec.length * 0.5 - rand(0.5, 1), side = rand(-0.5, 0.5), grey = rand(0.16, 0.5) * (1.3 - power);
      smoke.spawn(
        v.x + sin * ahead + cos * side, v.y + rand(0.75, 0.95), v.z + cos * ahead - sin * side, v.y,
        v.vx * 0.55 + rand(-0.4, 0.4), rand(0.9, 2), v.vz * 0.55 + rand(-0.4, 0.4),
        time - Math.random() * dt, rand(1, 2.2), rand(0.25, 0.45), rand(1.3, 2.4), grey, grey, grey, (0.16 + 0.2 * power) * rand(0.7, 1.1));
    }
  }

  /** Fallen blossom swept up in the wake of a fast car. */
  function wake(car, v, spec, dt, density) {
    const speed = Math.hypot(v.vx, v.vz);
    if (speed < 18 || !GROUND[trackId]?.petals) return;
    car.petals += dt * 36 * clamp01((speed - 18) / 40) * density;
    const n = Math.floor(car.petals);
    car.petals -= n;
    const sin = Math.sin(v.heading), cos = Math.cos(v.heading);
    for (let i = 0; i < n; i++) {
      // Lifted beside the rear half and dragged along, so the driver sees them before they fall behind.
      const back = rand(-0.6, spec.length * 0.6), side = rand(0.75, 2.1) * (Math.random() < 0.5 ? -1 : 1), pale = Math.random();
      const x = v.x - sin * back + cos * side, z = v.z - cos * back - sin * side;
      const drag = rand(0.55, 0.9);
      sample(v.s - back, frame);
      petals.spawn(
        x, frame.y + rand(0.05, 0.3), z, frame.y,
        v.vx * drag + cos * side * 1.1, rand(1.5, 4), v.vz * drag - sin * side * 1.1,
        time - Math.random() * dt, rand(1.1, 2.4), rand(0.07, 0.11), 0, 0.95, 0.55 + 0.25 * pale, 0.66 + 0.2 * pale, 0.95, frame.slope * drag * (v.vx * frame.tx + v.vz * frame.tz));
    }
  }

  function wheelFx(car, v, spec, i, dt, density) {
    const w = v.wheels[i], state = car.wheels[i];
    const front = i < 2, axle = front ? 0 : 1, left = i % 2 === 0;
    const lz = (front ? 0.5 : -0.5) * spec.wheelbase, lx = (left ? 0.5 : -0.5) * (front ? spec.trackFront : spec.trackRear);
    const sin = Math.sin(v.heading), cos = Math.cos(v.heading);
    const ox = lx * cos + lz * sin, oz = -lx * sin + lz * cos;
    const x = v.x + ox, z = v.z + oz;
    const px = car.live ? state.x : x, pz = car.live ? state.z : z;
    state.x = x; state.z = z;

    sample(v.s, frame);
    const s = v.s + ox * frame.tx + oz * frame.tz;
    sample(s, frame);
    const ground = frame.y;
    const climb = frame.slope * (v.vx * frame.tx + v.vz * frame.tz); // m/s up the road
    const speed = Math.hypot(v.vx, v.vz);
    const surface = w.surface || v.surface;
    const paved = surface !== 'grass';

    // ---- skid marks ----
    if (paved && w.slip > SLIP_SKID[axle] && (speed > 1.5 || v.throttle > 0.5)) {
      let dirX = sin, dirZ = cos;
      if (speed > 1) { dirX = v.vx / speed; dirZ = v.vz / speed; }
      const half = front ? 0.13 : 0.16;
      const a = state.a, b = state.b;
      b.lx = x + dirZ * half; b.lz = z - dirX * half; b.rx = x - dirZ * half; b.rz = z + dirX * half;
      b.ly = b.ry = ground + 0.014;
      b.alpha = 0.72 * clamp01((w.slip - SLIP_SKID[axle]) / 0.6 + 0.2);
      if (!state.mark) {
        Object.assign(a, b); a.alpha = 0; a.v = 0; state.mark = true;
      } else {
        const d = Math.hypot((b.lx + b.rx - a.lx - a.rx) / 2, (b.lz + b.rz - a.lz - a.rz) / 2);
        if (d > 0.35) { b.v = a.v + d * 1.4; skids.add(a, b); Object.assign(a, b); }
      }
    } else if (state.mark) {
      const a = state.a, b = state.b;
      const dx = x - (a.lx + a.rx) / 2, dz = z - (a.lz + a.rz) / 2, d = Math.hypot(dx, dz);
      if (paved && d > 0.05 && d < 4) { // feathered tail
        b.lx = a.lx + dx; b.lz = a.lz + dz; b.rx = a.rx + dx; b.rz = a.rz + dz; b.ly = b.ry = ground + 0.014;
        b.alpha = 0; b.v = a.v + d * 1.4; skids.add(a, b);
      }
      state.mark = false;
    }

    // ---- tyre smoke ----
    if (paved && w.slip > SLIP_SMOKE[axle]) {
      let moving = clamp01((speed - 2) / 14);
      if (v.throttle > 0.5) moving = Math.max(moving, 0.45); // standing burnout
      const power = clamp01((w.slip - SLIP_SMOKE[axle]) / 0.7) * moving;
      if (power > 0) {
        state.smoke += dt * (20 + 62 * power) * power ** 0.3 * density;
        const n = Math.floor(state.smoke);
        state.smoke -= n;
        for (let k = 0; k < n; k++) {
          const f = (k + Math.random()) / n;
          smoke.spawn(
            px + (x - px) * f + rand(-0.12, 0.12), ground + rand(0.1, 0.28), pz + (z - pz) * f + rand(-0.12, 0.12), ground,
            v.vx * 0.45 + rand(-0.8, 0.8), rand(0.3, 1.5), v.vz * 0.45 + rand(-0.6, 0.6),
            time - dt * (1 - f), rand(1.6, 3.2), rand(0.5, 0.8), rand(2.2, 3.8) * (0.7 + 0.3 * power),
            0.93, 0.94, 0.95, (0.2 + 0.23 * power) * rand(0.75, 1.1), climb * 0.45);
        }
      }
    }

    // ---- dust and grass off the asphalt ----
    const loose = GROUND[trackId];
    if (loose && surface === 'grass' && speed > 3) {
      const power = clamp01((speed - 3) / 30) + clamp01(w.slip - 0.8) * 0.5;
      state.dust += dt * (8 + 24 * power) * density;
      const n = Math.floor(state.dust);
      state.dust -= n;
      for (let k = 0; k < n; k++) {
        const f = (k + Math.random()) / n, cx = px + (x - px) * f, cz = pz + (z - pz) * f;
        smoke.spawn(
          cx + rand(-0.2, 0.2), ground + rand(0.08, 0.3), cz + rand(-0.2, 0.2), ground - 0.1,
          v.vx * 0.22 + rand(-1, 1), rand(0.2, 1.4), v.vz * 0.22 + rand(-1, 1),
          time - dt * (1 - f), rand(1.3, 2.6), rand(0.35, 0.6), rand(1.8, 3.6),
          loose.dust[0], loose.dust[1], loose.dust[2], (0.24 + 0.28 * clamp01(power)) * rand(0.7, 1.1), climb * 0.22);
        for (let c = 0; c < 2; c++) {
          const bit = loose.bits[Math.random() < 0.6 ? 0 : 1], along = rand(0.2, 0.65);
          clods.spawn(
            cx + rand(-0.15, 0.15), ground + 0.1, cz + rand(-0.15, 0.15), ground,
            v.vx * along + rand(-1.8, 1.8), rand(1, 4.2), v.vz * along + rand(-1.8, 1.8),
            time - dt * (1 - f), rand(0.45, 1), rand(0.025, 0.08), 0,
            bit[0], bit[1], bit[2], 1, climb * along);
        }
      }
    }
  }

  return {
    group,
    update(vehicles, camera, dt) {
      if (dt <= 0) return;
      time += dt;
      for (let i = 0; i < pools.length; i++) pools[i].uniforms.uTime.value = time;
      light();
      for (let i = 0; i < vehicles.length; i++) {
        const v = vehicles[i], spec = v.spec || CARS[v.id];
        const car = cars[i] || (cars[i] = makeCar());
        const jump = Math.hypot(v.x - car.x, v.z - car.z);
        if (car.live && jump > Math.max(5, Math.abs(v.speed) * dt * 2.5)) { // teleport
          car.live = false;
          for (let k = 0; k < 4; k++) car.wheels[k].mark = false;
        }
        // Far cars get fewer particles so the pools are spent where they are seen.
        const dist = Math.hypot(v.x - camera.position.x, v.z - camera.position.z);
        const density = dist < 40 ? 1 : Math.max(0.25, 40 / dist);
        for (let k = 0; k < 4; k++) wheelFx(car, v, spec, k, dt, density);
        wake(car, v, spec, dt, density);
        engineSmoke(car, v, spec, dt, density);

        car.cooldown -= dt;
        const impact = v.impact || 0;
        if (impact > 1.5 && car.cooldown <= 0) { burstSparks(v, spec, impact, vehicles); car.cooldown = 0.12; }
        car.x = v.x; car.z = v.z; car.live = true;
      }
      for (let i = 0; i < pools.length; i++) pools[i].flush();
      skids.flush();
    },
    reset() {
      sun = null; // the map may have changed
      cars.length = 0;
      for (const pool of pools) pool.clear();
      skids.clear();
    },
  };
}
