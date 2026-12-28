import { PerspectiveCamera, Scene, Vector3 } from 'three';
import { createPipeline } from './render/pipeline.js';
import { CARS } from './cars/specs.js';
import { cleanTune } from './cars/tuning.js';
import { createCarVisual, ensureCar, loadCars } from './cars/carVisual.js';
import { HEIGHT } from './cars/visualTuning.js';
import { createTrafficVisual } from './world/trafficVisual.js';
import { createWorld } from './world/world.js';
import { createGarage } from './world/garage.js';
import { createRace } from './race/race.js';
import * as trackData from './track/trackData.js';
import { connect } from './net/client.js';
import { createAudio } from './audio/audio.js';
import { createUI } from './ui/ui.js';
import { createFx } from './fx/fx.js';
import { createCameraRig } from './camera/cameraRig.js';
import { createInput } from './input/input.js';

const STEP = 1 / 120;
const canvas = document.getElementById('game');
function fail(error, message) {
  console.error(error);
  const box = document.createElement('div');
  box.className = 'load-error';
  box.setAttribute('role', 'alert');
  const text = document.createElement('p'), retry = document.createElement('button');
  text.textContent = message;
  retry.textContent = 'Дахин ачаалах';
  retry.onclick = () => location.reload();
  box.append(text, retry);
  document.body.append(box);
  throw error;
}
let pipeline;
try { pipeline = createPipeline(canvas); } catch (e) { fail(e, 'Энэ browser WebGL 2 дэмжихгүй байна. Browser-оо шинэчлээд дахин оролдоно уу.'); }
const { renderer } = pipeline;
const ui = createUI(document.getElementById('ui'));
const audio = createAudio();
const input = createInput();
const camera = new PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 9000);
const garageCamera = new PerspectiveCamera(30, innerWidth / innerHeight, 0.1, 200);
const scene = new Scene();
const rig = createCameraRig(camera);

