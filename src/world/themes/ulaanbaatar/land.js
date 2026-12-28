// The valley of the Tuul with its real mountains: heights made by relief.mjs, and the light of a summer evening on everything.
import { url } from '../../lib.js';

const N = 240, CELL = 60, X0 = -N * CELL / 2, Z0 = -300 - N * CELL / 2; // as in relief.mjs
let grid = null;
export async function loadRelief() {
  const r = await fetch(url('textures/ulaanbaatar/relief.bin')); if (!r.ok) throw new Error(`relief.bin: ${r.status}`);
  grid = new Int16Array(await r.arrayBuffer());
}
/** Metres above the start line at x (west), z (north). */
export function relief(x, z) {
  const u = Math.max(0, Math.min(N - 1.001, (x - X0) / CELL)), v = Math.max(0, Math.min(N - 1.001, (z - Z0) / CELL)), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * N + i;
  return ((grid[k] * (1 - a) + grid[k + 1] * a) * (1 - b) + (grid[k + N] * (1 - a) + grid[k + N + 1] * a) * b) / 10;
}

/** Azimuth and height match the sun baked into the steppe sky: west-south-west, 13 degrees up. */
export const SUN = { dir: [0.9156, 0.2241, -0.3333], color: 0xffcf9a, intensity: 4.3 };
/** Horizon haze towards a world direction (GLSL): gold below the sun, blue-grey city smoke away from it. */
export const haze = (dir) => `mix(vec3(0.42, 0.45, 0.55), vec3(1.10, 0.82, 0.52), pow(clamp(0.5 + 0.5 * dot(normalize((${dir}).xz), vec2(0.9397, -0.3420)), 0.0, 1.0), 3.0))`;
/** For a colour hook: the scene fog takes the haze colour of its direction. */
export const HAZE_FOG = `
  vec3 ubHaze = ${haze('vW - cameraPosition')};
  #undef fogColor
  #define fogColor ubHaze
`;
/** Dirt of a road in the dry steppe, the same on the road mesh and on the ground mesh beside it. worn(p, c): p = world x, z; c = asphalt colour. */
export const WEAR = /* glsl */ `
  vec3 worn(vec2 p, vec3 c) {
    vec2 q = p + 3.0 * vec2(vnoise(p * 0.11), vnoise(p * 0.11 + 40.0)); // bent grid for cracks and patches
    float px = length(fwidth(p)), near = 1.0 - smoothstep(0.03, 0.16, px);
    vec2 cell = floor(q / vec2(9.0, 7.0)), f = fract(q / vec2(9.0, 7.0)); float r = h21(cell + 3.0);
    vec2 a = smoothstep(vec2(0.1), vec2(0.115), f) * (1.0 - smoothstep(vec2(0.4 + 0.45 * r), vec2(0.415 + 0.45 * r), f)); float patchy = a.x * a.y * step(0.8, h21(cell));
    c *= mix(1.0, 0.68 + 0.5 * r, patchy);
    float weak = smoothstep(0.5, 0.72, vnoise(p * 0.045 + 11.0)) * near;
    if (weak > 0.0) { // cracks: the borders of irregular cells, broken here and there
      vec2 v = p * 0.55 + 0.5 * vec2(vnoise(p * 1.3), vnoise(p * 1.3 + 9.0)), base = floor(v); float d1 = 9.0, d2 = 9.0;
      for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) { vec2 o = base + vec2(float(i), float(j)); float d = length(o + 0.9 * vec2(h21(o), h21(o + 5.0)) - v); if (d < d1) { d2 = d1; d1 = d; } else d2 = min(d2, d); }
      c *= 1.0 - 0.62 * weak * smoothstep(0.35, 0.6, vnoise(p * 0.5 + 31.0)) * (1.0 - smoothstep(0.006, 0.022 + px * 0.6, d2 - d1));
    }
    c = mix(c, vec3(0.03, 0.03, 0.032), 0.4 * smoothstep(0.7, 0.85, vnoise(p * 1.1 + 21.0)) * smoothstep(0.55, 0.75, vnoise(p * 0.13 + 5.0))); // oil
    return mix(c, vec3(0.25, 0.215, 0.17), 0.3 * smoothstep(0.35, 0.8, vnoise(p * 0.09 + 60.0) * 0.6 + vnoise(p * 0.7) * 0.4)); // dust
  }
`;
