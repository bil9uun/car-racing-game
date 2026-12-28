// Tal nutag: the Mongolian steppe in the last hour of sun. Compass: +Z is north, +X is west.
import * as D from '../../track/trackData.js';
import { CylinderGeometry, MeshStandardMaterial } from 'three';
import { patch, smooth } from '../lib.js';
import { createPlants } from '../plants.js';
import { bank, createRanges, createWater, hills, shore } from './steppe/land.js';
import { grassLight, haze, HAZE_FOG, SUN } from './steppe/light.js';
import { CORNERS, createProps } from './steppe/props.js';
import { plant, VARIANTS } from './steppe/trees.js';

/** Shared by the ground and the far hills so that they meet without a seam: gold on the rises, green in the hollows. */
const LAND = /* glsl */ `
  vec3 steppe(vec2 p, float lush) {
    float a = vnoise(p * 0.0045) * 0.6 + vnoise(p * 0.017 + 9.0) * 0.4, b = vnoise(p * 0.06 + 3.0), c = vnoise(p * vec2(0.021, 0.034) + 50.0);
    vec3 gold = mix(vec3(0.285, 0.240, 0.090), vec3(0.37, 0.325, 0.160), b), green = mix(vec3(0.135, 0.170, 0.050), vec3(0.205, 0.230, 0.080), c);
    return mix(gold, green, clamp(smoothstep(0.36, 0.66, a) * 0.8 + lush, 0.0, 1.0)) * (0.80 + 0.35 * c);
  }
`;
const GROUND = /* glsl */ `
  float vd = length(vViewPosition), far = smoothstep(20.0, 220.0, vd);
  vec3 t1 = texture2D(grassD, gp * 0.42).rgb, t2 = texture2D(grassD, mat2(0.8, 0.6, -0.6, 0.8) * gp * 0.083).rgb;
  float detail = mix(dot(t1, vec3(1.07)), dot(t2, vec3(1.07)), 0.35 + 0.45 * far);
  vec3 col = steppe(gp, sp.a) * mix(detail, 1.0, 0.25 + 0.45 * far);
  col *= 0.86 + 0.28 * vnoise(gp * 0.9) ;
  vec3 dirt = mix(texture2D(dirtD, gp * 0.36).rgb, texture2D(dirtD, gp * 0.061).rgb, 0.45) * vec3(1.02, 0.92, 0.80);
  float n0 = vnoise(gp * 0.8) * 0.5 + vnoise(gp * 0.23) * 0.5;
  float worn = smoothstep(0.35, 0.75, sp.g + (n0 - 0.5) * 0.7);
  float edge = 1.0 - smoothstep(8.3, 9.6 + n0 * 1.6, vLat);
  float stony = smoothstep(0.70, 0.86, vnoise(gp * 0.012 + 21.0) * 0.7 + n0 * 0.3) * 0.7;
  col = mix(col, dirt, max(max(worn * 0.92, edge * 0.9), stony));
  col = mix(col, vec3(0.10, 0.075, 0.04) * (0.6 + detail * 0.5), sp.r * 0.75);
  col *= 1.0 - 0.5 * sp.b;
  diffuseColor.rgb = col;
` + HAZE_FOG + grassLight();

const F = D.BARRIER_OFFSET;
const pole = (y) => Array.from({ length: 7 }, (_, i) => { const a = -Math.PI * 0.5 + i / 6 * Math.PI * 1.35; return [F + 0.07 - Math.cos(a) * 0.07, y + Math.sin(a) * 0.07, i / 12]; });
const wire = (y) => [[F, y, 0], [F, y + 0.022, 0]];

/** Gathers blades into tussocks: cell size, how far a root stays from its centre, how far tips spread. Rebinds the names that the grass shader reads next. */
const TUFTS = (cell, tight, spread) => `
  vec2 tq = mat2(0.829, 0.559, -0.559, 0.829) * bp + (vec2(vnoise(bp * 0.7), vnoise(bp * 0.7 + 33.0)) - 0.5) * 1.6, tc = floor(tq / ${cell.toFixed(2)});
  tc = bp + mat2(0.829, -0.559, 0.559, 0.829) * ((tc + vec2(h21(tc), h21(tc + 17.3))) * ${cell.toFixed(2)} - tq);
  vec3 stBlade = vec3(tc + (bp - tc) * (${tight.toFixed(2)} + ${spread.toFixed(2)} * blade.z * blade.z) - org, blade.z);
  hl = texture2D(heightMap, vec2((tc.x - box.x) / box.z, 1.0 - (tc.y - box.y) / box.w)).rg;
  #define blade stBlade
`;

