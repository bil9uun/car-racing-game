# ХУРД — supercar racing web game: shared contract

Vite + three 0.187 (check APIs in node_modules, not from memory), plain ES modules, no framework, no TypeScript.
Goal: the most REALISTIC look possible in a browser. 
VISUAL DIRECTION (user request, overrides earlier 'steppe' setting): visually inspired by Forza Horizon 6. A Japanese mountain circuit in spring, bright late-afternoon sun: a snow-capped Fuji-like volcano on the horizon, layered hazy blue-green hills, blossoming cherry trees arching near the road with petals drifting and lying on verges, cedar and bamboo groves, rice fields/meadows, touge guard rails, stone walls, a red torii gate, a few traditional and modern houses, colourful festival arches, flags and balloons. Real but slightly idealised: vivid, clean, saturated, crisp sun, blue sky with volumetric-looking clouds, glossy car paint. Do NOT copy Forza logos, names, UI artwork or assets; no real sponsor brands.
Target 60 fps at 1080p on an Apple M3 Pro. All user-facing text is Mongolian Cyrillic.

## Units and axes
Metres, seconds, radians, kg. Y up. Car forward is +Z in its local frame, LEFT is +X, right is -X.
heading h: forward = (sin h, 0, cos h). Positive yaw = turning left. Wheel order: [FL, FR, RL, RR].
Vehicle origin: on the ground plane, midway between the axles (x, z centred).

## Track (exists): src/track/trackData.js — read it. sample(s), project(x,z,hint), surfaceAt, gridSlot, LENGTH, HALF_WIDTH, BARRIER_OFFSET. s = 0 is the start line. Do not edit it; report problems.

## Cars: ids 'gtr' | 'supra' | 'aventador' | 'veyron'
| id | car | power | torque | mass | wheelbase | L x W x H | 0-100 | top | drive | gears |
|--|--|--|--|--|--|--|--|--|--|--|
| gtr | Nissan GT-R Nismo (R35) | 600 PS | 652 Nm | 1725 | 2.780 | 4.690x1.895x1.370 | 2.8 | 315 | AWD | 6 |
| supra | Toyota GR Supra 3.0 | 387 PS | 500 Nm | 1540 | 2.470 | 4.379x1.854x1.292 | 4.1 | 250 | RWD | 8 |
| aventador | Lamborghini Aventador LP 700-4 | 700 PS | 690 Nm | 1575 | 2.700 | 4.780x2.030x1.136 | 2.9 | 350 | AWD | 7 |
| veyron | Bugatti Veyron 16.4 | 1001 PS | 1250 Nm | 1888 | 2.710 | 4.462x1.998x1.204 | 2.5 | 407 | AWD | 7 |

(These values are a starting point; the physics owner checks them against sources and src/cars/specs.js is then the truth.)

## Input
{ throttle:0..1, brake:0..1, steer:-1..1 (+1 = RIGHT), handbrake:bool, shiftUp:bool, shiftDown:bool, reset:bool, camera:bool, pause:bool } — last five are true for one read only.

