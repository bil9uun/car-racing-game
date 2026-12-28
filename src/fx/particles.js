// Instanced particle pools. Attributes are written once at spawn; motion, growth and fade run in the vertex shader.
import {
  AdditiveBlending, Color, DataTexture, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry,
  LinearFilter, LinearMipmapLinearFilter, Mesh, NormalBlending, PlaneGeometry, ShaderMaterial, UniformsLib,
  UniformsUtils, Vector3,
} from 'three';
import { ringUploader } from './ring.js';

/** fbm puff: R = density, GB = normal of the density "dome". */
function puffTexture(size = 128) {
  const hash = (x, y) => { const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return h - Math.floor(h); };
  const noise = (x, y) => {
    const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
    return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b;
  };
  const d = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let f = 0;
    for (let o = 0, amp = 0.5, fr = 4; o < 5; o++, amp *= 0.55, fr *= 2.1) f += amp * noise((x / size) * fr + o * 17, (y / size) * fr + o * 31);
    const dx = (x / size) * 2 - 1, dy = (y / size) * 2 - 1;
    const r = Math.hypot(dx, dy) + (f - 0.5) * 0.9; // ragged outline
    const fall = Math.max(0, 1 - r * r * 1.15);
    d[y * size + x] = Math.min(1, fall * fall * (0.25 + 1.6 * f * f)) * Math.max(0, Math.min(1, (1 - Math.hypot(dx, dy)) * 4));
  }
  const data = new Uint8Array(size * size * 4);
  const at = (x, y) => d[Math.max(0, Math.min(size - 1, y)) * size + Math.max(0, Math.min(size - 1, x))];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const nx = (at(x - 4, y) - at(x + 4, y)) * 2.2 + (x / size - 0.5) * 1.2;
    const ny = (at(x, y - 4) - at(x, y + 4)) * 2.2 + (y / size - 0.5) * 1.2;
    data.set([at(x, y) * 255, Math.max(0, Math.min(255, 128 + nx * 127)), Math.max(0, Math.min(255, 128 + ny * 127)), 255], (y * size + x) * 4);
  }
  const t = new DataTexture(data, size, size);
  t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

const OUTPUT = /* glsl */ `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>`;

const COMMON_VERT = /* glsl */ `
  uniform float uTime;
  attribute vec4 aPos;   // spawn xyz, ground height
  attribute vec4 aVel;   // velocity xyz, seed
  attribute vec4 aLife;  // birth, life, start size, end size
  attribute vec4 aColor;
  attribute float aRise; // climb of the road under the particle, per unit of horizontal travel factor
  varying vec2 vUv;
  varying vec4 vColor;
  #include <fog_pars_vertex>
  #define CULL gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return;`;

const SMOKE_VERT = /* glsl */ `${COMMON_VERT}
  uniform vec3 uWind;
  varying vec3 vWorld;
  varying vec2 vRot;
  varying float vGround, vAge, vSize, vDist;
  void main() {
    float t = uTime - aLife.x, age = t / aLife.y, seed = aVel.w;
    if (age < 0.0 || age >= 1.0) { CULL }
    float drag = 1.8, travel = (1.0 - exp(-drag * t)) / drag;
    vec3 c = aPos.xyz + aVel.xyz * travel + uWind * (t - travel);
    c.y += t * (0.18 + 0.25 * seed) + aRise * travel;
    c.x += sin(t * 2.1 + seed * 40.0) * 0.18 * t; c.z += cos(t * 1.7 + seed * 23.0) * 0.18 * t;
    float size = mix(aLife.z, aLife.w, 1.0 - exp(-t * 1.3));
    float a = seed * 6.283 + t * (seed - 0.5) * 1.1;
    vRot = vec2(cos(a), sin(a));
    vec2 corner = mat2(vRot.x, vRot.y, -vRot.y, vRot.x) * position.xy;
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    vec3 world = c + (right * corner.x + up * corner.y) * size;
    vWorld = world; vGround = aPos.w + aRise * travel; vAge = age; vSize = size; vColor = aColor; vUv = uv;
    vec4 mvPosition = viewMatrix * vec4(world, 1.0);
    vDist = -(viewMatrix * vec4(c, 1.0)).z;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }`;

