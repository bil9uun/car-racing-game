// Trees and shrubs: generated branch structures with foliage cards, two mesh LODs near the camera and baked impostors beyond.
import {
  BufferAttribute, BufferGeometry, Color, DirectionalLight, DoubleSide, HalfFloatType, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh,
  LinearFilter, LinearMipmapLinearFilter, Mesh, MeshDepthMaterial, MeshLambertMaterial, OrthographicCamera, PCFShadowMap, Quaternion, RGBADepthPacking,
  Scene, ShaderMaterial, UniformsLib, UniformsUtils, Vector3, WebGLRenderTarget,
} from 'three';
import { SHADOW_HALF } from './kit.js';
import { mix, patch, random } from './lib.js';

const V = (x, y, z) => new Vector3(x, y, z), UP = V(0, 1, 0);

const place = (e, o, t) => { e.fill(0, o, o + 16); e[o] = e[o + 5] = e[o + 10] = t.scale; e[o + 12] = t.x; e[o + 13] = t.y; e[o + 14] = t.z; e[o + 15] = 1; };

export class Builder {
  constructor(seed) { this.r = random(seed); this.pos = []; this.nor = []; this.uv = []; this.info = []; this.idx = []; this.cards = []; }
  R(a, b) { return a + this.r() * (b - a); }
  tube(points, radii, sides) {
    const base = this.pos.length / 3, q = new Quaternion(); let len = 0;
    points.forEach((p, i) => {
      const dir = (points[i + 1] ?? p).clone().sub(points[i - 1] ?? p).normalize(); q.setFromUnitVectors(UP, dir);
      if (i) len += p.distanceTo(points[i - 1]);
      for (let k = 0; k <= sides; k++) {
        const a = k / sides * Math.PI * 2, n = V(Math.cos(a), 0, Math.sin(a)).applyQuaternion(q);
        this.pos.push(p.x + n.x * radii[i], p.y + n.y * radii[i], p.z + n.z * radii[i]); this.nor.push(n.x, n.y, n.z);
        this.uv.push(k / sides * Math.max(1, Math.round(radii[0] * 5)), len * 0.6); this.info.push(0, 0.8);
        if (i < points.length - 1 && k < sides) { const c = base + i * (sides + 1) + k, d = c + sides + 1; this.idx.push(c, d, c + 1, c + 1, d, d + 1); }
      }
    });
  }
  /** Card with its stem at p, growing along dir. cell = atlas cell 0..7. */
  card(p, dir, size, cell) { this.cards.push({ p, dir: dir.clone().normalize(), size, cell, roll: this.R(0, 6.28) }); }
  build(center, radius, keep = 1, grow = 1, tubeIndices = this.idx.length) {
    const pos = [...this.pos], nor = [...this.nor], uv = [...this.uv], info = [...this.info], idx = this.idx.slice(0, tubeIndices), q = new Quaternion(), r = random(5);
    this.cards.forEach((c, i) => {
      if (i % keep) return;
      q.setFromUnitVectors(UP, c.dir);
      const side = V(Math.cos(c.roll), 0, Math.sin(c.roll)).applyQuaternion(q), face = side.clone().cross(c.dir), s = c.size * grow, o = pos.length / 3;
      const u0 = (c.cell % 4) / 4, v0 = c.cell < 4 ? 0.5 : 0, hang = c.cell === 7;
      // Two rows so the card bends: flat quads read as cardboard.
      for (let j = 0; j < 3; j++) for (let k = 0; k < 2; k++) {
        const t = j / 2, w = k - 0.5, bend = (t - 0.5) ** 2 * 0.5 + (r() - 0.5) * 0.06;
        const x = c.p.clone().addScaledVector(c.dir, (t - 0.06) * s).addScaledVector(side, w * s).addScaledVector(face, bend * s);
        const out = x.clone().sub(center); const rel = Math.min(1, V(out.x / radius.x, out.y / radius.y, out.z / radius.x).length());
        const n = out.normalize().multiplyScalar(0.8).addScaledVector(UP, 0.28).addScaledVector(face, (i % 2 ? 1 : -1) * 0.38).normalize();
        pos.push(x.x, x.y, x.z); nor.push(n.x, n.y, n.z);
        uv.push(u0 + (k * 0.94 + 0.03) / 4, v0 + (hang ? 1 - (t * 0.94 + 0.03) : t * 0.94 + 0.03) / 2);
        info.push(1, mix(0.42, 1, rel * rel) * mix(0.82, 1, Math.max(0, n.y)));
      }
      for (let j = 0; j < 2; j++) { const a = o + j * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    });
    const g = new BufferGeometry();
    for (const [name, data, size] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['info', info, 2]]) g.setAttribute(name, new BufferAttribute(new Float32Array(data), size));
    g.setIndex(idx);
    return g;
  }
}

