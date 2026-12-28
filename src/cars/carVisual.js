// Car models: loads public/models/<id>[.race].glb (made by tools/build-cars.mjs) and animates them from a vehicle.
import { CanvasTexture, Color, FrontSide, Group, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, PlaneGeometry, SRGBColorSpace, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { createDents } from './dents.js';
import { CARS } from './specs.js';
import { cloneMaterial, cloneTuned, createTuner, glassShader, makeLive, markRims, paintShader, rimShader } from './visualTuning.js';

const WHEELS = ['FL', 'FR', 'RL', 'RR'];
const LIGHTS = ['headlight', 'yellowlight', 'taillight', 'brakelight'];
const GLOW = { headlight: '#fff4e2', yellowlight: '#ffb21a', taillight: '#ff1206', brakelight: '#ff1206' };
const NO_SHADOW = ['glass', 'lens', 'badge', 'decal', 'gauges', 'logo'];
const STEERING_RATIO = 4; // slower than the real thing would need, so the rim stays readable
// Driver's eye, vehicle space; same as in cameraRig.js. The Crown is right-hand drive. Cars not listed have no usable interior.
const EYE = {
  prius: [0.357, 1.17, -0.08], is300: [-0.35, 1.08, -0.3],
  lc200: [0.447, 1.43, -0.02], lc300: [0.4255, 1.5, -0.12],
  crown: [-0.385, 1.13, -0.16], supra4: [0.348, 1, -0.38], supra: [0.37, 1, -0.45], gtr: [0.37, 1.1, -0.28], m4: [0.374, 1.12, -0.24], gt3rs: [0.344, 1.04, -0.24],
  aventador: [0.37, 0.93, 0], laferrari: [0.3235, 0.9, 0.05], p1: [0.318, 0.92, 0.06], veyron: [0.39, 1, 0],
};
const DISPLAYS = ['gauges', 'dash', 'lcd', 'screens', 'signs', 'dial', 'lit']; // light up when seen from the driver's seat
const templates = {}; // 'gtr.high' -> { scene, shadow }

// World position of the player's eye. The cabin is lit only while the camera is there, so the outside look never changes.
const cabinEye = { value: new Vector3(0, -1e6, 0) }, NO_CABIN = { value: new Vector3(0, -1e6, 0) };

// Opaque parts carry baked occlusion in vertex alpha. It dims image-based light and leaves sun and lamps alone.
const OCCLUSION = `#include <aomap_fragment>
  reflectedLight.indirectDiffuse *= vColor.a;
  reflectedLight.indirectSpecular *= vColor.a;
  #ifdef USE_CLEARCOAT
    clearcoatSpecularIndirect *= smoothstep(0.0, 0.6, vColor.a);
  #endif
  // Daylight that has bounced around the cabin; the eye has adapted to it, hence the floor on very dark trim.
  if (distance(cameraPosition, cabinEye) < 0.35) {
    float cabin = 1.0 - smoothstep(1.3, 1.9, length(vViewPosition));
    #ifdef USE_CLEARCOAT
      if (gl_FrontFacing) cabin = 0.0; // only the inside of the painted shell
    #endif
    float sky = 0.75 + 0.25 * dot(normal, viewMatrix[1].xyz);
    reflectedLight.indirectDiffuse += cabin * CABIN_FILL * sky * mix(0.55, 1.0, vColor.a) * (1.0 - metalnessFactor) * diffuseColor.rgb * max(1.0, 0.06 / max(0.001, max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b))));
    #ifdef CABIN_DISPLAY
      totalEmissiveRadiance = cabin * CABIN_DISPLAY * max(totalEmissiveRadiance, diffuseColor.rgb);
    #endif
  }`;
const CABIN_FILL = '2.7', CABIN_DISPLAY = '1.2';
function addOcclusion(shader, eye, display) {
  shader.uniforms.cabinEye = eye;
  shader.fragmentShader = `#define CABIN_FILL ${CABIN_FILL}\n${display ? `#define CABIN_DISPLAY ${CABIN_DISPLAY}\n` : ''}uniform vec3 cabinEye;\n`
    + shader.fragmentShader.replace('#include <aomap_fragment>', OCCLUSION);
}
// Headlamps glow where their texture is bright, so reflector detail stays readable.
const HEADLAMP = `#include <emissivemap_fragment>
  #ifdef USE_EMISSIVEMAP
    totalEmissiveRadiance *= emissiveColor.rgb * emissiveColor.rgb * 3.0;
  #endif`;
function occlude(m, eye) {
  const display = DISPLAYS.includes(m.name), wheel = m.name === 'trim' || m.name === 'rim';
  if (wheel) makeLive(m, 'trim');
  m.onBeforeCompile = function (shader) {
    addOcclusion(shader, eye, display);
    if (wheel) rimShader(shader, this.live, m.name === 'rim');
    if (m.name === 'headlight') shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', HEADLAMP);
  };
  m.customProgramCacheKey = () => `car-opaque-${m.name === 'headlight'}-${display}-${wheel && m.name}`;
}

/** Clearcoat over a base with fine metal flakes. Flakes live in car space and fade out before they get sub-pixel. */
function makePaint(source, scale, offset, eye) {
  const m = new MeshPhysicalMaterial({ name: source.name, side: source.side, vertexColors: true, metalness: 0.6, roughness: 0.4, specularIntensity: 0.4, clearcoat: 1, clearcoatRoughness: 0.025 });
  makeLive(m, 'paint');
  m.onBeforeCompile = function (shader) {
    shader.uniforms.flakeScale = { value: scale };
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float flakeScale; varying vec3 vFlake;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFlake = position * flakeScale;');
    addOcclusion(shader, eye);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vFlake;
      vec3 flakeHash(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx) - .5; }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      vec3 fp = vFlake * 900.0;
      float fade = 1.0 - smoothstep(0.4, 1.6, length(fwidth(fp)));
      if (fade > 0.0) normal = normalize(normal + flakeHash(floor(fp)) * flake * fade);`);
    paintShader(shader, this.live, offset);
  };
  m.customProgramCacheKey = () => 'car-paint';
  return m;
}

/** Transparent, but reflections keep full strength: output is premultiplied, specular is not scaled by alpha. */
function makeGlass(m, eye) {
  m.side = FrontSide;
  m.transparent = true;
  m.depthWrite = false;
  m.premultipliedAlpha = true;
  const tinted = m.name === 'glass';
  if (tinted) makeLive(m, 'glass');
  m.onBeforeCompile = function (shader) {
    if (tinted) glassShader(shader, this.live, eye);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <opaque_fragment>', 'gl_FragColor = vec4(totalDiffuse * diffuseColor.a + totalSpecular + totalEmissiveRadiance, diffuseColor.a);')
      .replace('#include <premultiplied_alpha_fragment>', '')
      .replace('#include <fog_fragment>', `#include <fog_fragment>
        #ifdef USE_FOG
          gl_FragColor.rgb -= fogColor * fogFactor * (1.0 - gl_FragColor.a); // fog only what the glass itself covers
        #endif`);
  };
  m.customProgramCacheKey = () => `car-glass-${tinted}`;
}

