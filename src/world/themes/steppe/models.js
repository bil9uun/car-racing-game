// Everything that is modelled in code or loaded as a mesh: gers, people, stones, animals and vehicles. +Z is the front; a ger's door looks towards -Z (south).
import { BufferAttribute, ConeGeometry, CylinderGeometry, DoubleSide, IcosahedronGeometry, LatheGeometry, MeshStandardMaterial, Shape, ShapeGeometry, SphereGeometry, TorusGeometry, Vector2, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { fbm, mix, NOISE, patch, url } from '../../lib.js';
import { box, cyl, paint } from '../../shapes.js';
import { HAZE_FOG } from './light.js';

const lathe = (points, n) => new LatheGeometry(points.map(([x, y]) => new Vector2(x, y)), n);
const ring = (r, y, w, n = 40) => new TorusGeometry(r, w, 5, n).rotateX(Math.PI / 2).translate(0, y, 0);

/** Vertex colours, instance colour, haze. `tinted` geometries take the instance colour where the painted colour is pure white. */
export const paintedMaterial = (name, options = {}, hooks = {}) => patch(new MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: DoubleSide, ...options }), name, { ...hooks, fPars: NOISE + (hooks.fPars ?? ''), fColor: 'diffuseColor.rgb *= 0.90 + 0.18 * vnoise(vW.xz * 2.1 + vW.y * 1.7);' + (hooks.fColor ?? '') + HAZE_FOG });

/** People: white parts of the clothes take the instance colour, everything else keeps its own. */
export const personMaterial = () => paintedMaterial('people', { roughness: 0.9 }, { vPars: 'varying vec3 vRaw;', vBegin: 'vRaw = color;', fPars: 'varying vec3 vRaw;', fColor: 'if (vRaw.r < 0.99 || vRaw.b < 0.99) diffuseColor.rgb = vRaw;' });

