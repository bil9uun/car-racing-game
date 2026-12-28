// Everything built by people: festival, signs, gallery, lodge, cable car, and the frozen lake below.
import { BufferAttribute, BufferGeometry, Color, ConeGeometry, CylinderGeometry, DoubleSide, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry, SphereGeometry, Vector3 } from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import * as D from '../../../track/trackData.js';
import { extrude, merge } from '../../../track/trackVisual.js';
import { fbm, NOISE, patch, random } from '../../lib.js';
import { cornerSigns, drawCornerSigns, flags, gantry } from '../../parts.js';
import { createScatter } from '../../scatter.js';
import { at, box, createAtlas, createBatch, cyl, merged, paint, sign, T } from '../../shapes.js';
import { cliffAt, eroded, GALLERY, LAKE } from './land.js';
import { delineator, snowMaterial, snowPole } from './road.js';
import { PARS } from './snow.js';

const SNOW = '#e4eaf2', TIMBER = '#5b3a22', DARK = '#2b1c12';

const signAtlas = (kit) => createAtlas(kit, 2048, (atlas) => {
  const { g, cell, text } = atlas;
  const ads = [['ХУРД', '#e8421a', '#fff', '#ffc23d'], ['ХҮЙТЭН ТОС', '#0d3f8f', '#fff', '#5cc7ff'], ['МӨСӨН ДУГУЙ', '#f3f6fa', '#0d3f8f', '#e8421a'], ['ШУУРГА ЭНЕРЖИ', '#14161c', '#8fe3ff', '#e8421a'],
    ['ЦАСТ УУЛ ЦАЙ', '#ffc23d', '#14161c', '#e8421a'], ['ИРВЭС МОТОР', '#22303f', '#fff', '#ffc23d'], ['ӨНДӨР УУЛ', '#0b6f7f', '#fff', '#ffc23d'], ['БҮРГЭД АУДИО', '#5cc7ff', '#10203a', '#fff']];
  ads.forEach(([t, bg, fg, ac], i) => cell('ad' + i, (i % 2) * 1024, Math.floor(i / 2) * 200, 1024, 200, (w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = ac; g.beginPath(); g.moveTo(0, h); g.lineTo(110, 30); g.lineTo(160, 110); g.lineTo(200, 60); g.lineTo(300, h); g.fill(); g.fillRect(w - 26, 0, 26, h);
    text(t, w / 2 + 110, h / 2 + 6, 122, fg, w - 380);
  }));
  cell('title', 0, 800, 2048, 300, (w, h) => {
    const gr = g.createLinearGradient(0, 0, w, 0); ['#0d3f8f', '#1b7fd0', '#5cc7ff'].forEach((k, i) => gr.addColorStop(i / 2, k)); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,.92)'; g.beginPath(); g.moveTo(0, h); [[120, 150], [170, 190], [270, 60], [350, 170], [400, 130], [520, h]].forEach((p) => g.lineTo(...p)); g.fill();
    g.fillStyle = '#e8421a'; g.fillRect(0, h - 26, w, 26); text('ЦАСТ ДАВАА', w / 2 + 210, h / 2 - 4, 214, '#fff', w - 640);
  });
  drawCornerSigns(atlas, 0, 1100);
  cell('town', 1168, 1100, 512, 256, (w, h) => { g.fillStyle = '#0b3fae'; g.fillRect(0, 0, w, h); g.strokeStyle = '#fff'; g.lineWidth = 5; g.strokeRect(10, 10, w - 20, h - 20); text('Цаст даваа', w / 2, 92, 78, '#fff', w - 50); text('Орой 65 м · Гинж бэлтгэ', w / 2, 186, 40, '#fff', w - 50, 700); });
  cell('window', 1680, 1100, 368, 256, (w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#ffb95e'); gr.addColorStop(1, '#ffdf9e'); g.fillStyle = gr; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(150,60,20,.55)'; g.fillRect(0, 0, 46, h); g.fillRect(w - 46, 0, 46, h); g.fillStyle = 'rgba(90,40,10,.45)'; g.fillRect(70, h - 70, 90, 70); g.fillRect(230, h - 96, 60, 96); g.strokeStyle = '#3a2414'; g.lineWidth = 18; g.strokeRect(6, 6, w - 12, h - 12); g.lineWidth = 11; g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.moveTo(0, h * 0.42); g.lineTo(w, h * 0.42); g.stroke(); });
  [['ХУРД', '#e8421a', '#fff'], ['ӨВӨЛ', '#f3f6fa', '#0d3f8f'], ['ЦАСТ', '#5cc7ff', '#10203a'], ['ДАВАА', '#0d3f8f', '#fff'], ['НААДАМ', '#ffc23d', '#14161c'], ['ЯЛАЛТ', '#e8421a', '#fff'], ['САЛХИ', '#0b6f7f', '#fff'], ['ОРГИЛ', '#14161c', '#ffc23d']].forEach(([t, bg, fg], i) => cell('flag' + i, i * 170, 1360, 168, 680, (w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = fg; g.beginPath(); g.moveTo(0, h); [[40, h - 80], [64, h - 50], [100, h - 110], [w, h]].forEach((p) => g.lineTo(...p)); g.fill();
    const step = Math.min(140, 530 / t.length); [...t].forEach((ch, k) => text(ch, w / 2, 24 + step * (k + 0.5), step * 0.95, fg, w - 24));
  }));
  cell('lodge', 1370, 1360, 670, 150, (w, h) => { g.fillStyle = '#3a2414'; g.fillRect(0, 0, w, h); g.strokeStyle = '#d9b27a'; g.lineWidth = 8; g.strokeRect(10, 10, w - 20, h - 20); text('ИРВЭС БУУДАЛ', w / 2, h / 2 + 4, 76, '#f2d9ae', w - 60); });
  cell('gallery', 1370, 1520, 670, 150, (w, h) => { g.fillStyle = '#f3f6fa'; g.fillRect(0, 0, w, h); g.strokeStyle = '#c22016'; g.lineWidth = 14; g.strokeRect(7, 7, w - 14, h - 14); text('НУРАНГИЙН ХААЛТ 135 м', w / 2, h / 2 + 4, 60, '#14161c', w - 60); });
  cell('danger', 1370, 1680, 256, 256, (w, h) => { g.fillStyle = '#c22016'; g.beginPath(); g.moveTo(w / 2, 6); g.lineTo(w - 4, h - 20); g.lineTo(4, h - 20); g.fill(); g.fillStyle = '#ffd21f'; g.beginPath(); g.moveTo(w / 2, 48); g.lineTo(w - 46, h - 44); g.lineTo(46, h - 44); g.fill(); text('*', w / 2, h * 0.72, 190, '#14161c'); });
  cell('cabin', 1640, 1680, 256, 128, (w, h) => { g.fillStyle = '#c22016'; g.fillRect(0, 0, w, h); text('ОРГИЛ', w / 2, h / 2 + 3, 62, '#fff', w - 24); });
});

/** People in padded jackets, bobble hats and gloves; the jacket takes the instance colour. seated or standing (upright), cheering or not. */
const person = (cheer, upright) => {
  const legs = upright ? [-1, 1].flatMap((k) => [paint(cyl(0.085, 0.075, 0.78, 0, -0.16, k * 0.1, 6), '#2b303b'), paint(box(0.26, 0.12, 0.13, 0.05, -0.56, k * 0.1), '#201a18')])
    : [-1, 1].flatMap((k) => [paint(cyl(0.09, 0.075, 0.42, 0.2, 0.2, k * 0.11, 6, 0, 0, 1.45), '#2b303b'), paint(cyl(0.065, 0.07, 0.4, 0.4, -0.02, k * 0.11, 6), '#2b303b'), paint(box(0.24, 0.12, 0.12, 0.46, -0.22, k * 0.11), '#201a18')]);
  return mergeGeometries([...legs,
    paint(new CylinderGeometry(0.21, 0.23, 0.56, 9).scale(0.8, 1, 1.12).translate(0, 0.46, 0), '#fff'), paint(new SphereGeometry(0.2, 9, 5).scale(0.82, 0.55, 1.15).translate(0, 0.72, 0), '#fff'),
    ...[-1, 1].flatMap((k) => [paint(cheer ? cyl(0.075, 0.055, 0.6, 0.06, 0.92, k * 0.27, 6, k * 0.25, 0, -0.15) : cyl(0.06, 0.08, 0.46, 0.1, 0.45, k * 0.27, 6, k * 0.12, 0, 0.45), '#efefef'), paint(new SphereGeometry(0.062, 6, 4).translate(cheer ? 0.1 : 0.2, cheer ? 1.24 : 0.23, k * (cheer ? 0.35 : 0.23)), '#23262e')]),
    paint(cyl(0.11, 0.12, 0.13, 0.01, 0.80, 0, 8), '#c9402a'), paint(new SphereGeometry(0.105, 9, 7).scale(1, 1.15, 0.92).translate(0.02, 0.95, 0), '#dcae8a'),
    paint(new SphereGeometry(0.128, 10, 6, 0, 6.3, 0, 1.55).scale(1, 1.2, 1).rotateZ(0.18).translate(0, 0.965, 0), '#d8dde6'), paint(cyl(0.133, 0.133, 0.055, 0.005, 0.965, 0, 10, 0, 0, 0.18), '#2d4a86'), paint(new SphereGeometry(0.042, 6, 5).translate(-0.02, 1.14, 0), '#f4f4f4')]);
};
const CLOTH = ['#8e3028', '#2f4d78', '#a8713a', '#3d5f50', '#23262e', '#c9c6be', '#4f4460', '#b08d3c', '#333f52', '#6e333b', '#4a7f8c', '#777c85', '#1b1e25', '#59636f'];
function crowd(kit, spots, r) { // spots: [matrix, upright]
  const material = patch(new MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), 'crowd'), tint = new Color();
  for (const upright of [false, true]) for (const cheer of [false, true]) {
    const mine = spots.filter(([, u], i) => u === upright && (i * 7 % 5 === 0) === cheer); if (!mine.length) continue;
    const mesh = new InstancedMesh(person(cheer, upright), material, mine.length);
    mine.forEach(([m], i) => { const k = 0.93 + r() * 0.15; mesh.setMatrixAt(i, m.clone().multiply(T(0, 0, 0, 0, (r() - 0.5) * 0.9, (r() - 0.5) * 0.1)).scale(new Vector3(k, k, k))); mesh.setColorAt(i, tint.set(CLOTH[Math.floor(r() * CLOTH.length)])); });
    mesh.receiveShadow = true; mesh.castShadow = upright; kit.root.add(mesh);
  }
}