// The player's cars: { [id]: { color, tune } }, kept in the browser.
const BUILDS = 'hurd.builds';
let builds = {};
try { builds = { ...JSON.parse(localStorage.getItem(BUILDS)) }; } catch { /* storage is blocked or damaged: start with stock cars */ }
const buildOf = (id) => {
  const saved = Object.hasOwn(builds, id) ? builds[id] : null;
  return { color: /^#[0-9a-f]{6}$/i.test(saved?.color) ? saved.color : CARS[id].colors[0].hex, tune: cleanTune(saved?.tune) };
};
function saveBuild() {
  builds[settings.carId] = { color: settings.color, tune: settings.tune };
  try { localStorage.setItem(BUILDS, JSON.stringify(builds)); } catch { /* lasts until the page closes */ }
}
const settings = { carId: 'gtr', ...buildOf('gtr'), laps: 3, difficulty: 'normal', track: 'sakura' };
let mode = 'loading'; // loading | garage | lobby | race | results
let paused = false; // in a LAN race: the menu is open, but the race goes on
let quality = 'high';
let net = null; // connection to the LAN server while in a lobby or a LAN race
let race = null, visuals = [], trafficVisual = null, garageCar = null, accumulator = 0, garageTime = 0;

// ---------- loading ----------
ui.showLoading(0);
const [garage] = await Promise.all([
  createGarage(renderer),
  loadCars(renderer, (p) => ui.showLoading(p * 0.95), settings.carId),
]).catch((e) => fail(e, 'Тоглоомын файл ачаалж чадсангүй. Интернэт холболтоо шалгаад дахин ачаална уу.'));
const fx = createFx(scene);
pipeline.setQuality(quality);

// One map is in memory at a time. Loads run one after another because they share the active track.
let world = null, worldId = null, worldQueue = Promise.resolve();
function loadWorld(id, onProgress) {
  const run = async () => {
    if (worldId === id) { trackData.setTrack(id); return; }
    world?.dispose();
    world = worldId = null;
    trackData.setTrack(id);
    world = await createWorld(scene, renderer, onProgress, id);
    worldId = id;
    pipeline.setQuality(quality, world.sun);
  };
  return (worldQueue = worldQueue.catch(() => {}).then(run));
}

// ---------- render interpolation ----------
const LERPED = ['x', 'y', 'z', 'pitch', 'roll', 'speed', 'rpm', 'vx', 'vz', 'steerAngle', 'yawRate'];
const angleDelta = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const snapshot = (v, into) => {
  for (const k of LERPED) into[k] = v[k];
  into.heading = v.heading;
  v.wheels.forEach((w, i) => { into.wheels[i].spin = w.spin; into.wheels[i].compression = w.compression; into.wheels[i].steer = w.steer; });
};
const makeView = (v) => ({ ...v, wheels: v.wheels.map((w) => ({ ...w })) });
function interpolate(entry, alpha) {
  const { vehicle: v, prev, view } = entry;
  const wheels = view.wheels;
  Object.assign(view, v);
  view.wheels = wheels;
  for (const k of LERPED) view[k] = prev[k] + (v[k] - prev[k]) * alpha;
  view.heading = prev.heading + angleDelta(prev.heading, v.heading) * alpha;
  v.wheels.forEach((w, i) => {
    Object.assign(wheels[i], w);
    for (const k of ['spin', 'compression', 'steer']) wheels[i][k] = prev.wheels[i][k] + (w[k] - prev.wheels[i][k]) * alpha;
  });
}

// ---------- garage ----------
let carRequest = 0;
async function setGarageCar() {
  const request = ++carRequest, { carId } = settings;
  ui.showBusy(true);
  try {
    await ensureCar(carId, 'high');
  } catch (e) {
    console.error(e);
    if (request === carRequest) { ui.showBusy(false); ui.showLobbyError('Машины файл ачаалж чадсангүй. Дахин сонгоно уу.'); }
    return;
  }
  if (request !== carRequest || (mode !== 'garage' && mode !== 'lobby')) return; // another car was picked meanwhile
  ui.showBusy(false);
  removeGarageCar();
  garageCar = createCarVisual(carId, { color: settings.color, tune: settings.tune, detail: 'high' });
  garageCar.setLights(true);
  garage.turntable.add(garageCar.root);
}
function removeGarageCar() {
  garageCar?.root.removeFromParent();
  garageCar?.dispose();
  garageCar = null;
}
function showTurntable(nextMode) {
  clearRace();
  hand.lift = 0;
  mode = nextMode;
  input.setActive(false);
  setGarageCar();
  pipeline.setView(garage.scene, garageCamera);
  pipeline.setLook();
  pipeline.setSpeed(0);
  audio.update(null, null, 'chase', 0);
}
function enterGarage() {
  showTurntable('garage');
  ui.showGarage({ ...settings });
}
// Dragging beside the panels turns the car; up and down moves the camera. The slow turning comes back a while after the hand is off.
const hand = { id: null, x: 0, y: 0, speed: 0, rest: 0, lift: 0 };
canvas.style.touchAction = 'none';
canvas.addEventListener('pointerdown', (e) => {
  if ((mode !== 'garage' && mode !== 'lobby') || hand.id !== null || e.button) return;
  Object.assign(hand, { id: e.pointerId, x: e.clientX, y: e.clientY, speed: 0 });
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerId !== hand.id) return;
  const turn = (e.clientX - hand.x) * 0.008;
  garage.turntable.rotation.y += turn;
  hand.lift = Math.min(2.6, Math.max(-0.9, hand.lift + (e.clientY - hand.y) * 0.008));
  hand.speed = hand.speed * 0.6 + turn * 60 * 0.4; // rad/s
  hand.x = e.clientX; hand.y = e.clientY; hand.moved = performance.now();
});
canvas.addEventListener('lostpointercapture', (e) => {
  if (e.pointerId !== hand.id) return;
  hand.id = null; hand.rest = 4;
  if (performance.now() - hand.moved > 80) hand.speed = 0; // held still before letting go
});
const target = new Vector3(0, 0.55, 0);
let garageShift = 0; // share of the screen width
const panelBelow = matchMedia('(max-aspect-ratio: 3/2), (max-height: 520px)'); // same as in ui/tune.css
function updateGarage(dt) {
  canvas.style.cursor = hand.id === null ? 'grab' : 'grabbing';
  if (hand.id === null) {
    garage.turntable.rotation.y += hand.speed * dt; hand.speed *= Math.exp(-3 * dt);
    if ((hand.rest -= dt) <= 0) { garageTime += dt; garage.update(dt); }
  }
  const portrait = innerWidth / innerHeight < 1.2;
  const angle = 0.75 + Math.sin(garageTime * 0.12) * 0.35, r = portrait ? 12 : 8.6;
  garageCamera.position.set(Math.sin(angle) * r, 1.45 + hand.lift, Math.cos(angle) * r);
  garageCamera.lookAt(target);
  // The tuning panel covers the right side of wide screens: slide the car into the free part.
  const wanted = document.querySelector('.garage.tuning') && !panelBelow.matches ? 0.08 : 0;
  garageShift += (wanted - garageShift) * (1 - Math.exp(-6 * dt));
  if (garageShift > 0.001) garageCamera.setViewOffset(innerWidth, innerHeight, garageShift * innerWidth, 0, innerWidth, innerHeight); else garageCamera.clearViewOffset();
}

