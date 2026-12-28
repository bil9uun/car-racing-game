// Chase / far / hood / cockpit camera. Frame-rate independent: only yaw, distance and FOV are damped,
// the position is rebuilt from the car every frame so the lag never grows with speed.
import { Euler, Quaternion, Vector3 } from 'three';
import { BARRIER_OFFSET, sample } from '../track/trackData.js';

const MODES = ['chase', 'far', 'hood', 'cockpit'];
// Eye points [x, y, z] in car space, measured on the models. Cockpit is left-hand drive (+X is left).
// The mid-engined cars are cab-forward, so their hood camera sits much further ahead.
const EYES = {
  prius: { hood: [0, 1.32, 0.85], cockpit: [0.357, 1.17, -0.08] },
  is300: { hood: [0, 1.22, 0.6], cockpit: [-0.35, 1.08, -0.3] }, // right-hand drive
  gtr: { hood: [0, 1.28, 0.34], cockpit: [0.37, 1.1, -0.28] },
  supra: { hood: [0, 1.2, 0.31], cockpit: [0.37, 1, -0.45] },
  aventador: { hood: [0, 1.05, 1.25], cockpit: [0.37, 0.93, 0] },
  veyron: { hood: [0, 1.07, 1.3], cockpit: [0.39, 1, 0] },
  lc200: { hood: [0, 1.36, 1.15], cockpit: [0.447, 1.43, -0.02] },
  lc300: { hood: [0, 1.42, 1.15], cockpit: [0.4255, 1.5, -0.12] },
  crown: { hood: [0, 1.22, 0.75], cockpit: [-0.385, 1.13, -0.16] }, // right-hand drive
  supra4: { hood: [0, 1.1, 0.5], cockpit: [0.348, 1, -0.38] },
  r34: { hood: [0, 1.2, 0.5] }, // no interior in the model: no cockpit camera
  rx7: { hood: [0, 1.08, 0.35] },
  m4: { hood: [0, 1.22, 0.65], cockpit: [0.374, 1.12, -0.24] },
  gt3rs: { hood: [0, 1.08, 1], cockpit: [0.344, 1.04, -0.24] },
  laferrari: { hood: [0, 1, 1.2], cockpit: [0.3235, 0.9, 0.05] },
  p1: { hood: [0, 1, 1.2], cockpit: [0.318, 0.92, 0.06] },
};
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const damp = (k, dt) => 1 - Math.exp(-k * dt);

