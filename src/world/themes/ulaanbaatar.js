// Ulaanbaatar: 4.6 km of Peace Avenue on a summer evening, from the west of the city past Sükhbaatar Square, with the rush-hour queue. Layout from OpenStreetMap.
import * as D from '../../track/trackData.js';
import { Mesh, MeshStandardMaterial, Shape, ShapeGeometry } from 'three';
import { patch } from '../lib.js';
import { createPlants } from '../plants.js';
import { loadTraffic } from '../trafficVisual.js';
import { createBuildings, createWalls, grid, inside } from './ulaanbaatar/buildings.js';
import { createLandmarks } from './ulaanbaatar/landmarks.js';
import { HAZE_FOG, haze, loadRelief, relief, SUN, WEAR } from './ulaanbaatar/land.js';
import { createParked } from './ulaanbaatar/parked.js';
import { createPeople } from './ulaanbaatar/people.js';
import { createStreet, plant, VARIANTS } from './ulaanbaatar/street.js';
import map from './ulaanbaatar/map.json';

await loadRelief(); // the heights are needed as soon as the kit exists

/** Sükhbaatar Square, metres from the statue: +X west, +Z north. */
const SQUARE = { x0: -88, x1: 84, z0: -62, z1: 88 };

const GROUND = /* glsl */ `
  float far = smoothstep(20.0, 200.0, length(vViewPosition)), mac = vnoise(gp * 0.05), mac2 = vnoise(gp * 0.31);
  vec3 tarA = texture2D(asphaltD, gp * 0.31).rgb, tar = mix(tarA, texture2D(asphaltD, gp * 0.07).rgb, 0.4); tar = mix(vec3(0.03), mix(vec3(dot(tar, vec3(0.33))), tar, 0.25) * vec3(0.95, 1.0, 1.07), 0.62) * 5.0 * (0.8 + 0.3 * mac + 0.14 * mac2);
  vec3 slab = texture2D(pavingD, gp * 0.42).rgb; slab = mix(slab, vec3(dot(slab, vec3(0.33))), 0.4) * vec3(1.1, 1.05, 0.96) * (0.8 + 0.3 * mac);
  vec3 dusty = mix(vec3(0.46, 0.39, 0.29), vec3(0.32, 0.285, 0.235), mac2) * (0.8 + 0.35 * mac) * (0.75 + 0.8 * tarA.g);
  vec3 grass = texture2D(grassD, gp * 0.35).rgb * mix(vec3(0.75, 0.95, 0.42), vec3(1.05, 1.05, 0.5), mac);
  vec3 g0 = mix(slab, dusty, smoothstep(24.0, 34.0, vLat + mac2 * 8.0) * (1.0 - smoothstep(0.1, 0.3, sp.g)));
  g0 = mix(g0, grass, smoothstep(0.35, 0.6, sp.a + (mac2 - 0.5) * 0.3));
  // Granite slabs of the square with darker bands.
  vec2 tile = gp / 6.0, tf = abs(fract(tile) - 0.5), tw = fwidth(tile); float joint = smoothstep(0.47 - tw.x, 0.47 + tw.x, tf.x) + smoothstep(0.47 - tw.y, 0.47 + tw.y, tf.y);
  g0 = mix(g0, mix(slab, vec3(dot(slab, vec3(0.33))), 0.6) * mix(1.75, 1.15, min(joint, 1.0)), smoothstep(0.4, 0.6, sp.g));
  g0 = mix(g0, tar, smoothstep(0.35, 0.6, sp.r));
  g0 = mix(tar, g0, smoothstep(12.35, 12.5, vLat)); // the queue stands on the ground mesh beside the road mesh
  g0 = mix(g0, vec3(0.36, 0.35, 0.33) * (0.8 + 0.4 * mac2), smoothstep(12.35, 12.45, vLat) * (1.0 - smoothstep(12.9, 13.0, vLat)));
  g0 = mix(g0, worn(gp, g0), (1.0 - smoothstep(12.3, 12.4, vLat)) + smoothstep(0.5, 0.6, sp.r) * smoothstep(12.9, 13.0, vLat));
  float lw = fwidth(vLat) + 0.01; g0 = mix(g0, vec3(0.62, 0.61, 0.57), 0.75 * (smoothstep(0.08 + lw, 0.08, abs(vLat - 8.45)) + smoothstep(0.08 + lw, 0.08, abs(vLat - 12.1)))); // edges of the queue lane
  g0 *= 1.0 - 0.4 * sp.b * smoothstep(12.0, 13.5, vLat);
  diffuseColor.rgb = g0;
` + HAZE_FOG;

