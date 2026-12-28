// Night lighting of the city: a baked top-down map of all light pools, car lamps, a planar mirror for the wet road, and a fixed set of real lights for the cars.
import {
  AdditiveBlending, BufferAttribute, Color, DataTexture, HalfFloatType, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, LinearMipmapLinearFilter,
  Matrix4, Mesh, PerspectiveCamera, Plane, PointLight, RGBAFormat, Scene, ShaderMaterial, SpotLight, Vector2, Vector3, Vector4, WebGLRenderTarget,
} from 'three';
import * as D from '../../../track/trackData.js';
import { patch, smooth } from '../../lib.js';

const CARS = 6, black = new DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); black.needsUpdate = true;
/** Shared by every material of the map. The road and the ground compile before build() fills the values. */
export const U = {
  uGlow: { value: black }, uGlowBox: { value: new Vector4(0, 0, 1, 1) },
  uMirror: { value: black }, uMirrorM: { value: new Matrix4() }, uMirrorH: { value: 512 },
  uCars: { value: Array.from({ length: CARS }, () => new Vector4(0, 0, 0, 0)) }, // x, z, forward x, forward z; forward 0 = no car
};

export const GLOW = /* glsl */ `
uniform sampler2D uGlow; uniform vec4 uGlowBox; uniform vec4 uCars[${CARS}];
vec3 glowAt(vec2 p){ return texture2D(uGlow, (p - uGlowBox.xy) / uGlowBox.zw).rgb; }
vec3 carLight(vec2 p){
  vec3 sum = vec3(0.0);
  for (int i = 0; i < ${CARS}; i++) {
    vec2 d = p - uCars[i].xy, f = uCars[i].zw; float along = dot(d, f), side = dot(d, vec2(f.y, -f.x)), r2 = dot(d, d);
    if (r2 > 8100.0) continue;
    float front = along - 1.9, w = 0.75 + max(front, 0.0) * 0.24, a = (abs(side) - 0.55) / w;
    sum += vec3(1.0, 0.95, 0.86) * exp(-a * a) * smoothstep(0.3, 6.0, front) * 4.2 / (1.0 + front * front / 380.0);
    vec2 t = vec2(along + 3.1, side * 0.75);
    sum += vec3(i == 0 ? 0.5 : 0.9, 0.014, 0.008) * exp(-dot(t, t) * 0.25) * dot(f, f);
  }
  return sum;
}
`;

const MIRROR = /* glsl */ `
uniform sampler2D uMirror; uniform mat4 uMirrorM; uniform float uMirrorH;
/** Reflection smeared vertically, as a rough wet road does it. rough 0..1, bend = normal offset. */
vec3 mirrorAt(vec3 w, float rough, vec2 bend){
  vec4 c = uMirrorM * vec4(w, 1.0); vec2 uv = c.xy / c.w + bend;
  float len = mix(0.004, 0.17, rough), lod = log2(max(1.0, len * uMirrorH / 7.0)); vec3 sum = vec3(0.0); float ws = 0.0;
  for (int i = -6; i <= 6; i++) { float t = float(i) / 6.0, k = exp(-t * t * 2.2); sum += textureLod(uMirror, clamp(uv + vec2(0.0, t * len), 0.002, 0.998), lod).rgb * k; ws += k; }
  return sum / ws;
}
/** Replaces the environment reflection by the mirror. wet 0..1: 0 = dry, 1 = standing water. */
vec3 wetLook(vec3 diffuse, vec3 w, vec3 view, float wet, vec2 bump){
  float c = 1.0 - clamp(view.y, 0.0, 1.0), puddle = smoothstep(0.55, 0.95, wet), f = 0.022 + 0.978 * pow(c, 5.0);
  // Damp asphalt has facets at many angles, so it still mirrors lamps when seen from above.
  f = mix(max(f * 0.95, 0.12), max(f, 0.09), puddle) * smoothstep(0.0, 0.35, wet);
  vec3 m = mirrorAt(w, mix(1.0, 0.03, puddle), bump * mix(0.075, 0.006, puddle));
  return mix(diffuse, min(m, vec3(9.0)), clamp(f, 0.0, 0.92));
}
`;
export const WET = GLOW + MIRROR;

