// Dents on screen: the vertex shader pushes the body in where src/physics/damage.js says it was hit. The same code serves the racing cars and the instanced city traffic.
import { Matrix4, MeshDepthMaterial, Vector2, Vector4 } from 'three';

/** crush(p, a, b, h): p in car space, a and b the eight zones, h half width and half length. Returns the shift in xyz and in w how near and how bad the damage is. */
export const CRUSH = /* glsl */ `
  float crushHash(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
  float crushNoise(vec3 p) {
    vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(crushHash(i), crushHash(i + vec3(1, 0, 0)), f.x), mix(crushHash(i + vec3(0, 1, 0)), crushHash(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(crushHash(i + vec3(0, 0, 1)), crushHash(i + vec3(1, 0, 1)), f.x), mix(crushHash(i + vec3(0, 1, 1)), crushHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }
  vec4 crush(vec3 p, vec4 a, vec4 b, vec2 h) {
    vec4 sum = vec4(0.0);
    float fold = crushNoise(p * 4.5 + 20.0), buckle = crushNoise(vec3(p.x * 2.0, 3.0, p.z * 5.0) + 40.0);
    for (int i = 0; i < 8; i++) {
      float d = i < 4 ? a[i] : b[i - 4];
      if (d <= 0.0) continue;
      float t = float(i) * 0.785398;
      vec2 c = clamp(vec2(sin(t), cos(t)) * 1.5, -1.0, 1.0), q = p.xz - c * h;
      bool flank = i == 2 || i == 6;
      float w = d * exp(-dot(q, q) / 0.72) * (flank ? 1.0 - 0.8 * smoothstep(0.85, 1.3, p.y) : 1.0);
      sum.xz -= (flank ? vec2(c.x * 0.2, 0.0) : vec2(c.x * 0.1, c.y * 0.3)) * w * (0.45 + 1.1 * fold);
      if (!flank) sum.y += w * 0.22 * (buckle - 0.4) * smoothstep(0.35, 0.8, p.y) * (1.0 - smoothstep(1.0, 1.4, p.y)); // the bonnet folds up
      sum.w += d * exp(-dot(q, q) / 2.6);
    }
    return sum;
  }
  /** Normal n of the surface at p after the shift. */
  vec3 crushNormal(vec3 p, vec3 n, vec3 shift, vec4 a, vec4 b, vec2 h) {
    vec3 t = normalize(cross(n, abs(n.y) < 0.9 ? vec3(0, 1, 0) : vec3(1, 0, 0))), s = cross(n, t);
    return normalize(cross(t * 0.03 + crush(p + t * 0.03, a, b, h).xyz - shift, s * 0.03 + crush(p + s * 0.03, a, b, h).xyz - shift));
  }`;
/** Where the skin is folded: dirt, long scratches down to the primer and a few bare patches. scar: 0..1. Goes in front of lights_physical_fragment. */
export const SCAR = /* glsl */ `
  float bare = smoothstep(0.7, 0.74, crushNoise(vCrushAt * vec3(4.0, 5.0, 4.0)) * 0.75 + crushNoise(vCrushAt * 31.0) * 0.25 + scar * 0.12);
  float scratch = smoothstep(0.74, 0.8, crushNoise(vCrushAt * vec3(5.0, 130.0, 5.0) + crushNoise(vCrushAt * 3.0) * 6.0)) * smoothstep(0.35, 0.6, crushNoise(vCrushAt * 5.0 + 9.0));
  diffuseColor.rgb *= 1.0 - scar * 0.35 * crushNoise(vCrushAt * 8.0);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.11, 0.112, 0.118), scar * max(bare, scratch * 0.8));
  roughnessFactor = mix(roughnessFactor, 0.55, scar * max(0.35, bare));`;
export const SCAR_AT = 'smoothstep(0.15, 0.7, vCrush.x)';

const PARS = `${CRUSH}
  varying vec2 vCrush; varying vec3 vCrushAt;`; // vCrush: how far this point was pushed, 0..1; damage around it
const VERTEX_PARS = `uniform vec4 crushA, crushB; uniform vec2 crushHalf; uniform mat4 crushRoot; ${PARS}`;
const MOVE = (normal) => /* glsl */ `
  vec3 crushMove = vec3(0.0); vCrush = vec2(0.0); vCrushAt = vec3(0.0);
  if (dot(crushA + crushB, vec4(1.0)) > 0.0) {
    mat4 toCar = crushRoot * modelMatrix; mat3 turn = mat3(toCar);
    vec3 at = (toCar * vec4(position, 1.0)).xyz; vec4 c = crush(at, crushA, crushB, crushHalf);
    ${normal ? 'if (dot(c.xyz, c.xyz) > 1e-7) objectNormal = normalize(crushNormal(at, normalize(turn * objectNormal), c.xyz, crushA, crushB, crushHalf) * turn);' : ''}
    crushMove = inverse(turn) * c.xyz; vCrush = vec2(min(1.0, length(c.xyz) / 0.3), c.w); vCrushAt = at;
  }`;