export function createCameraRig(camera) {
  const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  const frame = {}, target = new Vector3(), eye = new Vector3();
  const euler = new Euler(0, 0, 0, 'YXZ'), attitude = new Quaternion(), turn = new Quaternion(), UP = new Vector3(0, 1, 0);
  let cockpit = true, lift = 0, index = 0, yaw = 0, lead = 0, speedK = 0, surge = 0, bank = 0, time = 0, kick = 0, rumble = 0, fresh = true;

  /** Put a world point above the road and inside the barriers. */
  function contain(p, s, margin) {
    sample(s, frame);
    s += (p.x - frame.x) * frame.tx + (p.z - frame.z) * frame.tz;
    sample(s, frame);
    const lateral = (p.x - frame.x) * frame.nx + (p.z - frame.z) * frame.nz;
    const limit = BARRIER_OFFSET - margin;
    const over = lateral - clamp(lateral, -limit, limit);
    p.x -= frame.nx * over; p.z -= frame.nz * over;
    if (p.y < frame.y + 0.55) p.y = frame.y + 0.55;
  }

  function update(v, dt) {
    const mode = MODES[index], spec = v.spec;
    const speed = Math.abs(v.speed);
    time += dt;

    // Follow a blend of nose direction and travel direction, so a drift shows the car's flank.
    let goal = v.heading;
    if (v.speed > 4) goal += wrapAngle(Math.atan2(v.vx, v.vz) - v.heading) * 0.45 * clamp((v.speed - 4) / 8, 0, 1);
    const ease = (k) => (fresh ? 1 : damp(k, dt));
    yaw = wrapAngle(yaw + wrapAngle(goal - yaw) * ease(5.5));
    lead += (clamp(v.yawRate * 0.22, -0.2, 0.2) - lead) * ease(4);
    speedK += (clamp(speed / 85, 0, 1) - speedK) * ease(2.5);
    surge += (clamp((v.ay || 0) / 12, -1, 1) - surge) * ease(3); // stretches under power, closes up under braking
    bank += (clamp((v.ax || 0) / 14, -1, 1) - bank) * ease(4);
    fresh = false;

    const still = reduced?.matches;
    // Scraping repeats small values every step: only a real hit kicks.
    if (!still && v.impact > 2) kick = Math.max(kick, clamp(v.impact / 14, 0, 1));
    kick *= Math.exp(-7 * dt);
    let rough = 0;
    for (let i = 0; i < 4; i++) {
      const surface = v.wheels[i].surface;
      if (surface === 'kerb') rough = Math.max(rough, 1); else if (surface === 'grass') rough = Math.max(rough, 0.7);
    }
    rumble += (rough * clamp(speed / 20, 0, 1) - rumble) * damp(14, dt);
    const fast = clamp((speed - 35) / 60, 0, 1);
    const amp = still ? 0 : fast * fast * 0.45 + rumble;
    const shakeY = amp * (Math.sin(time * 71) * 0.6 + Math.sin(time * 113 + 1.7) * 0.4) + kick * Math.sin(time * 47) * 4;
    const shakeX = amp * (Math.sin(time * 59 + 0.6) * 0.6 + Math.sin(time * 97) * 0.4) + kick * Math.sin(time * 39 + 2) * 4;

    let fov;
    if (mode === 'chase' || mode === 'far') {
      // Low and wide behind the car.
      const far = mode === 'far';
      const dist = spec.length * 0.5 + (far ? 5.6 : 2.55) + speedK * (far ? 1.2 : 0.55) + surge * 0.35;
      const height = spec.height + (far ? 1.35 : 0.22) - speedK * 0.12;
      camera.position.set(v.x - Math.sin(yaw) * dist, v.y + height, v.z - Math.cos(yaw) * dist);
      sample(v.s - dist, frame);
      camera.position.y += Math.max(0, frame.y - v.y); // cresting: stay above the road behind
      contain(camera.position, v.s - dist, 0.7);
      camera.position.y += shakeY * 0.012;
      camera.position.x += Math.cos(yaw) * shakeX * 0.01; camera.position.z -= Math.sin(yaw) * shakeX * 0.01;
      const ahead = far ? 6 : 5, look = yaw + lead;
      sample(v.s + ahead, frame);
      target.set(v.x + Math.sin(look) * ahead, v.y + spec.height * 0.62 + (frame.y - v.y) * 0.8, v.z + Math.cos(look) * ahead);
      camera.up.copy(UP);
      camera.lookAt(target);
      if (!still) camera.rotateZ(bank * (far ? 0.014 : 0.026));
      fov = (far ? 50 : 56) + speedK * (far ? 16 : 22);
    } else {
      // Rigid to the body. Same convention as vehicle.js: pitch + = nose down, roll + = left side up.
      euler.set(v.pitch, v.heading, v.roll);
      attitude.setFromEuler(euler);
      eye.fromArray(EYES[v.id][mode]);
      eye.y += lift;
      camera.position.copy(eye).applyQuaternion(attitude);
      camera.position.x += v.x; camera.position.y += v.y + shakeY * 0.004; camera.position.z += v.z;
      // Camera looks down -Z, the car drives towards +Z.
      turn.setFromAxisAngle(UP, Math.PI + lead * 0.6 - shakeX * 0.0006);
      camera.quaternion.copy(attitude).multiply(turn);
      if (mode === 'cockpit') camera.rotateX(-0.07); // look slightly down: gauges and road in one view
      fov = mode === 'hood' ? 60 + speedK * 17 : 60 + speedK * 8;
    }
    camera.rotateX(shakeY * 0.0009);
    if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld();
  }

  return {
    get mode() { return MODES[index]; },
    set mode(m) { index = m === 'cockpit' && !cockpit ? 0 : Math.max(0, MODES.indexOf(m)); fresh = true; },
    next() { index = (index + 1) % (cockpit ? 4 : 3); fresh = true; },
    /** False for cars without an interior: cockpit mode is skipped, and left if it is active. */
    setCockpit(on) { cockpit = on; if (!on && MODES[index] === 'cockpit') { index = 0; fresh = true; } },
    /** Metres the body of a tuned car sits above (or below) its standard height. */
    setLift(metres) { lift = metres; },
    snap(v) { fresh = true; kick = 0; rumble = 0; update(v, 0); },
    update,
  };
}
