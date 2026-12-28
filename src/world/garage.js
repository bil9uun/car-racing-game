// Festival showroom for car selection: closed room, glossy floor with a planar reflection, long softboxes, a glass wall to a blossom garden.
import {
  BoxGeometry, CanvasTexture, CircleGeometry, Color, CylinderGeometry, DirectionalLight, DoubleSide, Group, HalfFloatType, HemisphereLight, InstancedMesh, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, Object3D, PerspectiveCamera, PlaneGeometry, PMREMGenerator, RepeatWrapping, RingGeometry, Scene, SpotLight, SRGBColorSpace, TextureLoader, Vector3, WebGLRenderTarget,
} from 'three';
import { random, url } from './lib.js';

const W = 26, D = 24, H = 7.2;
const glow = (hex, k) => new MeshBasicMaterial({ color: new Color(hex).multiplyScalar(k) });
const std = (color, roughness, metalness = 0) => new MeshStandardMaterial({ color, roughness, metalness });

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8; return t;
}
function drawWall(g, w, h) { // faceted festival colours climbing into light grey
  const cols = ['#ff2e7e', '#ff5a5a', '#ff7a1a', '#ffa21a', '#ffc917', '#12b5cb', '#5b3df5'], n = 24, s = w / n, r = random(5);
  g.fillStyle = '#d9d6cf'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < n; i++) for (let j = 0; j < 8; j++) for (const up of [0, 1]) {
    const x = i * s, y = j * s, edge = Math.min(1, Math.abs(i / n - 0.36) * 2.6), k = edge ** 1.7 * 1.1 - 0.16 + (y / h > 0.8 ? 0.25 : 0);
    if (r() > k) continue;
    g.globalAlpha = 0.7 + 0.3 * r(); g.fillStyle = cols[Math.floor(i / n * 6.2 + r() * 1.2) % 7]; g.beginPath();
    if (up) { g.moveTo(x, y); g.lineTo(x + s, y); g.lineTo(x, y + s); } else { g.moveTo(x + s, y); g.lineTo(x + s, y + s); g.lineTo(x, y + s); }
    g.fill();
  }
  g.globalAlpha = 1;
}
function drawContactShadow(g, w, h) {
  const id = g.createImageData(w, h), fall = (v, k) => { const t = Math.min(1, Math.max(0, (v - k) / (1 - k))); return 1 - t * t * (3 - 2 * t); };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) id.data[(y * w + x) * 4 + 3] = 235 * fall(Math.abs(x / w * 2 - 1), 0.42) * fall(Math.abs(y / h * 2 - 1), 0.62);
  g.putImageData(id, 0, 0);
}