/** Soft blob the size of the car, darker under the wheels. */
function makeShadow(spec) {
  const c = document.createElement('canvas'), g = c.getContext('2d'), S = 64; // px per metre
  const W = spec.width + 1, L = spec.length + 1;
  c.width = W * S; c.height = L * S;
  const blob = (w, l, x, z, blur, alpha) => {
    g.filter = `blur(${blur * S}px)`; g.fillStyle = `rgba(0,0,0,${alpha})`;
    g.fillRect((W / 2 + x - w / 2) * S, (L / 2 + z - l / 2) * S, w * S, l * S);
  };
  blob(spec.width - 0.1, spec.length - 0.2, 0, 0, 0.13, 0.8);
  for (const x of [-1, 1]) for (const z of [-1, 1]) blob(0.28, 0.4, x * spec.trackFront / 2, z * spec.wheelbase / 2, 0.05, 0.75);
  const map = new CanvasTexture(c); map.colorSpace = SRGBColorSpace;
  const mesh = new Mesh(new PlaneGeometry(W, L).rotateX(-Math.PI / 2), new MeshBasicMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  mesh.name = 'contact_shadow';
  mesh.position.y = 0.012;
  mesh.renderOrder = -1;
  return mesh;
}

function prepare(scene, id, renderer, eye) {
  const made = new Map();
  scene.updateMatrixWorld(true);
  markRims(scene);
  scene.traverse(o => {
    if (!o.isMesh) return;
    let m = made.get(o.material);
    if (!m) {
      m = o.material;
      if (m.name.startsWith('paint')) {
        m = makePaint(m, o.matrixWorld.getMaxScaleOnAxis(), new Vector3().setFromMatrixPosition(o.matrixWorld), eye);
      } else if (m.name === 'glass' || m.name === 'lens') makeGlass(m, eye);
      else {
        occlude(m, eye);
        if (LIGHTS.includes(m.name)) { m.emissive.set(GLOW[m.name]); m.emissiveMap = m.map; }
      }
      if (m.map) m.map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      made.set(o.material, m);
    }
    o.material = m;
    o.castShadow = !NO_SHADOW.includes(m.name);
    o.receiveShadow = true;
  });
  return { scene, shadow: makeShadow(CARS[id]) };
}

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), pending = {};
let gl;

