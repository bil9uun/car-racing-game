// Terrain meshes over kit.height(): a corridor strip that follows the track exactly, an inner grid and far hills.
import {
  BufferAttribute, BufferGeometry, Group, HalfFloatType, LinearFilter,
  Mesh, MeshLambertMaterial, MeshStandardMaterial, OrthographicCamera, RGBAFormat, Scene, ShaderMaterial, WebGLRenderTarget,
} from 'three';
import { NOISE, patch, smooth } from './lib.js';

const STRIP = { lats: [7.95, 9, 10.5, 12, 13, 14.5, 16, 18, 20, 22, 25.5], drop: [-0.03, 0, 0, 0, 0, 0, 0, 0, 0, -0.15, -2.2] };

/** Sets kit.heightMap (world height in r, lateral distance in g, one texel per metre over kit.box). */
export async function createTerrain(kit) {
  const { renderer, box, center: CENTER, P, COUNT, SEAM, nearest, height, theme: { terrain: { ground: look = {}, strip = STRIP, far = {}, size = [3000, 3000] } = {} } } = kit;
  const group = new Group(), textures = {};
  await Promise.all(Object.entries(look.textures ?? {}).map(async ([name, [file, options]]) => { textures[name] = { value: await kit.texture(file, options) }; }));
  const uniforms = { ...textures, ...look.uniforms, splat: { value: kit.splat.texture }, splatBox: { value: [box.x, box.z, box.w, box.h] } };
  const samplers = Object.keys(textures).map((name) => `uniform sampler2D ${name};\n`).join('');
  const ground = patch(new MeshStandardMaterial({ roughness: 0.95, envMapIntensity: 0.9, ...look.material }), 'ground', {
    uniforms,
    vPars: 'attribute float lat; varying float vLat; varying vec3 vWN;',
    vBegin: 'vLat = lat; vWN = normal;',
    fPars: NOISE + samplers + 'uniform sampler2D splat; uniform vec4 splatBox; varying float vLat; varying vec3 vWN;\n' + (look.fPars ?? ''),
    fColor: `vec2 gp = vW.xz;
      vec4 sp = texture2D(splat, (gp - splatBox.xy) / splatBox.zw)
        * step(abs(gp.x - splatBox.x - splatBox.z * 0.5), splatBox.z * 0.5) * step(abs(gp.y - splatBox.y - splatBox.w * 0.5), splatBox.w * 0.5);
      ` + (look.fColor ?? 'diffuseColor.rgb *= 0.75 + 0.5 * vnoise(gp * 0.17);'),
    fRough: look.fRough, fNormal: look.fNormal, fEmissive: look.fEmissive, fOut: look.fOut,
  });

  // ---- corridor strip, split into chunks and sides
  const CH = 100, { lats: LATS, drop: DROP } = strip || {};
  if (strip) for (const side of [1, -1]) for (let c = 0; c < COUNT; c += CH) {
    const n = Math.min(CH, COUNT - c) + 1, m = LATS.length, pos = [], lat = [], idx = [];
    for (let i = 0; i < n; i++) {
      const q = P[(c + i) % COUNT];
      LATS.forEach((l, j) => {
        const x = q.x + q.nx * l * side, z = q.z + q.nz * l * side;
        const y = height(x, z, l <= 13 ? { i: (c + i) % COUNT, lat: l * side, d: l, y: q.y, base: q.y } : undefined);
        pos.push(x, y + DROP[j], z); lat.push(l);
        if (i < n - 1 && j < m - 1 && (c + i + 1) % COUNT !== SEAM) { const a = i * m + j, b = a + m; side > 0 ? idx.push(a, b, a + 1, a + 1, b, b + 1) : idx.push(a, a + 1, b, a + 1, b + 1, b); }
      });
    }
    group.add(meshOf(pos, idx, ground, lat));
  }
  // ---- inner grid with a trench under the corridor
  const cell = 7.5, chunk = 50, [N, M] = size.map((v) => Math.round(v / cell / chunk) * chunk), HX = N * cell / 2, HZ = M * cell / 2, X0 = CENTER.x - HX, Z0 = CENTER.z - HZ, H = new Float32Array((N + 1) * (M + 1)), dist = new Float32Array(H.length);
  for (let j = 0, k = 0; j <= M; j++) for (let i = 0; i <= N; i++, k++) {
    const x = X0 + i * cell, z = Z0 + j * cell, n = nearest(x, z);
    H[k] = height(x, z, n) - (strip ? 3.2 * (1 - smooth(17, 24.5, n.d)) : 0); dist[k] = n.d;
  }
  for (let cz = 0; cz < M; cz += chunk) for (let cx = 0; cx < N; cx += chunk) {
    const pos = [], lat = [], idx = [], nor = [], w = chunk + 1;
    for (let j = 0; j <= chunk; j++) for (let i = 0; i <= chunk; i++) {
      const gi = cx + i, gj = cz + j, k = gj * (N + 1) + gi, at = (a, b) => H[Math.max(0, Math.min(M, b)) * (N + 1) + Math.max(0, Math.min(N, a))];
      pos.push(X0 + gi * cell, H[k], Z0 + gj * cell); lat.push(Math.max(20, dist[k]));
      nor.push(at(gi - 1, gj) - at(gi + 1, gj), 2 * cell, at(gi, gj - 1) - at(gi, gj + 1));
      if (i < chunk && j < chunk && Math.min(dist[k], dist[k + 1], dist[k + N + 1], dist[k + N + 2]) > (strip ? 9 : -1)) { const a = j * w + i, b = a + w; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    }
    group.add(meshOf(pos, idx, ground, lat, nor));
  }
  // ---- far hills
  if (far) {
    const RINGS = 46, SEG = 300, from = Math.min(HX, HZ) * 0.92, to = 3700 + HX, pos = [], idx = [];
    for (let r = 0; r <= RINGS; r++) for (let a = 0; a <= SEG; a++) {
      const rad = from * (to / from) ** (r / RINGS), t = (a / SEG) * Math.PI * 2, x = CENTER.x + Math.sin(t) * rad, z = CENTER.z + Math.cos(t) * rad;
      const inside = Math.abs(x - CENTER.x) < HX && Math.abs(z - CENTER.z) < HZ;
      pos.push(x, height(x, z) - (inside ? 60 : 0) - 900 * smooth(to - 700, to, rad), z);
      if (r < RINGS && a < SEG) { const i = r * (SEG + 1) + a, j = i + SEG + 1; idx.push(i, j, i + 1, i + 1, j, j + 1); }
    }
    const hills = patch(new MeshLambertMaterial({ color: far.color ?? 0xffffff }), 'hills', { fPars: NOISE + (far.fPars ?? ''), fColor: far.fColor, fNormal: far.fNormal, uniforms: far.uniforms });
    const m = meshOf(pos, idx, hills); m.receiveShadow = false; m.renderOrder = 6; group.add(m);
  }

  // ---- top-down bake: world height (r) and lateral distance (g), read by grass and petals
  const target = kit.own(new WebGLRenderTarget(Math.min(4096, box.w), box.h, { type: HalfFloatType, format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false }));
  {
    const scene = new Scene(), cam = new OrthographicCamera(-box.w / 2, box.w / 2, box.h / 2, -box.h / 2, 1, 2000);
    cam.position.set(box.x + box.w / 2, 900, box.z + box.h / 2); cam.up.set(0, 0, -1); cam.lookAt(cam.position.x, 0, cam.position.z);
    scene.add(group);
    scene.overrideMaterial = new ShaderMaterial({
      vertexShader: 'attribute float lat; varying float l, y; void main(){ l = lat; y = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying float l, y; void main(){ gl_FragColor = vec4(y, l, 0.0, 1.0); }',
    });
    const old = renderer.getRenderTarget();
    renderer.setRenderTarget(target); renderer.setClearColor(0, 0); renderer.clear(); renderer.render(scene, cam); renderer.setRenderTarget(old);
    scene.overrideMaterial.dispose();
  }
  kit.heightMap = target.texture;
  kit.root.add(group);
}

function meshOf(pos, idx, material, lat, nor) {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  if (lat) g.setAttribute('lat', new BufferAttribute(new Float32Array(lat), 1));
  g.setIndex(idx);
  if (nor) { g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3)); g.normalizeNormals(); } else g.computeVertexNormals();
  const m = new Mesh(g, material); m.receiveShadow = true; m.renderOrder = 4;
  return m;
}
