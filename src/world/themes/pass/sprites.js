// Soft puffs: chimney smoke and snow blown off the ridges. One instanced draw without `transparent`, which would add passes to the AO.
import { AddEquation, BufferAttribute, CustomBlending, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial } from 'three';
import { NOISE, random, shared } from '../../lib.js';
import { eroded } from './land.js';

/** emitters: [{ from: [x, y, z], to: [dx, dy, dz], size: [start, end], count, life, alpha, color }]. Puffs travel from `from` along `to` during `life` seconds. */
export function createPuffs(kit, emitters) {
  const g = new InstancedBufferGeometry(), r = random(8), from = [], to = [], shape = [], color = []; let n = 0;
  for (const e of emitters) for (let i = 0; i < e.count; i++, n++) { from.push(...e.from, (i + r() * 0.6) / e.count); to.push(...e.to, e.life); shape.push(e.size[0], e.size[1], e.alpha, r()); color.push(...e.color); }
  g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  for (const [k, a, s] of [['from', from, 4], ['to', to, 4], ['shape', shape, 4], ['tint', color, 3]]) g.setAttribute(k, new InstancedBufferAttribute(new Float32Array(a), s));
  g.instanceCount = n;
  const m = new Mesh(g, new ShaderMaterial({
    depthWrite: false, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, uniforms: { uTime: shared.uTime, grain: shared.grain },
    vertexShader: /* glsl */ `
      attribute vec4 from, to, shape; attribute vec3 tint; uniform float uTime; varying vec2 vP; varying vec3 vC; varying float vA, vS;
      void main() {
        float t = fract(from.w + uTime / to.w), e = 1.0 - (1.0 - t) * (1.0 - t * 0.35); vP = position.xy; vC = tint; vS = shape.w * 40.0 + floor(from.w + uTime / to.w) * 3.7;
        vec3 p = from.xyz + to.xyz * vec3(e, t, e) + vec3(sin(vS + t * 5.0), sin(vS * 1.7 + t * 4.0) * 0.5, cos(vS * 2.3 + t * 4.0)) * mix(0.1, 0.9, t) * shape.y * 0.35;
        vA = shape.z * smoothstep(0.0, 0.025, t) * pow(1.0 - t, 1.6);
        vec4 mv = viewMatrix * vec4(p, 1.0); mv.xy += position.xy * mix(shape.x, shape.y, sqrt(t)); gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: NOISE + /* glsl */ `
      uniform float uTime; varying vec2 vP; varying vec3 vC; varying float vA, vS;
      void main() {
        float r = length(vP); vec2 q = vP * 2.2 + vS; float n = vnoise(q + uTime * 0.11) * 0.55 + vnoise(q * 2.3 - uTime * 0.13) * 0.3 + vnoise(q * 5.1) * 0.15;
        float a = vA * smoothstep(1.0, 0.1, r + (n - 0.5) * 0.9) * (0.35 + 0.9 * n); if (a < 0.004) discard;
        gl_FragColor = vec4(vC * (0.86 + 0.22 * vP.y + 0.2 * n) * a, a);
      }`,
  }));
  m.frustumCulled = false; m.renderOrder = 9; kit.root.add(m); // after the sky (8)
}

/** Snow banners on exposed crests, streaming with the wind. */
export function ridgePlumes(count = 34) {
  const r = random(41), list = [];
  for (let i = 0; i < 60000 && list.length < count; i++) {
    const a = r() * 6.283, rad = 1100 + r() * 2300, x = 470 + Math.sin(a) * rad, z = 10 + Math.cos(a) * rad, y = eroded(x, z); if (y < 430) continue;
    let ring = 0; for (let k = 0; k < 8; k++) ring += eroded(x + Math.cos(k * 0.785) * 70, z + Math.sin(k * 0.785) * 70) / 8;
    if (y - ring < 46 || list.some((e) => Math.hypot(e.from[0] - x, e.from[2] - z) < 170)) continue;
    const k = 0.7 + r() * 0.8; list.push({ from: [x, y - 2, z], to: [150 * k, 16 * k, 84 * k], size: [5 * k, 48 * k], count: 16, life: 13 + r() * 6, alpha: 0.5, color: [0.80, 0.86, 0.96] });
  }
  return list;
}
