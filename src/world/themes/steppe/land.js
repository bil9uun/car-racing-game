// Shape of the land: swells, valleys with water, distant ranges and jeep tracks.
import { BufferAttribute, BufferGeometry, Mesh, MeshStandardMaterial, ShaderMaterial } from 'three';
import { fbm, mix, NOISE, noise, patch, shared, smooth } from '../../lib.js';
import { haze, HAZE_FOG, SUN } from './light.js';

/** Slow river west of the start straight: centre line x(z) and half width. */
const RIVER = { level: -3.4, from: -560, to: 660, reach: 190, x: (z) => 318 + 62 * Math.sin(z / 118 + 0.6) + 24 * Math.sin(z / 47), half: (z) => (9 + 7 * noise(z / 60, 4) + 26 * Math.exp(-(((z - 190) / 85) ** 2))) * smooth(-560, -430, z) * smooth(660, 520, z) };
/** Lake inside the loop, below the road at s = 2850..3150. */
const LAKE = { x: 548, z: 268, level: 4.3, reach: 95 };
const lakeEdge = (x, z) => { const a = Math.atan2(z - LAKE.z, x - LAKE.x); return 68 + 16 * Math.sin(a * 2 + 0.7) + 9 * Math.sin(a * 3 + 2) + 5 * Math.sin(a * 7); };

const KNOLL = { x: 862.6, z: 920.7 };

/** Signed distance to the shore, metres; negative in the water. */
export const shore = (x, z) => Math.min(Math.hypot(x - LAKE.x, z - LAKE.z) - lakeEdge(x, z), z > RIVER.from && z < RIVER.to ? Math.abs(x - RIVER.x(z)) - RIVER.half(z) : 1e3);

const ridged = (x, z) => { let s = 0, a = 0.5; for (let o = 0; o < 4; o++) { const n = 1 - Math.sqrt((noise(x, z) * 2 - 1) ** 2 + 0.012); s += a * n * n; x = x * 2.13 + 5; z = z * 2.13 + 9; a *= 0.42; } return s; };

export function hills({ center }, x, z, { d, base }) {
  const open = smooth(0.34, 0.6, noise(x / 1500 + 4.3, z / 1500 + 2.6));
  let h = base + 9 * (fbm(x / 130 + 3, z / 130 + 8, 3) - 0.44) * smooth(18, 120, d) + 105 * (fbm(x / 520 + 1.7, z / 520 + 5.2, 3) - 0.40) * smooth(40, 420, d);
  h += (430 * ridged(x / 2300 + 2.2, z / 2300 + 6.1) - 40) * smooth(620, 3400, Math.hypot(x - center.x, z - center.z) - 500) * mix(0.35, 1, open);
  for (const [level, reach, edge] of [[LAKE.level, LAKE.reach, Math.hypot(x - LAKE.x, z - LAKE.z) - lakeEdge(x, z)], [RIVER.level, RIVER.reach, z > RIVER.from - 150 && z < RIVER.to + 150 ? Math.abs(x - RIVER.x(z)) - RIVER.half(z) + 9 * (1 - smooth(-560, -430, z) * smooth(660, 520, z)) : 1e3]]) {
    if (edge > reach) continue;
    const bed = level + (edge < 0 ? Math.max(-2.2, edge * 0.16) : 0.05 + edge * 0.045);
    h = mix(bed, h, smooth(0, reach, edge) ** 1.3);
  }
  h -= base; // the kit fades hills in over 17..75 m; undo that for the knoll under the ovoo
  const knoll = 1 - smooth(4, 34, Math.hypot(x - KNOLL.x, z - KNOLL.z)); if (knoll > 0) h += 3.6 * knoll * smooth(16, 27, d) / Math.max(0.02, smooth(17, 75, d));
  return h;
}

/** Verges stay low: the horizon must be visible from the car. */
export const bank = (kit, i, side) => { const s = i * kit.STEP; return 2.4 * (noise(s / 120 + (side > 0 ? 40 : 7), side * 3 + 11) - 0.62) * smooth(200, 420, Math.min(s, kit.LENGTH - s)); };