// ---- ger: five walls, 5.9 m across
const R = 2.95, WALL = 1.5, CROWN = 0.72, TOP = 2.46;
const roofAt = (t) => [mix(R + 0.06, CROWN, t), WALL + 0.03 + (TOP - WALL) * t - 0.10 * Math.sin(Math.PI * t)];
export function gerGeometry(lod) {
  const n = lod ? 20 : 56, felt = '#fff', g = [];
  const roof = Array.from({ length: lod ? 3 : 8 }, (_, i) => roofAt(i / (lod ? 2 : 7)));
  g.push(paint(lathe([[R - 0.02, -0.4], [R, 0.02], [R + 0.015, 0.7], [R - 0.01, WALL - 0.02], [R + 0.07, WALL - 0.06], ...roof], n), felt));
  // toono, felt flap (urkh) thrown half open, stove pipe
  g.push(paint(cyl(CROWN + 0.02, CROWN - 0.06, 0.14, 0, TOP + 0.05, 0, lod ? 12 : 28), '#96461c'), paint(cyl(CROWN - 0.1, CROWN - 0.1, 0.02, 0, TOP + 0.115, 0, lod ? 12 : 24), '#1b1714'));
  g.push(paint(box(1.35, 0.03, 0.95, 0.1, TOP + 0.13, 0.42, -0.12, 0.1, 0), '#e9e4d8'), paint(cyl(0.065, 0.065, 1.35, 0.12, TOP + 0.55, -0.2, 8), '#77797b'));
  // door: frame, leaf, painted panels
  const z = -R;
  g.push(paint(box(1.16, 1.66, 0.2, 0, 0.80, z + 0.03), '#a34a1c'), paint(box(0.92, 1.42, 0.06, 0, 0.80, z - 0.09), '#b85a22'), paint(box(1.3, 0.12, 0.3, 0, 1.64, z), '#a34a1c'));
  if (!lod) {
    g.push(paint(cyl(0.085, 0.085, 0.1, 0.12, TOP + 1.2, -0.2, 8), '#5c5d5e'));
    for (let i = 0; i < 4; i++) g.push(paint(box(CROWN * 2, 0.05, 0.05, 0, TOP + 0.16, 0, 0, i * Math.PI / 4, 0), '#a34a1c'));
    for (const y of [0.42, 1.16]) g.push(paint(box(0.7, 0.52, 0.02, 0, y, z - 0.125), '#1f6fa8'), paint(box(0.6, 0.42, 0.02, 0, y, z - 0.135), '#c9782e'), paint(box(0.26, 0.26, 0.02, 0, y, z - 0.145, 0, 0, Math.PI / 4), '#2c8a55'), paint(box(0.13, 0.13, 0.02, 0, y, z - 0.155, 0, 0, Math.PI / 4), '#f2d34a'));
    g.push(paint(box(0.05, 0.16, 0.05, 0.38, 0.8, z - 0.15), '#c9a24a'));
    // horsehair ropes around the wall and over the roof
    for (const y of [0.45, 0.92, 1.36]) g.push(paint(ring(R + 0.02, y, 0.022), '#8a7a62'));
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * 6.283 + 0.26;
      for (const lean of [-0.42, 0.42]) for (let k = 0; k < 3; k++) {
        const p = (t) => { const [r, y] = roofAt(t), b = a + lean * (1 - t); return new Vector3(Math.sin(b) * r, y + 0.02, Math.cos(b) * r); }, A = p(k / 3), B = p((k + 1) / 3), d = B.clone().sub(A), c = new CylinderGeometry(0.013, 0.013, d.length(), 4);
        c.rotateX(Math.PI / 2).lookAt(d).translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2); g.push(paint(c, '#9c8c72'));
      }
      const c = new CylinderGeometry(0.012, 0.012, WALL, 4).translate(Math.sin(a) * (R + 0.05), WALL / 2, Math.cos(a) * (R + 0.05)); g.push(paint(c, '#9c8c72'));
    }
  }
  return mergeGeometries(g);
}
export const gerMaterial = () => paintedMaterial('ger', { roughness: 0.95 }, {
  vPars: 'varying vec3 vO; varying float vSeed;', vBegin: 'vO = position; vSeed = fract(instanceMatrix[3].x * 0.137 + instanceMatrix[3].z * 0.071);',
  fPars: 'varying vec3 vO; varying float vSeed;',
  fColor: `if (vColor.r > 0.95 && vColor.b > 0.95) { // canvas over felt
      float ga = atan(vO.x, vO.z), wall = 1.0 - smoothstep(1.45, 1.52, vO.y);
      vec3 cloth = mix(vec3(0.60, 0.575, 0.52), vec3(0.50, 0.46, 0.40), vSeed * 0.8);
      float fold = vnoise(vec2(ga * 14.0, vO.y * 0.7 + vSeed * 40.0)) * 0.6 + vnoise(vec2(ga * 37.0, vO.y * 1.6)) * 0.4;
      cloth *= 0.84 + 0.26 * fold; cloth *= mix(0.55, 1.0, smoothstep(0.0, 0.38, vO.y + (fold - 0.5) * 0.3)); // damp foot of the wall
      cloth = mix(cloth, vec3(0.30, 0.24, 0.17), smoothstep(0.16, 0.04, vO.y) * 0.8);
      float seam = abs(fract(ga * 3.0 / 6.2832 * 4.0) - 0.5); cloth *= 1.0 - 0.22 * smoothstep(0.012, 0.0, seam) * (1.0 - wall);
      // blue hem of the roof cover, ornament on newer ones
      float hem = smoothstep(1.41, 1.425, vO.y) * (1.0 - smoothstep(1.60, 1.615, vO.y)), u = fract(ga * 26.0 / 6.2832), v = (vO.y - 1.42) / 0.18;
      float key = step(0.18, v) * step(v, 0.82) * max(step(abs(u - 0.5), 0.12), step(0.62, v) * step(abs(u - 0.32), 0.3)) ;
      cloth = mix(cloth, mix(vec3(0.045, 0.16, 0.42), vec3(0.62, 0.60, 0.54), key), hem * step(0.35, vSeed));
      diffuseColor.rgb = cloth;
    }`,
  fEmissive: 'if (vColor.r > 0.95 && vColor.b > 0.95) totalEmissiveRadiance += diffuseColor.rgb * 0.05;',
});