/** patch() for lit materials of this map: street light from the glow map; the real lights are only for the cars. up = metres over which the light fades upwards. */
export function lit(material, name, { fPars = '', fEmissive = '', edit, uniforms, up = 9, ...hooks } = {}) {
  return patch(material, name, {
    ...hooks, uniforms: { ...U, ...uniforms }, fPars: GLOW + 'varying float vUp;\n' + fPars,
    vPars: 'varying float vUp;\n' + (hooks.vPars ?? ''),
    vBegin: (hooks.vBegin ?? '') + `
      #ifdef USE_INSTANCING
        vUp = (instanceMatrix * vec4(transformed, 1.0)).y;
      #else
        vUp = transformed.y;
      #endif`,
    fEmissive: `{ vec3 wn = inverseTransformDirection(normal, viewMatrix);
      totalEmissiveRadiance += diffuseColor.rgb * (1.0 - metalnessFactor * 0.6) * (glowAt(vW.xz + wn.xz * 2.5) * (0.55 + 0.45 * abs(wn.y)) * exp(-max(vUp, 0.0) / ${up.toFixed(1)}) + carLight(vW.xz) * 0.8 * exp(-max(vUp - 0.9, 0.0) / 0.8)); }\n` + fEmissive,
    edit: (s) => { carsOnly(s); edit?.(s); },
  });
}
/** Removes point and spot lights from a material. */
export const carsOnly = (s) => { s.fragmentShader = s.fragmentShader.replace('#if ( NUM_POINT_LIGHTS > 0 )', '#if 0').replace('#if ( NUM_SPOT_LIGHTS > 0 )', '#if 0'); };

/** pools: [{ x, z, r, color, power, yaw?, stretch? }], r = radius in metres. */
export function bakeGlow(kit, pools) {
  const { box, renderer } = kit, n = pools.length, g = new InstancedBufferGeometry(), a = new Float32Array(n * 4), c = new Float32Array(n * 4), e = new Color();
  pools.forEach((p, i) => { a.set([p.x, p.z, p.r, p.yaw ?? 0], i * 4); e.set(p.color); c.set([e.r * p.power, e.g * p.power, e.b * p.power, p.stretch ?? 1], i * 4); });
  g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('a', new InstancedBufferAttribute(a, 4)); g.setAttribute('c', new InstancedBufferAttribute(c, 4)); g.instanceCount = n;
  const m = new ShaderMaterial({
    uniforms: { box: { value: new Vector4(box.x, box.z, box.w, box.h) } }, blending: AdditiveBlending, depthTest: false, depthWrite: false, side: 2,
    vertexShader: `attribute vec4 a, c; uniform vec4 box; varying vec2 q; varying vec3 k;
      void main(){ q = position.xy; k = c.rgb; vec2 p = position.xy * a.z * vec2(1.0, c.a); float s = sin(a.w), o = cos(a.w);
        p = a.xy + vec2(p.x * o + p.y * s, -p.x * s + p.y * o); gl_Position = vec4((p - box.xy) / box.zw * 2.0 - 1.0, 0.0, 1.0); }`,
    fragmentShader: 'varying vec2 q; varying vec3 k; void main(){ float r = dot(q, q), w = max(0.0, 1.0 - r); gl_FragColor = vec4(k * w * w / (1.0 + 7.0 * r), 1.0); }',
  });
  const target = kit.own(new WebGLRenderTarget(2048, Math.round(2048 * box.h / box.w), { type: HalfFloatType, format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false }));
  const mesh = new Mesh(g, m), scene = new Scene(); mesh.frustumCulled = false; scene.add(mesh);
  const old = renderer.getRenderTarget(); renderer.setRenderTarget(target); renderer.setClearColor(0, 1); renderer.clear(); renderer.render(scene, new PerspectiveCamera()); renderer.setRenderTarget(old); renderer.setClearColor(0, 0);
  g.dispose(); m.dispose();
  U.uGlow.value = target.texture; U.uGlowBox.value.set(box.x, box.z, box.w, box.h);
  kit.own({ dispose() { U.uGlow.value = U.uMirror.value = black; for (const v of U.uCars.value) v.set(0, 0, 0, 0); } });
}

