// Four-wheel vehicle dynamics (no three.js). stepVehicle runs at a fixed 1/120 s.
// Local frame: x = LEFT, z = FORWARD, positive yaw = turning left.
// pitch and roll are ready for three.js: rotation.set(pitch, heading, roll, 'YXZ').
//   pitch > 0 = nose down, roll > 0 = left side up (body leaning right).
//   groundPitch / groundRoll hold the road slope alone; pitch / roll add the suspension movement to it.
//   wheels[i].compression is the wheel travel relative to that moving body.
// drift > 0 = the car travels to the left of where its nose points.
import { effects, tunedSpec } from '../cars/tuning.js';
import * as realTrack from '../track/trackData.js';
import { hurt, powerLeft, whole } from './damage.js';

const G = 9.81, RHO = 1.2, SUBSTEPS = 4;
const KAPPA_PEAK = 0.09, ALPHA_PEAK = 0.13; // slip ratio and slip angle (rad) at the grip peak
const TYRE_C = 1.35, TYRE_B = Math.tan(Math.PI / 2 / TYRE_C); // sin(C atan(B s)) peaks at s = 1
const V_FLOOR = 3; // m/s, smallest slip denominator
const WHEEL_INERTIA = 1.6, CASTER = 0.7, MAX_STEER = 0.55, YAW_DAMP = 22, REVERSE_SPEED = 14;
const SURFACE = { asphalt: { mu: 1, roll: 0.013 }, kerb: { mu: 0.93, roll: 0.02 }, grass: { mu: 0.58, roll: 0.11 } };
// Soft ground holds the whole car back: m/s^2 per m/s above `from`, at most `most`. Nothing at low speed, so a car can always drive out.
// Scraping along a barrier costs the same.
const SOFT = { from: 16, rate: 0.6, most: 8.5 };
const SCRAPE_TIME = 0.1; // s, bridges the steps between two touches
const WALL_DRAG = 0.4; // speed lost along the barrier, per unit of speed taken out of the hit
// Tyres hold this much better sideways than the real ones, so that the keys turn the car readily. It fades at high speed, where
// quick reactions would make the car weave. Braking and acceleration stay real.
export const cornering = (speed) => 1 + 0.35 * clamp((44 - Math.abs(speed)) / 16, 0, 1);
// Drift: the handbrake in a corner starts it, the throttle holds it. Slip angles in rad. bend: g that pulls the path round, and more or less of it from the keys.
const DRIFT = { minSpeed: 10, endSpeed: 7, angle: 0.42, deeper: 0.12, bend: [0.3, 0.35], stiff: 28, damp: 9, most: 9, spin: 2.2, grace: 0.3, fade: 0.3 };

