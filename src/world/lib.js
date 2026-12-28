// Stateless helpers of the world module: textures, noise, and shader patches.
import { DataTexture, LinearFilter, Matrix4, NoColorSpace, RedFormat, RepeatWrapping, ShaderChunk, SRGBColorSpace, TextureLoader } from 'three';

export const url = (path) => import.meta.env.BASE_URL + path;

const loader = new TextureLoader();
/** 'name.webp' is a shared texture (textures/world/); 'steppe/name.webp' is a map's own. Prefer kit.texture(), which also frees it. */
export async function loadTexture(name, { srgb = true, repeat = true, anisotropy = 8 } = {}) {
  const t = await loader.loadAsync(url('textures/' + (name.includes('/') ? name : 'world/' + name)));
  t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
  if (repeat) t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = anisotropy;
  return t;
}

export const random = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const hash = (x, y) => {
  let n = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};
const hashText = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = (Math.imul(h, 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(36); };
export const noise = (x, y) => {
  const a = Math.floor(x), b = Math.floor(y), u = x - a, v = y - b, s = u * u * (3 - 2 * u), t = v * v * (3 - 2 * v);
  return (hash(a, b) * (1 - s) + hash(a + 1, b) * s) * (1 - t) + (hash(a, b + 1) * (1 - s) + hash(a + 1, b + 1) * s) * t;
};
export const fbm = (x, y, octaves) => {
  let sum = 0, a = 0.5;
  for (let i = 0; i < octaves; i++) { sum += a * noise(x, y); x = x * 2.03 + 17; y = y * 2.03 + 31; a *= 0.5; }
  return sum;
};
export const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const mix = (a, b, t) => a + (b - a) * t;

export const white = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); white.needsUpdate = true;
const grain = new DataTexture(new Uint8Array(256 * 256).map(((r) => () => r() * 256)(random(3))), 256, 256, RedFormat);
grain.wrapS = grain.wrapT = RepeatWrapping; grain.minFilter = grain.magFilter = LinearFilter; grain.needsUpdate = true;
/** Uniforms shared by every patched material. farSun: static whole-track sun visibility, used outside the live shadow frustum. */
export const shared = {
  uTime: { value: 0 },
  uTraffic: { value: 0 }, // race time, for the traffic lights
  grain: { value: grain },
  farSun: { value: white },
  farSunM: { value: new Matrix4() },
};

const FAR_SUN = /* glsl */ `
uniform sampler2D farSun; uniform mat4 farSunM; uniform float uTime; varying vec3 vW;
float farSunAt(vec4 nearCoord) {
  vec3 n = abs(nearCoord.xyz / nearCoord.w - 0.5) * 2.0;
  float k = smoothstep(0.86, 0.98, max(n.x, n.y));
  if (k <= 0.0) return 1.0;
  vec3 c = (farSunM * vec4(vW, 1.0)).xyz;
  if (any(lessThan(c.xy, vec2(0.0))) || any(greaterThan(c.xy, vec2(1.0)))) return 1.0;
  float a = 6.2832 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float s = 0.0;
  for (int i = 0; i < 5; i++) {
    a += 2.4;
    s += step(c.z - 0.0012, texture2D(farSun, c.xy + vec2(cos(a), sin(a)) * (0.35 + 0.33 * float(i)) / 4096.0).r);
  }
  return mix(1.0, s * 0.2, k);
}`;

/**
 * Extends a built-in material: world position varying vW, far sun shadows, and optional GLSL.
 * vPars/vBegin (after begin_vertex, edits `transformed`), fPars/fColor (edits diffuseColor),
 * fRough (edits roughnessFactor), fNormal (edits normal), fEmissive (edits totalEmissiveRadiance), fOut (edits outgoingLight).
 * edit(shader) may change anything else; it must not close over values that vary under the same name.
 */
export function patch(material, name, { uniforms = {}, vPars = '', vNormal = '', vBegin = '', fPars = '', fColor = '', fRough = '', fNormal = '', fEmissive = '', fOut = '', edit } = {}) {
  const key = 'world-' + name + hashText([vPars, vNormal, vBegin, fPars, fColor, fRough, fNormal, fEmissive, fOut, edit].join('|'));
  material.customProgramCacheKey = () => key;
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime; varying vec3 vW;\n' + vPars)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + vNormal)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + vBegin)
      .replace('#include <project_vertex>', `#include <project_vertex>
        { vec4 wp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wp = instanceMatrix * wp;
        #endif
        vW = (modelMatrix * wp).xyz; }`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FAR_SUN + fPars)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + fColor)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + fRough)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + fNormal)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + fEmissive)
      .replace('#include <opaque_fragment>', fOut + '\n#include <opaque_fragment>')
      .replace('#include <lights_fragment_begin>', LIGHTS);
    edit?.(s);
  };
  return material;
}
const LIGHTS = ShaderChunk.lights_fragment_begin.replace(
  /(getShadow\( directionalShadowMap\[ i \].*?: 1\.0;)/, '$1\n directLight.color *= receiveShadow ? farSunAt(vDirectionalShadowCoord[ i ]) : 1.0;');
if (LIGHTS === ShaderChunk.lights_fragment_begin) console.warn('world: shadow chunk changed, far shadows are off');

/** GLSL value noise shared by several materials. */
export const NOISE = /* glsl */ `
uniform sampler2D grain;
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return texture2D(grain, (i + f + 0.5) / 256.0).r; }
`;
