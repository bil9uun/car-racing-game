// The look of a tuned car: finish, stripes, rims, tint, height, spoiler, glow. Everything is driven by uniforms of programs
// the stock cars already use, with neutral values that change nothing, so switching an option never compiles a shader.
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, Mesh, PlaneGeometry, ShaderMaterial, UniformsLib, UniformsUtils, Vector2, Vector3, Vector4 } from 'three';
import { FLARE, kitFor } from './bodykit.js';
import { CARS } from './specs.js';
import { spoilerFor } from './spoilers.js';
import { cleanTune, STOCK } from './tuning.js';
import { wheelFor } from './wheels.js';

// ---- uniforms per material. `live` is set on the template material and renewed for every clone.
const LIVE = {
  paint: () => ({ flake: { value: 0.22 }, pearl: { value: 0 }, stripes: { value: 0 }, stripeColor: { value: new Color() }, sill: { value: new Vector4() }, under: { value: new Color(0) } }),
  trim: () => ({ rimPaint: { value: new Vector4(0, 0, 0, 0) }, rimFinish: { value: new Vector2() } }),
  glass: () => ({ tint: { value: new Vector2(1, 1) } }), // share of the light that still gets through: seen from outside, from the driver's seat
};
/** Gives a material its tuning uniforms. In onBeforeCompile use `Object.assign(shader.uniforms, this.live)`. */
export const makeLive = (material, kind) => { material.liveKind = kind; material.live = LIVE[kind](); };
/** A clone with its own tuning values that still shares the compiled program. */
export function cloneMaterial(src) {
  const m = src.clone();
  m.onBeforeCompile = src.onBeforeCompile; // not copied by clone()
  m.customProgramCacheKey = src.customProgramCacheKey;
  if (src.liveKind) makeLive(m, src.liveKind);
  return m;
}

/** The same with the tuning values of the original as they are now. */
export function cloneTuned(src) {
  const m = cloneMaterial(src);
  for (const k in src.live) { const { value } = src.live[k]; m.live[k].value = value.clone?.() ?? value; }
  return m;
}

