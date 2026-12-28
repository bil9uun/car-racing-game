# World kit

`createWorld(scene, renderer, onProgress, trackId)` loads `themes/<trackId>.js` and builds the map. A map owns `themes/<id>.js`, `themes/<id>/` and `public/textures/<id>/`; nothing shared needs an edit. Preview: `tools/world.html?track=<id>&s=<metres>`. `themes/sakura.js` is the full example.

## Minimal theme (`themes/steppe.js`)

```js
import { sprinkle, createScatter } from '../scatter.js';
import { fbm, patch, smooth } from '../lib.js';
import { IcosahedronGeometry, MeshStandardMaterial } from 'three';

export default {
  sun: { dir: [-0.6, 0.25, -0.7], color: 0xffc890, intensity: 5 },
  env: { hdr: 'textures/steppe/env.hdr', intensity: 1 },
  sky: { hdr: 'textures/steppe/sky.hdr' },
  fog: { color: 0xd8b890, density: 0.0004 },
  road: { surface: 'dry', kerb: null },
  barriers: { at: (kit, i, side) => (kit.P[i].curvature * side < -0.004 ? 'rail' : null) },
  terrain: {
    hills: (kit, x, z, { d }) => 30 * (fbm(x / 300, z / 300, 3) - 0.4) * smooth(40, 300, d),
    ground: { material: { color: 0x8a7a3a } },
    far: { color: 0x4a5a80 },
  },
  grass: { base: 0x6a5a20, tip: 0xd0b060, sizeGLSL: 'size *= 1.4;' },
  async build(kit) {
    const items = sprinkle(kit, { count: 200, scale: [0.3, 1.5], density: (x, z) => smooth(0.5, 0.6, fbm(x / 60, z / 60, 2)) });
    const material = patch(new MeshStandardMaterial({ color: 0x888078 }), 'stones');
    createScatter(kit, { items, material, lods: [{ geometry: new IcosahedronGeometry(1, 3), far: 60 }, { geometry: new IcosahedronGeometry(1, 1), far: 600 }] });
  },
};
```

## Theme fields (only `sun`, `env` and `sky` are required)

| field | meaning |
|--|--|
| `sun` | `dir` points towards the sun or moon, `color`, `intensity`. It always casts the shadows. |
| `env` | `{ hdr }` or `{ scene(kit) }` returning a Scene to capture; `intensity` |
| `sky` | `{ hdr, rows, fColor }`, or `(kit) => Object3D` that follows the camera (draw it at the far plane, `renderOrder` 8). `rows` = stored share of an equirectangular map cropped below the horizon. `fColor` edits `c`; `el` = elevation / PI |
| `fog` | `{ color, density }`, exponential squared |
| `headlights`, `exposure`, `bloom: { threshold, intensity }` | returned by createWorld; `pipeline.setLook(world)` applies the last two |
| `road.surface` | `'dry'`, `'wet'` (dark, mirror-smooth puddles in `gWet`) or `'cold'` (grey, snow dust at the edges) |
| `road.paint` | `{ color: [r, g, b], edge: [from, to] or null, centre: 'dash', 'solid', 'double' or null, centreColor, dash: [period, length] }` |
| `road.*` | `textures: [colour, normal, roughness]`, `material`, `kerb: [rgb, rgb]` or `null`, `dust: rgb` or `null`, `specular` (sun glare), `uniforms`, GLSL hooks |
| `barriers.at(kit, i, side)` | type at sample i, or `null`. Built in: `'rail'`, `'wall'`, `'concrete'` |
| `barriers.types` | `{ name: { profiles, uLength, material(kit), posts: { every, lateral, geometry(kit), material(kit) } } }`; see BARRIERS in `track/trackVisual.js`. Faces must sit at lateral 12.5, the physics limit |
| `terrain.bank(kit, i, side)` | rise beside the road between 12.9 and 22 m |
| `terrain.hills(kit, x, z, n)` | height above the smoothed track elevation, blended in over `terrain.blend` ([17, 75] m) |
| `terrain.height(kit, x, z, n)` | replaces both, e.g. for a viaduct. Within 8 m of the centre stay at or below the road |
| `terrain.strip` | `{ lats, drop }`: cross-section of the fine mesh from 7.95 to 25.5 m; `false` leaves only the 7.5 m grid, so keep `height` below the road |
| `terrain.ground` | `{ textures: { name: [file, options] }, material, uniforms, GLSL hooks }`. In scope: `gp` world xz, `sp` splat, `vLat` lateral distance, `vWN` world normal |
| `terrain.far` | hills from 1.4 to 5.2 km: `{ color, fColor, fNormal }`, or `false` |
| `terrain.size` | `[x, z]` metres of the fine ground mesh round the centre, default `[3000, 3000]`; the far hills begin at its edge |
| `terrain.box`, `terrain.center` | area with splat and height map; default: track bounds + 260 m |
| `grass` | options of `createGrass`, a list of them, or nothing |
| `build(kit)` | async; adds everything else to `kit.root` (start area, props, vegetation, mountains, particles). Return `{ plants }` if you used `createPlants` |

