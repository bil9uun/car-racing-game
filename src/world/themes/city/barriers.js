// Concrete barriers with a light line, and lit chevrons on the outside of corners.
import { MeshStandardMaterial } from 'three';
import { BARRIER_OFFSET as F } from '../../../track/trackData.js';
import { NOISE } from '../../lib.js';
import { lit } from './light.js';

/** Metres from the start; lap = length of this track. */
export const TUNNEL = { from: 1965, to: 2235, lap: 3694.27 };
/** Pedestrian crossings on the main road, as signed distances from the start. */
export const CROSS = { value: new Array(16).fill(1e6) };

const PROFILE = [[F, 0, 0], [F, 0.09, 0], [F + 0.13, 0.34, 0], [F + 0.13, 0.34, 0], [F + 0.19, 1.0, 0], [F + 0.19, 1.0, 0], [F + 0.42, 1.0, 0], [F + 0.42, 1.0, 0], [F + 0.55, 0, 0]].map(([l, y]) => [l, y, y]);
const BOARD = [[F + 0.2, 1.06, 0], [F + 0.2, 1.9, 1], [F + 0.2, 1.9, 1], [F + 0.3, 1.9, 1], [F + 0.3, 1.9, 1], [F + 0.3, 1.06, 0]];
const concrete = async (kit) => lit(new MeshStandardMaterial({ map: await kit.texture('city/concrete_d.webp'), normalMap: await kit.texture('city/concrete_n.webp', { srgb: false }), roughness: 0.75, color: 0xc4c8d0 }), 'barrier', {
  fPars: NOISE,
  fColor: `float bh = vMapUv.y, seam = smoothstep(0.012, 0.0, abs(fract(vMapUv.x) - 0.5) - 0.488); diffuseColor.rgb *= (0.65 + 0.45 * vnoise(vW.xz * 0.9 + vW.y * 2.0)) * mix(0.45, 1.0, smoothstep(0.0, 0.35, bh)) * mix(1.0, 0.45, 1.0 - seam);`,
  fEmissive: 'float strip = smoothstep(0.012, 0.0, abs(vMapUv.y - 0.90) - 0.022) * step(0.06, fract(vMapUv.x)) * step(fract(vMapUv.x), 0.94); totalEmissiveRadiance += strip * vec3(1.0, 0.62, 0.26) * 1.9;',
});

export const barriers = {
  at(kit, i, side) {
    let c = 0; for (let k = -10; k <= 10; k++) c += kit.P[(i + k + kit.COUNT) % kit.COUNT].curvature / 21;
    return c * side < -0.0062 ? 'chevron' : 'lit';
  },
  types: {
    lit: { profiles: [PROFILE], uLength: 3, material: concrete },
    // One mesh, two looks: the board starts at 1.06 m, above the concrete.
    chevron: {
      profiles: [PROFILE.map(([l, y]) => [l, y, y]), BOARD.map(([l, y, v]) => [l, y, v + 2])], uLength: 3,
      material: async (kit) => { const m = await concrete(kit); return lit(m, 'chevron', {
        fPars: NOISE,
        fColor: `float board = step(1.99, vMapUv.y), bh = vMapUv.y; diffuseColor.rgb *= (0.65 + 0.45 * vnoise(vW.xz * 0.9 + vW.y * 2.0)) * mix(0.45, 1.0, smoothstep(0.0, 0.35, bh)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.02), board);`,
        fEmissive: `float cy = vMapUv.y - 2.0, cx = fract(vMapUv.x * 2.0 - abs(cy - 0.5) * 0.62 * -1.0 - 0.0), cw = fwidth(cx) * 0.8 + 0.01, arrow = smoothstep(0.30 - cw, 0.30 + cw, cx) * (1.0 - smoothstep(0.66 - cw, 0.66 + cw, cx)) * step(0.1, cy) * step(cy, 0.9);
          float run = 0.55 + 0.45 * smoothstep(0.4, 1.0, fract(floor(vMapUv.x * 2.0) / 8.0 - uTime * 0.9)); arrow = mix(arrow, 0.29, smoothstep(0.25, 0.7, cw));
          totalEmissiveRadiance += board * arrow * run * vec3(2.1, 0.13, 0.03);
          float strip = (1.0 - board) * smoothstep(0.012, 0.0, abs(vMapUv.y - 0.90) - 0.022); totalEmissiveRadiance += strip * vec3(1.0, 0.62, 0.26) * 1.9;` }); },
    },
  },
};
