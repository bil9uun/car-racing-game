// Sakura uul: a spring day in the hills, cherry avenues, cedar woods and a snow-capped volcano.
import * as D from '../../track/trackData.js';
import { fbm, mix, noise, smooth } from '../lib.js';
import { drift } from '../parts.js';
import { createPlants } from '../plants.js';
import { plant, VARIANTS } from './sakura/planting.js';
import { createProps } from './sakura/props.js';
import { createVolcano } from './sakura/volcano.js';

const ridge = (x, z) => { let s = 0, a = 0.5; for (let o = 0; o < 4; o++) { const n = 1 - Math.abs(noise(x, z) * 2 - 1); s += a * n * n; x = x * 2.07 + 5; z = z * 2.07 + 9; a *= 0.48; } return s; };

const GROUND = /* glsl */ `
  float far = smoothstep(25.0, 260.0, length(vViewPosition));
  float mac = vnoise(gp * 0.045) * 0.6 + vnoise(gp * 0.17) * 0.4, mac2 = vnoise(gp * 0.011 + 7.0);
  vec3 g1 = texture2D(grassD, gp * 0.37).rgb, g2 = texture2D(grassD, mat2(0.8, 0.6, -0.6, 0.8) * gp * 0.071).rgb;
  vec3 grass = mix(g1, g2, 0.35 + 0.5 * far) * mix(vec3(0.72, 1.0, 0.42), vec3(1.12, 1.18, 0.5), mac) * mix(0.8, 1.15, mac2);
  vec3 floorC = mix(texture2D(forestD, gp * 0.31).rgb, texture2D(forestD, gp * 0.05).rgb, 0.4) * vec3(0.62, 0.6, 0.42);
  float rough = vnoise(gp * 0.9) * 0.35;
  float forest = smoothstep(0.25, 0.75, sp.r + rough - 0.15);
  float steep = 1.0 - smoothstep(0.62, 0.8, normalize(vWN).y);
  vec3 gcol = mix(grass, floorC, max(forest * 0.85, steep));
  // Gravelly edge along the asphalt.
  float edge = 1.0 - smoothstep(8.25, 8.9 + rough, vLat);
  gcol = mix(gcol, texture2D(forestD, gp * 0.5).rgb * vec3(0.95, 0.92, 0.85), edge * 0.85);
  // Fallen petals: distinct near the camera, an average tint far away.
  float pd = sp.g * (0.45 + 0.9 * vnoise(gp * 0.6));
  vec2 pc = gp * 17.0; float pn = h21(floor(pc)); vec2 pf = fract(pc) - 0.5 - (vec2(h21(floor(pc) + 3.1), h21(floor(pc) + 9.7)) - 0.5) * 0.5;
  float petal = step(pn, pd) * smoothstep(0.32, 0.2, length(pf * vec2(1.0, 1.5)));
  gcol = mix(gcol, vec3(0.86, 0.56, 0.63), mix(petal, pd * 0.38, smoothstep(6.0, 30.0, length(vViewPosition))) * 0.9);
  // Rapeseed meadows.
  gcol = mix(gcol, vec3(0.62, 0.47, 0.02) * (0.65 + 0.6 * vnoise(gp * 2.3)), sp.a * 0.72);
  gcol *= 1.0 - 0.45 * sp.b;
  diffuseColor.rgb = gcol;
`;

