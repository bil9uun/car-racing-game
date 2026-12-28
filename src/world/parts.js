// Ready-made props any map can use. b = createBatch(kit, atlas), r = random(seed).
import {
  BufferAttribute, BufferGeometry, Color, CylinderGeometry, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh, Mesh, MeshStandardMaterial, PlaneGeometry, ShaderMaterial, SphereGeometry, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as D from '../track/trackData.js';
import { patch, random, shared } from './lib.js';
import { at, box, cyl, paint, sign } from './shapes.js';

/** Start lights on a truss across the road. */
export function gantry(kit, b, s = 16) {
  const m = kit.frame(s, 0);
  for (const sx of [-1, 1]) for (const dz of [-0.35, 0.35]) b.add(b.metal, m, paint(cyl(0.09, 0.09, 7.4, sx * 14 + 0, 3.6, dz, 8), '#8b9096'));
  for (const y of [6.7, 7.3]) for (const dz of [-0.35, 0.35]) b.add(b.metal, m, paint(box(28.2, 0.1, 0.1, 0, y, dz), '#8b9096'));
  for (let i = -13; i <= 13; i++) b.add(b.metal, m, paint(box(0.05, 0.85, 0.05, i, 7, -0.35, 0, 0, i % 2 ? 0.9 : -0.9), '#8b9096'));
  for (let i = -2; i <= 2; i++) { b.add(b.solid, m, paint(box(0.62, 1.25, 0.3, i * 0.95, 6.1, -0.45), '#101114')); for (const y of [0.3, -0.3]) b.add(b.solid, m, paint(cyl(0.2, 0.2, 0.06, i * 0.95, 6.1 + y, -0.62, 14, Math.PI / 2), '#3a0508')); }
}

/** 62 m stand with a crowd, on the right of the road. */
export function grandstand(kit, b, r, { s = -32, front = '#ff2e7e', trim = '#12b5cb' } = {}) {
  const m = kit.frame(s, -15.4), L = 62, rows = 11;
  for (let i = 0; i < rows; i++) b.add(b.solid, m, paint(box(0.95, 0.42 * (i + 1) + 0.9, L, -1 - i * 0.92, (0.42 * (i + 1) + 0.9) / 2 - 0.4, 0), i % 2 ? '#a9adb2' : '#bcc0c4'));
  b.add(b.solid, m, paint(box(0.1, 1.1, L, -0.45, 0.8, 0), front), paint(box(0.3, 9.6, L, -11.6, 4.2, 0), '#e8e6e0'));
  b.add(b.solid, m, paint(box(12.6, 0.16, L + 3, -6.4, 9.4, 0, 0, 0, -0.1), '#f7f4ee'), paint(box(0.2, 0.8, L + 3, -0.1, 9.75, 0), trim));
  for (let z = -30; z <= 30; z += 10) b.add(b.metal, m, paint(cyl(0.12, 0.1, 9.4, -10.9, 4.6, z), '#ddd'), paint(cyl(0.06, 0.06, 11.4, -5.9, 8.7, z, 6, 0, 0, 1.47), '#ddd'));
  // Seated or cheering people, about 150 triangles each; clothes take the instance colour.
  const person = (cheer) => mergeGeometries([
    paint(new CylinderGeometry(0.19, 0.14, 0.52, 7).scale(0.68, 1, 1.12).translate(0, 0.44, 0), '#fff'),
    ...[-1, 1].flatMap((k) => [
      paint(cheer ? cyl(0.05, 0.035, 0.6, 0.06, 0.86, k * 0.25, 5, k * 0.25, 0, -0.15) : cyl(0.045, 0.055, 0.42, 0.1, 0.42, k * 0.24, 5, k * 0.12, 0, 0.45), '#e9e9e9'),
      paint(new SphereGeometry(0.045, 5, 4).translate(cheer ? 0.1 : 0.2, cheer ? 1.17 : 0.23, k * (cheer ? 0.33 : 0.2)), '#d9a883'),
      paint(cyl(0.075, 0.06, 0.42, 0.2, 0.19, k * 0.1, 6, 0, 0, 1.45), '#3a4152'), paint(cyl(0.05, 0.055, 0.4, 0.4, -0.02, k * 0.1, 5), '#3a4152')]),
    paint(cyl(0.05, 0.05, 0.1, 0.01, 0.74, 0, 6), '#d9a883'), paint(new SphereGeometry(0.105, 9, 7).scale(1, 1.2, 0.92).translate(0.02, 0.89, 0), '#dcae8a'),
    paint(new SphereGeometry(0.118, 9, 6, 0, 6.3, 0, 1.75).scale(1, 1.15, 0.98).rotateZ(0.5).translate(0, 0.905, 0), '#1e1815')]);
  const spots = []; for (let i = 0; i < rows; i++) for (let z = -L / 2 + 0.6; z < L / 2 - 0.4; z += 0.66) if (r() < 0.8) spots.push([-1 - i * 0.92, 0.42 * (i + 1) + 0.5, z + r() * 0.15]);
  const cloth = ['#e9e6df', '#d8d4ca', '#b9bec6', '#4a5872', '#2e3440', '#6f7f8f', '#8c4a4a', '#c98f9f', '#a89a6f', '#5f7a86', '#23262e', '#c7b9a4'], tint = new Color();
  const seat = patch(new MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), 'crowd');
  for (const cheer of [false, true]) {
    const mine = spots.filter((_, i) => (i * 7 % 5 === 0) === cheer), crowd = new InstancedMesh(person(cheer), seat, mine.length);
    mine.forEach(([x, y, z], i) => { const k = 0.92 + r() * 0.16; crowd.setMatrixAt(i, at(m, x, y, z, 0, (r() - 0.5) * 0.8, (r() - 0.5) * 0.12).scale(new Vector3(k, k, k))); crowd.setColorAt(i, tint.set(cloth[Math.floor(r() * cloth.length)])); });
    crowd.receiveShadow = true; kit.root.add(crowd);
  }
}

