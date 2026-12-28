// Usage: node tools/build-traffic.mjs     public/models/<id>.race.glb -> public/models/traffic.glb
// Light copies of the cars for the city queue: one mesh per car and level of detail (nodes <id>_0 near to <id>_2 far). Windows are opaque and
// everything that cannot be seen from outside is removed. COLOR_0 = colour, _PART: 0 as coloured, 1 body paint, 2 tail light, 3 glass, 4 headlight.
// _WHEEL = height and z of the axle for a turning wheel, 0 elsewhere.
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { reorder } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { statSync } from 'node:fs';
import sharp from 'sharp';

const IDS = ['prius', 'crown', 'is300', 'lc200', 'lc300'], TARGET = [9500, 3000, 700];
const MODELS = new URL('../public/models/', import.meta.url).pathname;
const PART = { paint: 1, paint2: 1, taillight: 2, brakelight: 2, glass: 3, headlight: 4 };
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

/** Every triangle corner of a car in vehicle space: { pos, nor, col, part } with three vertices per triangle. */
async function soup(id) {
  const doc = await io.read(`${MODELS}${id}.race.glb`), out = { pos: [], nor: [], col: [], part: [], wheel: [] }, images = new Map();
  const pixels = async (t) => { if (!images.has(t)) images.set(t, await sharp(Buffer.from(t.getImage())).removeAlpha().raw().toBuffer({ resolveWithObject: true })); return images.get(t); };
  for (const node of doc.getRoot().listNodes()) if (!node.getName().startsWith('caliper')) for (const prim of node.getMesh()?.listPrimitives() ?? []) {
    const name = prim.getMaterial().getName(); if (name === 'lens' || name === 'badge') continue;
    const m = node.getWorldMatrix(), at = (s) => prim.getAttribute(s), idx = prim.getIndices(), p = [], n = [], c = [], uv = [], base = prim.getMaterial().getBaseColorFactor(), map = prim.getMaterial().getBaseColorTexture(), image = map && await pixels(map), id4 = PART[name] ?? 0, axle = node.getName().startsWith('wheel') ? [m[13], m[14]] : [0, 0];
    for (let i = 0; i < idx.getCount(); i++) {
      const v = idx.getScalar(i); at('POSITION').getElement(v, p); at('NORMAL').getElement(v, n);
      for (let r = 0; r < 3; r++) { out.pos.push(m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]); }
      const w = [0, 1, 2].map((r) => m[r] * n[0] + m[4 + r] * n[1] + m[8 + r] * n[2]), l = Math.hypot(...w) || 1; out.nor.push(w[0] / l, w[1] / l, w[2] / l);
      let rgb = base.slice(0, 3);
      if (at('COLOR_0')) { at('COLOR_0').getElement(v, c); rgb = rgb.map((x, k) => x * c[k] * (0.45 + 0.55 * (c[3] ?? 1))); }
      if (image && at('TEXCOORD_0')) { at('TEXCOORD_0').getElement(v, uv); const { data, info } = image, wrap = (x, s) => Math.min(s - 1, Math.floor((x - Math.floor(x)) * s)), k = (wrap(uv[1], info.height) * info.width + wrap(uv[0], info.width)) * info.channels; rgb = rgb.map((x, q) => x * (data[k + q] / 255) ** 2.2); }
      out.col.push(...(id4 === 1 ? [1, 1, 1] : id4 === 2 ? [0.32, 0.01, 0.012] : id4 === 3 ? [0.006, 0.008, 0.01] : id4 === 4 ? [0.75, 0.78, 0.8] : rgb)); out.part.push(id4); out.wheel.push(...axle);
    }
  }
  return out;
}

/** Keeps the triangles that show up in depth pictures taken from all round and above. Wheels are looked at without the body, since they turn. */
function visible({ pos, wheel }) {
  const N = 640, S = 3.1, tris = pos.length / 9, seen = new Uint8Array(tris);
  for (const wheels of [false, true]) for (const el of wheels ? [0.03] : [0.03, 0.35, 0.8, 1.45]) for (let a = 0; a < (el > 1 ? 1 : 16); a++) {
    const t = a / 16 * Math.PI * 2, f = [Math.cos(el) * Math.sin(t), Math.sin(el), Math.cos(el) * Math.cos(t)], r = [Math.cos(t), 0, -Math.sin(t)], u = [f[1] * r[2] - f[2] * r[1], f[2] * r[0] - f[0] * r[2], f[0] * r[1] - f[1] * r[0]];
    const depth = new Float32Array(N * N).fill(-1e9), owner = new Int32Array(N * N).fill(-1);
    for (let k = 0; k < tris; k++) {
      if ((wheel[k * 6] > 0) !== wheels) continue;
      const q = [0, 1, 2].map((i) => { const [x, y, z] = [pos[k * 9 + i * 3], pos[k * 9 + i * 3 + 1] - 0.8, pos[k * 9 + i * 3 + 2]]; return [((x * r[0] + z * r[2]) / S + 1) * N / 2, ((x * u[0] + y * u[1] + z * u[2]) / S + 1) * N / 2, x * f[0] + y * f[1] + z * f[2]]; });
      const area = (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[2][0] - q[0][0]) * (q[1][1] - q[0][1]); if (Math.abs(area) < 1e-9) continue;
      const lo = [0, 1].map((d) => Math.max(0, Math.floor(Math.min(q[0][d], q[1][d], q[2][d])))), hi = [0, 1].map((d) => Math.min(N - 1, Math.ceil(Math.max(q[0][d], q[1][d], q[2][d]))));
      for (let j = lo[1]; j <= hi[1]; j++) for (let i = lo[0]; i <= hi[0]; i++) {
        const X = i + 0.5, Y = j + 0.5, b1 = ((X - q[0][0]) * (q[2][1] - q[0][1]) - (q[2][0] - q[0][0]) * (Y - q[0][1])) / area, b2 = ((q[1][0] - q[0][0]) * (Y - q[0][1]) - (X - q[0][0]) * (q[1][1] - q[0][1])) / area;
        if (b1 < 0 || b2 < 0 || b1 + b2 > 1) continue;
        const d = q[0][2] + b1 * (q[1][2] - q[0][2]) + b2 * (q[2][2] - q[0][2]); if (d > depth[j * N + i]) { depth[j * N + i] = d; owner[j * N + i] = k; }
      }
    }
    for (const k of owner) if (k >= 0) seen[k] = 1;
  }
  return seen;
}

