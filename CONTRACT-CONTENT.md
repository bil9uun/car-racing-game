# More cars and maps (extends CONTRACT.md and CONTRACT-LAN.md)

## Cars: 8 new ids (12 in total), display order
crown, supra4, r34, rx7, supra, gtr, m4, gt3rs, aventador, laferrari, p1, veyron
| id | car | starting values, the physics owner verifies them |
|--|--|--|
| crown | Toyota Crown Athlete G (S210), 3.5 V6 | 315 PS, 377 Nm, about 1650 kg, wheelbase 2.850, RWD, 8 gears, limited to 180 km/h in Japan: use the unlimited estimate and mark it as one |
| supra4 | Toyota Supra RZ (JZA80) | 280 PS official / 330 PS export, RWD, 6 gears |
| r34 | Nissan Skyline GT-R V-Spec II (R34) | 280 PS official, AWD, 6 gears |
| rx7 | Mazda RX-7 (FD3S) | 280 PS, 1.3 twin-rotor turbo, RWD, 5 gears |
| m4 | BMW M4 CSL (G82) | 550 PS, RWD, 8 gears |
| gt3rs | Porsche 911 GT3 RS (992) | 525 PS, RWD, rear engine, 7 gears, high downforce |
| laferrari | Ferrari LaFerrari | 963 PS, RWD, 7 gears |
| p1 | McLaren P1 | 916 PS, RWD, 7 gears |

CARS[id].class is 'A' (crown, supra4, r34, rx7), 'B' (supra, gtr, m4, gt3rs) or 'S' (aventador, laferrari, p1, veyron). CAR_IDS is in display order.
Sources are in assets-src/cars/<id>.glb with credits.json (r34-alt.glb is a second R34 candidate). All CC-BY.

Models load on demand: loadCars(renderer, onProgress) prepares shared material/loader state and the default car only; `await ensureCar(id, detail)` (idempotent, cached) must resolve before createCarVisual(id, { detail }). main.js awaits it before a car switch and before a race.
A model without a usable interior sets `visual.cockpit = false`; the camera then skips cockpit mode for that car (cameraRig.setCockpit(bool), added by CARS).

## Maps: src/track/trackData.js (done, do not edit): TRACKS, setTrack(id), trackId; LENGTH/COUNT/STEP are LIVE bindings and sample()/project() follow the active track. Never cache them or data derived from them at module load without keying by trackId.
| id | name | look |
|--|--|--|
| sakura | Сакура уул | existing, unchanged |
| steppe | Тал нутаг | Mongolian steppe at golden hour: endless rolling grass, feather grass, distant blue mountains, white gers with smoke, ovoo with blue khadag, herds of horses/sheep, larch groves, wooden and simple steel guard rails, Naadam-style festival start with flags |
| city | Шөнийн хот | night in a big Asian city after rain: wet reflective asphalt, neon and LED signs (fictional, Mongolian and generic Japanese text), towers with lit windows, elevated road, tunnel section or gantries, street lamps with light pools, concrete barriers |
| pass | Цаст даваа | alpine winter: clear cold sunlight, snowy peaks and rock faces, snow-laden conifers, ploughed grey asphalt with snow banks, guard rails with red-white posts, wooden lodge, cable car, light drifting snow |
| ulaanbaatar | Улаанбаатар | summer evening on Peace Avenue, driven once from west to east (`open` in trackData.js), real street layout from OpenStreetMap, dense traffic (`traffic: true`, `src/race/traffic.js`), Government Palace, Blue Sky and Central towers, Bogd Khan mountain in the south |

createWorld(scene, renderer, onProgress, trackId) -> { sun, envMap, update(dt, focus, camera), dispose(), headlights:bool, exposure:number, bloom:{ threshold, intensity } }: call after setTrack(trackId). dispose() frees GPU resources and removes everything it added to the scene, including fog, background and environment. Only the chosen map's assets are downloaded.
Shared kit: src/world/ + src/track/trackVisual.js, parameterised by a theme. Each map lives in src/world/themes/<id>.js with its own files beside it (src/world/themes/<id>/...) and textures in public/textures/<id>/.
Budgets per map as before: 60 fps with 6 cars at 'high' on the M3 Pro, under 25 MB download.

createRace gains `track` (id, default 'sakura'); LAN lobby/configure/start messages gain `track`. The server calls setTrack before building a race; one race at a time, so global state is fine.
Solo opponents come from the player's class first, then its neighbours, so races stay close. In LAN, AI cars match the humans' cars the same way.

## UI
12 cars need a selector that scales (class filter or a scrolling rail), a map picker with name, length and drawn outline (from TRACKS via setTrack-independent geometry: draw `points`), in the garage and for the host in the lobby. Events: 'selectTrack'(id); 'start' payload and 'lanConfigure' gain `track`; showGarage(settings) gains `track`. showBusy(bool) shows a small loading state while a car or map loads; showLoading(p) is reused for map loading.
