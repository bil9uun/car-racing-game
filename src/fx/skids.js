// Skid marks: a ring buffer of road-hugging quads, one mesh.
import {
  BufferAttribute, BufferGeometry, DataTexture, DynamicDrawUsage, LinearFilter, LinearMipmapLinearFilter,
  Mesh, MeshBasicMaterial, RepeatWrapping,
} from 'three';
import { ringUploader } from './ring.js';

/** Alpha across the tyre (u): soft shoulders and tread grooves; along (v): rubber grain. */
function treadTexture(w = 64, h = 64) {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = (x + 0.5) / w;
    const edge = Math.min(1, u / 0.16, (1 - u) / 0.16);
    const groove = [0.3, 0.5, 0.7].some((g) => Math.abs(u - g) < 0.028) ? 0.45 : 1;
    const grain = 0.72 + 0.28 * Math.random();
    data.fill(255 * edge * groove * grain, (y * w + x) * 4, (y * w + x) * 4 + 4);
  }
  const t = new DataTexture(data, w, h);
  t.wrapT = RepeatWrapping; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

export function createSkids(segments = 5000) {
  const geometry = new BufferGeometry();
  const position = new BufferAttribute(new Float32Array(segments * 12), 3).setUsage(DynamicDrawUsage);
  const color = new BufferAttribute(new Float32Array(segments * 16), 4).setUsage(DynamicDrawUsage);
  const uv = new BufferAttribute(new Float32Array(segments * 8), 2).setUsage(DynamicDrawUsage);
  const index = new Uint32Array(segments * 6);
  for (let i = 0; i < segments; i++) index.set([0, 1, 2, 2, 1, 3].map((k) => i * 4 + k), i * 6);
  geometry.setIndex(new BufferAttribute(index, 1));
  geometry.setAttribute('position', position);
  geometry.setAttribute('color', color);
  geometry.setAttribute('uv', uv);
  const material = new MeshBasicMaterial({
    color: 0xffffff, vertexColors: true, alphaMap: treadTexture(), transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;

  const ring = ringUploader([position, color, uv], segments, 4);
  const P = position.array, C = color.array, U = uv.array;

  return {
    mesh,
    /** a and b are cross-sections {lx,ly,lz,rx,ry,rz,alpha,v}. */
    add(a, b) {
      const head = ring.next(), p = head * 12;
      P[p] = a.lx; P[p + 1] = a.ly; P[p + 2] = a.lz; P[p + 3] = a.rx; P[p + 4] = a.ry; P[p + 5] = a.rz;
      P[p + 6] = b.lx; P[p + 7] = b.ly; P[p + 8] = b.lz; P[p + 9] = b.rx; P[p + 10] = b.ry; P[p + 11] = b.rz;
      for (let k = 0; k < 4; k++) {
        const o = head * 16 + k * 4;
        C[o] = 0.012; C[o + 1] = 0.01; C[o + 2] = 0.009; C[o + 3] = k < 2 ? a.alpha : b.alpha;
        U[head * 8 + k * 2] = k % 2; U[head * 8 + k * 2 + 1] = k < 2 ? a.v : b.v;
      }
    },
    flush: ring.flush,
    clear() { P.fill(0); ring.clear(); },
  };
}
