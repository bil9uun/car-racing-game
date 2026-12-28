// Snow and rock shading shared by the ground, the far mountains, the cliffs and the snow banks.
import { NOISE } from '../../lib.js';
import { C, SIZE } from './land.js';

export const TEXTURES = {
  relief: ['pass/relief.webp', { srgb: false, repeat: false }], light: ['pass/light.webp', { srgb: false, repeat: false }],
  rockD: ['pass/rock_d.webp'], rockN: ['pass/rock_n.webp', { srgb: false }], cragD: ['pass/crag_d.webp'], cragN: ['pass/crag_n.webp', { srgb: false }], snowN: ['pass/snow_n.webp', { srgb: false }], packedN: ['pass/packed_n.webp', { srgb: false }],
};
/** The same textures as patch() uniforms, loaded once per world. */
export async function snowUniforms(kit) {
  const u = {}; await Promise.all(Object.entries(TEXTURES).map(async ([k, [file, options]]) => { u[k] = { value: await kit.texture(file, options) }; }));
  return u;
}
export const SAMPLERS = Object.keys(TEXTURES).map((k) => `uniform sampler2D ${k};\n`).join('');

/** gSun and gSky are the baked mountain shadow and sky occlusion; the macro feeds gSun into the light loop of patch(). */
export const SNOW_PARS = /* glsl */ `
  float gSun = 1.0, gSky = 1.0, gSnow = 1.0, gDist; vec3 gN;
  float sunAt(vec4 c) { return gSun * farSunAt(c); }
  #define farSunAt sunAt
  vec2 landUv(vec2 gp) { vec2 u = (gp - vec2(${C.x.toFixed(1)}, ${C.z.toFixed(1)})) / ${SIZE.toFixed(1)} + 0.5; return vec2(u.x, 1.0 - u.y); }
  vec3 triplanar(sampler2D t, vec3 p, vec3 w) { return texture2D(t, p.zy).rgb * w.x + texture2D(t, p.xz).rgb * w.y + texture2D(t, p.xy).rgb * w.z; }
  vec3 blendW(vec3 n) { vec3 w = pow(abs(n), vec3(4.0)); return w / (w.x + w.y + w.z); }
  /** Layered grey rock, coarse to fine; the fine scales fade with distance. */
  vec3 rockColor(vec3 p, vec3 n) {
    vec3 w = blendW(n), a = triplanar(rockD, p / 46.0, w);
    vec3 c = gDist < 900.0 ? mix(triplanar(cragD, p / 7.5, w), a, smoothstep(200.0, 900.0, gDist)) : a;
    float strata = 0.8 + 0.4 * vnoise(vec2(p.y * 0.21 + vnoise(p.xz * 0.02) * 6.0, 3.0));
    c *= mix(vec3(1.0), a * 3.6, 0.55) * strata * 0.80; return mix(vec3(dot(c, vec3(0.33))), c, 0.45) * vec3(1.0, 1.0, 0.97);
  }
  vec3 snowColor(vec2 p) { vec2 q = vec2(dot(p, vec2(0.87, 0.5)) * 0.045, dot(p, vec2(-0.5, 0.87)) * 0.22) + vnoise(p * 0.05) * 1.2; // streaks along the wind
    return vec3(0.75, 0.778, 0.82) * (0.82 + 0.15 * vnoise(q) + 0.07 * vnoise(q * 3.1) + 0.05 * vnoise(p * 0.03)); }
`;
/** Tiny crystals that flash as the camera moves. Only in sunlight, only near the lens. */
export const SPARKLE = /* glsl */ `
  { float fade = gSnow * (1.0 - smoothstep(6.0, 26.0, gDist));
    if (fade > 0.0) { vec2 q = vW.xz * 46.0 + vW.y * 31.0, id = floor(q); float r = h21(id), f = fract(r * 57.0 + dot(normalize(cameraPosition - vW), vec3(9.0, 13.0, 7.0)) * 2.2);
      outgoingLight += reflectedLight.directDiffuse * step(0.965, r) * smoothstep(0.90, 1.0, f) * smoothstep(0.5, 0.1, length(fract(q) - 0.5)) * 4.5 * fade; } }
`;
export const SKY = 'outgoingLight -= reflectedLight.indirectDiffuse * (1.0 - gSky);\n';