// Handling set-up, tuned to match the published performance (estimates, not factory data).
// torque: [rpm, Nm]; front: static front weight share; split: drive torque share of the front axle;
// launchGrip: extra grip under power, stands in for launch control and warm tyres; roll: front share of lateral load transfer; muF/muR: tyre grip; tc: slip allowed by traction control;
// esc: stability help; engInertia: kg m^2; shift: s without drive.
const SETUP = {
  gtr: { torque: [[900, 330], [2500, 540], [3600, 652], [5600, 652], [6800, 620], [7100, 570]], launch: 3800, eff: 0.96,
    front: 0.54, cgH: 0.48, split: 0.42, roll: 0.54, muF: 1.2, muR: 1.24, cda: 0.7, cla: 0.5, tc: 1, esc: 1, engInertia: 0.2, shift: 0.03, launchGrip: 1.22, izz: 1 },
  supra: { torque: [[750, 260], [1600, 500], [5000, 500], [5800, 469], [6500, 418], [7000, 360]], launch: 2600, eff: 0.92,
    front: 0.5, cgH: 0.46, split: 0, roll: 0.56, muF: 1.12, muR: 1.15, cda: 0.68, cla: 0.08, tc: 1.5, esc: 0.45, engInertia: 0.16, shift: 0.08, launchGrip: 1.28, izz: 1 },
  aventador: { torque: [[950, 380], [3000, 560], [5500, 690], [7000, 650], [8250, 596], [8500, 570]], launch: 5000, eff: 0.86,
    front: 0.425, cgH: 0.42, split: 0.34, roll: 0.56, muF: 1.2, muR: 1.25, cda: 0.74, cla: 0.45, tc: 1.1, esc: 0.9, engInertia: 0.2, shift: 0.11, launchGrip: 1.0, izz: 0.88 },
  veyron: { torque: [[900, 650], [2200, 1250], [5500, 1250], [6000, 1172], [6500, 1050]], launch: 3000, eff: 0.88,
    front: 0.45, cgH: 0.45, split: 0.44, roll: 0.56, muF: 1.17, muR: 1.21, cda: 0.7, cla: 0.35, tc: 1, esc: 1, engInertia: 0.4, shift: 0.06, launchGrip: 1.1, izz: 0.95 },
  // Front-wheel drive, narrow eco tyres. The ratios stand in for the hybrid's stepless transmission, so changes are nearly seamless.
  prius: { torque: [[1000, 190], [2500, 207], [4000, 200], [4900, 195], [5200, 183]], launch: 2200, eff: 0.9,
    front: 0.6, cgH: 0.53, split: 1, roll: 0.62, muF: 0.98, muR: 1.04, cda: 0.56, cla: 0, tc: 1, esc: 1, engInertia: 0.12, shift: 0.02, launchGrip: 1, izz: 1.04, softness: 1.9, quickness: 0.8 },
  is300: { torque: [[700, 200], [2000, 265], [3800, 295], [5000, 275], [5800, 264], [6400, 230]], launch: 2600, eff: 0.88,
    front: 0.53, cgH: 0.5, split: 0, roll: 0.57, muF: 1.03, muR: 1.07, cda: 0.62, cla: 0, tc: 1.2, esc: 0.7, engInertia: 0.17, shift: 0.18, launchGrip: 1.1, izz: 1, softness: 1.5, quickness: 0.95 },
  // Tall and 2.7 t: long braking, a lot of roll, slow to turn
  lc200: { torque: [[650, 300], [2000, 410], [3400, 460], [5000, 420], [5600, 399], [5900, 370]], launch: 2200, eff: 0.94,
    front: 0.52, cgH: 0.72, split: 0.34, roll: 0.53, muF: 1.04, muR: 1.06, cda: 1.0, cla: 0, tc: 1, esc: 1, engInertia: 0.25, shift: 0.2, launchGrip: 1, izz: 1.1, softness: 2.4, quickness: 0.8 },
  lc300: { torque: [[650, 380], [2000, 650], [3600, 650], [5200, 560], [6000, 440]], launch: 2200, eff: 0.75,
    front: 0.52, cgH: 0.72, split: 0.34, roll: 0.53, muF: 1.06, muR: 1.08, cda: 1.0, cla: 0, tc: 1, esc: 1, engInertia: 0.22, shift: 0.14, launchGrip: 1, izz: 1.08, softness: 2.2, quickness: 0.8 },
  // Heavy, soft and relaxed: slow steering, a lot of roll, modest tyres
  crown: { torque: [[650, 260], [2500, 335], [4800, 377], [6400, 346], [6600, 330]], launch: 2600, eff: 0.91,
    front: 0.54, cgH: 0.54, split: 0, roll: 0.6, muF: 1.03, muR: 1.08, cda: 0.64, cla: 0, tc: 1, esc: 0.9, engInertia: 0.18, shift: 0.16, launchGrip: 1.15, izz: 1.08, softness: 2.1, quickness: 0.75 },
  // Big single hit of torque, tail follows the throttle
  supra4: { torque: [[700, 220], [2000, 330], [3600, 432], [4600, 425], [5600, 351], [6800, 280]], launch: 3600, eff: 0.92,
    front: 0.53, cgH: 0.47, split: 0, roll: 0.57, muF: 1.05, muR: 1.09, cda: 0.68, cla: 0.05, tc: 1.6, esc: 0.45, engInertia: 0.18, shift: 0.17, launchGrip: 1.2, izz: 1, softness: 1.3 },
  // Rear-led AWD that pulls the front in when the rear is loaded
  r34: { torque: [[950, 200], [2500, 300], [4400, 392], [5500, 355], [6800, 289], [8000, 235]], launch: 4600, eff: 0.92,
    front: 0.56, cgH: 0.48, split: 0.36, roll: 0.51, muF: 1.12, muR: 1.13, cda: 0.7, cla: 0.12, tc: 1, esc: 0.9, engInertia: 0.17, shift: 0.17, launchGrip: 1.1, izz: 0.98, softness: 1.15 },
  // Light, low inertia, quick to turn
  rx7: { torque: [[800, 150], [2000, 235], [3500, 290], [5000, 314], [6500, 303], [8000, 235]], launch: 4600, eff: 0.88,
    front: 0.5, cgH: 0.43, split: 0, roll: 0.53, muF: 1.08, muR: 1.11, cda: 0.6, cla: 0.05, tc: 1.4, esc: 0.45, engInertia: 0.1, shift: 0.17, launchGrip: 1.2, izz: 0.84, softness: 1.1, quickness: 1.25 },
  m4: { torque: [[800, 350], [2750, 650], [5950, 650], [6250, 618], [7200, 500]], launch: 3000, eff: 0.9,
    front: 0.52, cgH: 0.48, split: 0, roll: 0.55, muF: 1.17, muR: 1.21, cda: 0.72, cla: 0.35, tc: 1.35, esc: 0.6, engInertia: 0.18, shift: 0.07, launchGrip: 1.25, izz: 1.02, softness: 0.85 },
  // Engine behind the rear axle: huge traction, grip grows with speed (860 kg of downforce at 285 km/h)
  gt3rs: { torque: [[900, 260], [3000, 370], [5000, 430], [6300, 465], [8500, 434], [9000, 400]], launch: 6000, eff: 0.92,
    front: 0.39, cgH: 0.43, split: 0, roll: 0.62, muF: 1.19, muR: 1.26, cda: 0.95, cla: 2.24, aeroFront: 0.38, tc: 1.05, esc: 0.8, engInertia: 0.1, shift: 0.04, launchGrip: 1.1, izz: 1.08, softness: 0.6, quickness: 1.15 },
  laferrari: { torque: [[1000, 650], [3000, 800], [6750, 900], [9000, 751], [9250, 720]], launch: 4500, eff: 0.9,
    front: 0.41, cgH: 0.4, split: 0, roll: 0.58, muF: 1.22, muR: 1.29, cda: 0.72, cla: 1.1, aeroFront: 0.44, tc: 1.05, esc: 0.9, engInertia: 0.13, shift: 0.03, launchGrip: 1.14, izz: 0.88, softness: 0.7, quickness: 1.15 },
  p1: { torque: [[1000, 600], [2500, 850], [4000, 900], [7000, 900], [7500, 858], [8250, 760]], launch: 3800, eff: 0.88,
    front: 0.42, cgH: 0.4, split: 0, roll: 0.58, muF: 1.21, muR: 1.27, cda: 0.75, cla: 1.3, aeroFront: 0.44, tc: 1.15, esc: 0.85, engInertia: 0.13, shift: 0.04, launchGrip: 1.2, izz: 0.88, softness: 0.65, quickness: 1.1 },
};
// softness: body roll and pitch; quickness: how fast the steering builds up; aeroFront: front share of the downforce.
const DEFAULTS = { softness: 1, quickness: 1, aeroFront: 0.5 };

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const approach = (v, target, step) => (v < target ? Math.min(target, v + step) : Math.max(target, v - step));

