// Builds the active map from its theme (themes/<id>.js). Units and axes: CONTRACT.md. Theme API: README.md.
import {
  BackSide, DepthTexture, DirectionalLight, DoubleSide, EquirectangularReflectionMapping, FogExp2, LinearFilter, Matrix4, Mesh, MeshBasicMaterial, MeshDepthMaterial, NearestFilter,
  OrthographicCamera, PMREMGenerator, Scene, ShaderMaterial, SphereGeometry, UnsignedIntType, Vector3, WebGLRenderTarget,
} from 'three';
import * as D from '../track/trackData.js';
import { createTrackVisual } from '../track/trackVisual.js';
import { createGrass } from './grass.js';
import { createKit, disposeTree, SHADOW_HALF } from './kit.js';
import { shared, white } from './lib.js';
import { createTerrain } from './terrain.js';

const THEMES = import.meta.glob('./themes/*.js'); // each map is its own chunk, loaded on demand
const SHADOW_AHEAD = 48;

/** Call after setTrack(trackId). dispose() the previous world first. */
export async function createWorld(scene, renderer, onProgress = () => {}, trackId = D.trackId) {
  const { default: theme } = await THEMES[`./themes/${trackId}.js`]();
  if (D.trackId !== trackId) throw new Error(`createWorld(${trackId}): the active track is ${D.trackId}`);
  const kit = createKit(theme, trackId, renderer), { root } = kit;
  const dispose = () => {
    kit.dispose();
    scene.fog = scene.background = scene.environment = null; scene.environmentIntensity = 1;
    shared.farSun.value = white;
  };
  try { return await build(); } catch (e) { dispose(); throw e; }

  async function build() {
    let done = 0; const step = (p) => p.then((v) => { onProgress(Math.min(0.9, ++done / 6)); return v; });
    const [sky] = await Promise.all([
      step(typeof theme.sky === 'function' ? Promise.resolve(theme.sky(kit)) : createSky(kit, theme.sky)),
      step(createEnvironment(kit, theme.env)), step(createTrackVisual(kit)), step(createTerrain(kit)),
    ]);
    const sun = new DirectionalLight(kit.sun.color, kit.sun.intensity);
    sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.035; sun.shadow.radius = 1.6;
    Object.assign(sun.shadow.camera, { left: -SHADOW_HALF, right: SHADOW_HALF, top: SHADOW_HALF, bottom: -SHADOW_HALF, near: 1, far: 420 });

    const { plants } = (await step(theme.build?.(kit) ?? Promise.resolve())) ?? {};
    kit.splat.texture.needsUpdate = true;
    // three's own depth material keeps the last texture it saw, which would survive dispose(). Alpha-tested casters get their own clone from three.
    const depth = new MeshDepthMaterial();
    root.traverse((o) => { if (o.isMesh && o.castShadow && !o.customDepthMaterial && !(o.material.alphaTest > 0)) o.customDepthMaterial = depth; });
    bakeFarSun(kit, plants);
    plants?.finish(root);
    const grass = [theme.grass ?? []].flat().map((options) => createGrass(kit, options)); for (const g of grass) root.add(...g.meshes);

    root.add(sky, sun, sun.target); scene.add(root);
    scene.environment = kit.envMap; scene.environmentIntensity = kit.envIntensity;
    if (theme.fog) scene.fog = new FogExp2(theme.fog.color, theme.fog.density);
    onProgress(1);

    // Light-space axes for texel snapping.
    const back = kit.sun.dir, right = new Vector3(0, 1, 0).cross(back).normalize(), up = back.clone().cross(right), dir = new Vector3(), c = new Vector3();
    const tileHeights = new Map();
    const heightAt = (x, z) => {
      const k = Math.round(x) * 65536 + Math.round(z); let h = tileHeights.get(k);
      if (h === undefined) { const n = kit.nearest(x, z); h = n.d < 2 || n.d > 220 ? null : kit.height(x, z, n); tileHeights.set(k, h); }
      return h;
    };
    let clock = 0;
    return {
      sun, envMap: kit.envMap, dispose,
      headlights: theme.headlights ?? false, exposure: theme.exposure ?? 1, bloom: { threshold: 2.2, intensity: 0.55, ...theme.bloom },
      update(dt, focus, camera) {
        clock += dt; shared.uTime.value = clock;
        camera.updateMatrixWorld();
        camera.getWorldDirection(dir); dir.y = 0; dir.normalize();
        c.copy(focus).addScaledVector(dir, SHADOW_AHEAD);
        const texel = 2 * SHADOW_HALF / sun.shadow.mapSize.x, a = Math.round(c.dot(right) / texel) * texel, b = Math.round(c.dot(up) / texel) * texel;
        sun.target.position.copy(right).multiplyScalar(a).addScaledVector(up, b).addScaledVector(back, c.dot(back));
        sun.position.copy(sun.target.position).addScaledVector(back, 210);
        sun.target.updateMatrixWorld();
        sky.position.copy(camera.position);
        plants?.update(camera, sun); for (const g of grass) g.update(camera, heightAt);
        kit.update({ dt, time: clock, camera, focus });
      },
    };
  }
}