export async function createProps(kit, uniforms) {
  const { frame, height, root, P, STEP } = kit, r = random(12), atlas = signAtlas(kit), b = createBatch(kit, atlas), { solid, metal, signs, add } = b;
  const [woodD, woodN, stoneD, stoneN] = await Promise.all([kit.texture('wood_d.webp'), kit.texture('wood_n.webp', { srgb: false }), kit.texture('stonewall_d.webp'), kit.texture('stonewall_n.webp', { srgb: false })]);
  const snow = [], woods = [], stones = [], glow = [], people = [], smoke = [], clear = [];
  const free = (s, l, radius) => { const p = D.sample(s); clear.push([p.x + p.nx * l, p.z + p.nz * l, radius]); };
  const pillow = (w, h, d, x, y, z, rx, ry, rz) => { // snow lying on something: a slab with a rounded, slightly uneven top
    const g = new PlaneGeometry(w, d, Math.max(4, Math.round(w / 0.9)), Math.max(4, Math.round(d / 0.9))).rotateX(-Math.PI / 2), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const u = Math.abs(p.getX(i)) / (w / 2), v = Math.abs(p.getZ(i)) / (d / 2), e = (1 - u ** 8) * (1 - v ** 8); p.setY(i, h * Math.sqrt(Math.max(0, e)) * (0.82 + 0.36 * fbm(p.getX(i) / 2.1 + x, p.getZ(i) / 2.1 + z, 2))); }
    g.computeVertexNormals(); return g.applyMatrix4(T(x, y, z, rx, ry, rz));
  };

  // ---- start arch: two leaning ice-blue towers and a timber beam with the title
  {
    const m = frame(0.4, 0);
    for (const sx of [-1, 1]) {
      add(solid, m, paint(box(2.6, 11.5, 2.4, sx * 15.6, 5.5, 0, 0, 0, sx * 0.07), '#1b6fbe'), paint(box(0.5, 12.3, 2.7, sx * 14.0, 5.9, 0, 0, 0, sx * 0.07), '#e8421a'), paint(box(1.1, 10.2, 2.9, sx * 16.9, 4.9, 0, 0, 0, sx * 0.07), '#f3f6fa'), paint(box(4.4, 0.8, 4, sx * 15.8, 0.2, 0), '#30363f'));
      add(snow, m, pillow(3.6, 0.7, 3.2, sx * 15.3, 11.1, 0));
    }
    add(solid, m, paint(box(30, 0.5, 1.6, 0, 9.95, 0), TIMBER), paint(box(30, 0.5, 1.6, 0, 6.3, 0), TIMBER), paint(box(22.6, 3.2, 0.36, 0, 8.12, 0), '#0d3f8f')); add(snow, m, pillow(29.6, 0.55, 1.8, 0, 10.18, 0));
    signs.push(sign(atlas, 'title', 22.2, 3.0, at(m, 0, 8.12, -0.2, 0, Math.PI, 0)), sign(atlas, 'title', 22.2, 3.0, at(m, 0, 8.12, 0.2)));
  }
  gantry(kit, b); add(snow, frame(16, 0), pillow(28, 0.22, 0.95, 0, 7.34, 0));
  // ---- grandstand on the right
  {
    const m = frame(-32, -15.4), L = 62, rows = 11;
    for (let i = 0; i < rows; i++) add(solid, m, paint(box(0.95, 0.42 * (i + 1) + 0.9, L, -1 - i * 0.92, (0.42 * (i + 1) + 0.9) / 2 - 0.4, 0), i % 2 ? '#8e959d' : '#a3a9b0'));
    add(solid, m, paint(box(0.1, 1.1, L, -0.45, 0.8, 0), '#0d3f8f'), paint(box(0.3, 9.6, L, -11.6, 4.2, 0), '#6b4a30'), paint(box(12.6, 0.18, L + 3, -6.4, 9.4, 0, 0, 0, -0.1), TIMBER), paint(box(0.2, 0.8, L + 3, -0.1, 9.95, 0), '#e8421a'));
    add(snow, m, pillow(12.4, 0.75, L + 2.6, -6.4, 9.52, 0, 0, 0, -0.1));
    for (let z = -30; z <= 30; z += 10) add(metal, m, paint(cyl(0.12, 0.1, 9.4, -10.9, 4.6, z), '#cfd4d8'), paint(cyl(0.06, 0.06, 11.4, -5.9, 8.7, z, 6, 0, 0, 1.47), '#cfd4d8'));
    for (let i = 0; i < rows; i++) for (let z = -L / 2 + 0.6; z < L / 2 - 0.4; z += 0.7) if (r() < 0.8) people.push([at(m, -1 - i * 0.92, 0.42 * (i + 1) + 0.5, z + r() * 0.15), false]);
    free(-32, -23, 40);
  }
  // ---- festival tents, braziers and standing spectators on the left
  for (let i = 0; i < 8; i++) {
    const s = -96 + i * 13, l = 21.5, m = frame(s, l, 0.1, 0, true), col = ['#e8421a', '#1b6fbe', '#f3f6fa', '#ffc23d'][i % 4];
    add(solid, m, paint(new CylinderGeometry(0.15, 4.4, 2, 4).rotateY(Math.PI / 4).translate(0, 4, 0), col), paint(box(6.2, 0.5, 6.2, 0, 2.85, 0), '#f3f6fa'), paint(box(6.6, 1.6, 6.6, 0, -0.75, 0), '#5a4636'), paint(box(4, 1, 0.7, 0.4, 0.5, 1.5), TIMBER), paint(box(0.8, 1.7, 1.4, 1.8, 0.8, -1), col));
    for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) add(metal, m, paint(cyl(0.05, 0.05, 3.4, x * 3, 1.3, z * 3, 6), '#ddd'));
    for (const a of [0, 1, 2, 3]) add(snow, m, pillow(2.6, 0.22, 2.2, Math.sin(a * 1.571) * 1.55, 3.95, Math.cos(a * 1.571) * 1.55, a % 2 ? 0 : (a ? -0.6 : 0.6), 0, a % 2 ? (a === 1 ? -0.6 : 0.6) : 0));
  }
  free(-50, 24, 46);
  for (let s = -118; s < 150; s += 0.8) for (const [side, from, to, chance] of [[1, 13.6, 16.6, 0.55], [-1, 13.7, 15.6, 0.45]]) {
    if (r() > chance || (side < 0 && s > -66 && s < 3) || Math.abs(s - 0.4) < 4) continue;
    const l = side * (from + r() ** 1.5 * (to - from)); people.push([frame(s + r(), l, 0.62, side > 0 ? -Math.PI : 0, true), true]);
  }
  // ---- boards on the walls and behind the rails
  for (let s = -150, i = 0; s < 160; s += 11, i++) for (const side of [1, -1]) { const l = side * (D.BARRIER_OFFSET + 0.115); signs.push(sign(atlas, 'ad' + ((i + (side > 0 ? 3 : 0)) % 8), 9, 0.62, at(frame(s, l, 0.66, side > 0 ? -Math.PI / 2 : Math.PI / 2), 0, 0, 0.03, -0.09))); }
  const corners = [[850, -1], [1090, -1], [1400, 1], [1520, 1], [1800, 1], [2110, -1], [2300, -1], [2400, -1], [2700, 1], [3000, -1], [3290, -1], [3600, 1], [3900, -1], [4110, -1], [4200, -1]];
  // On the mountain side the signs stand on top of the snow bank.
  const raised = { ...kit, frame: (s, l, y = 0, yaw = 0) => (l > 0 ? frame(s, l, y + 0.2, yaw) : frame(s, cliffAt(D.wrap(s)) > 1 ? -12.95 : l, y + 1.0, yaw)) };
  cornerSigns(raised, b, corners);
  corners.forEach(([s, side], n) => { if (n % 3 !== 1 || side < 0) return; for (let k = -1; k <= 1; k++) { const m = frame(s + 40 + k * 7.5, side * 14.6, 0.3, -side * (Math.PI / 2 + 0.25)); signs.push(sign(atlas, 'ad' + ((n + k + 8) % 8), 6.6, 1.29, at(m, 0, 1.9, 0.05))); add(solid, m, paint(box(6.7, 1.38, 0.06, 0, 1.9, 0), '#dfe2e5')); add(snow, m, pillow(6.7, 0.16, 0.34, 0, 2.58, 0)); for (const x of [-2.6, 2.6]) add(metal, m, paint(cyl(0.05, 0.05, 3.2, x, 0.6, -0.06, 6), '#8d9298')); } });
  const board = (name, s, l, y, w, h) => { const m = frame(s, l, y); signs.push(sign(atlas, name, w, h, at(m, 0, 3.2, -0.05, 0, Math.PI, 0))); add(metal, m, paint(box(w, h, 0.05, 0, 3.2, 0), '#8d9298')); for (const x of [-w / 3, w / 3]) add(metal, m, paint(cyl(0.07, 0.07, 4.6, x, 1.6, 0.07, 8), '#aaa')); add(snow, m, pillow(w, 0.2, 0.36, 0, 3.2 + h / 2, 0)); };
  board('town', 585, -14.4, 0.6, 3.6, 1.8); board('gallery', 1845, -14.4, 1, 5, 1.12);
  for (const s of [880, 2190, 2850]) { const m = frame(s, 13.8, 0.2); signs.push(sign(atlas, 'danger', 1.3, 1.3, at(m, 0, 2, -0.05, 0, Math.PI, 0))); add(metal, m, paint(cyl(0.045, 0.045, 2.8, 0, 0.9, 0.05, 6), '#8d9298')); }

  // ---- reflector posts on both sides, snow poles between them
  {
    const posts = [], poles = [];
    for (let s = 0, k = 0; s < D.LENGTH - 8; s += 16, k++) for (const side of [1, -1]) {
      if (Math.abs(D.deltaS(0, s)) < 175 || (s > GALLERY[0] - 6 && s < GALLERY[1] + 6)) continue;
      posts.push({ matrix: frame(s, side * (side > 0 ? 12.86 : 12.72), side > 0 ? 0.02 : 0.55, side > 0 ? 0.12 : -0.12) }); if (k % 2) poles.push({ matrix: at(frame(s + 8, side * 13.5, side > 0 ? 0 : 0.7), 0, 0, 0, (r() - 0.5) * 0.12, 0, (r() - 0.5) * 0.12) });
    }
    const material = patch(new MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }), 'posts');
    createScatter(kit, { items: posts, material, lods: [{ geometry: delineator(), far: 420 }] }); createScatter(kit, { items: poles, material, lods: [{ geometry: snowPole(), far: 420 }] });
  }

  // ---- avalanche gallery: open towards the valley, the slope runs over its roof
  {
    const a = Math.round(GALLERY[0] / STEP), e = Math.round(GALLERY[1] / STEP), n = e - a;
    // [signed lateral, height, share of sky light]
    const roof = [[14.6, 6.1, 0.8], [14.6, 7.3, 0.9], [14.6, 7.3, 1], [-13.4, 8.3, 1]], ceiling = [[14.6, 6.1, 0.7], [13.2, 6.1, 0.55], [13.2, 6.1, 0.55], [13.2, 6.75, 0.42], [0, 7.1, 0.26], [-13.1, 7.3, 0.16]], wall = [[-13.1, 7.4, 0.16], [-13.1, 3, 0.24], [-13.1, -0.4, 0.26]];
    const material = patch(new MeshStandardMaterial({ color: 0xa8abad, roughness: 0.9, side: DoubleSide }), 'gallery', { vPars: 'varying vec2 vG;', vBegin: 'vG = uv;', fPars: NOISE + 'varying vec2 vG;',
      fColor: `float seam = smoothstep(0.06, 0.02, abs(fract(vG.x) - 0.5) * 6.0 - 0.0) ; float stain = vnoise(vec2(vG.x * 9.0, vW.y * 0.25)) * 0.6 + vnoise(vW.xz * 0.9 + vW.y * 2.0) * 0.4;
        diffuseColor.rgb *= (0.68 + 0.42 * stain) * (1.0 - 0.45 * seam);`, fOut: 'outgoingLight -= reflectedLight.indirectDiffuse * (1.0 - vG.y);' });
    root.add(merge([roof, ceiling, wall].map((p) => extrude(kit, p, a, e, 1, { uLength: 6 })), material));
    const pillars = []; for (let k = 0; k <= n / 3; k++) { const m = frame(GALLERY[0] + k * 6, 13.9); pillars.push(new CylinderGeometry(0.42, 0.5, 6.6, 12).translate(0, 3, 0).applyMatrix4(m)); }
    for (const g of pillars) g.setAttribute('uv', new BufferAttribute(new Float32Array(g.attributes.uv.count * 2).map((_, i) => (i % 2 ? 0.75 : 0.1)), 2)); merged(kit, pillars, material);
    // portals and lamps
    for (const s of GALLERY) { const m = frame(s, 0); add(solid, m, paint(box(29.4, 1.5, 0.9, 0.7, 7.5, 0, 0, 0, -0.035), '#8f9499'), paint(box(1.6, 8.6, 0.9, -13.8, 3.6, 0), '#8f9499'), paint(box(1.4, 7, 0.9, 14, 3.2, 0), '#8f9499')); for (let x = -12; x <= 12; x += 1.5) add(solid, m, paint(box(1.5, 0.34, 0.95, x, 6.9 - x * 0.035, 0, 0, 0, -0.035), x % 3 ? '#e9ecef' : '#b8231a')); add(snow, m, pillow(29, 0.8, 1.6, 0.6, 8.15, 0, 0, 0, -0.035)); }
    signs.push(sign(atlas, 'gallery', 6.2, 1.1, at(frame(GALLERY[0], 0), 0, 7.65, -0.5, 0, Math.PI, 0)));
    for (let s = GALLERY[0] + 6; s < GALLERY[1]; s += 9) glow.push(sign(atlas, 'window', 1.6, 0.3, at(frame(s, -7), 0, 7.0, 0, Math.PI / 2, 0, 0)));
    // snow on the roof, continuing the mountainside
    const cover = [[-14.9, 7.2, 0], [-14.7, 7.75, 0.1], [-13.9, 8.1, 0.8], [-9, 8.35, 1.5], [-2, 8.6, 1.5], [6, 9.0, 1.5], [13, 9.6, 1.5], [19, 10.0, 1.5], [26, 10.6, 1.5], [31, 11, 1.5]];
    root.add(merge([extrude(kit, cover, a - 1, e + 1, -1, { uLength: 4 })], snowMaterial(uniforms)));
    for (let i = a; i < e; i++) for (const side of [1, -1]) for (const l of [8.6, 10, 11.5, 12.6]) { const p = P[i]; kit.splat.stamp(p.x + p.nx * l * side, p.z + p.nz * l * side, 2.4, 3, 0.8); }
  }

  // ---- timber chalets
  const icicle = new ConeGeometry(0.045, 0.6, 5).rotateX(Math.PI).translate(0, -0.3, 0);
  const chalet = (s, l, yaw, w, d, floors, name) => {
    const m = frame(s, l, 0, yaw, true), H = 1.5 + floors * 2.9, pitch = 0.42, over = 1.7, half = w / 2 + over, rise = (w / 2) * Math.tan(pitch), len = half / Math.cos(pitch), slabY = H + rise;
    m.elements[13] = height(m.elements[12], m.elements[14]); free(s, l, Math.max(w, d) * 0.85);
    add(stones, m, new CylinderGeometry(1, 1, 1, 4, 1).rotateY(Math.PI / 4).scale((w + 0.5) / 1.414, 5, (d + 0.5) / 1.414).translate(0, -1, 0));
    const gable = new BufferGeometry(); gable.setAttribute('position', new BufferAttribute(new Float32Array([-w / 2, H, 0, w / 2, H, 0, 0, H + rise, 0]), 3)); gable.setAttribute('normal', new BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]), 3)); gable.setAttribute('uv', new BufferAttribute(new Float32Array([0, H / 2.4, w / 2.4, H / 2.4, w / 4.8, (H + rise) / 2.4]), 2));
    for (const z of [-1, 1]) {
      const wallG = new PlaneGeometry(w, H - 1.4), uv = wallG.attributes.uv; for (let i = 0; i < 4; i++) uv.setXY(i, uv.getX(i) * w / 2.4, uv.getY(i) * H / 2.4);
      add(woods, m, wallG.applyMatrix4(T(0, (H + 1.4) / 2, z * d / 2, 0, z < 0 ? Math.PI : 0, 0)), gable.clone().applyMatrix4(T(0, 0, z * d / 2, 0, z < 0 ? Math.PI : 0, 0)));
      const side = new PlaneGeometry(d, H - 1.4), sv = side.attributes.uv; for (let i = 0; i < 4; i++) sv.setXY(i, sv.getX(i) * d / 2.4, sv.getY(i) * H / 2.4); add(woods, m, side.applyMatrix4(T(z * w / 2, (H + 1.4) / 2, 0, 0, z * Math.PI / 2, 0)));
      // roof slab, its snow and the icicles of this eave
      const cx = z * half / 2, cy = slabY - (half / 2) * Math.tan(pitch) + 0.12; add(solid, m, paint(box(len, 0.24, d + over * 2, cx, cy, 0, 0, 0, -z * pitch), DARK)); add(snow, m, pillow(len + 0.25, 0.72, d + over * 2 + 0.2, cx, cy + 0.1, 0, 0, 0, -z * pitch));
      for (let q = -d / 2 - over; q < d / 2 + over; q += 0.28) if (r() < 0.75) add(snow, m, icicle.clone().scale(1, 0.4 + r() * 1.3, 1).translate(z * half, slabY - half * Math.tan(pitch) + 0.02, q));
      // windows with warm light, shutters and flower-box beams
      for (let f = 0; f < floors; f++) { const y = 2.95 + f * 2.9; for (let q = 0, n = Math.floor(w / 3); q < n; q++) { const x = (q - (n - 1) / 2) * 3; glow.push(sign(atlas, 'window', 1.55, 1.35, at(m, x, y, z * (d / 2 + 0.05), 0, z < 0 ? Math.PI : 0, 0))); for (const k of [-1, 1]) add(solid, m, paint(box(0.42, 1.5, 0.08, x + k * 1.02, y, z * (d / 2 + 0.06)), '#7d2a1c')); }
        for (let q = 0, n = Math.floor(d / 3.4); q < n; q++) glow.push(sign(atlas, 'window', 1.45, 1.3, at(m, z * (w / 2 + 0.05), y, (q - (n - 1) / 2) * 3.4, 0, z * Math.PI / 2, 0))); }
      glow.push(sign(atlas, 'window', 1.5, 1.2, at(m, 0, H + rise * 0.36, z * (d / 2 + 0.05), 0, z < 0 ? Math.PI : 0, 0)));
      // balconies on the gable side
      for (let f = 1; f < floors; f++) { const y = 1.5 + f * 2.9, zz = z * (d / 2 + 0.75); add(solid, m, paint(box(w + 0.6, 0.18, 1.6, 0, y, zz), TIMBER), paint(box(w + 0.6, 0.14, 0.12, 0, y + 1.0, zz + z * 0.72), DARK)); add(snow, m, pillow(w + 0.6, 0.14, 0.26, 0, y + 1.06, zz + z * 0.72)); for (let x = -w / 2 - 0.2; x <= w / 2 + 0.2; x += 0.42) add(solid, m, paint(box(0.2, 0.86, 0.05, x, y + 0.52, zz + z * 0.72), TIMBER)); }
      for (const x of [-1, 1]) add(solid, m, paint(box(0.3, H, 0.3, x * w / 2, H / 2, z * d / 2), DARK), paint(box(len + 0.1, 0.42, 0.2, x * half / 2, slabY - (half / 2) * Math.tan(pitch) - 0.12, z * (d / 2 + over - 0.05), 0, 0, -x * pitch), TIMBER));
    }
    const chimney = [w * 0.24, slabY + 0.5, d * 0.2]; add(stones, m, new CylinderGeometry(0.75, 0.75, 4.2, 4).rotateY(Math.PI / 4).translate(chimney[0], chimney[1] - 0.9, chimney[2])); add(snow, m, pillow(1.2, 0.3, 1.2, chimney[0] + 0.0, chimney[1] + 1.2, chimney[2]));
    const top = new Vector3(chimney[0], chimney[1] + 1.4, chimney[2]).applyMatrix4(m); smoke.push({ from: top.toArray(), to: [13, 15, 7.5], size: [0.5, 4.4], count: 26, life: 15, alpha: 0.5, color: [0.62, 0.66, 0.73] });
    if (name) { for (const z of [-1, 1]) { signs.push(sign(atlas, 'lodge', 7.2, 1.6, at(m, 0, H + 0.1, z * (d / 2 + 0.3), 0, z < 0 ? Math.PI : 0, 0))); add(solid, m, paint(box(7.4, 1.8, 0.2, 0, H + 0.1, z * (d / 2 + 0.16)), DARK)); } }
    return m;
  };
  chalet(3612, 33, 0.5, 19, 13, 3, true); chalet(3566, 36, 0.9, 9, 8, 1); chalet(3668, 34, 0.1, 9.5, 8, 2);
  chalet(395, -44, 1.2, 11, 9, 2); chalet(432, -58, 1.5, 9, 8, 1); chalet(3440, -34, -1.3, 10, 8, 2); chalet(2790, 60, -1.2, 10, 8, 1);
  for (let i = 0; i < 26; i++) people.push([frame(3585 + r() * 55, 14 + r() * 5, 0.62, -Math.PI, true), true]);

  // ---- cable car from the start up to the northern shoulder
  {
    const A = [-78, 190], B = [500, 930], n = 7, dx = B[0] - A[0], dz = B[1] - A[1], L = Math.hypot(dx, dz), yaw = Math.atan2(dx, dz), stations = [], gauge = 3.1;
    for (let i = 0; i <= n; i++) { const t = i / n, x = A[0] + dx * t, z = A[1] + dz * t, ground = kit.nearest(x, z).d < 40 ? height(x, z) : eroded(x, z); stations.push({ x, z, ground, y: ground + (i === 0 || i === n ? 8 : 24) }); }
    stations.forEach((q, i) => {
      const m = T(q.x, q.ground, q.z, 0, yaw, 0), h = q.y - q.ground; clear.push([q.x, q.z, 13]);
      if (i === 0 || i === n) { // station building
        add(solid, m, paint(box(13, 5.4, 17, 0, 2.2, 0), '#b9b4aa'), paint(box(13.1, 1.2, 17.1, 0, 4.2, 0), '#c22016'), paint(box(15, 0.4, 20, 0, 9.4, 0), DARK)); for (const [x, z] of [[-6.6, -9], [6.6, -9], [6.6, 9], [-6.6, 9]]) add(solid, m, paint(box(0.45, 5, 0.45, x, 7, z), DARK));
        add(snow, m, pillow(15.2, 0.9, 20.2, 0, 9.6, 0)); for (let k = -2; k <= 2; k++) for (const x of [-1, 1]) glow.push(sign(atlas, 'window', 1.8, 1.3, at(m, x * 6.56, 2.3, k * 3.1, 0, x * Math.PI / 2, 0)));
        add(metal, m, paint(cyl(3, 3, 0.3, 0, 7.8, 0, 24), '#59636c')); return;
      }
      for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) add(metal, m, paint(cyl(0.13, 0.09, h + 1.4, x * 0.95, h / 2, z * 0.95, 6, -z * 0.055, 0, x * 0.055), '#9aa3aa'));
      for (let y = 1; y < h; y += 2.6) { const k = 1.55 - y / h * 1.15; for (const a of [0, 1, 2, 3]) add(metal, m, paint(box(k * 2.4, 0.07, 0.07, 0, 0, 0, 0, 0, 0.7).applyMatrix4(T(Math.sin(a * 1.571) * k, y, Math.cos(a * 1.571) * k, 0, a * 1.571, 0)), '#9aa3aa')); }
      add(metal, m, paint(box(gauge * 2 + 0.8, 0.34, 0.5, 0, h + 0.55, 0), '#c22016')); for (const x of [-1, 1]) add(metal, m, paint(box(0.24, 0.3, 3.2, x * gauge, h + 0.2, 0), '#59636c'));
    });
    const cable = (t) => { const f = Math.min(n - 1e-6, Math.max(0, t * n)), i = Math.floor(f), k = f - i, a = stations[i], c = stations[i + 1]; return new Vector3(a.x + (c.x - a.x) * k, a.y + (c.y - a.y) * k - 4 * 4.2 * k * (1 - k), a.z + (c.z - a.z) * k); };
    const sx = Math.cos(yaw), sz = -Math.sin(yaw), pos = [], idx = [], N = 200;
    for (const g of [-gauge, gauge]) for (const [ox, oy] of [[0.035, 0], [0, 0.035]]) for (let i = 0; i <= N; i++) { const p = cable(i / N), o = pos.length / 3; pos.push(p.x + sx * (g + ox), p.y + oy, p.z + sz * (g + ox), p.x + sx * (g - ox), p.y - oy, p.z + sz * (g - ox)); if (i < N) idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setIndex(idx); g.computeVertexNormals(); root.add(new Mesh(g, new MeshStandardMaterial({ color: 0x1b1f24, roughness: 0.8, side: DoubleSide })));
    // moving cabins, never in the static shadow map
    const shell = mergeGeometries([paint(new CylinderGeometry(1.0, 0.86, 0.95, 8).scale(1, 1, 1.25).translate(0, -4.1, 0), '#c22016'), paint(new CylinderGeometry(1.03, 1.0, 1.0, 8).scale(1, 1, 1.25).translate(0, -3.13, 0), '#1d2a38'), paint(new CylinderGeometry(0.8, 1.05, 0.28, 8).scale(1, 1, 1.25).translate(0, -2.5, 0), '#c22016'), paint(new SphereGeometry(1, 10, 5, 0, 6.3, 0, 1.57).scale(0.8, 0.224, 1).translate(0, -2.36, 0), SNOW), ...[0, 1, 2, 3, 4, 5, 6, 7].map((k) => paint(box(0.09, 1.0, 0.09, Math.sin(k * 0.785) * 1.02, -3.13, Math.cos(k * 0.785) * 1.28), '#c22016')), paint(cyl(0.05, 0.05, 2.3, 0, -1.2, 0, 6), '#59636c'), paint(box(0.2, 0.2, 0.8, 0, 0, 0), '#59636c')]);
    const count = 22, cabins = new InstancedMesh(shell, patch(new MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.1 }), 'cabin'), count); cabins.frustumCulled = false; root.add(cabins);
    const m = new Matrix4(), speed = 5 / (2 * L);
    const place = (time) => { for (let i = 0; i < count; i++) { const u = (i / count + time * speed) % 1, up = u < 0.5, p = cable(up ? u * 2 : 2 - u * 2), side = up ? -gauge : gauge; m.makeRotationY(yaw + (up ? 0 : Math.PI)).setPosition(p.x + sx * side, p.y + 0.1, p.z + sz * side); cabins.setMatrixAt(i, m); } cabins.instanceMatrix.needsUpdate = true; };
    place(0); kit.onUpdate(({ time }) => place(time));
  }

  // ---- boulders with snow caps
  {
    let g = new IcosahedronGeometry(1, 4); g.deleteAttribute('uv'); g.deleteAttribute('normal'); g = mergeVertices(g); const p = g.attributes.position, v = new Vector3();
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = 1 + (fbm(v.x * 1.5 + 9, v.y * 1.5 + v.z * 1.9 + 9, 4) - 0.45) * 1.2; v.multiplyScalar(k); v.y = Math.max(-0.5, v.y * 0.8); v.x = Math.max(v.x, -0.7); v.z = Math.min(v.z, 0.78); v.y = Math.min(v.y, 0.72 - v.x * 0.12); p.setXYZ(i, v.x, v.y, v.z); }
    g.computeVertexNormals();
    const items = []; for (let i = 0; i < 330; i++) { const s = r() * D.LENGTH, side = r() < 0.4 ? 1 : -1, q = D.sample(s), l = 16.5 + r() ** 2 * 70, x = q.x + q.nx * l * side, z = q.z + q.nz * l * side, n = kit.nearest(x, z), k = 0.35 + r() ** 3 * 2.6; if (Math.abs(D.deltaS(0, s)) < 260 || n.d < 15 + k || (s > GALLERY[0] - 10 && s < GALLERY[1] + 10) || clear.some(([a, c, w]) => Math.hypot(a - x, c - z) < w)) continue; const y = height(x, z, n); if (y < LAKE + 1) continue; items.push({ x, y: y - k * 0.12, z, yaw: r() * 6.28, scale: k }); }
    const rock = patch(new MeshStandardMaterial({ roughness: 0.9 }), 'boulder', { uniforms, vPars: 'varying vec3 vWN;', vBegin: 'vWN = mat3(instanceMatrix) * normal;', fPars: PARS + 'varying vec3 vWN;',
      fColor: 'gDist = length(vViewPosition); gN = normalize(vWN); vec3 w = blendW(gN), rk = triplanar(cragD, vW / 3.2, w); rk = mix(vec3(dot(rk, vec3(0.33))), rk, 0.4) * 1.1; gSnow = smoothstep(0.42, 0.60, gN.y + (vnoise(vW.xz * 2.3) - 0.5) * 0.4); diffuseColor.rgb = mix(rk, snowColor(vW.xz), gSnow);' });
    createScatter(kit, { items, material: rock, lods: [{ geometry: g, far: 700 }] });
  }

  // ---- frozen lake
  {
    const ice = patch(new MeshStandardMaterial({ color: 0xffffff, roughness: 0.2, envMapIntensity: 1 }), 'ice', { uniforms, fPars: PARS + `
      float crackLine(vec2 p, float w) { vec2 i = floor(p), f = fract(p); float a = 9.0, b = 9.0; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 o = vec2(float(x), float(y)); float d = length(o + vec2(h21(i + o), h21(i + o + 7.7)) - f); if (d < a) { b = a; a = d; } else b = min(b, d); } return smoothstep(w, 0.0, b - a); }`,
      fColor: `gDist = length(vViewPosition); vec2 gp = vW.xz; vec2 wp = gp + vec2(vnoise(gp * 0.07), vnoise(gp * 0.07 + 9.0)) * 9.0;
        float drift = vnoise(vec2(dot(gp, vec2(0.87, 0.5)) * 0.011, dot(gp, vec2(-0.5, 0.87)) * 0.05)) * 0.6 + vnoise(gp * 0.12) * 0.25 + vnoise(gp * 0.6) * 0.15;
        gSnow = smoothstep(0.42, 0.56, drift); float cr = crackLine(wp * 0.035, 0.018) + 0.6 * crackLine(wp * 0.11 + 3.0, 0.02);
        vec3 ic = mix(vec3(0.045, 0.13, 0.17), vec3(0.13, 0.27, 0.32), vnoise(gp * 0.05 + 4.0)); ic = mix(ic, vec3(0.62, 0.72, 0.78), clamp(cr, 0.0, 1.0) * 0.8);
        diffuseColor.rgb = mix(ic, snowColor(gp), gSnow);`,
      fRough: 'roughnessFactor = mix(0.14 + 0.2 * vnoise(vW.xz * 0.3), 0.92, gSnow);' });
    const m = new Mesh(new PlaneGeometry(520, 760).rotateX(-Math.PI / 2).translate(230, LAKE, -90), ice); m.receiveShadow = true; m.renderOrder = 4; root.add(m);
  }

  // ---- merged meshes
  b.finish(); crowd(kit, people, r);
  const strip = (list) => list.map((g) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); return g; });
  merged(kit, strip(snow), patch(new MeshStandardMaterial({ roughness: 0.9, side: DoubleSide }), 'snowcaps', { fPars: NOISE, fColor: 'diffuseColor.rgb = vec3(0.80, 0.825, 0.86) * (0.92 + 0.1 * vnoise(vW.xz * 2.1 + vW.y * 1.7));' }));
  merged(kit, woods, patch(new MeshStandardMaterial({ map: woodD, normalMap: woodN, roughness: 0.75 }), 'chalet', { fPars: NOISE, fColor: 'diffuseColor.rgb = (vec3(dot(diffuseColor.rgb, vec3(0.33))) * vec3(1.35, 0.92, 0.6) * 2.2 + vec3(0.05, 0.028, 0.014)) * (0.75 + 0.4 * vnoise(vec2(vW.y * 5.5, 1.0)));' }));
  merged(kit, stones, patch(new MeshStandardMaterial({ map: stoneD, normalMap: stoneN, roughness: 0.9 }), 'plinth', { fColor: 'vec2 q = vec2(vW.x + vW.z, vW.y) * 0.4; diffuseColor.rgb = texture2D(map, q).rgb * vec3(0.95, 1.0, 1.06);' }));
  merged(kit, glow, patch(new MeshStandardMaterial({ map: atlas.tex, roughness: 0.25, emissive: 0xffc58a, emissiveMap: atlas.tex, emissiveIntensity: 0.62 }), 'glow'), false);

  // ---- flags
  const spots = []; for (let s = -132; s <= 168; s += 9.5) for (const side of [1, -1]) if (Math.abs(s - 0.4) > 4 && Math.abs(s - 16) > 3) spots.push([s, side]);
  for (let k = 0; k < 10; k++) spots.push([3530 + k * 16, 1]);
  flags(kit, atlas, r, { spots });
  return { clear, smoke };
}
