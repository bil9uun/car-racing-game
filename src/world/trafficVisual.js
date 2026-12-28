// City traffic on screen: instanced copies of the light car models (traffic.glb, made by tools/build-traffic.mjs) and a bus. The cars themselves come from src/race/traffic.js.
import { BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshDepthMaterial, MeshStandardMaterial, Quaternion, SphereGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { CRUSH, SCAR, SCAR_AT } from '../cars/dents.js';
import { KINDS } from '../race/traffic.js';
import { patch, shared, url } from './lib.js';

const VIEW = 320, FAR = [24, 85, Infinity], MAX = [24, 90, 300]; // metres each way; per level of detail: up to this distance, cars of one model
const MODELS = [['prius'], ['crown', 'is300'], ['lc200', 'lc300'], ['bus']]; // for each of KINDS
const PAINTS = ['#f2f2ef', '#f2f2ef', '#e4e6e6', '#b9bec2', '#b9bec2', '#8b9196', '#4a4f55', '#17181b', '#17181b', '#17181b', '#2a4a7c', '#7c1f22', '#6f7f6a', '#c9b48a'], BUSES = ['#2f7d4f', '#2b62ad', '#e9ebea', '#c8452e'];
// part: 1 body paint, 0 as coloured, 2 tail light, 3 glass, 4 headlight
const GLASS = '#0b0f13', TRIM = '#15171a';

function part(g, color, id, x = 0, y = 0, z = 0, axle) {
  g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); g.translate(x, y, z);
  const n = g.attributes.position.count, c = new Color(color), col = new Float32Array(n * 3), p = new Float32Array(n).fill(id), w = new Float32Array(n * 2); if (axle) for (let i = 0; i < n; i++) w.set(axle, i * 2);
  for (let i = 0; i < n; i++) c.toArray(col, i * 3);
  g.setAttribute('color', new BufferAttribute(col, 3)); g.setAttribute('_part', new BufferAttribute(p, 1)); g.setAttribute('_wheel', new BufferAttribute(w, 2));
  return g;
}
/** Skin through rings [z, [[x, y]...]] (right half from the bottom to the middle of the top), mirrored. */
function loft(rings, color, id) {
  const m = rings[0][1].length, pos = [], idx = [];
  for (const [z, half] of rings) { for (const [x, y] of half) pos.push(x, y, z); for (const [x, y] of half.slice().reverse()) pos.push(-x, y, z); }
  for (let r = 0; r + 1 < rings.length; r++) for (let k = 0; k + 1 < 2 * m; k++) { const a = r * 2 * m + k, b = a + 2 * m; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  for (const [r, flip] of [[0, true], [rings.length - 1, false]]) for (let k = 0; k + 1 < m; k++) { const a = r * 2 * m + k, b = r * 2 * m + 2 * m - 1 - k; const q = [a, b, a + 1, a + 1, b, b - 1]; idx.push(...(flip ? q : q.reverse())); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setIndex(idx); g.computeVertexNormals();
  return part(g, color, id);
}
const wheels = (axles, half, r) => axles.flatMap((z) => [-1, 1].flatMap((k) => [part(new CylinderGeometry(r + 0.07, r + 0.07, 0.1, 18).rotateZ(Math.PI / 2), '#050506', 0, k * (half - 0.035), r + 0.03, z), ...[[r, 0.2, 16, '#121214', -0.08], [r * 0.62, 0.02, 10, '#8d9296', 0.025], [r * 0.2, 0.03, 6, '#3a3d40', 0.035]].map(([q, w, n, c, x]) => part(new CylinderGeometry(q, q, w, n).rotateZ(Math.PI / 2), c, 0, k * (half + x), r, z, [r, z])), ...[0, 1, 2].map((q) => part(new BoxGeometry(0.025, r * 1.1, 0.09).rotateX(q * Math.PI / 3), '#5b6064', 0, k * (half + 0.03), r, z, [r, z]))]));

function bus({ length: L, width: W, height: H }) {
  const w = W / 2, e = L / 2, ring = (z, k) => [z, [[w * k, 0.32], [w * k, 1.1], [w * k, H - 0.35], [w * 0.9 * k, H - 0.08], [0, H - 0.02]]], b = (x, y, z, ...at) => [new BoxGeometry(x, y, z), at];
  const add = (color, id, ...list) => list.map(([g, at]) => part(g, color, id, ...at)), both = (f) => [-1, 1].flatMap(f), doors = [e - 1.05, -0.9];
  return mergeGeometries([loft([ring(-e, 0.96), ring(-e + 0.12, 1), ring(e - 0.12, 1), ring(e, 0.96)], '#fff', 1),
    ...both((k) => [...add(GLASS, 3, b(0.02, 0.95, L - 0.9, k * (w + 0.002), 1.85, 0)), ...add('#fff', 1, ...[-3.4, -2.2, 0.4, 1.7, 2.9].map((z) => b(0.03, 0.95, 0.07, k * (w + 0.003), 1.85, z))),
      ...add('#dfe3e4', 0, b(0.012, 0.26, L - 0.5, k * (w + 0.002), 1.12, 0)), ...add('#25282b', 0, b(0.02, 0.2, L - 0.6, k * (w + 0.004), 0.4, 0), b(0.1, 0.42, 0.2, k * (w + 0.2), 2.15, e - 0.05), b(0.2, 0.05, 0.05, k * (w + 0.1), 2.4, e - 0.05)),
      ...add('#eef4fa', 4, b(0.42, 0.16, 0.06, k * 0.85, 0.78, e)), ...add('#8a0a0c', 2, b(0.2, 0.42, 0.06, k * 1.02, 1.0, -e)), ...add('#c9791c', 0, b(0.2, 0.12, 0.06, k * 1.02, 1.32, -e))]),
    ...doors.flatMap((z) => [...add('#1a1d20', 0, b(0.03, 2.05, 1.3, -(w + 0.004), 1.42, z)), ...add(GLASS, 3, b(0.03, 1.75, 0.54, -(w + 0.012), 1.5, z - 0.31), b(0.03, 1.75, 0.54, -(w + 0.012), 1.5, z + 0.31))]), // doors on the right
    ...add(GLASS, 3, b(W * 0.9, 1.25, 0.04, 0, 1.85, e), b(W * 0.78, 0.8, 0.04, 0, 2.05, -e)), ...add('#d98a1a', 4, b(W * 0.6, 0.2, 0.05, 0, H - 0.34, e - 0.02)), ...add('#d5d8d8', 0, b(1.5, 0.22, 2.2, 0, H + 0.05, -1.5), b(1.2, 0.16, 1.4, 0, H + 0.03, 2)),
    ...add(TRIM, 0, b(W * 0.94, 0.24, 0.1, 0, 0.42, e), b(W * 0.94, 0.24, 0.1, 0, 0.42, -e), b(0.03, 0.75, 0.03, -0.4, 1.6, e + 0.04), b(0.03, 0.75, 0.03, 0.5, 1.6, e + 0.04), b(W * 0.6, 0.5, 0.04, 0, 0.95, -e)), ...add('#e8e6dc', 0, b(0.52, 0.12, 0.02, 0, 0.62, e + 0.05), b(0.52, 0.12, 0.02, 0, 0.62, -e - 0.05)),
    ...wheels([e - 1.9, -e + 2.2], w, 0.47)]);
}

let models = null;
/** Loads the car shapes once; call it before the first createCarPool(). */
export const loadTraffic = () => (models ??= new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url('models/traffic.glb')).then(({ scene }) => {
  const shapes = {}, lamps = {}, v = new Vector3(); scene.updateMatrixWorld(true);
  const plain = (a, matrix) => { const n = a.itemSize, f = new Float32Array(a.count * n); for (let i = 0; i < a.count; i++) { if (matrix) v.fromBufferAttribute(a, i).applyMatrix4(matrix).toArray(f, i * n); else for (let k = 0; k < n; k++) f[i * n + k] = a.getComponent(i, k); } return new BufferAttribute(f, n); };
  scene.traverse((o) => { if (o.isMesh) {
    const [id, lod] = o.name.split('_'), { position, normal, color, _part, _wheel } = o.geometry.attributes, g = new BufferGeometry(); // metres, since the wheels turn round axles given in metres
    for (const [name, a] of Object.entries({ position: plain(position, o.matrixWorld), normal: plain(normal), color: plain(color), _part: plain(_part), _wheel: plain(_wheel) })) g.setAttribute(name, a);
    g.setIndex(o.geometry.index); (shapes[id] ??= [])[+lod] = g; o.geometry.dispose(); o.material.dispose();
  } });
  // Bulbs in the middle of the lamps of the model, so that they are bright on every level of detail.
  for (const [id, lods] of Object.entries(shapes)) {
    const { position: p, _part } = lods[0].attributes;
    for (const [kind, size, color] of [[4, [0.085, 0.06, 0.05], '#eef4fa'], [2, [0.09, 0.05, 0.03], '#8a0a0c']]) {
      let [x, y, z, n] = [0, 0, 0, 0]; for (let i = 0; i < p.count; i++) if (Math.round(_part.getX(i)) === kind && p.getX(i) > 0.25) { x += p.getX(i); y += p.getY(i); z += p.getZ(i); n++; }
      if (n) (lamps[id] ??= []).push(...[1, -1].map((k) => part(new SphereGeometry(1, 8, 6).scale(...size), color, kind, k * x / n, y / n, z / n + Math.sign(z) * 0.07)));
    }
    lods.forEach((g, i) => { lods[i] = mergeGeometries([g.toNonIndexed(), ...lamps[id]]); });
  }
  shapes.bus = [bus(KINDS[3])]; loaded = shapes; return shapes;
}).catch((e) => { models = null; throw e; }));
let loaded = null;

/** Any number of cars as instances with levels of detail. Each frame or whenever they change: begin(camera), put() for each, end(). */
export function createCarPool() {
  const root = new Group(), material = patch(new MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.15 }), 'traffic', {
    vPars: `attribute float _part; attribute vec2 _wheel; attribute vec4 paint; attribute vec4 state; attribute vec4 dentA; attribute vec4 dentB; varying float vPart; varying vec2 vState; varying vec2 vCrush; varying vec3 vCrushAt;
      ${CRUSH}
      vec2 turned(vec2 q) { float a = state.y, c = cos(a), s = sin(a); return vec2(c * q.x - s * q.y, s * q.x + c * q.y); }`,
    vNormal: `if (_wheel.x > 0.0) objectNormal.yz = turned(objectNormal.yz);
      vec3 crushMove = vec3(0.0); vCrush = vec2(0.0); vCrushAt = position;
      if (_wheel.x <= 0.0 && dot(dentA + dentB, vec4(1.0)) > 0.0) {
        vec4 c = crush(position, dentA, dentB, state.zw); crushMove = c.xyz; vCrush = vec2(min(1.0, length(c.xyz) / 0.3), c.w);
        if (dot(c.xyz, c.xyz) > 1e-7) objectNormal = crushNormal(position, normalize(objectNormal), c.xyz, dentA, dentB, state.zw);
      }`,
    vBegin: 'transformed += crushMove; vPart = _part; vState = vec2(paint.a, state.x); if (_part > 0.5 && _part < 1.5) vColor.rgb *= paint.rgb; if (_wheel.x > 0.0) transformed.yz = _wheel + turned(transformed.yz - _wheel);',
    fPars: `varying float vPart; varying vec2 vState; varying vec2 vCrush; varying vec3 vCrushAt;\n${CRUSH}`,
    fRough: `if (vPart > 2.5 && vPart < 3.5) roughnessFactor = 0.06; else if (vPart < 0.5) roughnessFactor = 0.6;
      if (vCrush.x > 0.0 && vPart > 0.5 && vPart < 1.5) { float scar = ${SCAR_AT}; ${SCAR} }`,
    fEmissive: 'float alive = 1.0 - smoothstep(0.5, 0.75, vCrush.y); if (vPart > 3.5) totalEmissiveRadiance += vec3(3.2, 2.9, 2.3) * vState.y * alive; else if (vPart > 1.5 && vPart < 2.5) totalEmissiveRadiance += vec3(2.6, 0.05, 0.03) * vState.x * alive;',
  });
  const depth = new MeshDepthMaterial(); // the shadow follows the dents, or they would lie in the shade of the old shape
  depth.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec2 _wheel; attribute vec4 state; attribute vec4 dentA; attribute vec4 dentB;\n${CRUSH}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nif (_wheel.x <= 0.0 && dot(dentA + dentB, vec4(1.0)) > 0.0) transformed += crush(position, dentA, dentB, state.zw).xyz;');
  };
  depth.customProgramCacheKey = () => 'traffic-depth';
  const pools = {}, paints = [PAINTS, BUSES].map((list) => list.map((c) => new Color(c))), M = new Matrix4(), P = new Vector3(), Q = new Quaternion(), ONE = new Vector3(1, 1, 1), F = new Vector3(), U = new Vector3(), R = new Vector3(), B = new Matrix4(), eye = new Vector3();
  const all = Object.entries(loaded).flatMap(([id, shapes]) => (pools[id] = shapes.map((shape, lod) => {
    const g = shape.clone(), max = MAX[id === 'bus' ? 1 : lod], mesh = new InstancedMesh(g, material, max); // a copy, since dispose() frees it
    for (const [name, n] of [['paint', 4], ['state', 4], ['dentA', 4], ['dentB', 4]]) { const a = new InstancedBufferAttribute(new Float32Array(max * n), n); a.setUsage(DynamicDrawUsage); g.setAttribute(name, a); }
    mesh.instanceMatrix.setUsage(DynamicDrawUsage); mesh.castShadow = mesh.receiveShadow = true; mesh.customDepthMaterial = depth; mesh.frustumCulled = false; mesh.count = 0; mesh.userData.max = max; root.add(mesh);
    return mesh;
  })));
  return {
    root,
    begin(camera) { eye.copy(camera.position); for (const m of all) m.count = 0; },
    /** brake and lamp 0..1; roll: metres driven, turns the wheels. */
    put(kind, tint, x, y, z, heading, slope, brake, lamp, roll, damage) {
      const spec = KINDS[kind], sin = Math.sin(heading), cos = Math.cos(heading), dx = eye.x - x, dy = eye.y - y, dz = eye.z - z;
      if (dy < spec.height + 0.2 && Math.abs(dx * sin + dz * cos) < spec.length / 2 + 0.5 && Math.abs(dx * cos - dz * sin) < spec.width / 2 + 0.3) return; // never look at the inside of a car
      const names = MODELS[kind], lods = pools[names[Math.floor(tint * 7919) % names.length]], far = Math.hypot(dx, dy, dz); let k = 0; while (k < lods.length - 1 && (far > FAR[k] || lods[k].count === lods[k].userData.max)) k++;
      const m = lods[k]; if (m.count === m.userData.max) return;
      F.set(sin, slope, cos).normalize(); R.set(cos, 0, -sin); U.crossVectors(F, R); B.makeBasis(R, U, F); Q.setFromRotationMatrix(B);
      M.compose(P.set(x, y, z), Q, ONE).toArray(m.instanceMatrix.array, m.count * 16);
      const list = paints[kind === 3 ? 1 : 0], { paint, state, dentA, dentB } = m.geometry.attributes, i = m.count++; list[Math.floor(tint * list.length)].toArray(paint.array, i * 4); paint.array[i * 4 + 3] = brake;
      state.array[i * 4] = lamp; state.array[i * 4 + 2] = spec.width / 2; state.array[i * 4 + 3] = spec.length / 2;
      for (let k = 0; k < 4; k++) { dentA.array[i * 4 + k] = damage?.[k] ?? 0; dentB.array[i * 4 + k] = damage?.[k + 4] ?? 0; }
      state.array[i * 4 + 1] = (roll / (kind === 3 ? 0.47 : kind === 2 ? 0.4 : 0.32)) % (2 * Math.PI);
    },
    end() { for (const m of all) { m.visible = m.count > 0; m.instanceMatrix.needsUpdate = true; for (const k of ['paint', 'state', 'dentA', 'dentB']) m.geometry.attributes[k].needsUpdate = true; } },
    dispose() { root.removeFromParent(); for (const m of all) { m.geometry.dispose(); m.dispose(); } material.dispose(); depth.dispose(); },
  };
}

/** root goes into the scene; update(traffic, s, back, camera) shows the cars around track position s, `back` seconds before the last physics step. */
export function createTrafficVisual() {
  const pool = createCarPool();
  return {
    root: pool.root,
    update(traffic, s, back, camera) {
      shared.uTraffic.value = traffic.time - back; pool.begin(camera);
      for (const c of traffic.near(s, VIEW, VIEW)) pool.put(c.kind, c.tint, c.x - c.vx * back, c.y, c.z - c.vz * back, c.heading, c.slope, c.speed < 1.2 && !c.inner ? 1 : 0.18, 1, c.rolled - c.speed * back, c.damage);
      pool.end();
    },
    dispose: pool.dispose,
  };
}