/** Not in the mirror: the surfaces that show it, and details too small to be seen in it. */
const HIDDEN = ['road', 'ground', 'metal', 'crowd', 'people', 'umbrellas'];
/** Mirrors the scene in the road plane at the focus, before the main pass. */
export function createMirror(kit) {
  const { renderer, root } = kit, target = kit.own(new WebGLRenderTarget(512, 512, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter }));
  const hidden = []; root.traverse((o) => { const k = o.isMesh && o.material.customProgramCacheKey?.(); if (k && HIDDEN.some((name) => k.startsWith('world-' + name))) hidden.push(o); });
  const cam = new PerspectiveCamera(), at = new Vector3(), n = new Vector3(), v = new Vector3(), look = new Vector3(), plane = new Plane(), clip = new Vector4(), q = new Vector4(), size = new Vector2(), p = {};
  U.uMirror.value = target.texture;
  let hint;
  kit.onUpdate(({ camera, focus }) => {
    const scene = root.parent; if (!scene) return;
    renderer.getDrawingBufferSize(size); const w = Math.round(size.x * 0.4), h = Math.round(size.y * 0.4);
    if (target.width !== w || target.height !== h) target.setSize(w, h); U.uMirrorH.value = h;
    hint = D.project(focus.x, focus.z, undefined, p).s; const f = D.sample(hint + 12);
    at.set(f.x, f.y, f.z); n.set(-f.tx * f.slope, 1, -f.tz * f.slope).normalize(); plane.setFromNormalAndCoplanarPoint(n, at);
    // Mirrored camera with an oblique near plane, as in three's Reflector.
    camera.getWorldPosition(v); if (plane.distanceToPoint(v) < 0.1) return;
    camera.getWorldDirection(look).add(v); cam.up.set(0, 1, 0).applyQuaternion(camera.quaternion).reflect(n);
    v.addScaledVector(n, -2 * plane.distanceToPoint(v)); look.addScaledVector(n, -2 * plane.distanceToPoint(look));
    cam.position.copy(v); cam.lookAt(look); cam.near = camera.near; cam.far = camera.far; cam.updateMatrixWorld(); cam.projectionMatrix.copy(camera.projectionMatrix);
    U.uMirrorM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    plane.applyMatrix4(cam.matrixWorldInverse); clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const e = cam.projectionMatrix.elements;
    q.set((Math.sign(clip.x) + e[8]) / e[0], (Math.sign(clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]); clip.multiplyScalar(2 / clip.dot(q));
    e[2] = clip.x; e[6] = clip.y; e[10] = clip.z + 1; e[14] = clip.w; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    const old = renderer.getRenderTarget(), auto = renderer.shadowMap.autoUpdate, need = renderer.shadowMap.needsUpdate;
    for (const o of hidden) o.visible = false;
    renderer.shadowMap.autoUpdate = renderer.shadowMap.needsUpdate = false; renderer.setRenderTarget(target); renderer.state.buffers.depth.setMask(true); renderer.clear(); renderer.render(scene, cam);
    renderer.setRenderTarget(old); renderer.shadowMap.autoUpdate = auto; renderer.shadowMap.needsUpdate = need;
    for (const o of hidden) o.visible = true;
  });
}

