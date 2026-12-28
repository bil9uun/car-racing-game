// Low-sun lighting shared by everything on the steppe. Compass: +Z is north, +X is west, so the evening sun stands in the west-south-west.

/** Azimuth and height match the sun baked into sky.hdr. */
export const SUN = { dir: [0.9156, 0.2241, -0.3333], color: 0xffd8aa, intensity: 4.8 };

/** Horizon haze towards a world direction (GLSL expression): golden below the sun, blue away from it. */
export const haze = (dir) => `mix(vec3(0.38, 0.45, 0.59), vec3(1.05, 0.84, 0.56), pow(clamp(0.5 + 0.5 * dot(normalize((${dir}).xz), vec2(0.9397, -0.3420)), 0.0, 1.0), 3.5))`;

/** For a colour hook: the scene fog takes the haze colour of its direction. */
export const HAZE_FOG = `
  vec3 stHaze = ${haze('vW - cameraPosition')};
  #undef fogColor
  #define fogColor stHaze
`;

/**
 * For a colour hook: a field of upright blades catches a low sun far better than a flat Lambert surface, and glows when seen against it.
 * facing: how much the slope of the ground counts. Works for Lambert and Standard materials.
 */
export const grassLight = ({ facing = 0.95, base = 0.34, glow = '1.0' } = {}) => `
  #undef RE_Direct
  #define RE_Direct(L, P, N, V, C, M, R) { \\
    float stSlope = clamp(${base.toFixed(2)} + ${facing.toFixed(2)} * dot(normalize((vec4(N, 0.0) * viewMatrix).xyz), vec3(${SUN.dir.join(', ')})), 0.0, 1.0); \\
    vec3 stBack = vec3(1.0) * pow(saturate(dot(-V, L.direction)), 2.5) * 0.85 * ${glow}; \\
    R.directDiffuse += L.color * (stSlope * BRDF_Lambert(M.diffuseColor) + stSlope * stBack * BRDF_Lambert(sqrt(M.diffuseColor) * M.diffuseColor * vec3(1.7, 1.65, 1.35))); }
`;