// ---- shader parts. vFlake is the position in car space, short of the offset of the body mesh.
const PAINT = `#include <lights_physical_fragment>`;
export function paintShader(shader, live, offset) {
  Object.assign(shader.uniforms, live, { carOffset: { value: offset } });
  shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCarNormal;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCarNormal = normal;');
  shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
      uniform float flake, pearl, stripes; uniform vec3 carOffset, stripeColor, under; uniform vec4 sill; varying vec3 vCarNormal;
      float band(float x, float a, float b) { float w = fwidth(x) * 0.7 + 1e-5; return smoothstep(a - w, a + w, x) * (1.0 - smoothstep(b - w, b + w, x)); }`)
    .replace(PAINT, `
      if (pearl > 0.0) { // interference pigment: the hue turns with the viewing angle
        float edge = 1.0 - saturate(dot(nonPerturbedNormal, normalize(vViewPosition)));
        vec3 film = 0.5 + 0.5 * cos(6.2832 * (edge * 1.05 + vec3(0.62, 0.30, 0.0)));
        float shade = dot(diffuseColor.rgb, vec3(0.3333));
        diffuseColor.rgb = mix(diffuseColor.rgb, film * (shade * 1.25 + 0.02), 0.34 * pearl * smoothstep(0.04, 0.55, edge));
      }
      if (stripes > 0.0) {
        vec3 car = vFlake + carOffset; float s;
        if (stripes < 1.5) s = band(abs(car.x), 0.035, sill.x);
        else { // along the sills between the wheels, both ends cut at a slant, a thin line above
          float z = car.z - (car.y - sill.y) * 0.9;
          s = max(band(car.y, sill.y, sill.y + 0.085), band(car.y, sill.y + 0.105, sill.y + 0.12)) * band(z, sill.z, sill.w) * step(0.45, abs(normalize(vCarNormal).x));
        }
        diffuseColor.rgb = mix(diffuseColor.rgb, stripeColor, s);
        metalnessFactor = mix(metalnessFactor, 0.0, s); roughnessFactor = mix(roughnessFactor, max(roughnessFactor, 0.3), s);
      }
      #include <lights_physical_fragment>
      totalEmissiveRadiance += under * diffuseColor.rgb * (1.0 - smoothstep(0.1, 0.6, vFlake.y + carOffset.y)) * (0.6 - 0.4 * normalize(vCarNormal).y);`);
}
/** Trim and textured rims. The attribute 'rim' marks the rim; geometry without it reads 0, and only wheel materials ever have rimPaint on. */
export function rimShader(shader, live, textured) {
  Object.assign(shader.uniforms, live);
  shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute float rim; varying float vRim;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRim = rim;');
  shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec4 rimPaint; uniform vec2 rimFinish; varying float vRim;')
    .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
      if (rimPaint.a > 0.0 && vRim > 0.5) {
        diffuseColor.rgb = rimPaint.rgb${textured ? ' * mix(0.45, 1.0, smoothstep(0.0, 0.25, dot(diffuseColor.rgb, vec3(0.3333))))' : ''};
        roughnessFactor = rimFinish.x; metalnessFactor = rimFinish.y;
      }`);
}
/** Film on the glass. The windscreen keeps more light than the rest, and inside the eye has adapted. */
export function glassShader(shader, live, eye) {
  Object.assign(shader.uniforms, live, { cabinEye: eye });
  shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying float vForward;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvForward = normal.z;');
  shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec2 tint; uniform vec3 cabinEye; varying float vForward;')
    .replace('#include <color_fragment>', `#include <color_fragment>
      if (tint.x < 1.0) {
        float through = distance(cameraPosition, cabinEye) < 0.35 ? tint.y : tint.x;
        diffuseColor.a = 1.0 - (1.0 - diffuseColor.a) * mix(through, sqrt(through), step(0.3, abs(vForward)) * step(0.0, vForward));
      }`);
}

/** Marks the rim on the wheels of a freshly loaded model: every finish of the wheel that reaches past the brakes, which end at 0.62 of the tyre radius. */
export function markRims(scene) {
  const v = new Vector3(), c = new Vector3(), seen = new Set();
  scene.traverse(wheel => {
    if (!/^wheel_..$/.test(wheel.name)) return;
    const hub = c.setFromMatrixPosition(wheel.matrixWorld).clone(), meshes = [];
    wheel.traverse(o => { if (o.isMesh && !seen.has(o.geometry)) { seen.add(o.geometry); meshes.push(o); } });
    const radius = (o, i) => { v.fromBufferAttribute(o.geometry.attributes.position, i).applyMatrix4(o.matrixWorld); return Math.hypot(v.y - hub.y, v.z - hub.z); };
    let tyre = 0; for (const o of meshes) if (o.material.name === 'tyre') for (let i = 0; i < o.geometry.attributes.position.count; i++) tyre = Math.max(tyre, radius(o, i));
    for (const o of meshes) {
      const n = o.geometry.attributes.position.count, mask = new Float32Array(n);
      if (o.material.name === 'rim') mask.fill(1);
      else if (o.material.name === 'trim') {
        const { color, uv } = o.geometry.attributes, reach = new Map(), key = [];
        for (let i = 0; i < n; i++) { key[i] = [color.getX(i), color.getY(i), color.getZ(i), uv.getX(i), uv.getY(i)].map(x => Math.round(x * 500)).join(); reach.set(key[i], Math.max(reach.get(key[i]) ?? 0, radius(o, i))); }
        for (let i = 0; i < n; i++) mask[i] = reach.get(key[i]) > tyre * 0.65 ? 1 : 0;
      } else continue;
      o.geometry.setAttribute('rim', new BufferAttribute(mask, 1));
    }
  });
}