function torqueAt(curve, rpm) {
  if (rpm <= curve[0][0]) return curve[0][1];
  for (let i = 1; i < curve.length; i++) {
    const [r1, t1] = curve[i];
    if (rpm <= r1) { const [r0, t0] = curve[i - 1]; return t0 + (t1 - t0) * (rpm - r0) / (r1 - r0); }
  }
  return curve[curve.length - 1][1];
}

const tuned = (c, e) => ({ ...c, torque: c.torque.map(([rpm, nm]) => [rpm, nm * e.power]), muF: c.muF * e.grip, muR: c.muR * e.grip, shift: c.shift * e.shift });

export function createVehicle(id, { s = 0, lateral = 0 } = {}, track = realTrack, tune = null) {
  const spec = tunedSpec(id, tune), c = tuned(SETUP[id], effects(tune)), L = spec.wheelbase;
  const a = L * (1 - c.front), b = L * c.front; // centre of gravity to front / rear axle
  const v = {
    id, spec,
    // derived constants, also used by the contact code
    phys: {
      ...DEFAULTS, ...c, a, b, cgZ: L / 2 - a, iz: spec.mass * a * b * 1.08 * c.izz,
      wheelX: [spec.trackFront / 2, -spec.trackFront / 2, spec.trackRear / 2, -spec.trackRear / 2],
      wheelZ: [a, a, -b, -b],
      radius: [spec.wheelRadiusF, spec.wheelRadiusF, spec.wheelRadiusR, spec.wheelRadiusR],
      fz0: [b, b, a, a].map((d) => spec.mass * G * d / L / 2),
    },
  };
  resetVehicle(v, s, lateral, track);
  return v;
}