export function createWater(kit) {
  const pos = [], idx = [], quad = (a, b, c, d) => { const o = pos.length / 3; pos.push(...a, ...b, ...c, ...d); idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); };
  for (let z = RIVER.from; z < RIVER.to; z += 12) { const w = (k) => [RIVER.x(k) - RIVER.half(k) - 9, RIVER.x(k) + RIVER.half(k) + 9], [a, b] = w(z), [c, d] = w(z + 12); quad([a, RIVER.level, z], [c, RIVER.level, z + 12], [b, RIVER.level, z], [d, RIVER.level, z + 12]); }
  quad([LAKE.x - 110, LAKE.level, LAKE.z - 110], [LAKE.x - 110, LAKE.level, LAKE.z + 110], [LAKE.x + 110, LAKE.level, LAKE.z - 110], [LAKE.x + 110, LAKE.level, LAKE.z + 110]);
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setIndex(idx); g.computeVertexNormals();
  const m = new Mesh(g, patch(new MeshStandardMaterial({ color: 0x0a1a20, roughness: 0.09, metalness: 0, envMapIntensity: 1.5 }), 'water', {
    fPars: NOISE,
    fColor: HAZE_FOG,
    fNormal: `float wd = length(vViewPosition); vec2 wq = vW.xz;
      vec2 wn = (vec2(vnoise(wq * 1.7 + uTime * vec2(0.9, 0.5)), vnoise(wq * 1.7 + 31.0 - uTime * vec2(0.6, 0.8))) * (1.0 - 0.75 * smoothstep(20.0, 160.0, wd)) + 0.38 * smoothstep(20.0, 160.0, wd) + vec2(vnoise(wq * 0.35 + uTime * 0.25), vnoise(wq * 0.35 + 17.0 - uTime * 0.2)) * 1.4 - 1.2) * mix(0.07, 0.018, smoothstep(20.0, 200.0, wd));
      normal = normalize((viewMatrix * vec4(wn.x, 1.0, wn.y, 0.0)).xyz);`,
  }));
  m.receiveShadow = true; m.renderOrder = 5; kit.root.add(m);
}

/** Three ranges beyond the terrain, each fainter and bluer. Self-lit with their own aerial perspective. */
export function createRanges(kit) {
  const { center } = kit, SEG = 900, ROWS = 14;
  const material = new ShaderMaterial({
    uniforms: { grain: shared.grain },
    vertexShader: 'attribute float haze; varying float vH; varying vec3 vW, vN; void main(){ vH = haze; vN = normal; vW = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: NOISE + /* glsl */ `
      varying float vH; varying vec3 vW, vN;
      void main() {
        vec3 n = normalize(vN); float t = vnoise(vW.xz * 0.004 + vW.y * 0.01) * 0.6 + vnoise(vW.xz * 0.013) * 0.4;
        float wood = 0.7 * smoothstep(-0.10, 0.45, n.z + (t - 0.5) * 0.5) * smoothstep(0.25, 0.85, t + 0.25 * (vnoise(vW.xz * 0.02 + vW.y * vec2(0.03, 0.021)) - 0.5));
        vec3 c = mix(mix(vec3(0.30, 0.25, 0.11), vec3(0.24, 0.20, 0.15), smoothstep(0.45, 0.75, t)), vec3(0.05, 0.07, 0.04), wood);
        float d = dot(n, vec3(${SUN.dir.join(', ')}));
        c *= vec3(1.0, 0.80, 0.56) * 2.4 * smoothstep(-0.35, 0.95, d) + vec3(0.30, 0.38, 0.56) * 0.9;
        gl_FragColor = vec4(mix(c, ${haze('vW - cameraPosition')} * vec3(0.92, 0.97, 1.04), vH), 1.0);
      }`,
  });
  [[5300, 380, 0.42, 3], [6400, 640, 0.60, 11], [7500, 940, 0.75, 23]].forEach(([radius, tall, hazy, seed], k) => {
    const pos = [], fog = [], idx = [];
    for (let j = 0; j <= ROWS; j++) for (let i = 0; i <= SEG; i++) {
      const a = i / SEG * 2 * Math.PI, t = j / ROWS, r = radius - 900 + 1100 * t, ax = Math.cos(a) * 9 + 40, az = Math.sin(a) * 9 + 40;
      const crest = tall * (0.30 + 1.05 * ridged(ax * 0.33 + seed, az * 0.33) * (0.55 + 0.9 * noise(ax * 0.21 + seed, az * 0.21 + 3)));
      const spur = 0.62 + 0.75 * ridged(ax * 1.5 + seed + t * 0.35, az * 1.5 + t * 0.35);
      const y = -160 + (crest + 160) * (t ** 1.25) * mix(spur, 1, t ** 3) + 14 * (noise(ax * 7, az * 7) - 0.5) * t;
      pos.push(center.x + Math.sin(a) * r, y, center.z + Math.cos(a) * r); fog.push(mix(1, hazy, smooth(-60, tall * 0.55, y)));
      if (i < SEG && j < ROWS) { const p = j * (SEG + 1) + i, q = p + SEG + 1; idx.push(p, p + 1, q, p + 1, q + 1, q); }
    }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('haze', new BufferAttribute(new Float32Array(fog), 1)); g.setIndex(idx); g.computeVertexNormals();
    if (g.attributes.normal.getY(0) < 0) { const n = g.attributes.normal.array; for (let i = 0; i < n.length; i++) n[i] = -n[i]; }
    material.side = 2; const m = new Mesh(g, material); m.renderOrder = 7 - k * 0.1; m.frustumCulled = false; kit.root.add(m);
  });
}
