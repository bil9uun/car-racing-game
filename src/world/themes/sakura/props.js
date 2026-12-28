// Trackside objects of the sakura map. Everything small is merged by material; repeated things are instanced.
import {
  BufferAttribute, BufferGeometry, Color, CylinderGeometry, DoubleSide, IcosahedronGeometry, InstancedMesh, LatheGeometry, Matrix4, Mesh, MeshStandardMaterial, Object3D, PlaneGeometry, SphereGeometry, Vector2, Vector3,
} from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import * as D from '../../../track/trackData.js';
import { fbm, NOISE, patch, random } from '../../lib.js';
import { cornerSigns, drawCornerSigns, flags, gantry, grandstand } from '../../parts.js';
import { createScatter } from '../../scatter.js';
import { at, box, createAtlas, createBatch, cyl, merged, paint, sign, T } from '../../shapes.js';

const PALETTE = ['#ff2e7e', '#ff7a1a', '#ffc917', '#12b5cb', '#5b3df5', '#f7f4ee'];

const signAtlas = (kit) => createAtlas(kit, 2048, (atlas) => {
  const { g, cell, text } = atlas;
  const ads = [
    ['ХУРД', '#ff2e7e', '#fff', '#ffc917'], ['ТЭНГЭР ТОС', '#0e4fd1', '#fff', '#12b5cb'], ['САКУРА ДУГУЙ', '#fff', '#ff2e7e', '#ff9fc2'], ['ШУУРГА ЭНЕРЖИ', '#14161c', '#c6ff2e', '#5b3df5'],
    ['НҮҮДЭЛ МОТОР', '#ff7a1a', '#14161c', '#ffc917'], ['峠スピード', '#e01b2f', '#fff', '#14161c'], ['ӨНДӨР УУЛ', '#0b7f63', '#fff', '#ffc917'], ['ДАЛАЙ АУДИО', '#5b3df5', '#fff', '#ff2e7e'],
  ];
  ads.forEach(([t, bg, fg, ac], i) => cell('ad' + i, (i % 2) * 1024, Math.floor(i / 2) * 200, 1024, 200, (w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = ac; g.beginPath(); g.moveTo(0, h); g.lineTo(150, 0); g.lineTo(215, 0); g.lineTo(65, h); g.fill(); g.beginPath(); g.moveTo(w - 90, h); g.lineTo(w, 60); g.lineTo(w, h); g.fill();
    text(t, w / 2 + 50, h / 2 + 6, 128, fg, w - 330);
  }));
  cell('title', 0, 800, 2048, 300, (w, h) => { const gr = g.createLinearGradient(0, 0, w, 0); ['#ff2e7e', '#ff7a1a', '#ffc917'].forEach((k, i) => gr.addColorStop(i / 2, k)); g.fillStyle = gr; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(255,255,255,.2)'; for (let i = 0; i < 14; i++) { g.beginPath(); g.moveTo(i * 170, h); g.lineTo(i * 170 + 120, 0); g.lineTo(i * 170 + 150, 0); g.lineTo(i * 170 + 30, h); g.fill(); } text('ХУРД ФЕСТИВАЛЬ', w / 2, h / 2 + 8, 210, '#fff', w - 160); });
  drawCornerSigns(atlas, 0, 1100);
  cell('town', 1168, 1100, 512, 256, (w, h) => { g.fillStyle = '#0b3fae'; g.fillRect(0, 0, w, h); g.strokeStyle = '#fff'; g.lineWidth = 5; g.strokeRect(10, 10, w - 20, h - 20); text('桜峠', w / 2, 82, 84, '#fff'); text('Сакура давааны зам', w / 2, 186, 44, '#fff', w - 50, 700); });
  cell('shoji', 1680, 1100, 368, 256, (w, h) => { g.fillStyle = '#f3e7c8'; g.fillRect(0, 0, w, h); g.strokeStyle = '#4a3020'; g.lineWidth = 10; for (let i = 0; i <= 6; i++) { g.beginPath(); g.moveTo(i * w / 6, 0); g.lineTo(i * w / 6, h); g.stroke(); } g.lineWidth = 6; for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(0, i * h / 4); g.lineTo(w, i * h / 4); g.stroke(); } });
  const banners = [['ХУРД', '#ff2e7e', '#fff'], ['САКУРА', '#fff', '#ff2e7e'], ['桜祭り', '#12b5cb', '#fff'], ['НААДАМ', '#ffc917', '#14161c'], ['ДАВАА', '#ff7a1a', '#fff'], ['峠道', '#5b3df5', '#fff'], ['ЯЛАЛТ', '#e01b2f', '#fff'], ['疾風', '#14161c', '#ffc917']];
  banners.forEach(([t, bg, fg], i) => cell('flag' + i, i * 170, 1360, 168, 680, (w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = fg; g.globalAlpha = 0.9;
    for (const y of [h - 76, h - 40]) { g.beginPath(); g.moveTo(0, y + 26); g.lineTo(w, y - 14); g.lineTo(w, y + 2); g.lineTo(0, y + 42); g.fill(); }
    g.globalAlpha = 1; const step = Math.min(150, 560 / t.length); [...t].forEach((ch, k) => text(ch, w / 2, 24 + step * (k + 0.5), step * 0.95, fg, w - 24));
  }));
});

/** Curved Japanese hip roof with overhanging eaves; uv in metres. */
function roofGeo(w, d, rise, over) {
  const pos = [], uv = [], idx = [], N = 8, W = w / 2 + over, Dp = d / 2 + over, ridgeHalf = Math.max(0.4, w / 2 - d * 0.32);
  const quad = (a, b, length) => { // a(t), b(t): edges from ridge (t=0) to eave (t=1)
    const o = pos.length / 3;
    for (let i = 0; i <= N; i++) { const t = i / N; for (const [f, k] of [[a, 0], [b, 1]]) { const p = f(t); pos.push(...p); uv.push((k ? 1 : 0) * length / 2.2 * (0.55 + 0.45 * t) + (k ? 0 : length / 2.2 * 0.45 * (1 - t)), -t * 1.7); } }
    for (let i = 0; i < N; i++) { const q = o + i * 2; idx.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
  };
  const y = (t, corner) => rise * (1 - t) ** 1.55 + corner * 0.28 * t ** 4;
  const c = (sx, sz) => (t) => [sx * (ridgeHalf + (W - ridgeHalf) * t), y(t, 1), sz * Dp * t];
  quad(c(-1, 1), c(1, 1), W * 2); quad(c(1, -1), c(-1, -1), W * 2); quad(c(1, 1), c(1, -1), Dp * 2); quad(c(-1, -1), c(-1, 1), Dp * 2);
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

export async function createProps(kit) {
  const { frame, height, nearest, root } = kit, r = random(99), atlas = signAtlas(kit), b = createBatch(kit, atlas), { solid, metal, signs, add } = b;
  const [roofD, roofN, rockD, rockN, woodD, woodN] = await Promise.all([
    kit.texture('roof_d.webp'), kit.texture('roof_n.webp', { srgb: false }), kit.texture('rock_d.webp'), kit.texture('rock_n.webp', { srgb: false }), kit.texture('wood_d.webp'), kit.texture('wood_n.webp', { srgb: false }),
  ]);
  const roofs = [], woods = [];

  // ---- festival arch over the start line: a faceted ribbon of coloured panels
  {
    const m = frame(0.4, 0), pts = [], N = 34;
    for (let i = 0; i <= N; i++) { const a = Math.PI * i / N, c = Math.cos(a), s = Math.sin(a); pts.push([Math.sign(c) * Math.abs(c) ** 0.62 * 16.4, 11.2 * s ** 0.62]); }
    const normal = pts.map((_, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(N, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; });
    const colors = ['#ff2e7e', '#ff4f63', '#ff7a1a', '#ffa21a', '#ffc917', '#12b5cb', '#5b3df5'];
    for (let i = 0; i < N; i++) {
      const th = 1.5, dz = 1.7;
      const ring = (k) => { const [x, y] = pts[k], [nx, ny] = normal[k]; return [[x, y, -dz], [x - nx * th * 0.5, y - ny * th * 0.5, -dz * 1.35], [x - nx * th, y - ny * th, -dz * 0.72], [x - nx * th, y - ny * th, dz * 0.72], [x - nx * th * 0.5, y - ny * th * 0.5, dz * 1.35], [x, y, dz]]; };
      const A = ring(i), B = ring(i + 1);
      for (let k = 0; k < 6; k++) {
        const q = [A[k], A[(k + 1) % 6], B[k], B[(k + 1) % 6]];
        for (const [n, tri] of [[q[0], q[1], q[2]], [q[1], q[3], q[2]]].entries()) {
          const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(tri.flat()), 3)); g.computeVertexNormals(); g.setAttribute('uv', new BufferAttribute(new Float32Array(6), 2));
          solid.push(paint(g, colors[Math.floor(i / N * 6.99 + r() * 1.4 + n * 0.5) % 7], m));
        }
      }
    }
    for (const sx of [-1, 1]) add(solid, m, paint(box(3.4, 0.7, 4.2, sx * 16.2, 0.2, 0), '#23252c'));
    add(metal, m, paint(box(22, 0.18, 0.18, 0, 9.35, -0.1), '#777'), paint(box(22, 0.18, 0.18, 0, 6.35, -0.1), '#777'));
    for (let i = -5; i <= 5; i++) add(metal, m, paint(cyl(0.05, 0.05, 3.1, i * 2.1, 7.85, 0.1, 6), '#777'));
    signs.push(sign(atlas, 'title', 20.4, 2.99, at(m, 0, 7.85, -0.24, 0, Math.PI, 0)), sign(atlas, 'title', 20.4, 2.99, at(m, 0, 7.85, 0.24)));
  }
  gantry(kit, b);
  grandstand(kit, b, r);
  // ---- paddock tents on the left of the straight
  for (let i = 0; i < 7; i++) {
    const m = frame(-88 + i * 13, 24, 0, 0, true), col = PALETTE[i % 6];
    const cone = new CylinderGeometry(0.15, 4.4, 2, 4).rotateY(Math.PI / 4).translate(0, 4, 0);
    add(solid, m, paint(cone, col), paint(box(6.2, 0.5, 6.2, 0, 2.85, 0), '#f7f4ee')); for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) add(metal, m, paint(cyl(0.05, 0.05, 3.4, a * 3, 1.3, b * 3, 6), '#eee'));
    add(solid, m, paint(box(4, 1, 0.7, 0, 0.5, 1.5), '#2a2d35'), paint(box(0.7, 1.7, 1.4, 1.8, 0.8, -1), col));
  }
  // ---- sponsor boards: on the concrete walls of the straight, and behind the rails at corners
  for (let s = -150, i = 0; s < 160; s += 11, i++) for (const side of [1, -1]) { const l = side * (D.BARRIER_OFFSET + 0.115); signs.push(sign(atlas, 'ad' + ((i + (side > 0 ? 3 : 0)) % 8), 9, 0.62, at(frame(s, l, 0.66, side > 0 ? -Math.PI / 2 : Math.PI / 2), 0, 0, 0.03, -0.09))); }
  const corners = [[1090, -1], [1520, -1], [1715, -1], [1850, 1], [2050, 1], [2240, 1], [2370, -1], [2560, -1], [2925, -1], [3115, -1], [3245, 1], [3420, 1], [3605, 1], [3765, -1], [3930, -1], [4280, -1]];
  cornerSigns(kit, b, corners);
  corners.forEach(([s, side], n) => {
    if (n % 3 === 0) for (let k = -1; k <= 1; k++) { const m = frame(s + 40 + k * 7.5, side * 14.6, 0, -side * (Math.PI / 2 + 0.25)); signs.push(sign(atlas, 'ad' + ((n + k + 8) % 8), 6.6, 1.29, at(m, 0, 1.9, 0.05))); add(solid, m, paint(box(6.7, 1.38, 0.06, 0, 1.9, 0), '#dfe2e5')); for (const x of [-2.6, 2.6]) add(metal, m, paint(cyl(0.05, 0.05, 2.6, x, 0.8, -0.06, 6), '#8d9298')); }
    // convex traffic mirror
    if (n % 2) { const m = frame(s, side * 13.4, 0, side > 0 ? 0.6 : -0.6); add(solid, m, paint(cyl(0.05, 0.05, 2.7, 0.7, 1.3, 0, 8), '#f07a12'), paint(cyl(0.47, 0.47, 0.06, 0.7, 2.75, -0.08, 24, Math.PI / 2), '#f07a12')); add(metal, m, paint(new SphereGeometry(0.75, 20, 10, 0, 6.3, 0, 0.58).rotateX(-Math.PI / 2).translate(0.7, 2.75, 0.52), '#eef4f8')); }
  });
  { const m = frame(1010, -14.2); signs.push(sign(atlas, 'town', 3.6, 1.8, at(m, 0, 3.2, -0.05, 0, Math.PI, 0))); add(metal, m, paint(box(3.6, 1.8, 0.05, 0, 3.2, 0), '#8d9298'), paint(cyl(0.08, 0.08, 4, -1.2, 1.8, 0.07, 8), '#aaa'), paint(cyl(0.08, 0.08, 4, 1.2, 1.8, 0.07, 8), '#aaa')); }

  // ---- torii gates: one spans the road, others beside it
  const torii = (m, k) => {
    const red = '#d22b12', black = '#17120f', g = [];
    for (const sx of [-1, 1]) g.push(paint(cyl(0.62, 0.5, 10.2, sx * 13.9, 5.1, 0, 20, 0, 0, sx * 0.03), red), paint(cyl(0.8, 0.74, 1.1, sx * 14.05, 0.3, 0, 20), black));
    g.push(paint(box(31.4, 0.75, 0.6, 0, 8.15, 0), red), paint(box(0.7, 1.7, 0.4, 0, 9.3, 0), red));
    for (let i = -10; i < 10; i++) { const x = (i + 0.5) * 1.72, lift = (Math.abs(x) / 17) ** 2.4 * 1.25, rot = Math.sign(x) * (Math.abs(x) / 17) ** 1.4 * 0.17; g.push(paint(box(1.76, 0.72, 0.85, x, 10.45 + lift, 0, 0, 0, rot), red), paint(box(1.77, 0.34, 1.35, x, 10.98 + lift, 0, 0, 0, rot), black)); }
    for (const q of g) solid.push(q.applyMatrix4(k === 1 ? m : new Matrix4().multiplyMatrices(m, new Matrix4().makeScale(k, k, k))));
  };
  torii(frame(2160, 0), 1); torii(frame(640, 26, 0, 0.5, true), 0.36); torii(frame(3480, -30, 0, -0.9, true), 0.42);
  for (const s of [2148, 2172]) for (const side of [1, -1]) { // stone lanterns
    const m = frame(s, side * 15.3, 0, 0, true); add(solid, m, paint(cyl(0.42, 0.36, 0.3, 0, 0.1, 0, 6), '#8f8d84'), paint(cyl(0.17, 0.15, 1.2, 0, 0.8, 0, 8), '#8f8d84'), paint(cyl(0.2, 0.4, 0.22, 0, 1.45, 0, 6), '#8f8d84'), paint(box(0.42, 0.42, 0.42, 0, 1.75, 0), '#6d6b63'), paint(cyl(0.62, 0.08, 0.42, 0, 2.15, 0, 6), '#8f8d84'), paint(new SphereGeometry(0.11, 8, 6).translate(0, 2.42, 0), '#8f8d84'));
  }
  // ---- houses
  const house = (s, l, yaw, w, d, two) => {
    const m = frame(s, l, 0, yaw, true), h = two ? 5.4 : 2.9, wall = '#efe8d8', beam = '#2f2119';
    add(solid, m, paint(box(w + 0.6, 3, d + 0.6, 0, -1.15, 0), '#8d8a80'), paint(box(w, h, d, 0, 0.35 + h / 2, 0), wall));
    for (let x = -w / 2; x <= w / 2 + 0.01; x += w / Math.round(w / 1.85)) for (const z of [-1, 1]) add(solid, m, paint(box(0.16, h, 0.12, x, 0.35 + h / 2, z * d / 2), beam));
    for (let z = -d / 2; z <= d / 2 + 0.01; z += d / Math.round(d / 1.85)) for (const x of [-1, 1]) add(solid, m, paint(box(0.12, h, 0.16, x * w / 2, 0.35 + h / 2, z), beam));
    for (const y of two ? [0.45, 2.55, 3.2, h + 0.2] : [0.45, 2.45, h + 0.2]) add(solid, m, paint(box(w + 0.1, 0.16, d + 0.1, 0, y, 0), beam));
    for (const z of [-1, 1]) { add(woods, m, new PlaneGeometry(w - 0.2, 0.9).applyMatrix4(T(0, 0.95, z * (d / 2 + 0.03), 0, z < 0 ? Math.PI : 0, 0))); signs.push(sign(atlas, 'shoji', w * 0.46, 1.95, at(m, w * 0.08, 1.45, z * (d / 2 + 0.07), 0, z < 0 ? Math.PI : 0, 0))); if (two) signs.push(sign(atlas, 'shoji', w * 0.36, 1.2, at(m, -w * 0.12, 4.35, z * (d / 2 - 0.0 + 0.07), 0, z < 0 ? Math.PI : 0, 0))); }
    add(solid, m, paint(box(w * 0.6, 0.12, 1.3, 0, 0.42, d / 2 + 0.7), '#8a6a45'));
    add(roofs, m, roofGeo(w, d, d * 0.36, 1.15).translate(0, h + 0.3, 0)); if (two) add(roofs, m, roofGeo(w + 0.6, d + 0.6, 0.9, 0.9).translate(0, 2.65, 0));
    const ridge = Math.max(0.4, w / 2 - d * 0.32) * 2; add(solid, m, paint(box(ridge + 0.5, 0.42, 0.34, 0, h + 0.42 + d * 0.36, 0), '#3d4146'));
  };
  [[700, 34, 1.7, 11, 7.5, 1], [728, 40, 1.4, 9, 6.5, 0], [760, 33, 1.6, 10, 7, 0], [1330, 36, -1.5, 12, 8, 1], [1362, 44, -1.7, 9, 6, 0], [1960, 34, 1.4, 11, 7, 0], [2010, 42, 1.7, 12, 8, 1], [2460, -36, 0.3, 11, 7.5, 1], [2700, 32, 1.5, 10, 7, 0], [3180, -38, 1.4, 12, 8, 1], [3680, 35, 1.2, 10, 7, 1], [4120, 36, 1.6, 12, 8, 1], [4155, 42, 1.3, 9, 6.5, 0]].forEach((a) => house(...a));

  // ---- utility poles and wires along the climb
  {
    const wires = [], tops = []; let prev = null;
    for (let s = 1200; s < 2960; s += 38) {
      if (Math.abs(s - 2160) < 30) { prev = null; continue; }
      const m = frame(s, -15.6, 0, 0, true); add(solid, m, paint(cyl(0.17, 0.11, 10.5, 0, 4.7, 0, 10), '#a5a39b')); add(metal, m, paint(box(1.9, 0.1, 0.1, 0, 9.3, 0), '#6b6f73'), paint(box(1.5, 0.1, 0.1, 0, 8.5, 0), '#6b6f73'));
      if (r() < 0.35) add(metal, m, paint(cyl(0.24, 0.24, 0.8, 0.45, 7.7, 0, 12), '#8b8f92'));
      const top = [[-0.85, 9.45], [0, 9.45], [0.85, 9.45], [0.6, 8.6], [0, 7.2]].map(([x, y]) => new Vector3(x, y, 0).applyMatrix4(m));
      if (prev) top.forEach((b, i) => wires.push([prev[i], b])); prev = top; tops.push(top);
    }
    const pos = [], idx = [];
    for (const [a, b] of wires) for (let i = 0; i <= 8; i++) { const t = i / 8, p = a.clone().lerp(b, t); p.y -= 4 * 0.75 * t * (1 - t); const o = pos.length / 3; pos.push(p.x, p.y + 0.014, p.z, p.x, p.y - 0.014, p.z); if (i < 8) idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setIndex(idx); g.computeVertexNormals();
    root.add(new Mesh(g, new MeshStandardMaterial({ color: 0x15161a, roughness: 0.9, side: DoubleSide })));
  }
  // ---- light masts at the start area
  for (let s = -140; s <= 150; s += 58) for (const side of [1, -1]) { if (side < 0 && s > -80 && s < 10) continue; const m = frame(s, side * 14.4); add(metal, m, paint(cyl(0.13, 0.07, 11, 0, 5.5, 0, 8), '#d7dadd'), paint(box(2.6, 0.09, 0.09, -side * 1.2, 10.9, 0), '#d7dadd'), paint(box(0.9, 0.1, 0.34, -side * 2.4, 10.85, 0), '#f2f4f6')); }

  // ---- finish merged meshes
  b.finish();
  merged(kit, roofs, patch(new MeshStandardMaterial({ map: roofD, normalMap: roofN, roughness: 0.55, color: 0x9aa4b4, side: DoubleSide }), 'roof', { fColor: 'diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.33))), diffuseColor.rgb, 0.12);' }));
  merged(kit, woods, patch(new MeshStandardMaterial({ map: woodD, normalMap: woodN, roughness: 0.7, color: 0xffffff }), 'wood', { fColor: 'diffuseColor.rgb = diffuseColor.rgb * 3.0 + vec3(0.03, 0.018, 0.01);' }));

  // ---- festival flags
  {
    const spots = [];
    for (let s = -125; s <= 130; s += 9.5) for (const side of [1, -1]) if (Math.abs(s - 0.4) > 4 && Math.abs(s - 16) > 3) spots.push([s, side]);
    for (let k = 0; spots.length < 72; k++) spots.push([2090 + k * 9, k % 2 ? 1 : -1]);
    flags(kit, atlas, r, { spots });
  }
  // ---- rocks
  {
    let g = new IcosahedronGeometry(1, 3); g.deleteAttribute('uv'); g.deleteAttribute('normal'); g = mergeVertices(g); const p = g.attributes.position, v = new Vector3();
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); let k = 1 + (fbm(v.x * 1.4 + 9, v.y * 1.4 + v.z * 1.9 + 9, 4) - 0.45) * 1.1; v.multiplyScalar(k); v.y = Math.max(-0.4, v.y * 0.72); v.x = Math.max(v.x, -0.75); v.z = Math.min(v.z, 0.8); p.setXYZ(i, v.x, v.y, v.z); }
    g.computeVertexNormals();
    const rock = patch(new MeshStandardMaterial({ roughness: 0.9 }), 'rock', {
      uniforms: { rockD: { value: rockD }, rockN: { value: rockN } }, vPars: 'varying vec3 vO, vON;', vBegin: 'vO = position; vON = normal;',
      fPars: NOISE + 'uniform sampler2D rockD, rockN; varying vec3 vO, vON;',
      fColor: `vec3 tb = pow(abs(normalize(vON)), vec3(4.0)); tb /= tb.x + tb.y + tb.z; vec3 rk = texture2D(rockD, vO.zy * 0.6).rgb * tb.x + texture2D(rockD, vO.xz * 0.6).rgb * tb.y + texture2D(rockD, vO.xy * 0.6).rgb * tb.z;
        rk = mix(vec3(dot(rk, vec3(0.33))), rk, 0.25) * 1.15; diffuseColor.rgb = mix(rk, vec3(0.10, 0.15, 0.035), smoothstep(0.55, 0.9, normalize(vON).y + vnoise(vW.xz * 2.0) * 0.4 - 0.2) * 0.75);`,
    });
    const list = []; for (let i = 0; i < 260; i++) { const s = r() * D.LENGTH, side = r() < 0.5 ? 1 : -1, l = 15 + r() ** 2 * 45; if (Math.abs(D.deltaS(0, s)) < 190) continue; const q = D.sample(s), x = q.x + q.nx * l * side, z = q.z + q.nz * l * side; if (nearest(x, z).d < 14.5) continue; list.push([x, z, 0.25 + r() ** 3 * 1.7]); }
    const o = new Object3D();
    const items = list.map(([x, z, k]) => { o.position.set(x, height(x, z) + k * 0.05, z); o.rotation.set(0, r() * 6.3, 0); o.scale.set(k, k * (0.8 + r() * 0.5), k * (0.8 + r() * 0.5)); o.updateMatrix(); return { matrix: o.matrix.clone() }; });
    createScatter(kit, { lods: [{ geometry: g, far: 900 }], material: rock, items });
  }
  // ---- hot-air balloons
  {
    const profile = [[0.02, 0], [0.09, 0.02], [0.28, 0.2], [0.44, 0.42], [0.5, 0.62], [0.46, 0.8], [0.33, 0.93], [0.15, 0.99], [0, 1]].map(([x, y]) => new Vector2(x * 17, y * 19 + 5));
    const env = new LatheGeometry(profile, 32), p = env.attributes.position; const gores = new Float32Array(p.count);
    for (let i = 0; i < p.count; i++) gores[i] = Math.floor(i / profile.length);
    env.setAttribute('gore', new BufferAttribute(gores, 1));
    const list = [[-150, 95, 640], [150, 160, 1150], [330, 120, 420], [-320, 190, 1450], [700, 140, 620], [1130, 130, 330], [240, 110, -520], [760, 170, -760], [560, 210, 1700]];
    const mesh = new InstancedMesh(env, patch(new MeshStandardMaterial({ roughness: 0.6, side: DoubleSide }), 'balloon', {
      vPars: 'attribute float gore; varying float vG, vH, vSeed;', vBegin: 'vG = gore; vH = position.y; vSeed = instanceMatrix[3].x;',
      fPars: 'varying float vG, vH, vSeed;',
      fColor: `float sd = mod(floor(abs(vSeed)), 3.0); vec3 A = sd < 0.5 ? vec3(0.85, 0.03, 0.16) : sd < 1.5 ? vec3(0.02, 0.35, 0.62) : vec3(0.95, 0.42, 0.02), B = sd < 1.5 ? vec3(0.95, 0.93, 0.88) : vec3(0.35, 0.08, 0.6);
        float zig = step(0.5, fract(floor(vG / 2.0) * 0.5 + (sd > 0.5 && sd < 1.5 ? floor(vH / 3.2) * 0.5 : 0.0))); diffuseColor.rgb = mix(A, B, zig); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.68, 0.05), step(14.0, vH) * step(vH, 16.0)); diffuseColor.rgb *= 0.9 + 0.1 * abs(fract(vG) - 0.5);`,
    }), list.length), basket = new InstancedMesh(mergeGeometries([paint(box(1.5, 1.2, 1.5, 0, 0, 0), '#6b4524'), ...[[-1, -1], [1, 1], [-1, 1], [1, -1]].map(([a, b]) => paint(cyl(0.03, 0.03, 4.8, a * 0.9, 2.9, b * 0.9, 4, b * 0.08, 0, -a * 0.08), '#222'))]), new MeshStandardMaterial({ vertexColors: true }), list.length);
    list.forEach(([x, y, z], i) => { const m = T(x, y, z, 0, i, 0); mesh.setMatrixAt(i, m); basket.setMatrixAt(i, m); });
    mesh.frustumCulled = basket.frustumCulled = false; root.add(mesh, basket);
  }
}