/** Festival tent (maikhan) with blue appliqué. */
export function tentGeometry() {
  const W = 2.3, H = 2.5, L = 2.7, side = [[W, 0], [W - 0.1, 0.65], [W * 0.62, 1.25], [W * 0.28, 1.95], [0, H]], g = [];
  const strip = (color, off, z0, z1) => { for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { const [x0, y0] = side[i], [x1, y1] = side[i + 1], dx = x1 - x0, dy = y1 - y0; g.push(paint(box(0.02, Math.hypot(dx, dy) + 0.02, z1 - z0, s * ((x0 + x1) / 2 + off), (y0 + y1) / 2 + off * 0.4, (z0 + z1) / 2, 0, 0, -s * Math.atan2(dx, dy)), color)); } };
  strip('#fffefa', 0, -L, L); for (const z of [-L, L - 0.28, -0.14]) strip('#1b56a6', 0.014, z, z + 0.28);
  for (const z of [-L, L]) { const right = side.map(([x, y]) => new Vector2(x, y)), left = side.slice(0, 4).reverse().map(([x, y]) => new Vector2(-x, y)); g.push(paint(new ShapeGeometry(new Shape([...right, ...left])).translate(0, 0, z), '#f4f0e6')); }
  g.push(paint(new ShapeGeometry(new Shape([new Vector2(-0.6, 0), new Vector2(0.6, 0), new Vector2(0, 1.95)])).translate(0, 0, -L - 0.02), '#2a221a'));
  g.push(paint(cyl(0.04, 0.04, 2 * L + 0.7, 0, H + 0.02, 0, 6, Math.PI / 2), '#7a5a36'));
  for (const z of [-L - 0.05, L + 0.05]) g.push(paint(cyl(0.04, 0.04, H, 0, H / 2, z, 6), '#7a5a36'));
  return mergeGeometries(g);
}

/** Standing figure in a deel (robe, sash, boots) or in town clothes. White parts take the instance colour. */
export function personGeometry(kind) {
  const skin = '#b98260', g = [], deel = kind !== 'town' && kind !== 'cheer', up = kind === 'cheer';
  if (deel) g.push(paint(lathe([[0.001, 1.46], [0.10, 1.45], [0.20, 1.36], [0.205, 1.18], [0.18, 0.98], [0.215, 0.80], [0.245, 0.36], [0.24, 0.33]], 12).scale(1.06, 1, 0.72), '#fff'), paint(cyl(0.2, 0.2, 0.13, 0, 1.0, 0, 12).scale(1.03, 1, 0.74), '#e09a1e'), paint(box(0.035, 0.46, 0.02, 0.07, 1.24, 0.142, -0.06, 0, 0.28), '#e8c04a'));
  else g.push(paint(lathe([[0.001, 1.46], [0.10, 1.45], [0.20, 1.37], [0.20, 1.15], [0.175, 0.88], [0.17, 0.84]], 10).scale(1.05, 1, 0.66), '#fff'));
  for (const s of [-1, 1]) {
    if (up) g.push(paint(cyl(0.06, 0.045, 0.62, s * 0.3, 1.62, 0.02, 6, 0, 0, -s * 0.32), '#fff'), paint(new SphereGeometry(0.05, 6, 5).translate(s * 0.4, 1.95, 0.02), skin));
    else g.push(paint(cyl(0.045, 0.062, 0.58, s * 0.262, 1.1, 0.02, 7, 0.05, 0, s * 0.13), '#fff'), paint(new SphereGeometry(0.048, 6, 5).translate(s * 0.3, 0.79, 0.03), skin));
    if (deel) g.push(paint(cyl(0.075, 0.08, 0.4, s * 0.1, 0.2, 0, 8), '#2a1c14'), paint(box(0.12, 0.09, 0.27, s * 0.1, 0.045, 0.05), '#2a1c14'));
    else g.push(paint(cyl(0.062, 0.088, 0.86, s * 0.095, 0.45, 0, 8), '#2f3a52'), paint(box(0.1, 0.08, 0.26, s * 0.1, 0.04, 0.05), '#d8d4cc'));
  }
  g.push(paint(cyl(0.05, 0.05, 0.1, 0, 1.48, 0, 7), skin), paint(new SphereGeometry(0.103, 12, 9).scale(0.94, 1.18, 1).translate(0, 1.62, 0.005), skin), paint(new SphereGeometry(0.110, 10, 6, 0, 6.3, 0, 1.7).scale(0.97, 1.16, 1.02).rotateX(-0.45).translate(0, 1.635, -0.008), '#17110e'));
  if (kind === 'fedora') g.push(paint(cyl(0.2, 0.2, 0.018, 0, 1.695, 0, 14).scale(1, 1, 1), '#4a3a2a'), paint(cyl(0.112, 0.09, 0.13, 0, 1.765, 0, 12), '#4a3a2a'), paint(cyl(0.114, 0.112, 0.03, 0, 1.715, 0, 12), '#1c1511'));
  if (kind === 'malgai') g.push(paint(cyl(0.135, 0.15, 0.085, 0, 1.72, 0, 12), '#2a1b12'), paint(new ConeGeometry(0.115, 0.2, 12).translate(0, 1.85, 0), '#1c4f9c'), paint(new SphereGeometry(0.024, 6, 5).translate(0, 1.965, 0), '#c92a1e'));
  return mergeGeometries(g);
}
/** Rider and saddle for the standing horse; optionally with an uurga, the herder's pole lasso. */
export function riderGeometry(uurga) {
  const g = [], y = 1.33, skin = '#b98260';
  g.push(paint(box(0.42, 0.1, 0.62, 0, y - 0.04, -0.02), '#8a1f1a'), paint(box(0.34, 0.2, 0.06, 0, y + 0.1, 0.24, -0.2), '#6a4322'), paint(box(0.34, 0.2, 0.06, 0, y + 0.1, -0.3, 0.2), '#6a4322'));
  const top = personGeometry('fedora'), p = top.attributes.position, c = top.attributes.color, pos = [], col = [];
  for (let i = 0; i < p.count; i += 3) if (Math.min(p.getY(i), p.getY(i + 1), p.getY(i + 2)) > 0.78) for (let k = i; k < i + 3; k++) { pos.push(p.getX(k), p.getY(k) + y - 0.78, p.getZ(k)); col.push(c.getX(k), c.getY(k), c.getZ(k)); }
  const t = top.clone(); for (const n of Object.keys(t.attributes)) t.deleteAttribute(n);
  t.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); t.setAttribute('color', new BufferAttribute(new Float32Array(col), 3)); t.computeVertexNormals(); g.push(t);
  for (const s of [-1, 1]) g.push(paint(cyl(0.09, 0.12, 0.62, s * 0.29, y - 0.12, 0.12, 8, 0.55, 0, s * 0.35), '#fff'), paint(cyl(0.065, 0.075, 0.45, s * 0.4, y - 0.52, 0.14, 7, -0.25), '#231812'), paint(box(0.1, 0.08, 0.27, s * 0.4, y - 0.75, 0.24), '#231812'));
  if (uurga) g.push(paint(cyl(0.022, 0.014, 5.4, 0.34, y + 1.25, 0.9, 6, 1.05), '#c9a469'), paint(new TorusGeometry(0.34, 0.01, 4, 16).translate(0.34, y + 2.45, 3.35), '#e8dfc8'));
  return mergeGeometries(g.map((q) => { q.deleteAttribute('uv'); return q; }));
}