/** (x, z) => is the point in one of the polygons? */
function area(list) {
  const near = grid(list);
  return (x, z) => near(x, z).some((r) => inside(r, x, z));
}
/** Stamps the inside of polygons into a splat channel without clearing the rest. */
function fillAreas(splat, list, channel) {
  for (const r of list) {
    const hit = area([r]), xs = r.filter((_, i) => !(i % 2)), zs = r.filter((_, i) => i % 2);
    for (let x = Math.min(...xs); x <= Math.max(...xs); x += 2) for (let z = Math.min(...zs); z <= Math.max(...zs); z += 2) if (hit(x, z)) splat.stamp(x, z, 2.6, channel, 1);
  }
}
function createWater(kit) {
  const material = patch(new MeshStandardMaterial({ color: 0x1d2c30, roughness: 0.08 }), 'ub-water', { fColor: HAZE_FOG });
  for (const r of map.water) {
    const shape = new Shape(); let y = Infinity;
    for (let i = 0; i < r.length; i += 2) { shape[i ? 'lineTo' : 'moveTo'](r[i], -r[i + 1]); y = Math.min(y, kit.height(r[i], r[i + 1])); }
    const m = new Mesh(new ShapeGeometry(shape).rotateX(-Math.PI / 2).translate(0, y + 0.12, 0), material); m.receiveShadow = true; m.renderOrder = 5; kit.root.add(m);
  }
}