/** Mountain surface from the relief maps: sets gN (world), gSnow, gSun, gSky and `surf`. Needs `gp`, `meshN` and `k` = weight of the baked relief. */
export const ALPINE = /* glsl */ `
  gDist = length(vViewPosition);
  vec2 lu = landUv(gp); vec4 rl = texture2D(relief, lu); vec3 li = texture2D(light, lu).rgb;
  vec3 rn = vec3(rl.r * 2.0 - 1.0, 0.0, rl.g * 2.0 - 1.0); rn.y = sqrt(max(0.02, 1.0 - dot(rn.xz, rn.xz)));
  gN = normalize(mix(meshN, rn, k)); gSun = mix(1.0, li.r, k); gSky = mix(1.0, 0.25 + 0.75 * li.g, k);
  float hollow = (rl.b - 0.5) * 2.0 * k;
  float nz = vnoise(gp * 0.021) * 0.4 + vnoise(gp * 0.083 + vW.y * 0.05) * 0.35 + vnoise(gp * 0.37 + vW.y * 0.31) * 0.25;
  gSnow = smoothstep(0.54, 0.66, gN.y + (nz - 0.5) * 0.42 - hollow * 0.10 + 0.05 * smoothstep(300.0, 900.0, vW.y));
  vec3 surf = snowColor(gp);
  if (gSnow < 0.995) { // most of the ground is plain snow and skips the rock textures
    vec3 rock = rockColor(vW, gN); gSnow = max(gSnow, smoothstep(0.42, 0.6, gN.y) * smoothstep(0.10, 0.045, dot(rock, vec3(0.33))) * 0.9); // snow caught in the cracks
    surf = mix(rock, surf, gSnow);
  }
  // Distant conifer forest below the tree line; near the road real trees take over.
  float wood = smoothstep(0.62, 0.74, gN.y + (nz - 0.5) * 0.2) * smoothstep(330.0, 190.0, vW.y + (nz - 0.5) * 260.0) * smoothstep(0.44, 0.56, vnoise(gp * 0.0061) * 0.7 + vnoise(gp * 0.027 + 9.0) * 0.3) * smoothstep(900.0, 1700.0, gDist);
  surf = mix(surf, vec3(0.12, 0.15, 0.165) * (0.55 + 0.9 * vnoise(gp * 0.16)), wood * 0.86); gSnow *= 1.0 - wood;
`;
export const PARS = NOISE + SAMPLERS + SNOW_PARS;
/** World-space bump added to the view-space normal. */
export const BUMP = /* glsl */ `
  { float near = 1.0 - smoothstep(12.0, 95.0, gDist), mid = 1.0 - smoothstep(60.0, 420.0, gDist);
    vec3 b = vec3(0.0);
    vec3 a1 = texture2D(snowN, vW.xz * 0.21).xyz - 0.5, a2 = texture2D(snowN, vec2(-vW.z, vW.x) * 0.037).xyz - 0.5; b += vec3(a1.x, 0.0, -a1.y) * 0.75 * near * gSnow + vec3(a2.y, 0.0, a2.x) * 0.6 * mid * gSnow;
    // Wind-packed waves, readable from the road at 30 to 300 m.
    { vec2 q = vec2(dot(vW.xz, vec2(0.87, 0.5)) * 0.10, dot(vW.xz, vec2(-0.5, 0.87)) * 0.028); q += vnoise(vW.xz * 0.03) * 1.5; float h0 = vnoise(q) + 0.45 * vnoise(q * 2.7 + 5.0);
      vec2 dh = vec2(vnoise(q + vec2(0.25, 0.0)) + 0.45 * vnoise((q + vec2(0.25, 0.0)) * 2.7 + 5.0) - h0, vnoise(q + vec2(0.0, 0.25)) + 0.45 * vnoise((q + vec2(0.0, 0.25)) * 2.7 + 5.0) - h0);
      b.xz -= (vec2(0.87, 0.5) * dh.x + vec2(-0.5, 0.87) * dh.y * 0.4) * 0.42 * gSnow * (1.0 - smoothstep(250.0, 900.0, gDist)); }
    if (gSnow < 0.99) { vec3 w = blendW(gN); vec3 r1 = texture2D(rockN, vW.zy / 7.5).xyz - 0.5, r2 = texture2D(rockN, vW.xz / 7.5).xyz - 0.5, r3 = texture2D(rockN, vW.xy / 7.5).xyz - 0.5;
      vec3 m1 = texture2D(rockN, vW.zy / 61.0).xyz - 0.5, m3 = texture2D(rockN, vW.xy / 61.0).xyz - 0.5;
      b += ((vec3(0.0, r1.y, r1.x) * w.x + vec3(r2.x, 0.0, -r2.y) * w.y + vec3(r3.x, r3.y, 0.0) * w.z) * 1.5 * mid + (vec3(0.0, m1.y, m1.x) * w.x + vec3(m3.x, m3.y, 0.0) * w.z) * 1.5) * (1.0 - gSnow); }
    normal = normalize((viewMatrix * vec4(normalize(gN + b), 0.0)).xyz); }
`;