/** Spreading crown: short leaning trunk, a few heavy limbs, arching sub-branches. */
export function spreading(seed, { height, spread, cell, limbs = 5, cardSize, droop }) {
  const b = new Builder(seed), fork = height * b.R(0.2, 0.27), lean = V(b.R(-0.25, 0.25), 0, b.R(-0.25, 0.25));
  const trunk = [V(0, -0.5, 0), V(lean.x * 0.2, fork * 0.5, lean.z * 0.2), V(lean.x, fork, lean.z)], r0 = height * 0.027;
  b.tube([V(0, -0.5, 0), V(0, 0.15, 0), ...trunk.slice(1)], [r0 * 2.1, r0 * 1.3, r0, r0 * 0.8], 10);
  const pick = () => typeof cell === 'number' ? cell : cell[Math.floor(b.r() * cell.length)];
  const later = [[], []];
  const grow = (p, dir, len, rad, level) => {
    const n = [6, 4, 2][level], pts = [p.clone()], rr = [rad]; let x = p.clone(), d = dir.clone();
    for (let i = 1; i <= n; i++) {
      d.add(V(b.R(-0.24, 0.24), b.R(-0.12, 0.16) - droop * (i / n) * (level + 0.6), b.R(-0.24, 0.24))).normalize();
      x = x.clone().addScaledVector(d, len / n); pts.push(x); rr.push(rad * (1 - 0.8 * i / n));
      const t = i / n;
      if (level < 2 && i >= (level ? 1 : 2)) for (let k = 0; k < (level ? 2 : 2); k++) {
        const a = V(d.z, 0, -d.x).normalize().multiplyScalar(k ? 1 : -1), sub = d.clone().multiplyScalar(0.75).addScaledVector(a, b.R(0.45, 0.95)).add(V(0, b.R(-0.05, 0.5), 0)).normalize();
        later[level].push([x, sub, len * b.R(0.38, 0.55) * (1.15 - 0.4 * t), rr[i] * 0.62, level + 1]);
      }
      if (level) b.card(x, d.clone().add(V(b.R(-0.9, 0.9), b.R(-0.45, 0.8), b.R(-0.9, 0.9))), cardSize * b.R(0.75, 1.2), pick());
    }
    b.tube(pts, rr, level === 0 ? 7 : level === 1 ? 5 : 3);
  };
  for (let i = 0; i < limbs; i++) {
    const a = i / limbs * 6.283 + b.R(-0.35, 0.35), el = i === 0 ? 1.35 : b.R(0.55, 0.95);
    grow(trunk[2], V(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)), spread * b.R(0.85, 1.12), r0 * 0.74, 0);
  }
  const trunkEnd = b.idx.length; later[0].forEach((a) => grow(...a)); const limbEnd = b.idx.length; later[1].forEach((a) => grow(...a));
  const center = V(0, height * 0.52, 0), radius = V(spread * 1.25, height * 0.55, 0);
  return { near: b.build(center, radius), mid: b.build(center, radius, 3, 1.55, limbEnd), shadow: b.build(center, radius, 5, 1.8, trunkEnd) };
}
export function cedar(seed, height) {
  const b = new Builder(seed), r0 = height * 0.017; b.tube([V(0, -0.6, 0), V(0, height * 0.3, 0), V(b.R(-0.2, 0.2), height * 0.96, 0)], [r0 * 1.35, r0, 0.02], 8);
  const rows = Math.round(height * 3.4);
  for (let i = 0; i < rows; i++) {
    const t = i / rows, y = height * (0.11 + 0.86 * t), w = (height * 0.165 * Math.pow(1 - t, 0.85) + 0.12) * b.R(0.8, 1.15), n = Math.round(mix(8, 4, t));
    for (let k = 0; k < n; k++) {
      const a = k / n * 6.283 + i * 2.4 + b.R(-0.3, 0.3), out = V(Math.cos(a), 0, Math.sin(a)), l = w * b.R(0.7, 1.12);
      b.card(out.clone().multiplyScalar(l * 0.28).add(V(0, y, 0)), out.clone().add(V(0, mix(-0.28, 0.9, t * t) + b.R(-0.15, 0.15), 0)), Math.max(0.75, l * 0.88), k % 4 ? 5 : 4);
      if (k % 3 === 0) b.card(V(0, y, 0), out.clone().add(V(0, 0.25, 0)), l * 0.7, 5);
    }
  }
  b.card(V(0, height * 0.93, 0), UP, 1.3, 5); b.card(V(0, height * 0.9, 0), V(0.1, 1, 0.1), 1.3, 4);
  const c = V(0, height * 0.42, 0), r = V(height * 0.17, height * 0.6, 0);
  return { near: b.build(c, r), mid: b.build(c, r, 3, 1.65) };
}
export function bamboo(seed, height) {
  const b = new Builder(seed);
  for (let i = 0; i < 17; i++) {
    const a = b.R(0, 6.28), d = Math.sqrt(b.r()) * 1.9, h = height * b.R(0.72, 1.05), x = Math.cos(a) * d, z = Math.sin(a) * d, ba = b.R(0, 6.28), bx = Math.cos(ba), bz = Math.sin(ba), pts = [], rr = [];
    for (let j = 0; j <= 5; j++) { const t = j / 5, o = t ** 2.6 * h * 0.2; pts.push(V(x + bx * o, t * h - 0.3 - t ** 4 * h * 0.04, z + bz * o)); rr.push(0.052 * (1 - 0.75 * t)); }
    b.tube(pts, rr, 5);
    for (let j = 0; j < 17; j++) { const t = b.R(0.36, 1), f = Math.min(4.99, t * 5), p = pts[Math.floor(f)].clone().lerp(pts[Math.floor(f) + 1], f % 1), an = b.R(0, 6.28); b.card(p, V(Math.cos(an), b.R(-0.85, -0.1), Math.sin(an)), b.R(1.0, 1.7), 7); }
  }
  const c = V(0, height * 0.6, 0), r = V(3.4, height * 0.5, 0);
  return { near: b.build(c, r), mid: b.build(c, r, 3, 1.6) };
}
export function shrub(seed, cell) {
  const b = new Builder(seed);
  for (let i = 0; i < 46; i++) { const a = b.R(0, 6.28), e = b.R(0.05, 1.5); b.card(V(Math.cos(a) * 0.12, 0, Math.sin(a) * 0.12), V(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)), b.R(0.75, 1.15), cell); }
  const c = V(0, 0.25, 0), r = V(1.0, 0.95, 0);
  return { near: b.build(c, r), mid: b.build(c, r, 2, 1.25) };
}