GLSL hooks: `fPars`, `fColor` (road: edit `base`; ground: edit `diffuseColor.rgb`), `fRough`, `fNormal`, `fEmissive` (`totalEmissiveRadiance`), `fOut` (`outgoingLight`). In scope in the road: `s` metres from the start (negative before it), `lat`, `al = abs(lat)`, `p = vec2(s, lat)`, `gPaint`, `gRubber`, `gKerb`, noise `n1 n2 n3`, `vnoise(vec2)`, `h21(vec2)`, `vW` world position, `uTime`.

## kit

`P[i]` track samples, `COUNT`, `STEP`, `LENGTH`, `FINISH`, `SEAM` (open roads only, see `track/trackData.js`: do not connect samples `SEAM - 1` and `SEAM`), `box`, `center`, `sun`, `envMap`, `heightMap`, `root`, `renderer`.
- `height(x, z)`, `nearest(x, z)` (returns one shared object: copy it to keep it), `frame(s, lateral, y, yaw, onGround)` -> Matrix4
- `texture(name, { srgb, repeat, anisotropy })`: `'grass_d.webp'` is shared, `'steppe/x.webp'` is yours. `hdr(path)` is relative to `public/`
- `splat.fill(channel, fn)`, `splat.stamp(x, z, radius, channel, amount)`, `splat.texture`: an RGBA mask for your ground and grass GLSL
- `onUpdate(({ dt, time, camera, focus }) => ...)`, also the place for extra render passes
- `own(x)`: dispose() frees everything under `root`, loaded textures and owned objects. Own what neither covers: render targets, textures used only in uniforms

## Modules

- `lib.js`: `patch(material, name, hooks)`. Use it on every lit material, otherwise it has no shadows beyond 78 m. Noise, `random(seed)`.
- `scatter.js`: `sprinkle` (density mask), `createScatter` (instances with LODs; for herds, rocks, lamps, gers)
- `plants.js`: `createPlants(kit, { atlas, bark, leaf, variants })` -> `kinds`, `add(variant, x, y, z, scale, [r, g, b])`: trees with two LODs and baked impostors. `spreading`, `cedar`, `bamboo`, `shrub` and `Builder` make the models. `leaf` is GLSL, e.g. snow: `diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.8), smoothstep(-0.5, 0.5, inverseTransformDirection(normalize(vNormal), viewMatrix).y));`
- `shapes.js`: `paint`, `box`, `cyl`, `T`, `at`, `sign`, `createAtlas`, `createBatch`, `merged`
- `trafficVisual.js`: `loadTraffic()`, then `createCarPool()` for many light cars (parked ones too). A track with `traffic: true` must await `loadTraffic()` in `build`. `shared.uTraffic` in `lib.js` is the race time, for traffic lights
- `parts.js`: `gantry`, `grandstand`, `flags`, `cornerSigns` + `drawCornerSigns`, `drift` (petals, snow, dust)
- `track/trackVisual.js`: `extrude(kit, profile, from, to, side)` + `merge(parts, material)` for anything that follows the road: snow banks, pavements, tunnels, viaduct sides

Rules: only `castShadow` meshes present when `build` ends are in the static far-shadow map. Never read track data at module load. Never add or remove lights per frame, since that recompiles every shader.
