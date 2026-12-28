// Ploughed winter asphalt, the W-beam rail with reflector posts, and the snow bank on the mountain side.
import { MeshStandardMaterial } from 'three';
import { NOISE, patch } from '../../lib.js';
import { box, cyl, paint } from '../../shapes.js';
import { GALLERY } from './land.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const F = 12.5; // barrier faces sit on the physics limit
export const ROAD = {
  surface: 'cold', kerb: null, specular: 0.35,
  paint: { color: [0.74, 0.75, 0.76], centre: 'double', centreColor: [0.72, 0.42, 0.04] },
  fPars: 'float gIn;',
  fColor: /* glsl */ `
    gIn = smoothstep(${GALLERY[0] - 5}.0, ${GALLERY[0] + 9}.0, s) * smoothstep(${GALLERY[1] + 5}.0, ${GALLERY[1] - 9}.0, s);
    // Dry salt haze everywhere, worn off in the wheel tracks; powder lies between and beside them.
    float lane = abs(al - 3.3), track = exp(-pow(lane - 0.85, 2.0) / 0.16), fine = vnoise(p * vec2(1.7, 9.0)) * 0.55 + vnoise(p * vec2(0.23, 3.1)) * 0.45;
    base = mix(base, vec3(0.34, 0.36, 0.39), 0.30 * (1.0 - track) * (0.55 + 0.7 * fine));
    float grain = dot(texture2D(map, vMapUv).rgb, vec3(0.33)) * 1.8 + dot(texture2D(map, vMapUv * 2.7).rgb, vec3(0.33)) * 1.2 - 0.5 + 0.3 * vnoise(p * vec2(5.0, 14.0)); // snow sits between the stones
    float powder = smoothstep(0.80, 1.25, fine + 0.30 * n1 - 0.26 + (0.42 - grain) * 0.6) * (1.0 - track) * (0.35 + 0.65 * smoothstep(0.35, 0.7, n3));
    powder = max(powder * 0.30, smoothstep(6.1, 7.9, al + n2 * 1.1 + fine * 0.9 - 0.4 + (0.5 - grain) * 0.8) * 0.86);
    powder *= 1.0 - 0.85 * gIn; base = mix(base, vec3(0.70, 0.74, 0.80), powder);
    base = mix(base, vec3(0.60, 0.64, 0.70), exp(-pow((al - 7.5) / 0.35, 2.0)) * 0.3 * fine);`,
  fRough: 'roughnessFactor = max(roughnessFactor, 0.62);',
  // Less sky light under the avalanche gallery; it comes in from the open left side.
  fOut: `if (gIn > 0.0) { outgoingLight -= reflectedLight.indirectDiffuse * (1.0 - mix(0.45, 0.85, smoothstep(-8.0, 11.0, lat))) * gIn;
    vec2 lamp = vec2((fract((s - ${GALLERY[0] + 6}.0) / 9.0 + 0.5) - 0.5) * 9.0, lat + 7.0); outgoingLight += diffuseColor.rgb * vec3(1.0, 0.72, 0.42) * 0.42 * exp(-dot(lamp, lamp) / 22.0) * gIn; }`,
};

const RAIL = [[F + 0.10, 0.42], [F + 0.02, 0.46], [F, 0.50], [F, 0.54], [F + 0.075, 0.60], [F + 0.075, 0.63], [F, 0.69], [F, 0.73], [F + 0.02, 0.77], [F + 0.10, 0.81]].map(([l, y]) => [l, y, y]);
const BANK = [[-0.55, -0.03], [-0.22, 0.05], [0.0, 0.18], [0.10, 0.46], [0.24, 0.70], [0.44, 0.92], [0.72, 1.08], [1.05, 1.17], [1.45, 1.18], [1.9, 1.08], [2.5, 0.84], [3.2, 0.5], [4.2, -0.2]].map(([l, y]) => [F + l, y, l]);
/** Lumpy snow. uv.y = metres behind the face, so displacement never reaches the road. */
export const snowMaterial = (uniforms) => patch(new MeshStandardMaterial({ roughness: 0.92 }), 'bank', {
  uniforms, vPars: NOISE + 'varying vec2 vB; varying vec3 vBN;',
  vBegin: `vB = uv; vBN = normal; float lump = vnoise(vec2(uv.x * 4.0 * 0.21, uv.y * 0.9)) * 0.7 + vnoise(vec2(uv.x * 4.0 * 0.62, uv.y * 1.7 + 9.0)) * 0.3, tall = vnoise(vec2(uv.x * 4.0 * 0.031, 5.0));
    float keep = smoothstep(0.0, 0.10, uv.y); transformed.y *= 1.0; transformed.y += keep * (lump - 0.45) * 0.75 + keep * (tall - 0.4) * 0.9 * smoothstep(4.2, 1.5, uv.y); transformed.xz -= normal.xz * step(uv.y, 1.0) * lump * 0.34;`,
  fPars: NOISE + 'uniform sampler2D snowN, packedN; varying vec2 vB; varying vec3 vBN; float gSnow = 1.0, gDist;',
  fColor: `gDist = length(vViewPosition); float g = vnoise(vec2(vB.x * 31.0, vW.y * 14.0)) * 0.5 + vnoise(vec2(vB.x * 8.0, vW.y * 6.0)) * 0.5, low = 1.0 - smoothstep(0.02, 0.55, vB.y + (g - 0.5) * 0.35);
    diffuseColor.rgb = mix(vec3(0.74, 0.767, 0.805) * (0.88 + 0.16 * g), vec3(0.46, 0.475, 0.50) * (0.86 + 0.28 * g), low * 0.45);`,
  fNormal: `{ float f = 1.0 - smoothstep(12.0, 90.0, gDist); vec2 q = vec2(vB.x * 4.0, vB.y + vW.y) * 0.45; vec3 a = texture2D(packedN, q).xyz - 0.5, b = texture2D(snowN, q * 0.31).xyz - 0.5;
    vec3 t = normalize(cross(vec3(0.0, 1.0, 0.0), normalize(vBN) + vec3(0.001))); normal = normalize(normal + (viewMatrix * vec4(t * (a.x * 1.3 + b.x * 1.2) + vec3(0.0, a.y * 1.3 + b.y * 1.2, 0.0), 0.0)).xyz * f); }`,
});
const metal = () => new MeshStandardMaterial({ color: 0xb9c0c6, metalness: 0.8, roughness: 0.45 });