/** Draws the cells that cornerSigns() needs (1168 x 256 px) into an atlas at x, y. */
export function drawCornerSigns({ g, cell, text }, x, y) {
  ['150', '100', '50'].forEach((t, i) => cell('d' + t, x + i * 256, y, 256, 256, (w, h) => { g.fillStyle = '#f4f4f0'; g.fillRect(0, 0, w, h); g.fillStyle = '#111'; g.fillRect(0, 0, w, 18); g.fillRect(0, h - 18, w, 18); text(t, w / 2, h / 2 + 6, 130, '#111', w - 24); }));
  const chevron = (dir) => (w, h) => { g.fillStyle = '#0b3fae'; g.fillRect(0, 0, w, h); g.strokeStyle = '#fff'; g.lineWidth = 6; g.strokeRect(9, 9, w - 18, h - 18); g.fillStyle = '#fff'; g.translate(w / 2, h / 2); g.scale(dir, 1); g.beginPath(); for (const [i, [px, py]] of [[-45, -88], [5, -88], [62, 0], [5, 88], [-45, 88], [12, 0]].entries()) i ? g.lineTo(px, py) : g.moveTo(px, py); g.fill(); };
  cell('chevR', x + 768, y, 200, 256, chevron(1)); cell('chevL', x + 968, y, 200, 256, chevron(-1));
}
/** Chevrons on the outside of corners, distance boards before every second one. corners: [[s, side]...], side = outside (1 left, -1 right). */
export function cornerSigns(kit, b, corners) {
  corners.forEach(([s, side], n) => {
    for (let k = -2; k <= 2; k++) { // chevrons on the outside
      const m = kit.frame(s + k * 11, side * 13.6, 0, side > 0 ? 0.35 : -0.35);
      b.signs.push(sign(b.atlas, side > 0 ? 'chevR' : 'chevL', 0.8, 1.02, at(m, 0, 1.5, -0.04, 0, Math.PI, 0))); b.add(b.metal, m, paint(box(0.8, 1.02, 0.03, 0, 1.5, -0.01), '#8d9298'), paint(cyl(0.035, 0.035, 2, 0, 1, 0.03, 6), '#8d9298'));
    }
    if (n % 2 === 0) for (const d of [150, 100, 50]) { if (corners.some(([c, k]) => k === side && Math.abs(D.deltaS(c, s - 35 - d)) < 30)) continue; const m = kit.frame(s - 35 - d, side * 13.7); b.signs.push(sign(b.atlas, 'd' + d, 1.1, 1.1, at(m, 0, 1.75, -0.05, 0, Math.PI, 0))); b.add(b.metal, m, paint(box(1.1, 1.1, 0.04, 0, 1.75, -0.015), '#8d9298'), paint(cyl(0.05, 0.05, 2, 0, 0.9, 0.05, 6), '#8d9298')); }
  });
}

