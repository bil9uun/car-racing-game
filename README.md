# ХУРД

Browser-based supercar racing game built with Three.js and Vite. Race against the computer, or against people on the same Wi-Fi.

- 16 cars in classes C, A, B and S, listed in `src/cars/specs.js` (sources of the figures: `SOURCES.md`).
- Damage: hits dent the body, scratch the paint, crack the glass and cost engine power, for racing cars and city traffic alike; the reset button repairs (`src/physics/damage.js`, `src/cars/dents.js`).
- Tuning: paint, stripes, wheels (two designs of its own for each car, eight for all), rims, spoilers, ride height, glass, underglow and four kinds of upgrades (`src/cars/tuning.js`, `CONTRACT-TUNING.md`), saved per car in the browser. In solo races the rivals get the same upgrades; in LAN races everyone brings their own.
- 5 maps: blossom coast, Mongolian steppe, city at night, snowy mountain pass, and Peace Avenue in Ulaanbaatar, a one-way run through city traffic instead of laps (`src/track/trackData.js`, `src/world/themes/`).

```
npm install
npm run dev       # play in development
npm run build     # production files in dist/
npm run preview   # serve dist/
npm run lan       # build, then host for everyone on the same Wi-Fi (port 8080)
npm test          # physics, race and network tests
```

## Playing on the same Wi-Fi

1. The host runs `npm run lan`. If macOS asks about incoming connections, choose Allow.
2. The terminal prints an address such as `http://192.168.1.11:8080`. Everyone opens it in a desktop browser.
3. Everyone chooses «Найзуудтай уралдах». Up to 6 people; computer drivers can fill the free places.

A static host (`npm run preview`, or any web host) only offers the race against the computer. Guest networks often block devices from reaching each other.

## Controls

| Action | Keyboard | Gamepad |
|--|--|--|
| Accelerate / brake, reverse | Up / Down or W / S | RT / LT |
| Steer | Left / Right or A / D | Left stick |
| Handbrake | Space | A |
| Shift up / down (switches to manual) | E / Q | RB / LB |
| Camera | C | Y |
| Return to track | R | Back |
| Pause | Esc | Start |

Drift: tap the handbrake while steering into a corner above about 36 km/h and stay on the throttle. Steering into the corner widens the angle, countersteer or lifting off ends the slide.

Drift score: metres along the track times the angle. Long and linked slides raise the multiplier up to ×5. Points are banked just after the slide ends, and lost with a hit, off the road or at a stop.

## Layout and checks

- `CONTRACT.md`, `CONTRACT-LAN.md`, `CONTRACT-CONTENT.md`: module interfaces, axes and units, network messages, how to add a car or map. `src/world/README.md`: the kit for building maps.
- `tools/play.mjs`: plays a race with real key presses. `tools/lan.mjs`: two browsers race each other. `tools/smoke.mjs`: checks menus and cameras.
- `tools/build-cars.mjs`: rebuilds `public/models` from the original downloads in `assets-src/` (not in git).

3D models are CC-BY 4.0 and their authors must stay credited; see `CREDITS*.md`. The car names and badges are trademarks of their makers, so get legal advice before any commercial release.
# car-racing-game
