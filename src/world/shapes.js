// Building blocks for props: coloured primitives, a sign atlas, and batches that merge everything small by material.
import { BoxGeometry, BufferAttribute, CanvasTexture, Color, CylinderGeometry, DoubleSide, Matrix4, Mesh, MeshStandardMaterial, Object3D, PlaneGeometry, SRGBColorSpace } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { NOISE, patch } from './lib.js';

const FONT = '"Arial Black", "Helvetica Neue", "Hiragino Kaku Gothic StdN", "Hiragino Sans", sans-serif';

/** paint(geometry, colour, matrix?) gives vertex colours for batch.solid and batch.metal; T(x, y, z, rx, ry, rz) = matrix; box and cyl take size, then position and rotation. */
export const paint = (g, color, m) => {
  g = g.index ? g.toNonIndexed() : g; const c = new Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new BufferAttribute(a, 3)); g.deleteAttribute('uv'); if (m) g.applyMatrix4(m);
  return g;
};
export const T = (x, y, z, rx = 0, ry = 0, rz = 0) => { const o = new Object3D(); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.updateMatrix(); return o.matrix; };
export const box = (w, h, d, x, y, z, rx, ry, rz) => new BoxGeometry(w, h, d).applyMatrix4(T(x, y, z, rx, ry, rz));
export const cyl = (r0, r1, h, x, y, z, n = 10, rx, ry, rz) => new CylinderGeometry(r1, r0, h, n).applyMatrix4(T(x, y, z, rx, ry, rz));


/** One canvas for every sign. draw({ g, cell, text }); cell(name, x, y, w, h, (w, h) => ...) draws in local pixels and registers the cell. Use it with sign(). */
export function createAtlas(kit, size, draw) {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'), cells = {};
  const cell = (name, x, y, w, h, paintCell) => { g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); paintCell(w, h); g.restore(); cells[name] = [(x + 2) / size, 1 - (y + h - 2) / size, (w - 4) / size, (h - 4) / size]; };
  const text = (t, x, y, px, color, max, weight = 900, align = 'center') => { g.font = `${weight} ${px}px ${FONT}`; g.fillStyle = color; g.textAlign = align; g.textBaseline = 'middle'; g.fillText(t, x, y, max); };
  draw({ g, cell, text });
  const tex = kit.own(new CanvasTexture(c)); tex.colorSpace = SRGBColorSpace; tex.anisotropy = 8;
  return { tex, cells };
}
/** Plane showing an atlas cell. Local +Z is its front. */
export const sign = ({ cells }, name, w, h, m, seg = 1) => {
  const g = new PlaneGeometry(w, h, seg, 1), [u, v, cw, ch] = cells[name], uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u + uv.getX(i) * cw, v + uv.getY(i) * ch);
  return m ? g.applyMatrix4(m) : g;
};
export const at = (m, ...local) => new Matrix4().multiplyMatrices(m, T(...local));

/** Merges a list of geometries (same attributes) into one mesh under kit.root. */
export function merged(kit, list, material, cast = true) {
  if (!list.length) return;
  const m = new Mesh(mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g))), material);
  m.castShadow = cast; m.receiveShadow = true; kit.root.add(m);
  return m;
}

/** Lists to fill with add(list, matrix, ...geometries): solid and metal take paint()ed shapes, signs take sign() planes. Call finish() once. */
export function createBatch(kit, atlas) {
  const solid = [], metal = [], signs = [];
  return {
    atlas, solid, metal, signs,
    add: (list, m, ...geos) => geos.forEach((g) => list.push(m ? g.applyMatrix4(m) : g)),
    finish() {
      merged(kit, solid, patch(new MeshStandardMaterial({ vertexColors: true, roughness: 0.62, side: DoubleSide }), 'solid', { fPars: NOISE, fColor: 'diffuseColor.rgb *= 0.88 + 0.16 * vnoise(vW.xz * 1.1 + vW.y * 0.9);' }));
      merged(kit, metal, patch(new MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.8 }), 'metal'));
      if (signs.length) merged(kit, signs, patch(new MeshStandardMaterial({ map: atlas.tex, roughness: 0.45 }), 'signs'), false);
    },
  };
}