// ---- stone
export function rockGeometry(detail, seed, { flat = 0.72, rough = 1.1 } = {}) {
  let g = new IcosahedronGeometry(1, detail); g.deleteAttribute('uv'); g.deleteAttribute('normal'); g = mergeVertices(g); const p = g.attributes.position, v = new Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); v.multiplyScalar(1 + (fbm(v.x * 1.4 + seed, v.y * 1.4 + v.z * 1.9 + 9, 4) - 0.45) * rough);
    v.y = Math.max(-0.4, v.y * flat); v.x = Math.max(v.x, -0.75); v.z = Math.min(v.z, 0.8); p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals(); return g;
}
export async function stoneMaterial(kit) {
  const [rockD] = await Promise.all([kit.texture('rock_d.webp')]);
  return patch(new MeshStandardMaterial({ roughness: 0.92 }), 'stone-steppe', {
    uniforms: { rockD: { value: rockD } }, vPars: 'varying vec3 vO, vON;', vBegin: 'vO = position * vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)); vON = normal;',
    fPars: NOISE + 'uniform sampler2D rockD; varying vec3 vO, vON;',
    fColor: `vec3 tb = pow(abs(normalize(vON)), vec3(4.0)); tb /= tb.x + tb.y + tb.z; vec3 rk = texture2D(rockD, vO.zy * 0.4).rgb * tb.x + texture2D(rockD, vO.xz * 0.4).rgb * tb.y + texture2D(rockD, vO.xy * 0.4).rgb * tb.z;
      rk = mix(vec3(dot(rk, vec3(0.33))), rk, 0.35) * 1.35 * vec3(1.05, 1.0, 0.94); float li = vnoise(vO.xz * 3.1 + vO.y * 4.0) * 0.6 + vnoise(vO.xy * 9.0) * 0.4;
      rk = mix(rk, vec3(0.44, 0.22, 0.03), smoothstep(0.66, 0.74, li) * 0.7); rk = mix(rk, vec3(0.30, 0.32, 0.22), smoothstep(0.30, 0.22, li) * 0.5);
      diffuseColor.rgb = rk;` + HAZE_FOG,
  });
}

