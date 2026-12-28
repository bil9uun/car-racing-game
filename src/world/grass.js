// Real blade geometry around the camera. Tiles are placed on a world grid; the vertex shader reads the baked height map.
import { BufferAttribute, BufferGeometry, Color, DoubleSide, Frustum, InstancedMesh, Matrix4, MeshLambertMaterial, Sphere, Vector3 } from 'three';
import { NOISE, patch, random } from './lib.js';

const TILE = 10;
/** Blade counts per 10 m tile; near to far. */
const LODS = [{ far: 26, count: 9000, width: 0.017, tall: 0.27, flowers: 0.008 }, { far: 62, count: 2600, width: 0.036, tall: 0.29, flowers: 0.03 }, { far: 125, count: 700, width: 0.095, tall: 0.32, flowers: 0.03 }];
function tile({ count, width, tall, flowers }, colors, seed, simple) {
  const r = random(seed), pos = [], blade = [], col = [], idx = [], [base, tip, dry] = [colors.base, colors.tip, colors.dry].map((h) => new Color(h)), petals = colors.petals.map((h) => new Color(h));
  for (let i = 0; i < count; i++) {
    const x = r() * TILE, z = r() * TILE, a = r() * 6.283, h = tall * (0.45 + 0.75 * r() * r() + 0.2 * r()), w = width * (0.7 + 0.6 * r()), lean = (0.15 + 0.5 * r()) * h, la = a + 1.57 + (r() - 0.5), cx = Math.cos(a) * w / 2, cz = Math.sin(a) * w / 2, lx = Math.cos(la) * lean, lz = Math.sin(la) * lean, o = pos.length / 3;
    const t = tip.clone().lerp(dry, r() < 0.12 ? 0.7 : 0.12 * r()).multiplyScalar(0.8 + 0.4 * r()), flower = r() < flowers;
    const rows = flower && !simple ? [[0, 0.35], [0.6, 0.3], [0.86, 0.3]] : simple ? [[0, 1], [0.5, 0.8]] : [[0, 1], [0.45, 0.85], [0.8, 0.5]];
    for (const [k, f] of rows) for (const s of [-1, 1]) {
      pos.push(cx * s * f + lx * k * k, h * k * (flower ? 1.25 : 1), cz * s * f + lz * k * k); blade.push(x, z, k); const c = base.clone().lerp(t, k); col.push(c.r, c.g, c.b);
    }
    idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
    if (!simple) idx.push(o + 2, o + 3, o + 4, o + 3, o + 5, o + 4);
    if (simple) { const c = flower ? petals[Math.floor(r() * petals.length)] : t; pos.push(lx, h, lz); blade.push(x, z, 1); col.push(c.r, c.g, c.b); idx.push(o + 2, o + 3, o + 4); } else if (flower) {
      const c = petals[Math.floor(r() * petals.length)], fs = 0.018 + width * 0.5, y = h * 1.12;
      for (const [u, v] of [[-1, 0], [0, -1], [1, 0], [0, 1]]) { pos.push(lx * 0.8 + u * fs, y + (v * 0.5 + 0.2) * fs, lz * 0.8 + v * fs); blade.push(x, z, 0.9); col.push(c.r, c.g, c.b); }
      idx.push(o + 6, o + 7, o + 8, o + 6, o + 8, o + 9);
    } else { pos.push(lx, h, lz); blade.push(x, z, 1); col.push(t.r, t.g, t.b); idx.push(o + 4, o + 5, o + 6); }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('blade', new BufferAttribute(new Float32Array(blade), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setIndex(idx);
  return g;
}

/**
 * options: { base, tip, dry, petals: [colours], lods, sizeGLSL, colorGLSL, uniforms }.
 * sizeGLSL edits `size` (blade height factor, below 0.03 = none); in scope: sp (splat), hl (x height, y lateral), bp (world xz), clump, tall, rnd, dist.
 * colorGLSL edits diffuseColor.rgb; in scope: vK (0 root .. 1 tip), vSplat, vW.
 */
export function createGrass(kit, { base = 0x45691c, tip = 0x9cc043, dry = 0xb5a45a, petals = [0xffffff], lods: LOD = LODS, sizeGLSL = '', colorGLSL = '', uniforms = {} }) {
  const { box } = kit;
  const lods = LOD.map(({ far, ...blades }, l) => {
    const geo = tile(blades, { base, tip, dry, petals }, l + 1, l > 0);
    const mat = patch(new MeshLambertMaterial({ vertexColors: true, side: DoubleSide }), 'grass', {
      uniforms: { ...uniforms, heightMap: { value: kit.heightMap }, splat: { value: kit.splat.texture }, box: { value: [box.x, box.z, box.w, box.h] }, range: { value: [l ? LOD[l - 1].far : -20, far] } },
      vPars: NOISE + 'attribute vec3 blade; uniform sampler2D heightMap, splat; uniform vec4 box; uniform vec2 range; varying float vK; varying vec4 vSplat;',
      vBegin: /* glsl */ `
        vec2 org = instanceMatrix[3].xz; vec2 bp = org + blade.xy; vec2 buv = (bp - box.xy) / box.zw;
        vec2 hl = texture2D(heightMap, vec2(buv.x, 1.0 - buv.y)).rg; vec4 sp = texture2D(splat, buv);
        float dist = distance(bp, cameraPosition.xz), rnd = h21(bp * 7.13);
        float clump = vnoise(bp * 0.55), tall = smoothstep(8.35, 9.1, hl.y) * mix(0.62, 1.4, smoothstep(10.0, 16.0, hl.y));
        float size = tall * (0.55 + 0.85 * clump);
        ${sizeGLSL}
        size *= step(range.x + (rnd - 0.5) * 8.0, dist) * step(dist, range.y + (rnd - 0.5) * 8.0);
        size *= 1.0 - smoothstep(${(LOD.at(-1).far * 0.68).toFixed(1)}, ${(LOD.at(-1).far - 3).toFixed(1)}, dist + rnd * 14.0);
        float wind = sin(uTime * 1.7 + bp.x * 0.35 + bp.y * 0.22) * 0.5 + sin(uTime * 4.1 + bp.x * 1.9) * 0.2;
        transformed = vec3(blade.x, hl.x, blade.y) + position * vec3(1.0, size, 1.0) * step(0.03, size);
        transformed.xz += vec2(0.09, 0.05) * wind * blade.z * blade.z * size;
        vK = blade.z; vSplat = sp;`,
      fPars: NOISE + 'varying float vK; varying vec4 vSplat;',
      fColor: colorGLSL,
      edit: (s) => { s.fragmentShader = s.fragmentShader
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
        .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= 0.35 + 0.75 * vK; reflectedLight.directDiffuse *= 0.6 + 0.7 * vK;'); },
    });
    const mesh = new InstancedMesh(geo, mat, 220); mesh.renderOrder = 3; mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.count = 0;
    return { mesh, far, near: l ? LOD[l - 1].far : 0 };
  });
  const frustum = new Frustum(), m = new Matrix4(), sphere = new Sphere(new Vector3(), 9);
  return {
    meshes: lods.map((l) => l.mesh),
    update(camera, heightAt) {
      frustum.setFromProjectionMatrix(m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      const { x, y, z } = camera.position, cx = Math.floor(x / TILE), cz = Math.floor(z / TILE), reach = LOD.at(-1).far + 7, R = Math.ceil(reach / TILE);
      for (const l of lods) l.mesh.count = 0;
      for (let a = -R; a <= R; a++) for (let b = -R; b <= R; b++) {
        const ox = (cx + a) * TILE, oz = (cz + b) * TILE, d = Math.hypot(ox + 5 - x, oz + 5 - z);
        if (d > reach) continue;
        const h = heightAt(ox + 5, oz + 5); if (h === null) continue;
        sphere.center.set(ox + 5, h, oz + 5); if (!frustum.intersectsSphere(sphere)) continue;
        for (const l of lods) if (d + 11 > l.near && d - 11 < l.far && l.mesh.count < 220) { const e = l.mesh.instanceMatrix.array, o = l.mesh.count++ * 16; e.fill(0, o, o + 16); e[o] = e[o + 5] = e[o + 10] = e[o + 15] = 1; e[o + 12] = ox; e[o + 14] = oz; }
      }
      for (const l of lods) { l.mesh.instanceMatrix.needsUpdate = true; l.mesh.visible = l.mesh.count > 0; }
    },
  };
}
