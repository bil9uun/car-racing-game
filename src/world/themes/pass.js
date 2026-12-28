// Tsast davaa: an alpine pass on a clear winter day. The inside of the loop falls to a frozen lake, the outside climbs into the mountains.
import * as D from '../../track/trackData.js';
import { url } from '../lib.js';
import { drift } from '../parts.js';
import { createPlants } from '../plants.js';
import { createCliffs } from './pass/cliffs.js';
import { LEAF, plant, VARIANTS } from './pass/forest.js';
import { C, GALLERY, height, loadLand } from './pass/land.js';
import { createPeaks } from './pass/peaks.js';
import { createProps } from './pass/props.js';
import { barrierTypes, ROAD } from './pass/road.js';
import { ALPINE, BUMP, PARS, SKY, snowUniforms, SPARKLE, TEXTURES } from './pass/snow.js';
import { createPuffs, ridgePlumes } from './pass/sprites.js';
import { SUN } from './pass/sun.js';

await loadLand(url('textures/pass/land.bin')); // the heights are needed as soon as the kit exists

export default {
  sun: { dir: SUN, color: 0xfff2e0, intensity: 3.6 },
  env: { hdr: 'textures/pass/env.hdr', intensity: 1 },
  sky: { hdr: 'textures/pass/sky.hdr', rows: 666 / 1280 },
  exposure: 0.92,
  fog: { color: 0x9dbbe6, density: 0.00012 },
  road: ROAD,
  barriers: {
    types: barrierTypes,
    at(kit, i, side) {
      const s = i * kit.STEP;
      if (Math.abs(D.deltaS(0, s)) < 170) return 'concrete';
      if (s > GALLERY[0] && s < GALLERY[1]) return 'concrete';
      return side > 0 ? 'wbeam' : 'snowbank';
    },
  },
  terrain: {
    center: C, height,
    ground: {
      textures: Object.fromEntries(Object.entries(TEXTURES)),
      material: { roughness: 0.92, envMapIntensity: 1 },
      fPars: PARS.slice(PARS.indexOf('float gSun') - 2),
      fColor: `float k = smoothstep(55.0, 95.0, vLat); vec3 meshN = normalize(vWN);\n` + ALPINE + `
        // Between the asphalt and the barrier: packed, slightly dirty snow with ploughed ridges.
        float pack = 1.0 - smoothstep(11.6, 13.2, vLat + (nz - 0.5) * 1.5), grit = vnoise(gp * 1.9) * 0.6 + vnoise(gp * 7.3) * 0.4;
        surf = mix(surf, vec3(0.60, 0.635, 0.68) * (0.86 + 0.24 * grit), pack * 0.8);
        surf = mix(surf, vec3(0.30, 0.31, 0.33), (1.0 - smoothstep(8.2, 9.3 + grit, vLat)) * 0.55);
        surf = mix(surf, vec3(0.22, 0.222, 0.228) * (0.7 + 0.5 * grit), sp.a); gSnow *= 1.0 - sp.a; gSky *= 1.0 - 0.35 * sp.a; // dry ground under the gallery
        surf *= 1.0 - 0.30 * sp.b;
        diffuseColor.rgb = surf;`,
      fNormal: `gN = normalize(gN); ${BUMP}
        { vec3 pn = texture2D(packedN, vW.xz * 0.33).xyz - 0.5; normal = normalize(normal + (viewMatrix * vec4(pn.x, 0.0, -pn.y, 0.0)).xyz * pack * 0.9 * (1.0 - smoothstep(15.0, 70.0, gDist))); }`,
      fOut: SKY + SPARKLE,
    },
    far: false,
  },
  async build(kit) {
    const [plants, uniforms] = await Promise.all([createPlants(kit, { atlas: 'pass/conifer.webp', leaf: LEAF, variants: VARIANTS }), snowUniforms(kit)]);
    createPeaks(kit, uniforms); createCliffs(kit, uniforms);
    const { clear, smoke } = await createProps(kit, uniforms);
    plant(kit, plants, clear); createPuffs(kit, [...smoke, ...ridgePlumes()]);
    drift(kit, { count: 2600, size: 0.011, color: [0.95, 0.98, 1.05], velocity: [2.6, -0.55, 1.5], volume: [44, 14, 44], density: '1.0 - sp.a' });
    return { plants };
  },
};