// ---------- race ----------
function clearRace() {
  for (const v of visuals) { v.visual.root.removeFromParent(); v.visual.dispose(); }
  visuals = [];
  trafficVisual?.dispose();
  trafficVisual = null;
  race = null;
}
let raceRequest = 0;
/** build() makes the race once its map (trackId), the player's car and the others are loaded. */
async function startRace(trackId, playerCar, carIds, build) {
  const request = ++raceRequest;
  clearRace();
  mode = 'loading';
  carRequest++; // a car still loading for the turntable is no longer wanted
  ui.showBusy(false);
  removeGarageCar();
  ui.showLoading(0);
  try {
    let cars = 0;
    const files = [...new Set(carIds)].map((id) => [id, 'race']);
    files.push([playerCar, 'high']);
    await Promise.all(files.map(([id, detail]) => ensureCar(id, detail).then(() => { cars += 1 / files.length; })));
    if (request !== raceRequest) return;
    await loadWorld(trackId, (p) => { if (request === raceRequest) ui.showLoading(0.15 + p * 0.85); });
  } catch (e) {
    console.error(e);
    if (request !== raceRequest) return;
    if (net) leaveLan(); else enterGarage();
    ui.showLobbyError('Замын зургийг ачаалж чадсангүй. Холболтоо шалгаад дахин оролдоно уу.');
    return;
  }
  if (request !== raceRequest) return; // left meanwhile
  race = build();
  visuals = race.entries.map((entry) => {
    const { vehicle } = entry;
    const visual = createCarVisual(vehicle.id, { color: entry.color, tune: entry.tune, detail: entry.isPlayer ? 'high' : 'race', dents: true });
    visual.setLights(true);
    scene.add(visual.root);
    return { entry, vehicle, visual, prev: makeView(vehicle), view: makeView(vehicle) };
  });
  if (race.traffic) {
    trafficVisual = createTrafficVisual();
    scene.add(trafficVisual.root);
  }
  accumulator = 0;
  paused = false;
  fx.reset();
  rig.setCockpit(visuals.find((v) => v.entry.isPlayer).visual.cockpit !== false);
  rig.setLift(HEIGHT[cleanTune(race.player.tune).height]);
  rig.snap(race.player.vehicle);
  pipeline.setView(scene, camera);
  pipeline.setLook(world);
  mode = 'race';
  canvas.style.cursor = '';
  input.setActive(true);
  audio.setPaused(false);
  ui.showRace();
}
function startSolo() {
  const { carId, color, tune, laps, difficulty, track } = settings;
  trackData.setTrack(track);
  const planned = createRace({ playerCar: carId, playerColor: color, playerTune: tune, laps, difficulty, track, opponents: 5 });
  startRace(track, carId, planned.entries.filter((e) => !e.isPlayer).map((e) => e.vehicle.id), () => planned);
}