const NEAR = 30, MID = 95, VIEWS = 8, CELL = 256;

/**
 * options: { atlas, bark, leaf, variants }. atlas: 4 x 2 cells of foliage cards. leaf: GLSL that edits diffuseColor.rgb of the leaves.
 * variants: [{ kind, size, wide, bark, plain, make }]: size = impostor square in metres, wide = used fraction of its width,
 * bark = tint of the bark texture, make() -> { near, mid, shadow? } from a Builder.
 */
export async function createPlants(kit, { atlas: atlasFile = 'foliage.webp', bark: barkFile = 'bark_d.webp', leaf = '', variants }) {
  const { renderer, envMap } = kit, SUN_DIR = kit.sun.dir;
  const [atlas, bark] = await Promise.all([kit.texture(atlasFile, { repeat: false, anisotropy: 4 }), kit.texture(barkFile)]);
  atlas.premultiplyAlpha = true; atlas.needsUpdate = true; // correct colours in the mips; the shader divides by alpha
  const size = `vec2(${atlas.image.width.toFixed(1)}, ${atlas.image.height.toFixed(1)})`;
  const alphaGLSL = 'vec4 fol = texture2D(map, vMapUv); float cut = fol.a * (1.0 + 0.22 * max(0.0, 0.5 * log2(max(dot(dFdx(vMapUv * ' + size + '), dFdx(vMapUv * ' + size + ')), dot(dFdy(vMapUv * ' + size + '), dFdy(vMapUv * ' + size + '))))));';
  const material = (v) => patch(new MeshLambertMaterial({ map: atlas, side: DoubleSide }), 'foliage-' + kit.id, {
    uniforms: { barkMap: { value: bark }, barkTint: { value: new Color(v.bark) }, plainBark: { value: v.plain ? 1 : 0 } },
    vPars: 'attribute vec2 info; varying vec2 vInfo;',
    vBegin: `vInfo = info;
      #ifdef USE_INSTANCING
        vec3 ip = instanceMatrix[3].xyz; float sway = sin(uTime * 1.3 + ip.x * 0.31 + position.y * 0.4) * 0.6 + sin(uTime * 3.1 + position.x * 1.7 + ip.z) * 0.25;
        transformed.xz += vec2(sway, sway * 0.6) * 0.018 * max(0.0, position.y - 1.0) * (0.35 + info.x);
      #endif`,
    fPars: 'varying vec2 vInfo; uniform sampler2D barkMap; uniform vec3 barkTint; uniform float plainBark;',
    edit: (s) => {
      s.fragmentShader = s.fragmentShader
        .replace('#include <map_fragment>', '')
        .replace('#include <color_fragment>', `
          bool leaf = vInfo.x > 0.5;
          if (leaf) { ${alphaGLSL} vec3 fn = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))); cut *= smoothstep(0.04, 0.34, abs(dot(fn, normalize(vViewPosition)))) * smoothstep(1.2, 3.2, length(vViewPosition)); // hide cards seen edge-on or right at the lens
            if (cut < 0.5) discard; diffuseColor.rgb = fol.rgb / max(fol.a, 0.02); ${leaf}
            #ifdef USE_COLOR
              diffuseColor.rgb *= vColor.rgb;
            #endif
          } else { vec3 bk = texture2D(barkMap, vMapUv).rgb; bk = mix(vec3(dot(bk, vec3(0.33))), bk, 0.35); diffuseColor.rgb = mix(bk * 1.6, vec3(0.75 + 0.25 * fract(vMapUv.y * 1.3)), plainBark) * barkTint; }`)
        // The generated normals already point the right way for both faces.
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
        .replace('#include <lights_lambert_pars_fragment>', `#include <lights_lambert_pars_fragment>
          void RE_Direct_Leaf(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight) {
            float nl = dot(geometryNormal, directLight.direction);
            if (vInfo.x < 0.5) { reflectedLight.directDiffuse += max(nl, 0.0) * directLight.color * BRDF_Lambert(material.diffuseColor); return; }
            float through = pow(saturate(dot(-geometryViewDir, directLight.direction)), 3.0) * 0.6 + 0.24;
            vec3 back = sqrt(material.diffuseColor) * material.diffuseColor;
            reflectedLight.directDiffuse += directLight.color * vInfo.y * (saturate(nl * 0.72 + 0.28) * BRDF_Lambert(material.diffuseColor) + through * BRDF_Lambert(back));
          }
          #undef RE_Direct
          #define RE_Direct RE_Direct_Leaf`)
        .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= vInfo.x > 0.5 ? (0.25 + 0.75 * vInfo.y) * vec3(1.62, 1.36, 1.22) : vec3(0.7);');
    },
  });
  const depth = new MeshDepthMaterial({ depthPacking: RGBADepthPacking, side: DoubleSide, map: atlas });
  depth.customProgramCacheKey = () => 'world-leaf-depth-' + kit.id;
  depth.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 info; varying float vLeaf;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLeaf = info.x;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vLeaf;').replace('#include <map_fragment>', `if (vLeaf > 0.5) { ${alphaGLSL} if (cut < 0.42) discard; }`);
  };
  const models = variants.map((v) => ({ ...v, ...v.make(), material: material(v) }));
  const impostor = bakeImpostors(kit, models, depth);
  kit.own(depth);

  const trees = []; // { x, y, z, scale, v, color }
  let meshes, casters;
  const kinds = {}; models.forEach((m, i) => (kinds[m.kind] ??= []).push(i));
  return {
    models, kinds,
    add(v, x, y, z, scale, color) { trees.push({ x, y, z, scale, v, color }); },
    /** Call once after all add() calls. */
    finish(group) {
      meshes = models.map((m) => [m.near, m.mid].map((g, lod) => {
        const cap = lod ? 420 : 130, mesh = new InstancedMesh(g, m.material, cap);
        mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(cap * 3), 3);
        mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.count = 0; mesh.renderOrder = 1;
        group.add(mesh); return mesh;
      }));
      // Shadows come from the mid LOD only, and only near the live shadow frustum. The mesh draws nothing in the colour pass.
      casters = models.map((m) => {
        const mesh = new InstancedMesh(m.shadow ?? m.mid, depth, 260); mesh.customDepthMaterial = depth; mesh.castShadow = true; mesh.frustumCulled = false; mesh.userData.n = 0;
        mesh.onBeforeRender = () => { mesh.count = 0; }; mesh.onBeforeShadow = () => { mesh.count = mesh.userData.n; };
        group.add(mesh); return mesh;
      });
      if (trees.length) group.add(createFar(impostor, trees));
      const cell = 60; this.grid = new Map();
      trees.forEach((t) => { const k = Math.floor(t.x / cell) + ',' + Math.floor(t.z / cell); (this.grid.get(k) ?? this.grid.set(k, []).get(k)).push(t); });
    },
    update(camera, sun) {
      const cp = camera.position, dir = camera.getWorldDirection(new Vector3()), counts = models.map(() => [0, 0]), c0 = Math.floor(cp.x / 60), c1 = Math.floor(cp.z / 60), st = sun.target.position, ax = SUN_DIR.x, az = SUN_DIR.z, al = Math.hypot(ax, az);
      for (const c of casters) c.userData.n = 0;
      for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) {
        for (const t of this.grid.get((c0 + a) + ',' + (c1 + b)) ?? []) {
          const dx = t.x - cp.x, dz = t.z - cp.z, d = Math.hypot(dx, dz), limit = models[t.v].size < 4 ? MID * 0.55 : MID;
          // Offset from the shadow frustum axis, across and along the sun's ground direction.
          const ex = t.x - st.x, ez = t.z - st.z, cast = casters[t.v], r = models[t.v].size * 0.6;
          if (Math.abs((ex * az - ez * ax) / al) < SHADOW_HALF + r && Math.abs((ex * ax + ez * az) / al * SUN_DIR.y) < SHADOW_HALF + r && cast.userData.n < 260) place(cast.instanceMatrix.array, cast.userData.n++ * 16, t);
          if (d > limit + 6 || dx * dir.x + dz * dir.z < -26) continue;
          const lod = d < NEAR ? 0 : 1, mesh = meshes[t.v][lod], i = counts[t.v][lod];
          if (i >= mesh.instanceMatrix.count) continue;
          counts[t.v][lod]++;
          place(mesh.instanceMatrix.array, i * 16, t);
          mesh.instanceColor.setXYZ(i, t.color[0], t.color[1], t.color[2]);
        }
      }
      for (const c of casters) { c.instanceMatrix.needsUpdate = true; c.visible = c.userData.n > 0; }
      meshes.forEach((pair, v) => pair.forEach((m, lod) => { m.count = counts[v][lod]; m.visible = m.count > 0; m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true; }));
    },
    /** All trees near the track as mid-LOD meshes, for the static sun map. */
    occluders(filter) {
      return models.map((m, v) => {
        const list = trees.filter((t) => t.v === v && filter(t)); if (!list.length) return null;
        const mesh = new InstancedMesh(m.mid, depth, list.length), e = mesh.instanceMatrix.array;
        list.forEach((t, i) => place(e, i * 16, t));
        mesh.frustumCulled = false; return mesh;
      }).filter(Boolean);
    },
  };
}