export default {
  sun: { dir: [-0.75, 0.66, -0.66], color: 0xffe6c4, intensity: 5.2 }, // the azimuth matches the baked sky and env map
  env: { hdr: 'hdri/env.hdr', intensity: 1.35 },
  fog: { color: 0x9fbfe2, density: 0.00034 },
  sky: {
    hdr: 'hdri/sky.hdr', rows: 1088 / 2048,
    fColor: `float l = dot(c, vec3(0.25, 0.65, 0.10)); c = max(mix(vec3(l), c, 1.18), 0.0) * vec3(0.96, 1.0, 1.02);
      c = mix(vec3(0.62, 0.76, 0.94), c, smoothstep(-0.01, 0.075, el));`,
  },
  barriers: {
    at(kit, i, side) {
      if (Math.abs(D.deltaS(0, i * kit.STEP)) < 170) return 'concrete';
      const c = Math.round(i / 20) * 20 % kit.COUNT;
      return kit.bank(c, side) > 1.5 ? 'wall' : 'rail';
    },
  },
  terrain: {
    // Fixed values: the planting depends on them.
    center: { x: 490, z: -60 }, box: { x: -260, z: -1110, w: 1500, h: 2100 },
    bank(kit, i, side) {
      const s = i * kit.STEP, start = smooth(260, 420, Math.abs(D.deltaS(0, s)));
      return start * 5.5 * (noise(s / 95 + (side > 0 ? 40 : 7), side * 3 + 11) * 2 - 0.95);
    },
    hills({ center }, x, z, { d }) {
      const dx = x - center.x, dz = z - center.z, r = Math.hypot(dx, dz);
      const toVolcano = smooth(0.75, 0.98, (dz + 0.12 * dx) / (r + 1)); // a gap that keeps the volcano visible
      return 24 * (fbm(x / 210, z / 210, 4) - 0.38) * smooth(30, 200, d)
        + (430 * ridge(x / 1500 + 3.1, z / 1500 + 7.7) + 90 * (fbm(x / 330, z / 330, 3) - 0.5)) * smooth(260, 2300, d) * mix(1, 0.42, toVolcano);
    },
    ground: {
      textures: { grassD: ['grass_d.webp'], grassN: ['grass_n.webp', { srgb: false }], forestD: ['forest_d.webp'] },
      fColor: GROUND,
      fNormal: `vec3 gn = texture2D(grassN, vW.xz * 0.37).xyz * 2.0 - 1.0;
        normal = normalize(normal + (viewMatrix * vec4(gn.x, 0.0, -gn.y, 0.0)).xyz * 0.55 * (1.0 - smoothstep(10.0, 90.0, length(vViewPosition))));`,
    },
    far: {
      fColor: `float t1 = vnoise(vW.xz * 0.07), t2 = vnoise(vW.xz * 0.021), t3 = vnoise(vW.xz * 0.004);
        vec3 tree = mix(vec3(0.035, 0.075, 0.03), vec3(0.11, 0.17, 0.05), t2);
        tree = mix(tree, vec3(0.42, 0.26, 0.29), smoothstep(0.66, 0.8, vnoise(vW.xz * 0.013 + 40.0)) * 0.7);
        diffuseColor.rgb = mix(tree, vec3(0.16, 0.24, 0.07), smoothstep(0.62, 0.8, t3) * 0.7) * (0.45 + 0.9 * t1);`,
      fNormal: 'normal = normalize(normal + (viewMatrix * vec4(vnoise(vW.xz * 0.06) - 0.5, 0.0, vnoise(vW.xz * 0.06 + 9.0) - 0.5, 0.0)).xyz * 0.9);',
    },
  },
  grass: {
    petals: [0xf4d21f, 0xffffff, 0xf3a9c0],
    sizeGLSL: 'size *= 1.0 - smoothstep(0.35, 0.8, sp.r + rnd * 0.2);',
    colorGLSL: 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.85, 0.62, 0.02), smoothstep(0.55, 0.8, vK) * vSplat.a * 0.85);',
  },
  async build(kit) {
    const [plants] = await Promise.all([createPlants(kit, { variants: VARIANTS }), createProps(kit), createVolcano(kit)]);
    plant(kit, plants);
    drift(kit, { count: 3600, size: 0.028, color: [1.5, 0.9777, 1.1072], velocity: [1.5, -0.85, 0.7], density: 'sp.g + 0.12' });
    return { plants };
  },
};