// ---- light on the road: tubes along the sills and bumpers, drawn as one additive quad
const GLOW_PLANE = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), REACH = 1.5; // metres past the body
const GLOW = {
  uniforms: UniformsUtils.merge([UniformsLib.fog, { color: { value: new Color() }, size: { value: new Vector2() }, tubes: { value: new Vector2() }, strength: { value: 1 } }]),
  vertexShader: `
    #include <common>
    #include <fog_pars_vertex>
    uniform vec2 size; varying vec2 vP; varying vec3 vW;
    void main() {
      vP = position.xz * size; vW = (modelMatrix * vec4(position, 1.0)).xyz;
      vec4 mvPosition = viewMatrix * vec4(vW, 1.0); gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
    }`,
  fragmentShader: `
    #include <common>
    #include <fog_pars_fragment>
    uniform vec3 color; uniform float strength; uniform vec2 tubes; varying vec2 vP; varying vec3 vW;
    void main() {
      vec2 q = abs(vP) - tubes + 0.35; float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.35; // distance from the tubes
      float light = d > 0.0 ? 1.0 / (1.0 + d * d * 16.0) : 0.3 + 0.7 / (1.0 + d * d * 30.0);
      light *= 1.0 - smoothstep(0.2, ${REACH.toFixed(1)}, d);
      vec2 g = vW.xz * 90.0; float fine = 1.0 - smoothstep(0.3, 1.2, length(fwidth(g))); // grain of the asphalt
      light *= 1.0 + (fract(sin(dot(floor(g), vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.5 * fine;
      gl_FragColor = vec4(color * strength * light, 1.0);
      #include <colorspace_fragment>
      #ifdef USE_FOG
        gl_FragColor.rgb *= exp(-fogDensity * fogDensity * vFogDepth * vFogDepth); // light is lost in the fog, the road brings the fog colour
      #endif
    }`,
};
/** How much of the glow is left in the sunlight of a scene. */
function glowStrength(scene) {
  let sun = 0;
  scene.traverseVisible(o => { if (o.isDirectionalLight) sun = Math.max(sun, o.intensity); });
  return sun > 1.5 ? 0.45 : 1;
}
function makeGlow({ width, length }) {
  const material = new ShaderMaterial({ ...GLOW, uniforms: UniformsUtils.clone(GLOW.uniforms), fog: true, transparent: true, depthWrite: false, blending: AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  const mesh = new Mesh(GLOW_PLANE, material), w = width + REACH * 2, l = length + REACH * 2;
  mesh.name = 'underglow'; mesh.scale.set(w, 1, l); mesh.position.y = 0.006; mesh.renderOrder = 1;
  material.uniforms.size.value.set(w, l); material.uniforms.tubes.value.set(width / 2 - 0.08, length / 2 - 0.12);
  let strength; // looked up once: every race makes new cars, and the maps share one scene
  mesh.onBeforeRender = (_, scene) => { material.uniforms.strength.value = strength ??= glowStrength(scene); material.uniformsNeedUpdate = true; };
  return mesh;
}

// ---- options
const FINISH = [ // clearcoat never drops to 0: that would be another shader program
  { metalness: 0.6, roughness: 0.4, specularIntensity: 0.4, clearcoat: 1, clearcoatRoughness: 0.025, flake: 0.22, pearl: 0 },
  { metalness: 0.35, roughness: 0.58, specularIntensity: 0.6, clearcoat: 0.12, clearcoatRoughness: 0.55, flake: 0.05, pearl: 0 },
  { metalness: 0.45, roughness: 0.36, specularIntensity: 0.5, clearcoat: 1, clearcoatRoughness: 0.02, flake: 0.3, pearl: 1 },
  { metalness: 1, roughness: 0.035, specularIntensity: 1, clearcoat: 0.02, clearcoatRoughness: 0.02, flake: 0, pearl: 0 },
];
export const HEIGHT = [0, -0.025, -0.045, 0.05], CAMBER = [0, 0.012, 0.03, 0], TINT = [[1, 1], [0.42, 0.8], [0.1, 0.6]]; // metres; radians, tucks the tyres under the arches of a lowered car; light let through outside, inside
const SILL = { lc200: 0.8, lc300: 0.86 }; // side stripes above the door mouldings instead of along the running boards
const luminance = c => c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722, WHITE = new Color(1, 1, 1);

/** Lowest points of the painted flank, for the side stripes. */
function sillOf(scene) {
  const v = new Vector3(), low = [];
  scene.getObjectByName('body').traverse(o => {
    if (!o.isMesh || !o.material.name.startsWith('paint')) return;
    const P = o.geometry.attributes.position, box = [];
    for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld); if (Math.abs(v.z) < 0.7 && v.y < 0.9) box.push([Math.abs(v.x), v.y]); }
    const wide = box.reduce((m, [x]) => Math.max(m, x), 0);
    for (const [x, y] of box) if (x > wide - 0.2) low.push(y);
  });
  return low.length ? low.sort((a, b) => a - b)[Math.floor(low.length * 0.02)] : 0.25;
}

