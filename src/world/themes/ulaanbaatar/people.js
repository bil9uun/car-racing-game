// People on the pavements: walking, waiting at the bus stops and at the crossings, standing on the square. Only for the eye, always behind the barriers.
import { BufferAttribute, CapsuleGeometry, Color, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, MeshStandardMaterial, SphereGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as D from '../../../track/trackData.js';
import { patch, random } from '../../lib.js';
import { HAZE_FOG } from './land.js';
import map from './map.json';

const MAX = 320, VIEW = 190; // people on screen, metres each way
const TOPS = ['#1c1d21', '#1c1d21', '#2c3440', '#4a4f55', '#7c2226', '#d9d6cc', '#c8a97a', '#33506e', '#59633f', '#b9606a', '#e4e2dc', '#6a4a35'], LEGS = ['#15161a', '#1f2937', '#27354c', '#3a3a3c', '#6b6252', '#141416'], SKIN = ['#c99874', '#b98763', '#d6a683'], HAIR = ['#0e0c0b', '#15110f', '#2a1c14'];

/** part: 0 skin, 1 top, 2 legs, 3 hair, 4 shoes. swing: side of a limb that swings (leg 1 or -1, arm 2 or -2) and the height of its joint. */
function person(long) {
  const parts = [], add = (g, part, swing = 0, joint = 0) => { g = g.toNonIndexed(); g.deleteAttribute('uv'); const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([part, swing, joint], i * 3); g.setAttribute('body', new BufferAttribute(a, 3)); parts.push(g); };
  const limb = (r, l, x, y, z = 0, sx = 1, sz = 1) => new CapsuleGeometry(r, l, 2, 7).scale(sx, 1, sz).translate(x, y, z);
  for (const k of [1, -1]) {
    add(limb(0.075, 0.68, k * 0.095, 0.5), 2, k, 0.9); add(limb(0.055, 0.13, 0, 0, 0).rotateX(Math.PI / 2).translate(k * 0.095, 0.05, 0.05), 4, k, 0.9);
    add(limb(0.052, 0.46, k * 0.235, 1.16), 1, k * 2, 1.42); add(new SphereGeometry(0.048, 6, 5).translate(k * 0.235, 0.84, 0), 0, k * 2, 1.42);
  }
  add(limb(0.165, 0.34, 0, 1.2, 0, 1.12, 0.72), 1); if (long) add(limb(0.17, 0.4, 0, 0.86, 0, 1.08, 0.82), 1);
  add(limb(0.05, 0.06, 0, 1.5), 0); add(new SphereGeometry(0.105, 10, 8).scale(0.92, 1.15, 1).translate(0, 1.64, 0.01), 0);
  add(new SphereGeometry(0.115, 10, 6, 0, 6.3, 0, 1.75).scale(0.95, 1.12, 1.04).rotateX(-0.35).translate(0, 1.655, -0.012), 3); if (long) add(limb(0.085, 0.16, 0, 1.52, -0.06, 1.05, 0.6), 3);
  return mergeGeometries(parts);
}

export function createPeople(kit, built) {
  const r = random(19), color = (list, k) => new Color(list[Math.floor(k * list.length) % list.length]);
  const material = patch(new MeshStandardMaterial({ roughness: 0.85 }), 'ub-people', {
    vPars: `attribute vec3 body; attribute vec3 top; attribute vec3 legs; attribute vec4 walk; varying vec3 vCloth; float bend;
      vec2 swung(vec2 q, float j) { q.x -= j; float c = cos(bend), s = sin(bend); return vec2(c * q.x - s * q.y + j, s * q.x + c * q.y); }`,
    vNormal: `{ float a = sin(walk.x) * sign(body.y); bend = body.y == 0.0 ? 0.0 : (abs(body.y) > 1.5 ? -0.42 * a : 0.5 * a) * walk.y; if (abs(body.y) > 1.5) bend += walk.w; }
      objectNormal.yz = swung(objectNormal.yz, 0.0);`,
    vBegin: `transformed.yz = swung(transformed.yz, body.z); transformed.y += 0.02 * walk.y * abs(cos(walk.x));
      vCloth = body.x < 0.5 ? vec3(0.52, 0.29, 0.17) * walk.z : body.x < 1.5 ? top : body.x < 2.5 ? legs : body.x < 3.5 ? vec3(0.012, 0.009, 0.008) : vec3(0.03);`,
    fPars: 'varying vec3 vCloth;', fColor: 'diffuseColor.rgb = vCloth;' + HAZE_FOG,
  });
  const meshes = [false, true].map((long) => {
    const g = person(long), m = new InstancedMesh(g, material, MAX);
    for (const [name, n] of [['top', 3], ['legs', 3], ['walk', 4]]) { const a = new InstancedBufferAttribute(new Float32Array(MAX * n), n); a.setUsage(DynamicDrawUsage); g.setAttribute(name, a); }
    m.instanceMatrix.setUsage(DynamicDrawUsage); m.count = 0; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; kit.root.add(m); return m;
  });
  const look = () => ({ long: r() < 0.48 ? 1 : 0, tall: 0.92 + r() * 0.14, top: color(TOPS, r()), legs: color(LEGS, r()), skin: 0.8 + r() * 0.4, phase: r() * 6.28 });

  // Those who stand still: s for finding them, place, direction.
  const still = [], stand = (x, z, yaw, s, bent = 0) => { if (kit.nearest(x, z).d > 13.6 && !built(x, z, 0.3)) still.push({ x, y: kit.height(x, z), z, yaw, s, bent, ...look() }); };
  const beside = (s, l) => { const p = D.sample(s); return [p.x + p.nx * l, p.z + p.nz * l, p.heading - Math.sign(l) * Math.PI / 2]; };
  for (const [s, side] of map.stops) for (let i = 0, n = 5 + r() * 7; i < n; i++) { const at = s + (r() - 0.5) * 11, [x, z, yaw] = beside(at, side * (15.6 + r() * 0.8)); stand(x, z, yaw + (r() - 0.5) * 1.6, at, r() < 0.35 ? -1.0 : 0); }
  for (const s of map.crossings) for (const side of [1, -1]) for (let i = 0, n = r() * 5; i < n; i++) { const at = s + (r() - 0.5) * 3.6, [x, z, yaw] = beside(at, side * (13.65 + r() * 0.15)); stand(x, z, yaw + (r() - 0.5) * 0.7, at); }
  for (let i = 0; i < 60; i++) { const x = -70 + r() * 140, z = -58 + r() * 60; stand(x, z, r() * 6.28, kit.nearest(x, z).i * kit.STEP, r() < 0.4 ? -1.1 : 0); }

  // Walkers: two lanes on each side, one for each direction. Everyone in a lane keeps the same speed, so nobody walks through another.
  const N = Math.floor(D.LENGTH / 7.5), SPACE = D.LENGTH / N, lanes = [[1, 14.3, 1], [1, 15.0, -1], [-1, 14.3, -1], [-1, 15.0, 1]].map(([side, l, dir], k) => ({ side, l, dir, pace: 1.32 + k * 0.05, list: Array.from({ length: N }, (_, i) => (r() < 0.62 ? { off: (r() - 0.5) * 5, ...look() } : i ? null : look())) }));
  const q = {}, put = (o, x, y, z, yaw, phase, swing, bent) => {
    const m = meshes[o.long], i = m.count; if (i === MAX) return; m.count++;
    const c = Math.cos(yaw) * o.tall, s = Math.sin(yaw) * o.tall; m.instanceMatrix.array.set([c, 0, -s, 0, 0, o.tall, 0, 0, s, 0, c, 0, x, y, z, 1], i * 16);
    const a = m.geometry.attributes; o.top.toArray(a.top.array, i * 3); o.legs.toArray(a.legs.array, i * 3); a.walk.array.set([phase, swing, o.skin, bent], i * 4);
  };
  kit.onUpdate(({ time, focus }) => {
    const me = D.project(focus.x, focus.z).s; for (const m of meshes) m.count = 0;
    for (const o of still) if (Math.abs(D.deltaS(me, o.s)) < VIEW) put(o, o.x, o.y, o.z, o.yaw + 0.15 * Math.sin(time * 0.4 + o.phase), 0, 0, o.bent);
    for (const { side, l, dir, pace, list } of lanes) {
      const moved = dir * pace * time, first = Math.floor((me - VIEW - moved) / SPACE);
      for (let k = first; k < first + 2 * VIEW / SPACE; k++) {
        const o = list[((k % N) + N) % N]; if (!o) continue;
        const s = k * SPACE + moved + (o.off ?? 0); D.sample(s, q);
        put(o, q.x + q.nx * l * side, q.y, q.z + q.nz * l * side, q.heading + (dir < 0 ? Math.PI : 0), o.phase + pace * time * 4.3, 1, 0);
      }
    }
    for (const m of meshes) { m.visible = m.count > 0; m.instanceMatrix.needsUpdate = true; for (const n of ['top', 'legs', 'walk']) m.geometry.attributes[n].needsUpdate = true; }
  });
}
