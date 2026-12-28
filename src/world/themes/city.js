// Shuniin khot: a night race through an invented, rain-washed metropolis. The layout, the landmark and every name on the signs are made up.
import { WET, U } from './city/light.js';
import { createSky, envScene } from './city/sky.js';
import { build } from './city/build.js';
import { barriers, CROSS, TUNNEL } from './city/barriers.js';

// Dry under the roof; `s` in the road shader is negative in the second half of the lap.
const TUNNEL_GLSL = `float cover = smoothstep(-6.0, 8.0, min(s - (${(TUNNEL.from - TUNNEL.lap).toFixed(1)}), (${(TUNNEL.to - TUNNEL.lap).toFixed(1)}) - s));`;

export default {
  headlights: true, exposure: 1.12, bloom: { threshold: 1.15, intensity: 0.75 },
  sun: { dir: [0.32, 0.9, 0.22], color: 0x9fb6e6, intensity: 0.55 }, // moonlight through the clouds
  env: { scene: envScene, intensity: 1.45 },
  sky: createSky,
  fog: { color: 0x3b3d4b, density: 0.00115 },
  road: {
    surface: 'dry', kerb: null, dust: null, specular: 0.4,
    paint: { color: [0.8, 0.8, 0.78], edge: [6.62, 6.80], centre: 'double', centreColor: [0.85, 0.55, 0.12] },
    uniforms: { ...U, uCross: CROSS }, fPars: WET + 'float gWet; vec2 gBump; uniform float uCross[16];',
    fColor: `${TUNNEL_GLSL}
      float pud = vnoise(p * vec2(0.055, 0.30) + 9.0) * 0.46 + vnoise(p * vec2(0.23, 0.8) + 3.0) * 0.34 + vnoise(p * vec2(0.9, 2.3)) * 0.13 + vnoise(p * 6.1) * 0.07;
      pud += 0.22 * exp(-pow(abs(lat - vRoad.z) - 0.9, 2.0) / 0.12) + 0.18 * smoothstep(6.6, 8.2, al); // wheel ruts and gutters
      gWet = mix(mix(0.42, 1.0, smoothstep(0.49, 0.68, pud)), 0.22, cover);
      float zebra = 0.0; for (int i = 0; i < 16; i++) zebra += band(s, uCross[i] - 1.9, uCross[i] + 1.9);
      base = mix(base, vec3(0.62), zebra * band(fract(lat / 0.92 + 0.25), 0.0, 0.5) * step(al, 6.4) * (0.55 + 0.4 * n2)); gPaint = max(gPaint, zebra * 0.5);
      base *= mix(0.80, 0.34, smoothstep(0.1, 0.9, gWet));`,
    fRough: 'roughnessFactor = mix(roughnessFactor, 0.25, gWet);',
    fNormal: 'gBump = (texture2D(normalMap, vMapUv * 0.5).xy - 0.5) * (1.0 - smoothstep(15.0, 70.0, length(vViewPosition)) * 0.7);',
    fEmissive: 'totalEmissiveRadiance += diffuseColor.rgb * (glowAt(vW.xz) + carLight(vW.xz));',
    fOut: 'outgoingLight = wetLook(totalDiffuse + totalEmissiveRadiance, vW, normalize(cameraPosition - vW), gWet, gBump);',
  },
  barriers,
  terrain: {
    far: false, hills: () => 0,
    ground: {
      textures: { asphaltD: ['asphalt_d.webp'], paveD: ['city/paving_d.webp'], paveN: ['city/paving_n.webp', { srgb: false }] }, uniforms: U, fPars: WET + 'float gWet; vec2 gBump;',
      fColor: `float road = max(smoothstep(0.35, 0.65, sp.r), 1.0 - smoothstep(9.3, 9.36, vLat)), walk = (1.0 - road) * (1.0 - smoothstep(24.0, 40.0, vLat));
        vec3 asph = vec3(dot(texture2D(asphaltD, gp * 0.3).rgb, vec3(0.33))) * vec3(0.98, 1.0, 1.05) * 0.9, pav = texture2D(paveD, gp * 0.42).rgb; pav = mix(vec3(dot(pav, vec3(0.33))), pav, 0.35) * 1.25;
        float n = vnoise(gp * 0.16) * 0.5 + vnoise(gp * 0.7) * 0.36 + vnoise(gp * 3.7) * 0.14, drain = 1.0 - smoothstep(0.0, 0.3, abs(vLat - 9.36));
        gWet = mix(0.45, 1.0, smoothstep(0.52, 0.74, n + 0.25 * drain)) * (1.0 - sp.b);
        diffuseColor.rgb = mix(asph, pav, walk) * mix(0.95, 0.5, smoothstep(0.3, 0.9, gWet)) * (1.0 - 0.5 * drain * (1.0 - sp.r));`,
      fRough: 'roughnessFactor = mix(0.8, 0.25, gWet);',
      fNormal: 'gBump = (texture2D(paveN, vW.xz * 0.42).xy - 0.5) * (1.0 - smoothstep(15.0, 60.0, length(vViewPosition)));',
      fEmissive: 'totalEmissiveRadiance += diffuseColor.rgb * (glowAt(vW.xz) + carLight(vW.xz));',
      fOut: 'outgoingLight = wetLook(totalDiffuse + totalEmissiveRadiance, vW, normalize(cameraPosition - vW), gWet, gBump);',
    },
  },
  build,
};