/**
 * Applies tunes to one car. `own` holds its cloned materials by name; model carries the body, hubs stay on the road.
 * Returns { set(tune), recolour(hex), dispose() }.
 */
export function createTuner(id, { template, detail, model, shadow, wheels, own, eye, exhausts }) {
  const spec = CARS[id], base = new Color(), meshes = { glass: [], wheel: [], spin: [], body: [] }, paints = ['paint', 'paint2'].map(n => own[n]).filter(Boolean);
  model.traverse(o => { if (o.isMesh && o.material.name === 'glass') meshes.glass.push(o); });
  for (const w of wheels) w.spinner.traverse(o => { if (o.isMesh && o.geometry.attributes.rim) meshes.wheel.push(o); if (o.isMesh) meshes.spin.push([o, o.geometry]); });
  model.getObjectByName('body').traverse(o => { if (o.isMesh && o.material.name !== 'glass') meshes.body.push([o, o.geometry]); });
  const stockWheels = meshes.wheel, trim = meshes.body.find(([o]) => o.material.name === 'trim')[0].material;
  const stockMaterial = new Map([...meshes.glass, ...meshes.wheel].map(o => [o, o.material])), extra = {}; // clones of shared materials, made when first needed
  const swap = (list, on, prefix, change) => {
    for (const o of list) { const src = stockMaterial.get(o); o.material = on ? extra[prefix + src.name] ??= cloneMaterial(src) : src; if (on) change(o.material.live); }
  };
  let tune = STOCK, glow = null, lift = 0, spacer = 0;
  const added = {}; // meshes of the added parts by option

  const paintBody = () => {
    const { flake, pearl, ...params } = FINISH[tune.finish], chrome = tune.finish === 3;
    own.paint.color.copy(base);
    // Two-tone cars (Veyron): the other panels take a much darker shade of the same hue, close to black.
    own.paint2?.color.copy(base).multiplyScalar(0.1).addScalar(0.002);
    for (const m of paints) {
      if (chrome) m.color.lerp(WHITE, 0.12).multiplyScalar(0.95); // even black chrome mirrors a little
      Object.assign(m, params);
      m.live.flake.value = flake; m.live.pearl.value = pearl;
      m.live.stripes.value = tune.stripes;
      m.live.stripeColor.value.set(luminance(base) > 0.3 ? '#0d0e10' : '#f1f1ee');
      if (tune.glow) m.live.under.value.set(tune.glow).multiplyScalar(0.5); else m.live.under.value.set(0);
    }
  };
  /** Replaces the added parts of one option. They hang next to the body meshes, so they move with the body. */
  function hang(name, parts) {
    for (const o of added[name] ?? []) o.removeFromParent();
    const [paintMesh] = meshes.body.find(([o]) => o.material.name === 'paint');
    added[name] = (parts || []).map(({ mat, geo }) => {
      const o = new Mesh(geo, mat === 'paint' ? own.paint2 ?? own.paint : trim);
      o.name = name; o.castShadow = o.receiveShadow = true;
      o.position.copy(paintMesh.position); o.quaternion.copy(paintMesh.quaternion); o.scale.copy(paintMesh.scale);
      paintMesh.parent.add(o);
      return o;
    });
  }
  const APPLY = {
    stripes() {
      if (!tune.stripes) return;
      const y = SILL[id] ?? (template.sill ??= sillOf(template.scene)) + 0.05, z = spec.wheelbase / 2;
      for (const m of paints) m.live.sill.value.set(0.035 + spec.width * 0.115, y, -z + spec.wheelRadiusR + 0.09, z - spec.wheelRadiusF - 0.13);
    },
    wheels() {
      for (const o of added.wheels ?? []) { o.removeFromParent(); stockMaterial.delete(o); }
      added.wheels = [];
      for (const { spinner } of wheels) {
        const made = tune.wheels ? wheelFor(template, id, spinner.name.slice(6), tune.wheels, detail) : null;
        for (const [o, geometry] of meshes.spin) if (o.name in (made?.bare ?? {})) o.geometry = made.bare[o.name]; else if (!made) o.geometry = geometry;
        spinner.traverse(o => { if (o.isMesh && o.material.name !== 'tyre') o.visible = !made; });
        if (!made) continue;
        const o = new Mesh(made.geo, trim);
        o.name = 'rim'; o.castShadow = o.receiveShadow = true;
        spinner.add(o); stockMaterial.set(o, trim); added.wheels.push(o);
      }
      meshes.wheel = [...stockWheels, ...added.wheels];
      APPLY.rims();
    },
    rims() {
      const c = new Color(tune.rims ?? 0), light = luminance(c);
      swap(meshes.wheel, tune.rims, 'rim.', live => { live.rimPaint.value.set(c.r, c.g, c.b, 1); live.rimFinish.value.set(0.27, light > 0.75 ? 0.05 : light < 0.02 ? 0.3 : 0.7); });
    },
    tint() {
      swap(meshes.glass, tune.tint, 'glass.', live => live.tint.value.set(...TINT[tune.tint]));
    },
    height() {
      const d = HEIGHT[tune.height] - lift; lift += d;
      model.position.y += d; eye.y += d;
      for (const w of wheels) { w.y -= d; w.hub.position.y -= d; w.hub.rotation.z = Math.sign(w.hub.position.x) * CAMBER[tune.height]; } // the wheels stay on the road
      for (const e of exhausts) e.y += d;
    },
    spoiler() {
      const made = tune.spoiler ? spoilerFor(template, id, tune.spoiler) : null;
      for (const [o, geometry] of meshes.body) o.geometry = made?.bare[o.name] ?? geometry;
      hang('spoiler', made?.parts);
    },
    front() { hang('front', tune.front && kitFor(template, id, 'front', tune.front)); },
    skirts() { hang('skirts', tune.skirts && kitFor(template, id, 'skirts', tune.skirts)); },
    rear() { hang('rear', tune.rear && kitFor(template, id, 'rear', tune.rear)); },
    arches() {
      hang('arches', tune.arches && kitFor(template, id, 'arches', tune.arches));
      const d = FLARE[tune.arches] * 0.8 - spacer; spacer += d;
      for (const w of wheels) w.hub.position.x += Math.sign(w.hub.position.x) * d; // the tyres fill the wider arches
    },
    glow() {
      if (tune.glow) { if (!glow) shadow.add(glow = makeGlow(spec)); const c = glow.material.uniforms.color.value.set(tune.glow); c.multiplyScalar(0.42 / (0.55 + 0.6 * luminance(c))); }
      else if (glow) { glow.removeFromParent(); glow.material.dispose(); glow = null; }
    },
  };
  return {
    set(value) {
      const old = tune; tune = cleanTune(value);
      for (const k in APPLY) if (tune[k] !== old[k]) APPLY[k]();
      paintBody();
    },
    recolour(hex) { base.set(hex); paintBody(); },
    dispose() { glow?.material.dispose(); for (const m of Object.values(extra)) m.dispose(); },
  };
}