/** Renders every variant from 8 directions with the real sun, sky light and self-shadowing. */
function bakeImpostors({ renderer, envMap, sun: { dir, color, intensity }, envIntensity, own }, models, depth) {
  const target = own(new WebGLRenderTarget(VIEWS * CELL, models.length * CELL, { type: HalfFloatType, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, generateMipmaps: true }));
  const scene = new Scene(); scene.environment = envMap; scene.environmentIntensity = envIntensity;
  const sun = new DirectionalLight(color, intensity); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.002; sun.shadow.normalBias = 0.08;
  scene.add(sun, sun.target);
  const cam = new OrthographicCamera(-1, 1, 1, -1, 0.1, 200), old = renderer.getRenderTarget(), auto = renderer.autoClear, tone = renderer.toneMapping, sh = renderer.shadowMap.enabled, type = renderer.shadowMap.type;
  renderer.toneMapping = 0; renderer.shadowMap.enabled = true; renderer.shadowMap.type = PCFShadowMap; renderer.autoClear = false;
  renderer.setRenderTarget(target); renderer.setClearColor(0, 0); renderer.clear();
  models.forEach((m, row) => {
    const s = m.size, mesh = new InstancedMesh(m.near, m.material, 1); mesh.instanceMatrix.array.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    mesh.instanceColor = new InstancedBufferAttribute(new Float32Array([1, 1, 1]), 3);
    mesh.customDepthMaterial = depth; mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; scene.add(mesh);
    sun.target.position.set(0, s * 0.45, 0); sun.position.copy(dir).multiplyScalar(60).add(sun.target.position);
    Object.assign(sun.shadow.camera, { left: -s * 0.7, right: s * 0.7, top: s * 0.7, bottom: -s * 0.7, near: 1, far: 130 }); sun.shadow.camera.updateProjectionMatrix();
    Object.assign(cam, { left: -s / 2, right: s / 2, top: s, bottom: 0 }); cam.updateProjectionMatrix();
    for (let i = 0; i < VIEWS; i++) {
      const a = i / VIEWS * Math.PI * 2; cam.position.set(Math.cos(a) * 80, 0, Math.sin(a) * 80); cam.lookAt(0, 0, 0);
      target.viewport.set(i * CELL, row * CELL, CELL, CELL); target.scissor.set(i * CELL, row * CELL, CELL, CELL); target.scissorTest = true;
      renderer.setRenderTarget(target); renderer.render(scene, cam);
    }
    scene.remove(mesh); mesh.dispose();
  });
  target.scissorTest = false; target.viewport.set(0, 0, target.width, target.height);
  renderer.setRenderTarget(old); renderer.autoClear = auto; renderer.toneMapping = tone; renderer.shadowMap.enabled = sh; renderer.shadowMap.type = type;
  sun.dispose();
  return { texture: target.texture, rows: models.length, sizes: models.map((m) => m.size), wides: models.map((m) => m.wide ?? 1), mids: models.map((m) => (m.size < 4 ? MID * 0.55 : MID)) };
}

