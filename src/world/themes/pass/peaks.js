// The mountains from 1.5 to 5.1 km: the eroded height map as two rings of grid tiles.
import { BufferAttribute, BufferGeometry, Mesh, MeshStandardMaterial } from 'three';
import { patch } from '../../lib.js';
import { C, eroded } from './land.js';
import { ALPINE, BUMP, PARS, SKY } from './snow.js';

export const mountainMaterial = (uniforms) => patch(new MeshStandardMaterial({ roughness: 0.92, envMapIntensity: 1 }), 'peaks', {
  uniforms, fPars: PARS, fColor: 'vec2 gp = vW.xz; float k = 1.0; vec3 meshN = vec3(0.0, 1.0, 0.0);\n' + ALPINE + 'diffuseColor.rgb = surf;', fNormal: BUMP, fOut: SKY,
});

export function createPeaks(kit, uniforms) {
  const material = mountainMaterial(uniforms);
  for (const [inner, outer, tile, n] of [[1500, 3000, 750, 60], [3000, 5000, 1000, 34]])
    for (let z0 = -outer; z0 < outer; z0 += tile) for (let x0 = -outer; x0 < outer; x0 += tile) {
      if (x0 >= -inner && x0 < inner && z0 >= -inner && z0 < inner) continue;
      const w = n + 3, pos = [], idx = [], cell = tile / n;
      for (let j = -1; j <= n + 1; j++) for (let i = -1; i <= n + 1; i++) { // the outermost row is a skirt that hides cracks between levels
        const a = Math.max(0, Math.min(n, i)), b = Math.max(0, Math.min(n, j)), x = C.x + x0 + a * cell, z = C.z + z0 + b * cell, skirt = a !== i || b !== j;
        pos.push(x, eroded(x, z) - (skirt ? 14 : 0), z);
        if (i <= n && j <= n) { const p = (j + 1) * w + i + 1, q = p + w; idx.push(p, q, p + 1, p + 1, q, q + 1); }
      }
      const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
      g.setAttribute('normal', new BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setIndex(idx);
      const m = new Mesh(g, material); m.receiveShadow = true; m.renderOrder = 6; kit.root.add(m);
    }
}