// ---------- LAN ----------
function leaveLan() {
  const old = net;
  net = null;
  raceRequest++;
  old?.leave();
  enterGarage();
}
function showLobby() {
  if (mode !== 'lobby') showTurntable('lobby');
  ui.showLobby(net.lobby, net.id);
  // Fetch the chosen map early so that everybody is ready when the host starts.
  loadWorld(net.lobby.track).catch((e) => console.error(e));
}
async function openLan({ name }) {
  if (net) return;
  audio.resume();
  let mine;
  try { mine = await connect(); } catch (e) { ui.showLobbyError(e.message); return; }
  if (mode !== 'garage' || net) { mine.leave(); return; }
  net = mine;
  let joined = false, reason = '';
  mine.on('lobby', (lobby) => {
    if (net !== mine) return;
    if (!joined && lobby.players.some((p) => p.id === mine.id)) {
      joined = true;
      mine.update({ carId: settings.carId, color: settings.color, tune: settings.tune }); // may have changed while joining
    }
    if (joined && (mode === 'garage' || mode === 'lobby')) showLobby();
  });
  mine.on('start', (message) => {
    const own = message.entries.find((e) => e.id === mine.id);
    if (net !== mine || !own) return;
    startRace(message.track, own.carId, message.entries.filter((e) => e.id !== mine.id).map((e) => e.carId), () => mine.createRace(message));
  });
  mine.on('over', () => { if (net === mine && mode === 'race') showResults(); });
  mine.on('error', ({ message }) => {
    if (net !== mine) return;
    reason = message;
    ui.showLobbyError(message);
    if (!joined) leaveLan();
  });
  mine.on('close', () => {
    if (net !== mine) return;
    net = null;
    raceRequest++;
    enterGarage();
    ui.showLobbyError(reason);
  });
  mine.join({ name: name || 'Тоглогч', carId: settings.carId, color: settings.color, tune: settings.tune });
}

function showResults() {
  mode = 'results';
  paused = false;
  input.setActive(false);
  ui.showResults(race);
}
function setPaused(value) {
  paused = value;
  input.setActive(!value);
  if (!race.isLan) audio.setPaused(value);
  ui.showPause(value, { lan: !!race.isLan });
}
const focus = new Vector3();
const NEUTRAL = { throttle: 0, brake: 0, steer: 0, handbrake: false, shiftUp: false, shiftDown: false, reset: false, camera: false };
const ONE_SHOT = ['shiftUp', 'shiftDown', 'reset'];
const pressed = {}; // presses waiting for a physics step; fast displays have frames without one
function updateRace(dt) {
  const controls = input.read();
  if (controls.pause && mode === 'race') setPaused(!paused);
  if (paused && !race.isLan) return;
  if (paused) Object.assign(controls, NEUTRAL);
  if (controls.camera) rig.next();
  for (const k of ONE_SHOT) controls[k] = pressed[k] ||= controls[k];
  accumulator += dt;
  for (const v of visuals) v.impact = 0;
  while (accumulator >= STEP) {
    for (const v of visuals) snapshot(v.vehicle, v.prev);
    race.step(controls, STEP);
    for (const v of visuals) {
      v.impact = Math.max(v.impact, v.vehicle.impact);
      // A reset teleports the car; do not sweep it across the map.
      if (Math.hypot(v.vehicle.x - v.prev.x, v.vehicle.z - v.prev.z) > 2 || Math.abs(angleDelta(v.prev.heading, v.vehicle.heading)) > 0.3) {
        snapshot(v.vehicle, v.prev);
        if (v.entry.isPlayer) rig.snap(v.vehicle);
      }
    }
    // One-shot buttons act on the first substep only.
    for (const k of ONE_SHOT) controls[k] = pressed[k] = false;
    accumulator -= STEP;
  }
  const alpha = accumulator / STEP;
  for (const v of visuals) {
    interpolate(v, alpha);
    v.view.impact = v.impact; // strongest hit of all substeps
    v.visual.update(v.view, dt);
  }
  const me = visuals.find((v) => v.entry.isPlayer);
  rig.update(me.view, dt);
  trafficVisual?.update(race.traffic, me.vehicle.s, race.phase === 'countdown' ? 0 : (1 - alpha) * STEP, camera); // the queue starts with the race
  // A rival right behind would fill the screen: hide it while the camera is inside or just above it.
  const outside = rig.mode === 'chase' || rig.mode === 'far';
  for (const { visual, view } of visuals) {
    if (visual === me.visual) continue;
    const dx = camera.position.x - view.x, dz = camera.position.z - view.z, sin = Math.sin(view.heading), cos = Math.cos(view.heading);
    visual.root.visible = !outside || Math.abs(dx * sin + dz * cos) > 3.2 || Math.abs(dx * cos - dz * sin) > 1.5;
  }
  focus.copy(me.visual.root.position);
  world.update(dt, focus, camera);
  fx.update(visuals.map((v) => v.view), camera, dt);
  pipeline.setSpeed(Math.abs(me.view.speed));
  audio.update(race, me.vehicle, rig.mode, dt);
  for (const e of race.events) audio.event(e);
  race.events.length = 0;
  ui.updateRace(race, dt);
  if (mode === 'race' && (race.player.finished || race.over)) showResults();
}