export function resetVehicle(v, s, lateral = 0, track = realTrack) {
  const f = track.sample(s);
  Object.assign(v, {
    x: f.x + f.nx * lateral, y: f.y, z: f.z + f.nz * lateral, heading: f.heading,
    pitch: -Math.atan(f.slope), roll: 0, groundPitch: -Math.atan(f.slope), groundRoll: 0,
    vx: 0, vz: 0, speed: 0, yawRate: 0, rpm: v.spec.idleRpm, gear: 1, shifting: false,
    throttle: 0, brake: 0, handbrake: false, steerAngle: 0, s: track.wrap(s), lateral, surface: track.surfaceAt(lateral),
    autoGears: true, ax: 0, ay: 0, drift: 0, impact: 0, damage: whole(),
    wheels: [0, 1, 2, 3].map(() => ({ spin: 0, steer: 0, compression: 0, slip: 0, surface: track.surfaceAt(lateral) })),
    // internal state
    omega: [0, 0, 0, 0], steerInput: 0, steerLimit: 0, shiftTimer: 0, demand: 0, reverseTimer: 0, shiftHeld: false,
    bodyPitch: 0, bodyPitchRate: 0, bodyRoll: 0, bodyRollRate: 0,
    scrape: 0, // s left of the last barrier contact
    driftDir: 0, driftTimer: 0, driftAid: 0, // drift side (+1 = left-hand bend), time left without its conditions, 0..1 blend
    frame: { tx: f.tx, tz: f.tz, nx: f.nx, nz: f.nz, slope: f.slope },
  });
  return v;
}

function changeGear(v, gear) {
  if (gear === v.gear) return;
  v.gear = gear;
  v.shiftTimer = v.phys.shift;
}

/** Decides gear and direction; returns the pedals as the drivetrain sees them. */
function driver(v, input, dt) {
  const { spec, phys } = v, thr = clamp(input.throttle || 0, 0, 1), brk = clamp(input.brake || 0, 0, 1);
  const n = spec.gears.length, up = !!input.shiftUp, down = !!input.shiftDown;
  const speedAtRedline = (g) => spec.redlineRpm * Math.PI / 30 / (spec.gears[g - 1] * spec.finalDrive) * spec.wheelRadiusR;
  v.shiftTimer = Math.max(0, v.shiftTimer - dt);

  // Holding the brake at a standstill selects reverse; throttle selects first gear again.
  const wantReverse = brk > 0.1 && thr < 0.05 && !input.handbrake && Math.abs(v.speed) < 0.5 && v.gear > 0;
  v.reverseTimer = wantReverse ? v.reverseTimer + dt : 0;
  if (v.reverseTimer > 0.25) changeGear(v, -1);
  else if (v.gear < 0 && thr > 0.05 && v.speed > -0.5) changeGear(v, 1);

  if ((up || down) && !v.shiftHeld) {
    v.autoGears = false;
    if (up && v.gear > 0 && v.gear < n) changeGear(v, v.gear + 1);
    if (down && v.gear > 1 && v.speed < speedAtRedline(v.gear - 1)) changeGear(v, v.gear - 1);
  }
  v.shiftHeld = up || down;

  // Recent pedal use keeps the revs up, so a short lift in a corner does not cause an upshift.
  v.demand = Math.max(thr, brk, v.demand - dt * 0.5);
  if (v.autoGears && v.gear > 0 && v.shiftTimer === 0) {
    if (v.gear < n && v.speed > speedAtRedline(v.gear) * (0.55 + 0.42 * v.demand)) changeGear(v, v.gear + 1);
    else if (v.gear > 1 && v.speed < speedAtRedline(v.gear - 1) * (0.38 + 0.44 * v.demand)) changeGear(v, v.gear - 1);
  }
  v.shifting = v.shiftTimer > 0;
  v.throttle = v.gear < 0 ? brk : thr;
  v.brake = v.gear < 0 ? thr : brk;
  v.handbrake = !!input.handbrake;
  // Speed limiter (electronic on the GT-R and Supra) and reverse limit.
  const limit = v.gear < 0 ? REVERSE_SPEED : spec.topSpeed / 3.6;
  return { thr: v.throttle * clamp(limit + 0.5 - Math.abs(v.speed), 0, 1), brk: v.brake };
}

/** Road wheel angle from on/off keys: limited to the useful slip angle, smoothed, with natural countersteer. */
function steer(v, input, dt) {
  const { spec, phys } = v, speed = Math.abs(v.speed);
  const want = clamp(input.steer || 0, -1, 1);
  const returning = Math.abs(want) < Math.abs(v.steerInput) || want * v.steerInput < 0;
  v.steerInput = approach(v.steerInput, want, dt * (returning ? 26 : 1.4 + 5.6 / (1 + (speed / 22) ** 2)) * phys.quickness);
  const limit = Math.min(MAX_STEER, spec.wheelbase * phys.muF * cornering(speed) * G / Math.max(speed * speed, 1) + ALPHA_PEAK * 1.05);
  v.steerLimit = limit;
  let angle = -v.steerInput * limit;
  if (v.speed > 4) angle += CASTER * Math.sign(v.drift) * Math.max(0, Math.abs(v.drift) - 0.06);
  v.steerAngle = approach(v.steerAngle, clamp(angle, -MAX_STEER, MAX_STEER), dt * 5);
}