/** Vertical banners that wave. spots: [[s, side]...]; the atlas holds `designs` cells of equal size, `stride` pixels apart, the first one named `first`. */
export function flags(kit, atlas, r, { spots, first = 'flag0', designs = 8, stride = 170 }) {
  const count = spots.length, clothGeo = new PlaneGeometry(0.95, 3.8, 6, 12).translate(0.53, 0, 0), pole = new CylinderGeometry(0.035, 0.05, 6.4, 6).translate(0, 1.0, 0);
  const uv = clothGeo.attributes.uv, [u, v, w, h] = atlas.cells[first]; for (let i = 0; i < uv.count; i++) uv.setXY(i, u + uv.getX(i) * w, v + uv.getY(i) * h);
  const cloth = new InstancedMesh(clothGeo, patch(new MeshStandardMaterial({ map: atlas.tex, roughness: 0.8, side: DoubleSide }), 'flags', {
    vPars: 'attribute float design;', vBegin: `vMapUv.x += design * ${(stride / atlas.tex.image.width).toFixed(6)}; float fw = position.x; float ph = instanceMatrix[3].z * 0.7;
      transformed.z += fw * (sin(uTime * 5.0 + ph - fw * 5.0 + position.y * 1.1) * 0.16 + sin(uTime * 2.1 + ph) * 0.22); transformed.x *= 0.94;`,
  }), count), poles = new InstancedMesh(pole, patch(new MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.4 }), 'poles'), count);
  const design = new Float32Array(count);
  spots.forEach(([s, side], i) => { const m = kit.frame(s, side * 13.85, 3.4, r() * 0.5 - 0.25 + Math.PI, true); cloth.setMatrixAt(i, m); poles.setMatrixAt(i, m); design[i] = i % designs; });
  clothGeo.setAttribute('design', new InstancedBufferAttribute(design, 1)); cloth.castShadow = cloth.receiveShadow = poles.castShadow = true; cloth.frustumCulled = poles.frustumCulled = false; kit.root.add(cloth, poles);
}

/**
 * Petals, snow, dust, embers: small quads in a box that wraps around the camera. velocity in m/s, volume = box size in metres.
 * density: GLSL expression 0..1, with sp = splat below the particle. shape: 4 corners [x, y, z] in units of size.
 */
export function drift(kit, { count, size, color, velocity, volume = [52, 13, 52], density = '1.0', shape = [-1, 0, 0, 0, -0.6, 0.15, 1, 0, 0, 0, 0.6, 0.15] }) {
  const r = random(7), g = new InstancedBufferGeometry(), seed = new Float32Array(count * 4).map(() => r()), { box } = kit;
  g.setAttribute('position', new BufferAttribute(new Float32Array(shape), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('seed', new InstancedBufferAttribute(seed, 4)); g.instanceCount = count;
  const m = new Mesh(g, new ShaderMaterial({
    side: DoubleSide, uniforms: { uTime: shared.uTime, splat: { value: kit.splat.texture }, box: { value: [box.x, box.z, box.w, box.h] }, col: { value: new Color().setRGB(...color) }, vel: { value: new Vector3(...velocity) }, B: { value: new Vector3(...volume) } },
    vertexShader: /* glsl */ `
      attribute vec4 seed; uniform float uTime; uniform sampler2D splat; uniform vec4 box; uniform vec3 vel, B; varying float vL;
      void main() {
        float t = uTime * (0.6 + 0.6 * seed.w);
        vec3 p = seed.xyz * B + vel * t + vec3(sin(t * 1.9 + seed.w * 40.0), 0.0, cos(t * 1.4 + seed.w * 60.0)) * 0.5;
        p = mod(p - cameraPosition, B) - B * 0.5 + cameraPosition;
        vec4 sp = texture2D(splat, (p.xz - box.xy) / box.zw);
        float a = uTime * (2.0 + 4.0 * seed.x) + seed.y * 6.28, b = uTime * (1.4 + 3.0 * seed.z) + seed.w * 6.28;
        vec3 q = position * ${size.toFixed(4)} * step(seed.w * 0.9 + 0.05, ${density}) * step(1.2, distance(p, cameraPosition));
        q = vec3(q.x * cos(a) - q.y * sin(a), q.x * sin(a) + q.y * cos(a), q.z); q = vec3(q.x * cos(b) + q.z * sin(b), q.y, -q.x * sin(b) + q.z * cos(b));
        vL = 0.65 + 0.35 * abs(sin(a + b)); gl_Position = projectionMatrix * viewMatrix * vec4(p + q, 1.0);
      }`,
    fragmentShader: 'uniform vec3 col; varying float vL; void main(){ gl_FragColor = vec4(col * vL, 1.0); }',
  }));
  m.frustumCulled = false; kit.root.add(m);
}