export default {
  sun: SUN,
  env: { hdr: 'textures/steppe/env.hdr', intensity: 1.9 },
  fog: { color: 0xb0b2bc, density: 0.00024 },
  bloom: { threshold: 2.2, intensity: 0.6 },
  sky: {
    hdr: 'textures/steppe/sky.hdr', rows: 1072 / 2048,
    fColor: `c *= vec3(2.05, 1.95, 2.0); float l = dot(c, vec3(0.3, 0.6, 0.1)); c = max(mix(vec3(l), c, 1.12), 0.0); c *= l > 0.62 ? (0.62 + 0.32 * log2(1.0 + (l - 0.62))) / l : 1.0; // keep cloud detail around the sun
      float sd = max(dot(n, vec3(${SUN.dir.join(', ')})), 0.0);
      c = mix(c, vec3(1.12, 1.0, 0.78) + vec3(3.0, 2.7, 2.0) * pow(sd, 1500.0), min(1.0, 1.35 * exp((sd - 1.0) * 170.0))); c *= mix(vec3(1.45, 1.32, 1.3), vec3(1.0), smoothstep(-0.3, 0.7, sd)); c = mix(c, vec3(9.0, 8.0, 6.0), smoothstep(0.99975, 0.99990, sd));
      c = mix(${haze('n')}, c, smoothstep(-0.004, 0.10, el));`,
  },
  road: {
    kerb: null, paint: { edge: [7.05, 7.2], centre: 'double', centreColor: [0.8, 0.78, 0.7] }, specular: 0.3, fPars: WEAR,
    fColor: `{ base = mix(worn(vW.xz, base * 1.45), base, gPaint * 0.8); float z = 0.0; ${map.crossings.map((s) => `z += band(s, ${(s - 2.2).toFixed(1)}, ${(s + 2.2).toFixed(1)});`).join(' ')}
      base = mix(base, vec3(0.74, 0.73, 0.69), z * band(abs(fract(lat / 1.2) - 0.5), 0.0, 0.25) * (0.35 + 0.6 * n2));
      base = mix(base, vec3(0.62, 0.61, 0.57), band(al, 3.43, 3.57) * band(fract(s / 9.0) * 9.0, 0.0, 3.0) * (1.0 - 0.45 * n2)); // lanes
      vec2 hole = vec2(fract(s / 58.0) * 58.0 - 20.0, abs(lat) - 2.6 - 1.4 * h21(vec2(floor(s / 58.0), step(0.0, lat)))); float hr = length(hole); // manhole covers
      base = mix(base, vec3(0.055) * (0.7 + 0.6 * step(0.5, fract(hole.x * 7.0)) * step(0.5, fract(hole.y * 7.0))), 1.0 - smoothstep(0.36, 0.39, hr)); base *= 1.0 - 0.5 * band(hr, 0.37, 0.46); } ${HAZE_FOG}`,
  },
  barriers: { at: (kit, i) => ([0, kit.FINISH].some((s) => Math.abs(D.deltaS(s, i * kit.STEP)) < 150) ? 'concrete' : 'rail') },
  terrain: {
    size: [6000, 1875],
    strip: { lats: [7.95, 9, 10.5, 12, 13, 14.5, 16, 18, 20, 22, 27, 32, 36], drop: [-0.03, 0, 0, 0, 0, 0, 0, 0, 0, 0, -0.03, -0.1, -2.5] }, // wide, since people walk where it meets the grid
    hills: (kit, x, z, { base }) => relief(x, z) - base,
    ground: { textures: { asphaltD: ['asphalt_d.webp'], pavingD: ['city/paving_d.webp'], grassD: ['grass_d.webp'] }, fPars: WEAR, fColor: GROUND },
    far: {
      fColor: `float t1 = vnoise(vW.xz * 0.06), t2 = vnoise(vW.xz * 0.017), t3 = vnoise(vW.xz * 0.005);
        vec3 dry = mix(vec3(0.21, 0.19, 0.08), vec3(0.34, 0.28, 0.15), t2), wood = vec3(0.045, 0.075, 0.035) * (0.6 + 0.9 * t1);
        float up = smoothstep(90.0, 230.0, vW.y + 160.0 * (t3 - 0.5)) * step(vW.z, 0.0); // forest on the holy mountain only
        vec3 town = mix(dry, vec3(0.42, 0.37, 0.31), step(0.55, vnoise(vW.xz * 0.09)) * 0.6 * (1.0 - smoothstep(40.0, 140.0, vW.y)));
        diffuseColor.rgb = mix(town, wood, up * smoothstep(0.25, 0.5, t2 + 0.3 * t1));` + HAZE_FOG,
      fNormal: 'normal = normalize(normal + (viewMatrix * vec4(vnoise(vW.xz * 0.05) - 0.5, 0.0, vnoise(vW.xz * 0.05 + 9.0) - 0.5, 0.0)).xyz * 0.6);',
    },
  },
  async build(kit) {
    // Splat channels: 0 asphalt of side streets and car parks, 1 square, 2 shade at the foot of walls and trees, 3 lawns.
    const { splat } = kit;
    for (const [half, ...p] of map.streets) for (let i = 0; i + 3 < p.length; i += 2) {
      const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], L = Math.hypot(dx, dz), step = Math.min(3, half); for (let k = 0; k <= L; k += step) splat.stamp(p[i] + dx * k / (L || 1), p[i + 1] + dz * k / (L || 1), half < 2 ? half + 0.6 : half + 2, 0, 1);
    }
    const inSquare = (x, z, m = 0) => x > SQUARE.x0 - m && x < SQUARE.x1 + m && z > SQUARE.z0 - m && z < SQUARE.z1 + m, inPark = area(map.parks), inLawn = area(map.lawns), lot = area(map.parking);
    const lawn = (x, z) => inPark(x, z) && !inSquare(x, z, 4);
    splat.fill(1, (x, z) => (inSquare(x, z) ? 1 : 0));
    // The garden south of the square is not in the map data.
    splat.fill(3, (x, z) => ((lawn(x, z) || inLawn(x, z) || (z > -185 && z < -72 && x > -62 && x < 62)) && !inSquare(x, z, 4) ? 1 : 0));
    fillAreas(splat, map.parking, 0);

    const walls = createWalls(), { fronts, built } = createBuildings(kit, walls), [plants] = await Promise.all([createPlants(kit, { variants: VARIANTS, leaf: 'diffuseColor.rgb *= vec3(0.92, 0.8, 0.8);' }), loadTraffic()]);
    createLandmarks(kit, walls); walls.mesh(kit); createWater(kit);
    createStreet(kit, fronts, built); plant(kit, plants, lawn, lot, built); createParked(kit, built); createPeople(kit, built);
    // A 13 degree sun: the live shadow box must reach much further along the light than the default.
    let fitted = false;
    kit.onUpdate(() => {
      if (fitted) return; fitted = true;
      const sun = kit.root.children.find((o) => o.isDirectionalLight), c = sun.shadow.camera;
      c.near = -260; c.far = 680; c.updateProjectionMatrix(); sun.shadow.bias = -0.0002;
    });
    return { plants };
  },
};