/** Starts, holds and ends a drift. driftAid blends from the stability aids to the drift control and back. */
function updateDrift(v, input, dt) {
  const steer = input.steer || 0; // the key itself: a short tap counts before the wheels have turned
  const paved = v.wheels[2].surface !== 'grass' && v.wheels[3].surface !== 'grass';
  if (v.handbrake && Math.abs(steer) > 0.3 && v.speed > DRIFT.minSpeed && paved) {
    v.driftDir = -Math.sign(steer); v.driftTimer = DRIFT.grace;
  } else if (v.driftDir) {
    const straightened = v.steerInput * v.driftDir > 0.3 && -v.drift * v.driftDir < 0.1; // steered out of the slide
    if (straightened || !paved || v.speed < DRIFT.endSpeed || v.impact > 3) v.driftDir = 0;
    else if (v.handbrake || v.throttle > 0.2) v.driftTimer = DRIFT.grace;
    else if ((v.driftTimer -= dt) <= 0) v.driftDir = 0;
  }
  v.driftAid = approach(v.driftAid, v.driftDir ? 1 : 0, dt / DRIFT.fade);
}

function substep(v, thr, brk, h) {
  const { spec, phys, omega, wheels, frame } = v, m = spec.mass;
  const sh = Math.sin(v.heading), ch = Math.cos(v.heading);
  const u = v.vx * sh + v.vz * ch, w = v.vx * ch - v.vz * sh; // forward, left
  const absU = Math.abs(u);

  // Engine and gearbox
  const loadShare = phys.front - v.ay * phys.cgH / (G * spec.wheelbase);
  const front = Math.max(0, Math.min(phys.split, loadShare)); // AWD sends torque where the load is
  const rearOmega = (omega[2] + omega[3]) / 2, frontOmega = (omega[0] + omega[1]) / 2;
  const ratio = (v.gear < 0 ? -spec.gears[0] : spec.gears[v.gear - 1]) * spec.finalDrive;
  const drivenOmega = rearOmega * (1 - front) + frontOmega * front * spec.wheelRadiusF / spec.wheelRadiusR;
  const coupled = drivenOmega * ratio * 30 / Math.PI;
  const open = v.shiftTimer > 0 || v.handbrake; // clutch open
  const floor = spec.idleRpm + thr * (phys.launch - spec.idleRpm); // the clutch slips below this
  let target = Math.max(coupled, floor), drive = 0;
  if (open) {
    if (v.handbrake) target = Math.max(coupled, spec.idleRpm + thr * (spec.redlineRpm - spec.idleRpm) * 0.8);
  } else {
    const drag = coupled > spec.idleRpm * 1.3 ? spec.torqueNm * 0.09 * coupled / spec.redlineRpm : 0;
    const pull = coupled < spec.redlineRpm ? torqueAt(phys.torque, target) : 0;
    drive = (thr * pull * powerLeft(v.damage) - (1 - thr) * drag) * ratio * phys.eff;
  }
  v.rpm += (clamp(target, spec.idleRpm, spec.redlineRpm) - v.rpm) * Math.min(1, h * 22);
  const geared = open || coupled < floor ? 0 : phys.engInertia * ratio * ratio / (phys.split > 0 ? 4 : 2);

  // Wheel loads
  const down = 0.5 * RHO * phys.cla * u * u, loadLong = m * v.ay * phys.cgH / spec.wheelbase / 2;
  const loadLat = m * v.ax * phys.cgH; // turning left (ax > 0) loads the right wheels
  const sideways = 1 + (cornering(u) - 1) * (1 - v.driftAid);
  let sumF = 0, sumL = 0, moment = 0;
  for (let i = 0; i < 4; i++) {
    const isFront = i < 2, wheel = wheels[i], R = phys.radius[i], X = phys.wheelX[i], Z = phys.wheelZ[i];
    const latShare = isFront ? phys.roll : 1 - phys.roll;
    const fz = Math.max(50, phys.fz0[i] + down * (isFront ? phys.aeroFront : 1 - phys.aeroFront) / 2 - (isFront ? loadLong : -loadLong) - loadLat * latShare / (2 * X));
    const surf = SURFACE[wheel.surface];
    const mu = (isFront ? phys.muF : phys.muR) * surf.mu * clamp(1 - 0.07 * (fz / phys.fz0[i] - 1), 0.8, 1.07);

    const cs = Math.cos(wheel.steer), sn = Math.sin(wheel.steer);
    const pu = u - v.yawRate * X, pw = w + v.yawRate * Z; // contact patch velocity
    const along = pu * cs + pw * sn, side = pw * cs - pu * sn;
    const den = Math.max(Math.abs(along), V_FLOOR);
    const sx = (omega[i] * R - along) / den / KAPPA_PEAK, sy = -side / den / ALPHA_PEAK, slip = Math.hypot(sx, sy);
    const stiff = slip > 1e-4 ? mu * fz * Math.sin(TYRE_C * Math.atan(TYRE_B * slip)) / slip : mu * fz * TYRE_C * TYRE_B;
    const fx = stiff * sx * (sx * along > 0 ? phys.launchGrip : 1), fy = stiff * sy * sideways;
    wheel.slip += (Math.min(slip, 3) - wheel.slip) * Math.min(1, h * 40);

    // Wheel spin, implicit in the tyre force because the tyre is much stiffer than the time step.
    let torque = drive * (isFront ? front : 1 - front) / 2;
    if (torque * u > 0 || absU < 1) {
      const pushing = sx * Math.sign(torque), limit = (phys.tc + DRIFT.spin * v.driftAid) * (1 - 0.45 * Math.min(1, Math.abs(sy)));
      torque *= clamp(1 - (pushing - limit) * 2, 0, 1);
    }
    const driven = !isFront || phys.split > 0;
    const inertia = WHEEL_INERTIA + (driven ? geared : 0) + h * R * R * stiff / (den * KAPPA_PEAK);
    let next = omega[i] + h * (torque - R * fx) / inertia;
    const slowing = -sx * Math.sign(along); // > 0 while the wheel is braked
    const abs = clamp(1 - (slowing - 0.95 * (1 - 0.3 * Math.min(1, Math.abs(sy)))) * 2.5, 0, 1);
    let hold = surf.roll * fz * R + brk * 1.35 * mu * fz * R * (absU > 2 ? abs : 1);
    if (v.handbrake && !isFront) hold += 1.6 * mu * fz * R;
    next = approach(next, 0, h * hold / inertia);
    omega[i] = next;
    wheel.spin += next * h;

    const f = fx * cs - fy * sn, l = fx * sn + fy * cs;
    sumF += f; sumL += l; moment += Z * l - X * f;
  }
  // Limited-slip differentials
  const lock = Math.min(1, h * (thr > 0.1 ? 12 : 5));
  for (const i of [0, 2]) { const d = (omega[i + 1] - omega[i]) * lock / 2; omega[i] += d; omega[i + 1] -= d; }

  // Stability help: turns the nose towards the direction of travel once the car slides
  if (u > 4) {
    const beta = Math.atan2(w, u), excess = Math.max(0, Math.abs(beta) - 0.08), k = phys.esc * (v.handbrake ? 0.25 : 1) * (1 - v.driftAid);
    moment += phys.iz * k * (Math.sign(beta) * excess * 16 - v.yawRate * Math.min(1, excess * 8) * 2.2);
  }
  // Yaw damping: takes out rotation beyond what the steering asks for, so that short key taps do not build up
  // into a weave. Steady cornering stays below the reference and is not affected.
  if (u > 12) {
    const asked = Math.abs(v.steerInput) * v.steerLimit * u / spec.wheelbase, grip = cornering(u) * (phys.muR * G + down / m) / u;
    const reference = -Math.sign(v.steerInput) * Math.min(asked, grip), over = v.yawRate - reference;
    if (over * v.yawRate > 0) moment -= phys.iz * over * YAW_DAMP * Math.min(1, (u - 12) / 15) * (v.handbrake ? 0 : 1) * (1 - v.driftAid);
  }
  // Drift control: turns the car to the slip angle asked for. Steering into the bend deepens it, countersteer closes it.
  // Rotation is damped against the turning of the path, so the angle also holds in a long bend.
  if (v.driftDir && u > 4) {
    const into = -v.steerInput * v.driftDir, angle = DRIFT.angle + into * (into > 0 ? DRIFT.deeper : DRIFT.angle);
    const turn = DRIFT.stiff * (Math.atan2(w, u) + v.driftDir * angle) - DRIFT.damp * (v.yawRate - v.ax / u);
    moment += phys.iz * v.driftAid * clamp(turn, -DRIFT.most, DRIFT.most);
  }
  const speed = Math.hypot(u, w);
  // In a drift the extra hold of the tyres (cornering) gives way to a pull square to the velocity, which costs no speed and follows the keys.
  if (v.driftDir && speed > 1) {
    const push = v.driftAid * (v.driftDir * DRIFT.bend[0] - v.steerInput * DRIFT.bend[1]) * m * G * Math.min(1, speed / 15) / speed;
    sumF -= push * w; sumL += push * u;
  }
  // Air drag acts along the velocity
  const air = 0.5 * RHO * phys.cda * speed;
  sumF -= air * u; sumL -= air * w;
  const soft = v.scrape > 0 ? 1 : (wheels.filter((wheel) => wheel.surface === 'grass').length / 4) ** 2; // two wheels off cost little
  if (soft && speed > SOFT.from) {
    const drag = m * soft * Math.min(SOFT.most, (speed - SOFT.from) * SOFT.rate) / speed;
    sumF -= drag * u; sumL -= drag * w;
  }

  const accF = sumF / m, accL = sumL / m, blend = Math.min(1, h * 14);
  v.ay += (accF - v.ay) * blend; v.ax += (accL - v.ax) * blend;
  const grade = -G * frame.slope / Math.sqrt(1 + frame.slope * frame.slope);
  const cgx = v.x + sh * phys.cgZ, cgz = v.z + ch * phys.cgZ;
  v.vx += h * (accF * sh + accL * ch + grade * frame.tx);
  v.vz += h * (accF * ch - accL * sh + grade * frame.tz);
  v.yawRate += h * moment / phys.iz;
  v.heading += h * v.yawRate;
  v.x = cgx + v.vx * h - Math.sin(v.heading) * phys.cgZ;
  v.z = cgz + v.vz * h - Math.cos(v.heading) * phys.cgZ;
}