const LIGHTING = '#include <lights_physical_fragment>';
const FRAGMENT = {
  paint: [LIGHTING, `float scar = vCrush.x > 0.0 ? ${SCAR_AT} : 0.0;\n${SCAR}\n${LIGHTING}
    #ifdef USE_CLEARCOAT
      material.clearcoat *= 1.0 - scar * max(0.4, bare);
    #endif`],
  lamp: [LIGHTING, `{ float dead = smoothstep(0.5, 0.75, vCrush.y); totalEmissiveRadiance *= 1.0 - dead; diffuseColor.rgb *= 1.0 - 0.75 * dead; }\n${LIGHTING}`],
  // Cracks run along the borders of random cells, denser and wider where the damage is worse.
  glass: ['#include <color_fragment>', `#include <color_fragment>
    if (vCrush.y > 0.3) {
      vec3 cp = vCrushAt * 6.0 + (crushNoise(vCrushAt * 9.0) - 0.5) * 0.5, ci = floor(cp); float f1 = 9.0, f2 = 9.0;
      for (int x = -1; x < 2; x++) for (int y = -1; y < 2; y++) for (int z = -1; z < 2; z++) {
        vec3 g = ci + vec3(x, y, z); float d = distance(cp, g + vec3(crushHash(g), crushHash(g + 17.0), crushHash(g + 31.0)));
        if (d < f1) { f2 = f1; f1 = d; } else f2 = min(f2, d);
      }
      float bad = smoothstep(0.3, 0.8, vCrush.y + (crushNoise(vCrushAt * 2.5) - 0.5) * 0.5), line = 1.0 - smoothstep(0.0, 0.018 + 0.35 * fwidth(cp.x + cp.y + cp.z), f2 - f1);
      diffuseColor = mix(diffuseColor, vec4(0.62, 0.68, 0.7, 0.75), line * bad * 0.6);
    }`],
  plain: null,
};

/** Lets a material that belongs to one car show its dents. Call before the material is first drawn. */
function dentable(material, live, kind) {
  const before = material.onBeforeCompile, key = material.customProgramCacheKey;
  material.onBeforeCompile = function (shader, renderer) {
    before.call(this, shader, renderer);
    Object.assign(shader.uniforms, live);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${VERTEX_PARS}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${MOVE(true)}`).replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += crushMove;');
    if (FRAGMENT[kind]) shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${PARS}`).replace(...FRAGMENT[kind]);
  };
  material.customProgramCacheKey = function () { return `${key.call(this)}-dents-${kind}`; };
}

/** Dents for one car. body: everything that can bend; own: materials that already belong to this car alone; clone(material) copies a shared one. */
export function createDents(spec, root, body, own, clone) {
  const live = { crushA: { value: new Vector4() }, crushB: { value: new Vector4() }, crushHalf: { value: new Vector2(spec.width / 2, spec.length / 2) }, crushRoot: { value: new Matrix4() } };
  const mine = new Set(own), copies = new Map(), depth = new MeshDepthMaterial();
  depth.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, live);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${VERTEX_PARS}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${MOVE(false)}\ntransformed += crushMove;`);
  };
  depth.customProgramCacheKey = () => 'car-dents-depth';
  for (const o of body) {
    const src = o.material, { name } = src;
    if (!copies.has(src)) {
      const m = mine.has(src) ? src : clone(src);
      dentable(m, live, name.startsWith('paint') ? 'paint' : /light$/.test(name) ? 'lamp' : name === 'glass' || name === 'lens' ? 'glass' : 'plain');
      copies.set(src, m);
    }
    o.material = copies.get(src);
    if (o.castShadow) o.customDepthMaterial = depth;
  }
  return {
    /** Once per frame, after root has moved. */
    update(damage) {
      live.crushA.value.fromArray(damage); live.crushB.value.fromArray(damage, 4);
      root.updateMatrixWorld(); live.crushRoot.value.copy(root.matrixWorld).invert();
    },
    dispose() { depth.dispose(); for (const [src, m] of copies) if (m !== src) m.dispose(); },
  };
}