## Modules (each has one owner; edit only your own files)
### src/cars/specs.js, src/physics/vehicle.js, src/physics/collisions.js, tests/physics*.test.js — PHYSICS (no three import)
- CAR_IDS; CARS[id] = { id, name, maker, year, engine, powerPs, torqueNm, mass, wheelbase, trackFront, trackRear, length, width, height, wheelRadiusF, wheelRadiusR, drive, gears:[...], finalDrive, idleRpm, redlineRpm, cylinders, zeroTo100, topSpeed, colors:[{name, hex}] (4-5 factory-like colours) }
- createVehicle(id, {s, lateral}) -> vehicle; stepVehicle(vehicle, input, dt) at fixed 1/120 s; resetVehicle(vehicle, s, lateral)
- vehicle = { id, spec, x,y,z, heading, pitch, roll (body attitude incl. slope and weight transfer), vx, vz (world), speed (m/s signed forward), yawRate, rpm, gear (-1,0,1..n), shifting:bool, throttle, brake, handbrake, steerAngle (road wheel angle, + = LEFT), s, lateral, surface, autoGears:true, ax, ay (local accel m/s^2: ay forward, ax left), drift (body slip rad), wheels:[4 x { spin (cumulative rad), steer, compression (m, + = up), slip (0..1+ combined, 1 = at grip limit), surface }], impact (m/s of the last barrier/car hit this step, else 0) }
- resolveCarCollisions(vehicles) after each step.
### src/cars/carVisual.js, tools/build-cars.mjs, public/models/, CREDITS.md — CARS
- await loadCars(renderer, onProgress) ; createCarVisual(id, {color, detail:'high'|'race'}) -> { root (Object3D, vehicle origin), update(vehicle, dt) (places root, spins/steers wheels, suspension, brake lights), setColor(hex), setLights(bool), exhausts:[Vector3 local], dispose() }
- vehicle passed to update may be a render-interpolated copy with the same fields. In the garage update() is not called; the car must look right at rest.
### src/track/trackVisual.js, src/world/*, public/textures, public/hdri — WORLD
- await createWorld(scene, renderer, onProgress) -> { sun (DirectionalLight, shadow follows focus), envMap, update(dt, focusVec3, camera) }
- await createGarage(renderer) -> { scene, turntable (Object3D to add a car root to), update(dt) } : a photoreal studio/garage scene for car select.
### src/race/race.js, src/race/ai.js, src/audio/audio.js, tests/race*.test.js — RACE (race/ai: no three, no DOM)
- createRace({ playerCar, playerColor, laps, difficulty:'easy'|'normal'|'hard', opponents:5 }) -> race
- race.step(playerInput, dt) (fixed dt; runs AI + vehicles + collisions + rules)
- race = { phase:'countdown'|'racing'|'finished', countdown (s left), time, laps, entries:[{ vehicle, name, isPlayer, color, lap (1-based), position, lapTime, lastLap, bestLap, totalTime, finished, wrongWay }], player, events:[{type:'count'|'go'|'lap'|'finalLap'|'finish'|'hit'|'shift', entry, value}] (cleared by the consumer), results() }
- createAudio() -> { resume(), update(race|null, playerVehicle, cameraMode, dt), event(e), setVolume(0..1), setPaused(bool) } : WebAudio only.
### src/ui/*, index.html, public/fonts — UI
- createUI(rootEl) -> { showLoading(p 0..1), showGarage({carId, color, laps, difficulty}), showRace(), updateRace(race, dt), showPause(bool), showResults(race), on(event, fn) } events: 'selectCar'(id) 'selectColor'(hex) 'start'({carId,color,laps,difficulty}) 'resume' 'restart' 'quit' 'volume'(v) 'quality'('low'|'medium'|'high')
- index.html contains <canvas id="game">, <div id="ui">, <script type=module src="/src/main.js">
### src/fx/*, src/camera/cameraRig.js, src/input/input.js — FX
- createFx(scene) -> { update(vehicles, camera, dt), reset() } : tyre smoke, skid marks, grass dust, barrier sparks.
- createCameraRig(camera) -> { mode:'chase'|'far'|'hood'|'cockpit', next(), snap(vehicle), update(vehicle, dt) }
- createInput(target=window) -> { read() -> Input, dispose() } : keyboard (arrows + WASD, space handbrake, E/Q shift, C camera, R reset, Esc pause), gamepad, touch if coarse pointer.
### src/main.js, src/render/* — INTEGRATOR (orchestrator)

## Working rules
- New folder project; never touch sibling folders. No git commits. No new npm dependencies without need; ask in the report.
- Run your own dev server: `npx vite --config tools/vite.view.config.js --port <your port> --strictPort`; stop only processes you started. Port 5199 belongs to the orchestrator.
- Screenshots: playwright with `channel:'chrome', args:['--use-angle=metal','--enable-gpu']` (see tools/view.mjs), saved in shots/<your area>/. Actually look at them.
- Put test pages in tools/<area>.html. Keep any check script under a minute.
- Downloads: only CC0 or CC-BY assets; record each in CREDITS-<area>.md (CARS writes CREDITS.md).
- Simple code. No speculative features.