/** Refreshes track position and speed after the car was moved. */
export function locate(v, track = realTrack) {
  const p = track.project(v.x, v.z, v.s), c = track.sample(p.s);
  v.s = p.s; v.lateral = p.lateral; v.y = p.y; v.surface = track.surfaceAt(p.lateral);
  Object.assign(v.frame, { tx: c.tx, tz: c.tz, nx: c.nx, nz: c.nz, slope: c.slope });
  v.speed = v.vx * Math.sin(v.heading) + v.vz * Math.cos(v.heading);
}

/** Impulse (jx, jz) at world point (px, pz). */
export function applyImpulse(v, jx, jz, px, pz) {
  const rx = px - v.x - Math.sin(v.heading) * v.phys.cgZ, rz = pz - v.z - Math.cos(v.heading) * v.phys.cgZ;
  v.vx += jx / v.spec.mass; v.vz += jz / v.spec.mass;
  v.yawRate += (rz * jx - rx * jz) / v.phys.iz;
}

/** Velocity of world point (px, pz) on the car along (nx, nz), and the inverse mass felt there. */
export function pointResponse(v, px, pz, nx, nz) {
  const rx = px - v.x - Math.sin(v.heading) * v.phys.cgZ, rz = pz - v.z - Math.cos(v.heading) * v.phys.cgZ;
  const arm = rz * nx - rx * nz;
  return { speed: (v.vx + v.yawRate * rz) * nx + (v.vz - v.yawRate * rx) * nz, invMass: 1 / v.spec.mass + arm * arm / v.phys.iz };
}