export async function createGarage(renderer) {
  const scene = new Scene(), turntable = new Group(), room = new Group(); scene.add(room, turntable);
  scene.background = new Color(0x0d0e12);
  const loader = new TextureLoader(), [smudge, garden] = await Promise.all([loader.loadAsync(url('textures/world/smudge_r.webp')), loader.loadAsync(url('textures/world/garden.webp'))]);
  garden.colorSpace = SRGBColorSpace;
  smudge.wrapS = smudge.wrapT = RepeatWrapping; smudge.repeat.set(5, 5);
  const add = (g, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const o = new Mesh(g, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); room.add(o); return o; };
  const plaster = std(0xc9c6c0, 0.85), dark = std(0x1b1d23, 0.55), steel = std(0x9aa0a8, 0.35, 0.9);

  // ---- shell. The game camera looks towards -Z/-X, so the back and left walls carry the design.
  add(new PlaneGeometry(W, H), new MeshStandardMaterial({ map: canvasTexture(2048, 567, drawWall), roughness: 0.7 }), 0, H / 2, -D / 2);
  add(new PlaneGeometry(W, H), plaster, 0, H / 2, D / 2, 0, Math.PI);
  add(new PlaneGeometry(D, H), plaster, W / 2, H / 2, 0, 0, -Math.PI / 2);
  add(new PlaneGeometry(W, D), std(0x24262c, 0.9), 0, H, 0, Math.PI / 2);
  add(new PlaneGeometry(D * 1.25, H * 1.15), new MeshBasicMaterial({ map: garden, color: new Color(1.25, 1.25, 1.25) }), -W / 2 - 2.5, 2.1, 0, 0, Math.PI / 2);
  for (let i = 0; i <= 8; i++) add(new BoxGeometry(0.16, H, 0.12), dark, -W / 2, H / 2, -D / 2 + i * D / 8);
  add(new BoxGeometry(0.2, 0.24, D), dark, -W / 2, 0.12, 0); add(new BoxGeometry(0.2, 0.1, D), dark, -W / 2, 4.6, 0); add(new BoxGeometry(0.2, 0.4, D), dark, -W / 2, H - 0.2, 0);

  // ---- ceiling beams and long softboxes that draw the reflections on the paint
  for (let i = -3; i <= 3; i++) add(new BoxGeometry(W, 0.35, 0.22), dark, 0, H - 0.2, i * 3.5);
  const softbox = (w, x, y, k, tilt = 0) => {
    const g = new Group(); g.position.set(x, y, 0); g.rotation.z = tilt; room.add(g);
    g.add(new Mesh(new BoxGeometry(w + 0.16, 0.14, 13.2), dark)); const m = new Mesh(new PlaneGeometry(w, 13), glow(0xfff6ea, k)); m.rotation.x = Math.PI / 2; m.position.y = -0.075; g.add(m);
  };
  softbox(1.1, 0, 5.6, 14); softbox(0.6, -3.6, 5.2, 13, -0.35); softbox(0.6, 3.6, 5.2, 13, 0.35); softbox(0.35, -7.5, 5.4, 10); softbox(0.35, 7.5, 5.4, 10);
  for (const x of [-11.6, -10.9, 10.9, 11.6]) add(new BoxGeometry(0.12, 5.4, 0.08), glow(x < 0 ? 0xffb0c8 : 0xffd9a0, 2), x, 3.1, -D / 2 + 0.1);
  add(new BoxGeometry(W - 1, 0.05, 0.05), glow(0xffd2b0, 2), 0, 0.12, -D / 2 + 0.12);

  // ---- furniture for scale
  for (const x of [6.4, 8.4]) { add(new BoxGeometry(1.7, 1.02, 0.6), dark, x, 0.51, -10.6); add(new BoxGeometry(1.6, 0.05, 0.55), steel, x, 1.05, -10.6); for (let k = 0; k < 4; k++) add(new BoxGeometry(1.5, 0.012, 0.01), steel, x, 0.24 + k * 0.22, -10.294); }
  for (const x of [-7.6, -6.8]) for (let k = 0; k < 4; k++) { add(new CylinderGeometry(0.34, 0.34, 0.26, 40), std(0x17181b, 0.8), x, 0.14 + k * 0.28, -10.6); add(new CylinderGeometry(0.21, 0.21, 0.27, 28), steel, x, 0.14 + k * 0.28, -10.6); }
  const pots = [[-9.4, -9.6], [-10.6, -2.5], [10.6, -8]], r = random(3), petals = new InstancedMesh(new CircleGeometry(0.06, 5), new MeshStandardMaterial({ color: 0xffbfd1, roughness: 0.8, side: DoubleSide }), pots.length * 700), o = new Object3D();
  pots.forEach(([x, z], p) => {
    add(new CylinderGeometry(0.44, 0.34, 0.7, 28), std(0x2b2d33, 0.4), x, 0.35, z); add(new CylinderGeometry(0.03, 0.05, 1.7, 8), std(0x4a3a34, 0.9), x, 1.4, z);
    for (let i = 0; i < 700; i++) { const a = r() * 6.28, d = Math.sqrt(r()), e = r() * 2 - 1; o.position.set(x + Math.cos(a) * d * 0.95, 2.3 + e * 0.75 * Math.sqrt(1 - d * d * 0.8), z + Math.sin(a) * d * 0.95); o.rotation.set(r() * 6, r() * 6, 0); o.updateMatrix(); petals.setMatrixAt(p * 700 + i, o.matrix); }
  });
  room.add(petals);

  // ---- environment captured from the room itself, at body height
  const standIn = add(new PlaneGeometry(W, D), new MeshBasicMaterial({ color: 0x5b5b60 }), 0, 0, 0, -Math.PI / 2), fill = new DirectionalLight(0xffffff, 2.4); fill.position.set(4, 6, 5); scene.add(fill);
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(scene, 0, 0.1, 60, { size: 512, position: new Vector3(0, 0.8, 0) }).texture;
  scene.environmentIntensity = 0.95; pmrem.dispose(); scene.remove(fill); room.remove(standIn);

  // ---- lights: soft key with shadow, and sun through the glass
  const key = new SpotLight(0xfff4e6, 190, 16, 0.78, 0.9, 2); key.position.set(1.8, 6.4, 2.6); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 5; key.shadow.bias = -0.0002; key.shadow.normalBias = 0.02; key.shadow.camera.near = 1;
  const sun = new SpotLight(0xffe2b8, 500, 40, 0.42, 0.55, 2); sun.position.set(-14, 7, 7);
  scene.add(key, key.target, sun, sun.target, new HemisphereLight(0xffffff, 0xb0aaa4, 1.1));

  // ---- glossy floor with a planar reflection
  const mirror = new WebGLRenderTarget(1024, 576, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter }), mirrorM = { value: new Matrix4() };
  const glossy = (color, joints) => {
    const m = new MeshStandardMaterial({ color, roughness: 0.42, roughnessMap: smudge, envMapIntensity: 0.4 });
    m.customProgramCacheKey = () => 'garage-floor' + joints;
    m.onBeforeCompile = (s) => {
      s.uniforms.mirror = { value: mirror.texture }; s.uniforms.mirrorM = mirrorM;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 mirrorM; varying vec4 vR; varying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = (modelMatrix * vec4(position, 1.0)).xyz; vR = mirrorM * vec4(vP, 1.0);');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D mirror; varying vec4 vR; varying vec3 vP;')
        .replace('#include <color_fragment>', joints ? `#include <color_fragment>
          vec2 j = abs(fract(vP.xz / 3.0 + 0.5) - 0.5) * 3.0, jw = fwidth(vP.xz) + 0.001; float line = max(1.0 - smoothstep(0.004, 0.004 + jw.x, j.x), 1.0 - smoothstep(0.004, 0.004 + jw.y, j.y)); diffuseColor.rgb *= 1.0 - 0.4 * line;` : '#include <color_fragment>')
        .replace('#include <opaque_fragment>', `
          vec2 ruv = vR.xy / vR.w; vec3 refl = vec3(0.0);
          for (int i = 0; i < 5; i++) refl += textureLod(mirror, ruv + vec2(0.0, float(i - 2) * 0.004), 0.8 + 3.0 * roughnessFactor).rgb * 0.2;
          float fr = 0.05 + 0.6 * pow(1.0 - saturate(dot(normalize(vViewPosition), normal)), 3.0);
          outgoingLight = outgoingLight * (1.0 - fr * 0.6) + min(refl, vec3(4.0)) * fr;
          #include <opaque_fragment>`);
    };
    return m;
  };
  const flat = (g, m, y) => { const p = new Mesh(g, m); p.rotation.x = -Math.PI / 2; p.position.y = y; p.receiveShadow = true; scene.add(p); return p; };
  const floor = flat(new PlaneGeometry(W, D), glossy(0x7d7c7a, true), 0), disc = flat(new CircleGeometry(3.35, 96), glossy(0x34363c, false), 0.004), ring = flat(new RingGeometry(3.36, 3.42, 128), glow(0xff9dbd, 1.8), 0.008);
  const shade = new Mesh(new PlaneGeometry(2.5, 5.3), new MeshBasicMaterial({ color: 0, map: canvasTexture(128, 256, drawContactShadow), transparent: true, depthWrite: false }));
  shade.rotation.x = -Math.PI / 2; shade.position.y = 0.012; turntable.add(shade);

  // Mirror pass, run just before the floor is first drawn by the main camera.
  const cam = new PerspectiveCamera(), flip = new Matrix4().makeScale(1, -1, 1), hidden = [floor, disc, ring, shade];
  cam.matrixAutoUpdate = cam.matrixWorldAutoUpdate = false;
  scene.onBeforeRender = (rend, _, camera) => {
    if (camera === cam || !camera.isPerspectiveCamera) return;
    cam.matrixWorld.copy(flip).multiply(camera.matrixWorld).multiply(flip); cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
    cam.projectionMatrix.copy(camera.projectionMatrix); cam.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    mirrorM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    const target = rend.getRenderTarget(), auto = rend.shadowMap.autoUpdate;
    for (const m of hidden) m.visible = false;
    rend.shadowMap.autoUpdate = false; rend.setRenderTarget(mirror); rend.clear(); rend.render(scene, cam);
    rend.setRenderTarget(target); rend.shadowMap.autoUpdate = auto;
    for (const m of hidden) m.visible = true;
  };
  return { scene, turntable, update(dt) { turntable.rotation.y += dt * 0.12; } };
}