// ---- meshes prepared from CC-BY models, see CREDITS-steppe.md
export async function loadModels(kit) {
  const loader = new GLTFLoader(), open = async (f) => { const { scene } = await loader.loadAsync(url('textures/steppe/' + f)), out = {}; scene.traverse((o) => { if (o.isMesh) { out[o.name] = o.geometry; o.geometry.userData.name = o.name; o.material.dispose(); } }); return out; };
  const [herd, uaz, moto, uazD, motoD] = await Promise.all([open('herd.glb'), open('uaz.glb'), open('moto.glb'), kit.texture('steppe/uaz.webp', { repeat: false }), kit.texture('steppe/moto.webp', { repeat: false })]);
  uazD.flipY = motoD.flipY = false; uazD.needsUpdate = motoD.needsUpdate = true;
  for (const [n, g] of Object.entries({ ...herd, ...uaz })) if (!n.startsWith('goat')) { g.setAttribute('part', g.attributes.color); g.deleteAttribute('color'); }
  for (const g of Object.values(moto)) g.deleteAttribute('color');
  const PART = { vPars: 'attribute vec3 part; varying vec3 vPart, vO;', vBegin: 'vPart = part; vO = position;' }, pars = NOISE + 'varying vec3 vPart, vO;';
  const horse = patch(new MeshStandardMaterial({ roughness: 0.62 }), 'horse', {
    vPars: PART.vPars, vBegin: PART.vBegin + 'if (part.y > 0.5 && position.z < -0.4) transformed.x += sin(uTime * 2.3 + instanceMatrix[3].x) * 0.10 * smoothstep(1.3, 0.6, position.y);',
    fPars: pars, fColor: `vec3 coat = vColor.rgb, hair = mix(coat * 0.16, coat * 1.5, step(0.75, fract(coat.r * 37.0)));
      float hs = vnoise(vO.zy * vec2(9.0, 3.0)) * 0.5 + vnoise(vO.zy * vec2(40.0, 12.0)) * 0.5;
      diffuseColor.rgb = mix(coat * (0.35 + 0.8 * vPart.r) * (0.88 + 0.24 * hs), hair * (0.6 + 0.8 * vnoise(vO.zy * vec2(70.0, 8.0))), vPart.g); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.01), vPart.b);
      diffuseColor.rgb *= mix(0.22, 1.0, smoothstep(0.12, 0.55, vO.y));` + HAZE_FOG,
  });
  const sheep = patch(new MeshStandardMaterial({ roughness: 1 }), 'sheep', {
    vPars: PART.vPars + NOISE, vBegin: PART.vBegin + 'transformed += normal * part.r * (vnoise(position.zy * 22.0) * 0.05 + vnoise(position.xz * 14.0) * 0.04 - 0.02); transformed.x *= 1.0 + 0.28 * part.r;',
    fPars: pars, fColor: `float wl = vnoise(vO.zy * 26.0) * 0.5 + vnoise(vO.zy * 70.0 + vO.x * 40.0) * 0.5;
      diffuseColor.rgb = mix(vColor.rgb, vec3(0.50, 0.455, 0.375) * (0.55 + 0.6 * wl) * mix(0.62, 1.0, smoothstep(0.35, 0.6, vO.y)), step(0.5, vPart.r));` + HAZE_FOG,
  });
  const goat = patch(new MeshStandardMaterial({ roughness: 0.9, vertexColors: true }), 'goat', { fColor: HAZE_FOG });
  const car = patch(new MeshStandardMaterial({ map: uazD, roughness: 0.42, metalness: 0.1, envMapIntensity: 1.1 }), 'uaz', {
    vPars: PART.vPars, vBegin: PART.vBegin, fPars: pars + 'float gGlass;',
    fColor: `float lum = max(diffuseColor.r, 0.0), body = vPart.g * smoothstep(0.25, 0.5, (diffuseColor.r - diffuseColor.b) / max(diffuseColor.r, 0.01));
      vec3 base = diffuseColor.rgb / max(vColor.rgb, vec3(0.02)); lum = max(base.r, base.g); body = vPart.g * smoothstep(0.35, 0.6, (base.r - base.b) / max(base.r, 0.01)); gGlass = vPart.b;
      diffuseColor.rgb = mix(base, vColor.rgb * lum * 1.3, body); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.02, 0.025, 0.03), gGlass);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.23, 0.14), smoothstep(1.0, 0.25, vO.y) * 0.45 * (0.5 + vnoise(vO.zy * 6.0)));` + HAZE_FOG,
    fRough: 'roughnessFactor = mix(roughnessFactor, 0.08, gGlass);',
  });
  const bike = patch(new MeshStandardMaterial({ map: motoD, roughness: 0.45, metalness: 0.35 }), 'moto', { fColor: HAZE_FOG });
  return { ...herd, ...uaz, ...moto, materials: { horse, sheep, goat, car, bike } };
}