/** World positions of the four body corners: [FL, FR, RR, RL]. */
export function corners(v) {
  const sh = Math.sin(v.heading), ch = Math.cos(v.heading), l = v.spec.length / 2, w = v.spec.width / 2;
  return [[w, l], [-w, l], [-w, -l], [w, -l]].map(([a, f]) => [v.x + sh * f + ch * a, v.z + ch * f - sh * a]);
}

/** Keeps the car between the barriers: push back, light bounce, sliding friction. */
export function containVehicle(v, track = realTrack) {
  const B = track.BARRIER_OFFSET, nose = v.spec.length / 2, end = track.beyondEnd?.(track.wrap(v.s + nose)) || track.beyondEnd?.(track.wrap(v.s - nose));
  if (end) { // wall across the end of an open road
    const c = track.sample(v.s), out = Math.sign(end), speed = (v.vx * c.tx + v.vz * c.tz) * out;
    if (speed > 0) { v.vx -= c.tx * out * speed * 1.12; v.vz -= c.tz * out * speed * 1.12; v.impact = Math.max(v.impact, speed); hurt(v, v.x + c.tx * out * nose, v.z + c.tz * out * nose, speed); }
    v.x -= c.tx * end; v.z -= c.tz * end;
    locate(v, track);
  }
  for (let pass = 0; pass < 4; pass++) {
    if (Math.abs(v.lateral) + Math.hypot(v.spec.length, v.spec.width) / 2 <= B) return;
    let worst = 1e-6, hit = null;
    for (const [px, pz] of corners(v)) {
      const p = track.project(px, pz, v.s), over = Math.abs(p.lateral) - B;
      if (over > worst) { worst = over; hit = { px, pz, s: p.s, side: Math.sign(p.lateral) }; }
    }
    if (!hit) return;
    const c = track.sample(hit.s), nx = c.nx * hit.side, nz = c.nz * hit.side; // outward normal
    const n = pointResponse(v, hit.px, hit.pz, nx, nz);
    if (n.speed > 0) {
      const jn = n.speed * 1.12 / n.invMass, t = pointResponse(v, hit.px, hit.pz, c.tx, c.tz);
      const jt = clamp(-t.speed / t.invMass, -0.18 * jn, 0.18 * jn);
      applyImpulse(v, -nx * jn + c.tx * jt, -nz * jn + c.tz * jt, hit.px, hit.pz);
      // Bodywork dragging along the barrier. Taken at the centre of gravity, so it does not turn the nose into the wall.
      const slide = v.vx * c.tx + v.vz * c.tz, loss = Math.min(Math.abs(slide), WALL_DRAG * jn / v.spec.mass * clamp((Math.abs(slide) - 12) / 15, 0, 1)) * Math.sign(slide);
      v.vx -= c.tx * loss; v.vz -= c.tz * loss;
      v.impact = Math.max(v.impact, n.speed);
      hurt(v, hit.px, hit.pz, jn / v.spec.mass);
      v.scrape = SCRAPE_TIME;
    }
    v.x -= nx * (worst + 1e-3); v.z -= nz * (worst + 1e-3);
    locate(v, track);
  }
}