/** Lamps slide over the car paint: four point lights take turns along the row, each faded out while it moves to its next lamp. lamps: [{ s, x, y, z, color }] sorted by s. */
export function createCarLights(kit, lamps) {
  const N = 4, lights = Array.from({ length: N }, () => new PointLight(0xffffff, 0, 60, 1.6)), beam = new SpotLight(0xfff2dc, 0, 110, 0.42, 0.8, 1.3), color = new Color(), found = [], hold = { scene: null };
  kit.root.add(...lights, beam, beam.target);
  kit.own({ dispose() { hold.scene?.environmentRotation.set(0, 0, 0); } });
  const p = {}, carY = { value: new Array(CARS).fill(0) };
  kit.root.add(carGlows(carY));
  kit.onUpdate(({ focus }) => {
    const { s, heading } = D.project(focus.x, focus.z, undefined, p), scene = hold.scene = kit.root.parent;
    lights.forEach((l, j) => {
      let best, bd = Infinity;
      for (let i = j; i < lamps.length; i += N) { const d = Math.abs(D.deltaS(s, lamps[i].s)); if (d < bd) { bd = d; best = lamps[i]; } }
      l.position.set(best.x, best.y, best.z); l.color.set(best.color); l.intensity = 150 * smooth(best.reach ?? 52, 22, bd);
    });
    // The environment is a street along Z, so it turns with the road.
    if (scene) scene.environmentRotation.y = heading;
    // Head and tail lamps of all cars, for the road shader; the nearest one to the focus also carries the real beam.
    found.length = 0; for (const o of scene?.children ?? []) if (o.name.startsWith('car_') && o.visible) found.push(o);
    found.sort((a, b) => a.position.distanceToSquared(focus) - b.position.distanceToSquared(focus));
    U.uCars.value.forEach((v, i) => { const o = found[i]; o ? v.set(o.position.x, o.position.z, Math.sin(o.rotation.y), Math.cos(o.rotation.y)) : v.set(0, 0, 0, 0); carY.value[i] = o?.position.y ?? 0; });
    const me = found[0]; beam.intensity = me ? 420 : 0;
    if (me) { const fx = Math.sin(me.rotation.y), fz = Math.cos(me.rotation.y); beam.position.set(me.position.x + fx * 2.6, me.position.y + 0.75, me.position.z + fz * 2.6); beam.target.position.set(me.position.x + fx * 40, me.position.y + 0.3, me.position.z + fz * 40); }
  });
}

/** Glow of the head and tail lamps of all cars but the player's (index 0); never smaller than a few pixels, so the field stays readable at speed. */
function carGlows(carY) {
  const g = new InstancedBufferGeometry(), n = (CARS - 1) * 4, id = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) id.set([1 + Math.floor(i / 4), i % 2 ? 1 : -1, i % 4 < 2 ? 1 : -1], i * 3);
  g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('id', new InstancedBufferAttribute(id, 3)); g.instanceCount = n;
  const m = new Mesh(g, new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { uCars: U.uCars, uCarY: carY },
    vertexShader: `attribute vec3 id; uniform vec4 uCars[${CARS}]; uniform float uCarY[${CARS}]; varying vec2 q; varying vec3 k;
      void main(){ int i = int(id.x + 0.5); vec4 c = uCars[i]; vec2 f = c.zw, l = vec2(f.y, -f.x), e = c.xy + l * id.y * 0.7 + f * id.z * (id.z > 0.0 ? 2.25 : 2.3);
        vec3 w = vec3(e.x, uCarY[i] + 0.72, e.y), to = normalize(cameraPosition - w); vec4 v = viewMatrix * vec4(w, 1.0); float d = length(v.xyz);
        k = (id.z > 0.0 ? vec3(1.0, 0.95, 0.85) * 1.6 : vec3(1.9, 0.045, 0.03)) * smoothstep(0.05, 0.6, dot(to, vec3(f.x, 0.0, f.y) * id.z)) * smoothstep(4.0, 14.0, d) * dot(f, f);
        q = position.xy; v.xyz -= normalize(v.xyz) * 0.5; v.xy += position.xy * (0.42 + d * 0.0085); gl_Position = projectionMatrix * v; }`,
    fragmentShader: 'varying vec2 q; varying vec3 k; void main(){ float r = dot(q, q), w = max(0.0, 1.0 - r); gl_FragColor = vec4(k * (w * w * w * 0.35 + 1.6 * exp(-r * 26.0)), 1.0); }',
  }));
  m.frustumCulled = false;
  return m;
}