const SMOKE_FRAG = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec3 uSunDir, uSunColor, uAmbient;
  varying vec2 vUv, vRot;
  varying vec4 vColor;
  varying vec3 vWorld;
  varying float vGround, vAge, vSize, vDist;
  #include <common>
  #include <fog_pars_fragment>
  void main() {
    vec3 tex = texture2D(uMap, vUv).rgb;
    float alpha = tex.r * vColor.a;
    alpha *= smoothstep(0.0, 0.07, vAge) * pow(1.0 - vAge, 1.5);
    alpha *= smoothstep(-0.05, 0.15 + vSize * 0.22, vWorld.y - vGround); // no hard cut into the road
    alpha *= smoothstep(0.6, 1.2 + vSize * 0.5, vDist);                        // never a wall in front of the lens
    if (alpha < 0.004) discard;
    vec2 n = mat2(vRot.x, vRot.y, -vRot.y, vRot.x) * (tex.gb * 2.0 - 1.0);
    vec3 normal = normalize(vec3(n, sqrt(max(0.1, 1.0 - dot(n, n)))));
    vec3 lightView = normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz);
    float wrap = clamp(dot(normal, lightView) * 0.6 + 0.4, 0.0, 1.0);
    float back = pow(max(dot(normalize(vWorld - cameraPosition), uSunDir), 0.0), 5.0);
    vec3 light = uAmbient * (0.85 + 0.15 * normal.y) + uSunColor * (wrap * 0.7 + back * (1.0 - tex.r * 0.6) * 1.2);
    gl_FragColor = vec4(vColor.rgb * light, alpha);
    ${OUTPUT}
  }`;

// Ballistic particles: sparks are stretched along their velocity, clods are small tumbling chips.
const DEBRIS_VERT = /* glsl */ `${COMMON_VERT}
  uniform float uStretch;
  void main() {
    float t = uTime - aLife.x, age = t / aLife.y, seed = aVel.w;
    if (age < 0.0 || age >= 1.0) { CULL }
    vec3 c = aPos.xyz + aVel.xyz * t; c.y += aRise * t - 4.9 * t * t;
    float ground = aPos.w + aRise * t;
    vec3 v = aVel.xyz; v.y -= 9.8 * t;
    if (c.y < ground) { c.y = ground + (ground - c.y) * 0.3; v.y = -v.y * 0.3; } // one soft bounce
    vec4 mvPosition = viewMatrix * vec4(c, 1.0);
    float size = aLife.z;
    if (uStretch > 0.0) {
      vec2 dir = (viewMatrix * vec4(v, 0.0)).xy;
      float len = length(dir);
      dir = len > 0.001 ? dir / len : vec2(1.0, 0.0);
      float stretch = max(size, len * uStretch);
      mvPosition.xy += dir * position.x * stretch + vec2(-dir.y, dir.x) * position.y * size;
    } else {
      float a = seed * 6.283 + t * (seed - 0.5) * 30.0;
      mvPosition.xy += mat2(cos(a), sin(a), -sin(a), cos(a)) * (position.xy * vec2(1.0, 0.45 + seed)) * size;
    }
    vUv = uv; vColor = vec4(aColor.rgb, aColor.a * (1.0 - age * age));
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }`;

const DEBRIS_FRAG = /* glsl */ `
  uniform vec3 uSunColor, uAmbient;
  uniform float uStretch;
  varying vec2 vUv;
  varying vec4 vColor;
  #include <common>
  #include <fog_pars_fragment>
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float shape = uStretch > 0.0 ? (1.0 - p.y * p.y) * smoothstep(1.0, 0.2, abs(p.x)) : step(abs(p.x) + abs(p.y) * 0.7, 1.0);
    float alpha = shape * vColor.a;
    if (alpha < 0.02) discard;
    vec3 col = uStretch > 0.0 ? vColor.rgb : vColor.rgb * (uAmbient + uSunColor * 0.45);
    gl_FragColor = vec4(col, alpha);
    ${OUTPUT}
  }`;

// Cherry petals: lifted off the road, swirling in the wake, flipping as they sink back.
const PETAL_VERT = /* glsl */ `${COMMON_VERT}
  varying float vFace;
  void main() {
    float t = uTime - aLife.x, age = t / aLife.y, seed = aVel.w;
    if (age < 0.0 || age >= 1.0) { CULL }
    float drag = 1.3, travel = (1.0 - exp(-drag * t)) / drag;
    vec3 c = aPos.xyz + aVel.xyz * travel;
    float spin = seed * 6.283 + t * (4.0 + 4.0 * seed) * (seed > 0.5 ? 1.0 : -1.0);
    float radius = 0.55 * (1.0 - exp(-t * 3.0));
    c.x += cos(spin) * radius; c.z += sin(spin) * radius;
    c.y += sin(spin * 1.3) * radius * 0.5 - 0.45 * t * t + aRise * travel;
    c.y = max(c.y, aPos.w + aRise * travel + 0.02);
    float flip = cos(t * (7.0 + 9.0 * seed) + seed * 20.0), a = spin * 0.7;
    vec4 mvPosition = viewMatrix * vec4(c, 1.0);
    mvPosition.xy += mat2(cos(a), sin(a), -sin(a), cos(a)) * (position.xy * vec2(1.0, 0.25 + 0.75 * abs(flip))) * aLife.z;
    vFace = abs(flip);
    vUv = uv; vColor = vec4(aColor.rgb, aColor.a * smoothstep(0.0, 0.08, age) * (1.0 - smoothstep(0.7, 1.0, age)));
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }`;

const PETAL_FRAG = /* glsl */ `
  uniform vec3 uSunColor, uAmbient;
  varying vec2 vUv;
  varying vec4 vColor;
  varying float vFace;
  #include <common>
  #include <fog_pars_fragment>
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float body = length(vec2(p.x * 1.35, p.y)) - 1.0 + 0.25 * p.y * p.x * p.x; // oval, narrower at the stem
    float notch = 0.3 - length(p - vec2(0.0, 1.05));
    float alpha = (1.0 - smoothstep(-0.12, 0.02, max(body, notch))) * vColor.a;
    if (alpha < 0.02) discard;
    vec3 tint = mix(vColor.rgb * vec3(0.95, 0.72, 0.8), vColor.rgb, smoothstep(-1.0, 0.4, p.y));
    gl_FragColor = vec4(tint * (uAmbient + uSunColor * (0.35 + 0.35 * vFace)), alpha);
    ${OUTPUT}
  }`;

const KINDS = {
  smoke: [SMOKE_VERT, SMOKE_FRAG], debris: [DEBRIS_VERT, DEBRIS_FRAG], petal: [PETAL_VERT, PETAL_FRAG],
};

/** Ring-buffer pool drawn as one instanced mesh. */
export function createPool(count, kind, { additive = false, stretch = 0 } = {}) {
  const base = new PlaneGeometry(1, 1);
  const geometry = new InstancedBufferGeometry();
  geometry.index = base.index;
  geometry.setAttribute('position', base.attributes.position);
  geometry.setAttribute('uv', base.attributes.uv);
  geometry.instanceCount = count;
  const attrs = ['aPos', 'aVel', 'aLife', 'aColor'].map((name) => {
    const a = new InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(DynamicDrawUsage);
    geometry.setAttribute(name, a);
    return a;
  });
  const rise = new InstancedBufferAttribute(new Float32Array(count), 1).setUsage(DynamicDrawUsage);
  geometry.setAttribute('aRise', rise);
  const [pos, vel, life, color] = attrs.map((a) => a.array);
  const ring = ringUploader([...attrs, rise], count, 1);

  const uniforms = UniformsUtils.merge([UniformsLib.fog, {
    uTime: { value: 0 }, uSunDir: { value: new Vector3(0.6, 0.45, 0.65).normalize() }, uSunColor: { value: new Color(1.6, 1.45, 1.25) },
    uAmbient: { value: new Color(0.62, 0.68, 0.78) }, uWind: { value: new Vector3(1.3, 0, 0.5) }, uStretch: { value: stretch },
  }]);
  if (kind === 'smoke') uniforms.uMap = { value: puffTexture() };
  const material = new ShaderMaterial({
    uniforms, vertexShader: KINDS[kind][0], fragmentShader: KINDS[kind][1],
    transparent: true, depthWrite: false, fog: true, blending: additive ? AdditiveBlending : NormalBlending,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = kind === 'smoke' ? 3 : 4;

  return {
    mesh, uniforms,
    spawn(x, y, z, ground, vx, vy, vz, birth, ttl, size0, size1, r, g, b, a, climb = 0) {
      const slot = ring.next(), o = slot * 4;
      rise.array[slot] = climb;
      pos[o] = x; pos[o + 1] = y; pos[o + 2] = z; pos[o + 3] = ground;
      vel[o] = vx; vel[o + 1] = vy; vel[o + 2] = vz; vel[o + 3] = Math.random();
      life[o] = birth; life[o + 1] = ttl; life[o + 2] = size0; life[o + 3] = size1;
      color[o] = r; color[o + 1] = g; color[o + 2] = b; color[o + 3] = a;
    },
    /** Upload only what was spawned since the last upload. */
    flush: ring.flush,
    clear() { life.fill(0); ring.clear(); },
  };
}