function attitude(v, dt) {
  const { phys, spec, frame, wheels } = v, sh = Math.sin(v.heading), ch = Math.cos(v.heading);
  v.groundPitch = -Math.atan(frame.slope * (sh * frame.tx + ch * frame.tz));
  v.groundRoll = Math.atan(frame.slope * (ch * frame.tx - sh * frame.tz));
  // Sprung body: about 1.2 deg of pitch and 1.7 deg of roll per g
  v.bodyPitchRate += dt * (150 * (-v.ay * 0.0021 * phys.softness - v.bodyPitch) - 13 * v.bodyPitchRate);
  v.bodyRollRate += dt * (150 * (v.ax * 0.003 * phys.cgH / 0.45 * phys.softness - v.bodyRoll) - 13 * v.bodyRollRate);
  v.bodyPitch += dt * v.bodyPitchRate; v.bodyRoll += dt * v.bodyRollRate;
  v.pitch = v.groundPitch + v.bodyPitch; v.roll = v.groundRoll + v.bodyRoll;
  for (let i = 0; i < 4; i++) {
    const x = phys.wheelX[i], z = i < 2 ? spec.wheelbase / 2 : -spec.wheelbase / 2, surface = wheels[i].surface;
    const rough = surface === 'asphalt' ? 0 : (surface === 'kerb' ? 0.006 : 0.012) * Math.min(1, Math.abs(v.speed) / 8);
    const bump = rough * Math.sin(v.s * (surface === 'kerb' ? 6 : 2.3) + i * 1.9);
    wheels[i].compression = clamp(z * v.bodyPitch - x * v.bodyRoll + bump, -0.08, 0.08);
  }
}

export function stepVehicle(v, input, dt, track = realTrack) {
  const { thr, brk } = driver(v, input, dt), { phys, spec, wheels, frame } = v;
  steer(v, input, dt);
  updateDrift(v, input, dt); // reads the last impact
  v.impact = 0;
  v.scrape = Math.max(0, v.scrape - dt);

  const sh = Math.sin(v.heading), ch = Math.cos(v.heading);
  for (let i = 0; i < 4; i++) {
    const x = phys.wheelX[i], z = phys.wheelZ[i] + phys.cgZ;
    wheels[i].surface = track.surfaceAt(v.lateral + (sh * z + ch * x) * frame.nx + (ch * z - sh * x) * frame.nz);
    wheels[i].steer = i < 2 ? ackermann(v.steerAngle, spec.wheelbase, x) : 0;
  }

  // Static friction: below walking pace with no drive the car simply stands still.
  if ((thr < 0.02 || v.handbrake) && Math.hypot(v.vx, v.vz) < 0.25 && Math.abs(v.yawRate) < 0.15) {
    v.vx = v.vz = v.yawRate = v.speed = v.ax = v.ay = v.drift = 0;
    v.omega.fill(0);
    for (const wheel of wheels) wheel.slip = 0;
    const revs = v.handbrake ? thr * 0.8 : 0;
    v.rpm += (spec.idleRpm + revs * (spec.redlineRpm - spec.idleRpm) - v.rpm) * Math.min(1, dt * 8);
  } else {
    for (let k = 0; k < SUBSTEPS; k++) substep(v, thr, brk, dt / SUBSTEPS);
  }

  locate(v, track);
  containVehicle(v, track);
  const left = v.vx * Math.cos(v.heading) - v.vz * Math.sin(v.heading);
  v.drift = v.speed > 2 ? Math.atan2(left, v.speed) : 0;
  attitude(v, dt);
}

/** Inner wheel turns more; x > 0 is the left wheel. */
function ackermann(angle, wheelbase, x) {
  const t = Math.tan(angle);
  return Math.atan(t / (1 - t * x / wheelbase));
}