export const barrierTypes = {
  concrete: { // the built-in shape in cold grey with a line of snow on top
    profiles: [[[F, 0, 0], [F, 0.08, 0], [F + 0.13, 0.33, 0], [F + 0.13, 0.33, 0], [F + 0.19, 1.0, 0.5], [F + 0.19, 1.0, 1], [F + 0.21, 1.05, 1], [F + 0.29, 1.075, 1], [F + 0.38, 1.05, 1], [F + 0.4, 1.0, 1], [F + 0.4, 1.0, 0], [F + 0.55, 0, 0]]],
    material: () => patch(new MeshStandardMaterial({ color: 0xa9adb0, roughness: 0.85 }), 'concrete-snow', { vPars: 'varying float vTop;', vBegin: 'vTop = uv.y;', fPars: NOISE + 'varying float vTop;',
      fColor: 'diffuseColor.rgb = mix(diffuseColor.rgb * (0.78 + 0.28 * vnoise(vW.xz * 0.8 + vW.y * 3.0)), vec3(0.79, 0.815, 0.85), smoothstep(0.7, 0.9, vTop));' }),
  },
  wbeam: {
    profiles: [RAIL, [[F + 0.12, 0.81, 0.81], [F + 0.12, 0.42, 0.42]], [[F - 0.02, 0.0, 0], [F + 0.10, 0.20, 0], [F + 0.35, 0.34, 0], [F + 0.7, 0.36, 0], [F + 1.2, 0.22, 0], [F + 1.9, -0.25, 0]]],
    // The third profile is the snow the plough pushed under the rail; both share one material, told apart by uv.y.
    material: () => patch(metal(), 'wbeam', {
      vPars: 'varying float vRail; varying vec2 vS;', vBegin: 'vRail = step(0.1, uv.y); vS = uv;', fPars: NOISE + 'varying float vRail; varying vec2 vS;',
      fColor: `float n = vnoise(vec2(vS.x * 9.0, vW.y * 7.0)); float cap = smoothstep(0.76, 0.80, vS.y + n * 0.03);
        diffuseColor.rgb = mix(vec3(0.78, 0.805, 0.84) * (0.92 + 0.12 * n), diffuseColor.rgb * (0.82 + 0.24 * n), vRail); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.81, 0.85), cap * vRail);
        float metalMask = vRail * (1.0 - cap);`,
      edit: (s) => { s.fragmentShader = s.fragmentShader.replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metalness * metalMask; roughnessFactor = mix(0.92, roughnessFactor, metalMask);'); },
    }),
    posts: { every: 2, lateral: F + 0.2, geometry: () => paint(box(0.10, 1.3, 0.14, 0, 0.15, 0), '#8d949a'), material: () => patch(new MeshStandardMaterial({ vertexColors: true, metalness: 0.5, roughness: 0.5 }), 'post') },
  },
  snowbank: { profiles: [BANK], uLength: 4, material: async (kit) => snowMaterial({ snowN: { value: await kit.texture('pass/snow_n.webp', { srgb: false }) }, packedN: { value: await kit.texture('pass/packed_n.webp', { srgb: false }) } }) },
};
/** Red-white reflector post, 1.05 m, and a tall orange snow pole. */
export const delineator = () => mergeGeometries([paint(box(0.11, 1.05, 0.06, 0, 0.52, 0), '#eef0f0'), paint(box(0.113, 0.26, 0.064, 0, 0.84, 0), '#d3180f'), paint(cyl(0.03, 0.03, 0.02, 0, 0.6, -0.035, 8, Math.PI / 2), '#e8a030'), paint(box(0.13, 0.05, 0.08, 0, 1.07, 0), '#dfe6ee')]);
export const snowPole = () => mergeGeometries([0, 1, 2, 3, 4, 5].map((i) => paint(cyl(0.028, 0.028, 0.45, 0, 0.22 + i * 0.45, 0, 6), i % 2 ? '#e8421a' : '#20242a')));