/** env: { hdr } or { scene(kit) } -> a Scene to capture. Sets kit.envMap. */
async function createEnvironment(kit, { hdr, scene }) {
  const pmrem = new PMREMGenerator(kit.renderer); let target;
  if (scene) { const s = await scene(kit); target = pmrem.fromScene(s); disposeTree(s); }
  else { const t = await kit.hdr(hdr); t.mapping = EquirectangularReflectionMapping; target = pmrem.fromEquirectangular(t); t.dispose(); }
  pmrem.dispose(); kit.envMap = kit.own(target).texture;
}

/** hdr: equirectangular map whose rows start at the zenith; rows = stored share of the full height. fColor edits `c`; el = elevation / PI. */
async function createSky(kit, { hdr, rows = 1, fColor = '' }) {
  const map = await kit.hdr(hdr); map.minFilter = map.magFilter = LinearFilter; map.generateMipmaps = false;
  const m = new Mesh(new SphereGeometry(100, 48, 32), new ShaderMaterial({
    side: BackSide, depthWrite: false, fog: false, uniforms: { map: { value: map } },
    vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = (projectionMatrix * modelViewMatrix * vec4(position, 1.0)).xyww; }',
    fragmentShader: /* glsl */ `
      uniform sampler2D map; varying vec3 d;
      void main() {
        vec3 n = normalize(d); float el = asin(n.y) / 3.14159265;
        vec2 uv = vec2(atan(n.z, n.x) / 6.2831853 + 0.5, 1.0 - (0.5 - ${rows < 1 ? 'max(el, -0.02)' : 'el'}) * ${(1 / rows).toFixed(6)});
        vec3 c = min(texture2D(map, uv).rgb, vec3(60.0));
        ${fColor}
        gl_FragColor = vec4(c, 1.0);
      }`,
  }));
  m.frustumCulled = false; m.renderOrder = 8;
  return m;
}

/** One-off sun depth map of the whole circuit, so shadows continue beyond the live shadow frustum. Everything that casts shadows is in it. */
function bakeFarSun({ renderer, root, box, sun, own }, plants) {
  const cam = new OrthographicCamera(), half = { x: 0, y: 0 }, mid = new Vector3(), corners = [];
  cam.position.copy(sun.dir); cam.lookAt(0, 0, 0); cam.updateMatrixWorld(); const inv = cam.matrixWorld.clone().invert();
  for (let s = 0; s < D.LENGTH; s += 20) { const p = D.sample(s); corners.push(new Vector3(p.x, p.y, p.z).applyMatrix4(inv)); }
  const lo = corners[0].clone(), hi = corners[0].clone(); corners.forEach((c) => { lo.min(c); hi.max(c); });
  mid.addVectors(lo, hi).multiplyScalar(0.5); half.x = (hi.x - lo.x) / 2 + 45; half.y = (hi.y - lo.y) / 2 + 45;
  const range = hi.z - lo.z + 160;
  cam.position.copy(new Vector3(mid.x, mid.y, hi.z + 80).applyMatrix4(cam.matrixWorld));
  Object.assign(cam, { left: -half.x, right: half.x, top: half.y, bottom: -half.y, near: 0, far: range }); cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
  const target = own(new WebGLRenderTarget(4096, 4096, { depthTexture: new DepthTexture(4096, 4096, UnsignedIntType), minFilter: NearestFilter, magFilter: NearestFilter }));
  const solids = new Scene(), trees = new Scene(), hidden = [];
  solids.add(root); solids.overrideMaterial = new MeshBasicMaterial({ side: DoubleSide });
  root.traverse((o) => { if (o.isMesh && o.visible && !o.castShadow) { o.visible = false; hidden.push(o); } });
  if (plants) trees.add(...plants.occluders((t) => t.x > box.x + 60 && t.x < box.x + box.w - 60 && t.z > box.z + 60 && t.z < box.z + box.h - 60));
  const old = renderer.getRenderTarget(), shadows = renderer.shadowMap.enabled, auto = renderer.autoClear; renderer.shadowMap.enabled = renderer.autoClear = false;
  renderer.setRenderTarget(target); renderer.clear(); renderer.render(solids, cam); renderer.render(trees, cam);
  renderer.setRenderTarget(old); renderer.shadowMap.enabled = shadows; renderer.autoClear = auto;
  for (const o of hidden) o.visible = true;
  solids.overrideMaterial.dispose(); trees.children.forEach((m) => m.dispose());
  shared.farSun.value = target.depthTexture;
  shared.farSunM.value.copy(new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
}