const doc = new Document(), scene = doc.createScene(), buffer = doc.createBuffer(), material = doc.createMaterial('traffic');
for (const id of IDS) {
  const s = await soup(id), seen = visible(s), groups = new Map();
  for (let k = 0; k < seen.length; k++) if (seen[k]) { const p = s.part[k * 3] + (s.wheel[k * 6] > 0 ? 8 : 0); if (!groups.has(p)) groups.set(p, []); groups.get(p).push(k); }
  const kept = [...groups.values()].reduce((a, g) => a + g.length, 0), sizes = [];
  TARGET.forEach((target, lod) => {
    const pos = [], nor = [], col = [], part = [], wheel = [], index = [];
    for (const [p, tris] of groups) {
      const map = new Map(), P = [], A = [], W = [], idx = []; // weld by place, colour and rough direction
      for (const k of tris) for (let i = 0; i < 3; i++) {
        const o = (k * 3 + i) * 3, n = s.nor.slice(o, o + 3), c = s.col.slice(o, o + 3), key = [0, 1, 2].map((d) => Math.round(s.pos[o + d] * 2000)).join() + n.map((v) => Math.round(v * (lod ? 1 : 3))).join() + c.map((v) => Math.round(v * 6)).join();
        if (!map.has(key)) { map.set(key, P.length / 3); P.push(...s.pos.slice(o, o + 3)); A.push(...n, ...c); W.push(...s.wheel.slice((k * 3 + i) * 2, (k * 3 + i) * 2 + 2)); }
        idx.push(map.get(key));
      }
      const share = Math.max(12, target * tris.length / kept * (p === 0 ? 0.8 : 1.3)), want = Math.min(idx.length, Math.floor(share) * 3), I = new Uint32Array(idx), V = new Float32Array(P);
      let [r] = MeshoptSimplifier.simplifyWithAttributes(I, V, 3, new Float32Array(A), 6, [0.25, 0.25, 0.25, 0.3, 0.3, 0.3], null, want, [0.012, 0.03, 0.12][lod], ['Prune']);
      if (r.length > want * 1.35) [r] = MeshoptSimplifier.simplifySloppy(I, V, 3, null, want, [0.02, 0.05, 0.2][lod]);
      const re = new Map(); for (const v of r) { if (!re.has(v)) { re.set(v, pos.length / 3); pos.push(...P.slice(v * 3, v * 3 + 3)); nor.push(...A.slice(v * 6, v * 6 + 3)); col.push(...A.slice(v * 6 + 3, v * 6 + 6)); part.push(p % 8); wheel.push(...W.slice(v * 2, v * 2 + 2)); } index.push(re.get(v)); }
    }
    const acc = (type, a) => doc.createAccessor().setType(type).setArray(a).setBuffer(buffer);
    const prim = doc.createPrimitive().setMaterial(material).setIndices(acc('SCALAR', new Uint32Array(index))).setAttribute('POSITION', acc('VEC3', new Float32Array(pos))).setAttribute('NORMAL', acc('VEC3', new Float32Array(nor))).setAttribute('COLOR_0', acc('VEC3', new Float32Array(col))).setAttribute('_PART', acc('SCALAR', new Float32Array(part))).setAttribute('_WHEEL', acc('VEC2', new Float32Array(wheel)));
    scene.addChild(doc.createNode(`${id}_${lod}`).setMesh(doc.createMesh(`${id}_${lod}`).addPrimitive(prim))); sizes.push(index.length / 3);
  });
  console.log(`${id}: ${seen.length} triangles, ${kept} visible, ${sizes.join(', ')} kept`);
}
await doc.transform(reorder({ encoder: MeshoptEncoder }));
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
await io.write(`${MODELS}traffic.glb`, doc);
console.log(`${(statSync(`${MODELS}traffic.glb`).size / 1e6).toFixed(2)} MB`);