export default {
  sun: SUN,
  env: { hdr: 'textures/steppe/env.hdr', intensity: 1.9 },
  fog: { color: 0xb0b4b4, density: 0.00023 },
  sky: {
    hdr: 'textures/steppe/sky.hdr', rows: 1072 / 2048,
    fColor: `c *= vec3(2.05, 2.0, 2.05); float l = dot(c, vec3(0.3, 0.6, 0.1)); c = max(mix(vec3(l), c, 1.08), 0.0); c *= l > 0.62 ? (0.62 + 0.32 * log2(1.0 + (l - 0.62))) / l : 1.0; // keep cloud detail around the sun
      float sd = max(dot(n, vec3(${SUN.dir.join(', ')})), 0.0); // smooth glow over the clipped area around the sun
      c = mix(c, vec3(1.12, 1.03, 0.86) + vec3(3.0, 2.8, 2.3) * pow(sd, 1500.0), min(1.0, 1.35 * exp((sd - 1.0) * 170.0))); c = mix(c, vec3(9.0, 8.4, 7.0), smoothstep(0.99975, 0.99990, sd));
      c = mix(${haze('n')}, c, smoothstep(-0.004, 0.05, el));`,
  },
  road: { kerb: null, dust: [0.30, 0.225, 0.13], paint: { edge: [6.62, 6.78], dash: [12, 5] }, specular: 0.28, fColor: 'base = mix(base * vec3(1.25, 1.2, 1.12), vec3(0.235, 0.222, 0.205), 0.42);' },
  barriers: {
    at(kit, i, side) {
      const s = i * kit.STEP;
      if (Math.abs(D.deltaS(0, s)) < 180) return 'fence';
      if (CORNERS.some(([c, k]) => (k === side && Math.abs(D.deltaS(c, s)) < 62) || Math.abs(D.deltaS(c, s)) < 18)) return 'rail';
      return (s > 430 && s < 560) || (s > 2560 && s < 2650) || (s > 3480 && s < 3610) || (s > 5060 && s < 5180) ? 'logs' : 'cable';
    },
    types: {
      // festival fence: painted boards that carry the banners
      fence: { profiles: [[[F, 0.16, 0], [F, 0.96, 0], [F, 0.96, 0], [F + 0.05, 0.96, 0], [F + 0.05, 0.96, 0], [F + 0.05, 0.16, 0]]], material: () => patch(new MeshStandardMaterial({ color: 0xd9d2c0, roughness: 0.7 }), 'fence'), posts: { every: 2, lateral: F + 0.11, geometry: () => new CylinderGeometry(0.06, 0.06, 1.25, 7).translate(0, 0.45, 0), material: () => patch(new MeshStandardMaterial({ color: 0x1b54a8, roughness: 0.6 }), 'fencepost') } },
      logs: { profiles: [pole(0.42), pole(0.82)], material: async (kit) => patch(new MeshStandardMaterial({ map: await kit.texture('steppe/wood_d.webp'), color: 0x9a8468, roughness: 0.85 }), 'logs'), posts: { every: 2, lateral: F + 0.16, geometry: () => new CylinderGeometry(0.075, 0.085, 1.4, 8).translate(0, 0.35, 0), material: () => patch(new MeshStandardMaterial({ color: 0x5d4a36, roughness: 0.9 }), 'logpost') } },
      cable: { profiles: [wire(0.46), wire(0.66)], material: () => patch(new MeshStandardMaterial({ color: 0x9ea3a6, metalness: 0.8, roughness: 0.4, side: 2 }), 'cable'), posts: { every: 3, lateral: F + 0.03, geometry: () => new CylinderGeometry(0.045, 0.055, 1.1, 7).translate(0, 0.27, 0), material: () => patch(new MeshStandardMaterial({ color: 0xd8d3c6, roughness: 0.7 }), 'cablepost') } },
    },
  },
  terrain: {
    bank, hills,
    ground: {
      textures: { grassD: ['steppe/grass_d.webp'], grassN: ['steppe/grass_n.webp', { srgb: false }], dirtD: ['steppe/dirt_d.webp'] },
      fPars: LAND, fColor: GROUND,
      fNormal: `vec3 gn = texture2D(grassN, vW.xz * 0.42).xyz * 2.0 - 1.0;
        normal = normalize(normal + (viewMatrix * vec4(gn.x, 0.0, -gn.y, 0.0)).xyz * 0.5 * (1.0 - smoothstep(8.0, 70.0, length(vViewPosition))));`,
    },
    far: {
      fPars: LAND,
      fColor: `diffuseColor.rgb = steppe(vW.xz, 0.0);
        vec3 wn = normalize((vec4(vNormal, 0.0) * viewMatrix).xyz); float wt = vnoise(vW.xz * 0.006 + 13.0) * 0.6 + vnoise(vW.xz * 0.03) * 0.4;
        float wood = smoothstep(0.05, 0.22, wn.z + (wt - 0.5) * 0.35) * smoothstep(0.44, 0.52, wt) * smoothstep(20.0, 70.0, vW.y);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.045, 0.062, 0.025) * (0.6 + 0.9 * vnoise(vW.xz * 0.11)), wood * 0.92);` + HAZE_FOG + grassLight(),
      fNormal: 'normal = normalize(normal + (viewMatrix * vec4(vnoise(vW.xz * 0.02) - 0.5, 0.0, vnoise(vW.xz * 0.02 + 9.0) - 0.5, 0.0)).xyz * 0.35);',
    },
  },
  grass: [
    { // short steppe grass
      base: 0x77743a, tip: 0xb5ad6c, dry: 0xd8cda3, petals: [0xf2eee0, 0xb9a0d8, 0xe9c437],
      lods: [{ far: 24, count: 9500, width: 0.013, tall: 0.33, flowers: 0.004 }, { far: 60, count: 3000, width: 0.028, tall: 0.32, flowers: 0.012 }, { far: 125, count: 620, width: 0.075, tall: 0.30, flowers: 0.0 }],
      sizeGLSL: TUFTS(0.24, 0.42, 0.45) + 'size = (0.55 + 0.7 * clump) * smoothstep(8.5, 10.2, hl.y) * mix(0.75, 1.25, smoothstep(11.0, 17.0, hl.y)) * (1.0 - 0.75 * smoothstep(0.3, 0.7, sp.g)) * (1.0 - 0.6 * sp.r);',
      colorGLSL: 'float gG = clamp(smoothstep(0.36, 0.66, vnoise(vW.xz * 0.0045) * 0.6 + vnoise(vW.xz * 0.017 + 9.0) * 0.4) * 0.8 + vSplat.a, 0.0, 1.0); diffuseColor.rgb *= mix(vec3(1.08, 0.98, 0.80), vec3(0.62, 0.82, 0.50), gG);' + HAZE_FOG + grassLight({ facing: 0.9, base: 0.42 }),
    },
    { // feather grass: tall pale plumes that light up against the sun
      base: 0x857f55, tip: 0xeae4d2, dry: 0xf6f1e2,
      lods: [{ far: 34, count: 3000, width: 0.007, tall: 0.62, flowers: 0 }, { far: 120, count: 700, width: 0.020, tall: 0.60, flowers: 0 }],
      sizeGLSL: TUFTS(0.62, 0.16, 0.8) + 'float fp = smoothstep(0.32, 0.56, vnoise(bp * 0.035 + 7.0) * 0.6 + vnoise(bp * 0.16) * 0.4); size = fp * (0.65 + 0.5 * rnd) * smoothstep(9.4, 11.5, hl.y) * (1.0 - smoothstep(0.15, 0.4, sp.g)) * (1.0 - sp.r) * (1.0 - 0.7 * sp.a);',
      colorGLSL: HAZE_FOG + grassLight({ facing: 0.9, base: 0.42, glow: 'vec3(1.3, 1.45, 1.75)' }),
    },
  ],
  async build(kit) {
    kit.splat.fill(3, (x, z) => 0.9 * smooth(60, 4, shore(x, z)));
    createWater(kit); createRanges(kit);
    const [plants] = await Promise.all([createPlants(kit, { atlas: 'steppe/larch.webp', variants: VARIANTS }), createProps(kit)]);
    plant(kit, plants);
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