function createFar({ texture, rows, sizes, mids, wides }, trees) {
  const g = new InstancedBufferGeometry(), n = trees.length;
  g.setAttribute('position', new BufferAttribute(new Float32Array([-0.5, 0, 0, 0.5, 0, 0, -0.5, 1, 0, 0.5, 1, 0]), 3)); g.setIndex([0, 1, 2, 2, 1, 3]);
  const at = new Float32Array(n * 4), info = new Float32Array(n * 3), col = new Float32Array(n * 3);
  trees.forEach((t, i) => { at.set([t.x, t.y, t.z, t.scale * sizes[t.v]], i * 4); info.set([t.v, mids[t.v], wides[t.v]], i * 3); col.set(t.color, i * 3); });
  g.setAttribute('at', new InstancedBufferAttribute(at, 4)); g.setAttribute('info', new InstancedBufferAttribute(info, 3)); g.setAttribute('tint', new InstancedBufferAttribute(col, 3));
  g.instanceCount = n;
  const m = new Mesh(g, new ShaderMaterial({
    fog: true,
    uniforms: UniformsUtils.merge([UniformsLib.fog, { map: { value: null } }]),
    vertexShader: /* glsl */ `
      attribute vec4 at; attribute vec3 info; attribute vec3 tint; varying vec2 vUv; varying vec3 vTint; varying float vD, vY;
      #include <common>
      #include <fog_pars_vertex>
      void main() {
        vec2 to = cameraPosition.xz - at.xz; float d = length(to); vec2 dir = to / d; vD = d; vY = position.y;
        if (d < info.y) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
        vec3 p = at.xyz + vec3(dir.y, 0.0, -dir.x) * position.x * info.z * at.w + vec3(0.0, position.y * at.w, 0.0);
        float view = mod(floor(atan(dir.y, dir.x) / 6.28318530718 * ${VIEWS}.0 + 0.5), ${VIEWS}.0);
        vUv = (vec2(view, info.x) + mix(vec2(0.015), vec2(0.985), vec2(position.x * info.z + 0.5, position.y))) / vec2(${VIEWS}.0, ${rows}.0); vTint = tint;
        vec4 mvPosition = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D map; varying vec2 vUv; varying vec3 vTint; varying float vD, vY;
      #include <common>
      #include <fog_pars_fragment>
      void main() {
        vec4 c = texture2D(map, vUv); if (c.a * (1.0 + smoothstep(100.0, 600.0, vD) * 0.6) < 0.45) discard;
        gl_FragColor = vec4(c.rgb / max(c.a, 0.02) * vTint * mix(0.62, 1.0, smoothstep(0.0, 0.45, vY)), 1.0);
        #include <fog_fragment>
      }`,
  }));
  m.material.uniforms.map.value = texture;
  m.frustumCulled = false; m.renderOrder = 5;
  return m;
}