// ---------- events ----------
ui.on('selectCar', (id) => {
  settings.carId = id;
  Object.assign(settings, buildOf(id));
  ui.setBuild({ color: settings.color, tune: settings.tune });
  if (mode === 'lobby') net?.update({ carId: id, color: settings.color, tune: settings.tune });
  setGarageCar();
});
ui.on('selectColor', (hex) => { settings.color = hex; saveBuild(); garageCar?.setColor(hex); });
ui.on('tune', (tune) => { settings.tune = cleanTune(tune); saveBuild(); garageCar?.setTune(settings.tune); });
ui.on('selectTrack', (id) => { settings.track = id; });
ui.on('start', (choice) => { Object.assign(settings, choice); audio.resume(); startSolo(); });
ui.on('resume', () => setPaused(false));
ui.on('restart', startSolo);
ui.on('quit', enterGarage);
ui.on('lanOpen', openLan);
ui.on('lanUpdate', (changes) => net?.update(changes));
ui.on('lanConfigure', (changes) => net?.configure(changes));
ui.on('lanStart', () => net?.start());
ui.on('lanLeave', leaveLan);
ui.on('lanLobby', () => { if (net) showLobby(); });
ui.on('volume', (v) => audio.setVolume(v));
ui.on('quality', (q) => { quality = q; pipeline.setQuality(q, world?.sun); });
addEventListener('blur', () => { if (mode === 'race' && !paused && !race.isLan) setPaused(true); });
// No frames run in a hidden tab, so the engine sound would hang on its last note.
document.addEventListener('visibilitychange', () => { if (mode === 'results') audio.setPaused(document.hidden); });
addEventListener('resize', () => {
  for (const c of [camera, garageCamera]) { c.aspect = innerWidth / innerHeight; c.updateProjectionMatrix(); }
});

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (mode === 'loading') return;
  if (mode === 'garage' || mode === 'lobby') updateGarage(dt); else updateRace(dt);
  pipeline.render(dt);
}
// Hook for scripted checks (tools/play.mjs, tools/lan.mjs).
if (import.meta.env.DEV || location.search === '?debug') window.__game = { get race() { return race; }, get mode() { return mode; }, renderer, settings, camera, trackData };

ui.showLoading(1);
enterGarage();
renderer.setAnimationLoop(frame);