/** Downloads and prepares one model. Must resolve before createCarVisual(id, { detail }). Repeated calls share one download. */
export function ensureCar(id, detail = 'high') {
  const key = `${id}.${detail}`;
  return pending[key] ??= loader.loadAsync(`${import.meta.env.BASE_URL}models/${id}${detail === 'race' ? '.race' : ''}.glb`)
    .then(gltf => { templates[key] = prepare(gltf.scene, id, gl, detail === 'high' ? cabinEye : NO_CABIN); })
    .catch(error => { delete pending[key]; throw error; }); // a later call may try again
}

/** Prepares the loader and the car the garage opens with; the rest load on demand. */
export async function loadCars(renderer, onProgress = () => {}, id = 'gtr') {
  gl = renderer;
  await ensureCar(id);
  onProgress(1);
}

/** dents: show v.damage. The tune is then final, since the materials are taken over from the tuner. */
export function createCarVisual(id, { color = CARS[id].colors[0].hex, detail = 'high', tune, dents = false } = {}) {
  const template = templates[`${id}.${detail}`];
  if (!template) throw new Error(`${id}.${detail} is not loaded, await ensureCar() first`);
  const root = new Group(), model = template.scene.clone(true), shadow = template.shadow.clone();
  root.name = `car_${id}`;
  root.rotation.order = 'YXZ';
  root.add(model, shadow);

  // Materials that change per car are cloned; everything else is shared between instances.
  const own = {};
  model.traverse(o => {
    if (!o.isMesh || !(o.material.name.startsWith('paint') || LIGHTS.includes(o.material.name))) return;
    const src = o.material;
    o.material = own[src.name] ??= cloneMaterial(src);
  });

  // hub (steer + suspension) -> spinner; the caliper stays on the hub
  const wheels = WHEELS.map(w => {
    const spinner = model.getObjectByName('wheel_' + w), caliper = model.getObjectByName('caliper_' + w), hub = new Group();
    hub.position.copy(spinner.position);
    spinner.position.set(0, 0, 0);
    hub.add(spinner);
    if (caliper) { caliper.position.set(0, 0, 0); hub.add(caliper); }
    model.add(hub);
    return { hub, spinner, y: hub.position.y };
  });
  const steering = model.getObjectByName('steering'), column = new Vector3(); // axis towards the driver
  if (steering) column.set(0, Math.sin(steering.userData.tilt), -Math.cos(steering.userData.tilt));
  const exhausts = [];
  model.traverse(o => { if (o.name.startsWith('exhaust_')) exhausts.push(o.position.clone()); });

  let lights = true, braking = false;
  const applyLights = () => {
    if (own.headlight) own.headlight.emissiveIntensity = lights ? 2.2 : 0;
    if (own.yellowlight) own.yellowlight.emissiveIntensity = lights ? 1.6 : 0;
    if (own.taillight) own.taillight.emissiveIntensity = braking ? 8 : lights ? 0.8 : 0;
    if (own.brakelight) own.brakelight.emissiveIntensity = braking ? 7 : 0;
  };
  applyLights();

  const eye = new Vector3(...(EYE[id] ?? [0, -1e6, 0])), tuner = createTuner(id, { template, detail, model, shadow, wheels, own, eye, exhausts });

  let dented = null;
  const visual = {
    root,
    exhausts,
    cockpit: id in EYE,
    eye,
    update(v) {
      root.position.set(v.x, v.y, v.z);
      root.rotation.set(v.pitch, v.heading, v.roll);
      // the shadow lies on the road, not on the leaning body
      shadow.rotation.set((v.groundPitch ?? v.pitch) - v.pitch, 0, (v.groundRoll ?? v.roll) - v.roll);
      v.wheels.forEach((s, i) => {
        const w = wheels[i];
        w.hub.position.y = w.y + s.compression;
        w.hub.rotation.y = s.steer;
        w.spinner.rotation.x = s.spin % (Math.PI * 2);
      });
      steering?.quaternion.setFromAxisAngle(column, v.steerAngle * STEERING_RATIO);
      if (detail === 'high') { root.updateMatrixWorld(); cabinEye.value.copy(visual.eye).applyMatrix4(root.matrixWorld); }
      dented?.update(v.damage);
      const b = v.brake > 0.05 || !!v.handbrake;
      if (b !== braking) { braking = b; applyLights(); }
    },
    setColor(hex) {
      tuner.recolour(hex);
    },
    /** Applies a tune (see tuning.js) at once; only this car changes. */
    setTune(value) { tuner.set(value); },
    setLights(on) { lights = on; applyLights(); },
    dispose() {
      root.removeFromParent();
      tuner.dispose();
      dented?.dispose();
      for (const m of Object.values(own)) m.dispose();
    },
  };
  visual.setColor(new Color(color));
  if (tune) visual.setTune(tune);
  if (dents) {
    const rigid = new Set([...wheels.map(w => w.hub), steering]), body = [];
    (function collect(o) { if (rigid.has(o)) return; if (o.isMesh) body.push(o); o.children.forEach(collect); })(model);
    dented = createDents(CARS[id], root, body, Object.values(own), cloneTuned);
  }
  return visual;
}
