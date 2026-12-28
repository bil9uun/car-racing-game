// Road surface with painted markings, kerbs and barriers, all driven by theme.road and theme.barriers. See src/world/README.md.
import { BufferAttribute, BufferGeometry, CylinderGeometry, Group, InstancedMesh, Mesh, MeshStandardMaterial, Object3D } from 'three';
import * as D from './trackData.js';
import { NOISE, patch, smooth } from '../world/lib.js';

const { BARRIER_OFFSET } = D;
const CH = 100;

/** Boxcar average of the curvature around sample i. */
const around = ({ P, COUNT }, i, r) => { let s = 0; for (let k = -r; k <= r; k++) s += P[(i + k + COUNT) % COUNT].curvature; return s / (2 * r + 1); };
/** 0..1 kerb presence per side: inside of a corner, and outside on its exit. */
export const kerbAt = (kit, i, side) => {
  const here = around(kit, i, 6), before = kit.P[(i - 18 + kit.COUNT) % kit.COUNT].curvature;
  return Math.max(smooth(0.0052, 0.006, here * side), smooth(0.0075, 0.0083, -before * side));
};

/**
 * Extrudes profile [[lateral, height, v]...] along samples a..b (inclusive); side mirrors the lateral. Heights are relative to the road.
 * List the points outwards over the top (road-side foot first); repeat a point for a hard edge. Returns a part for merge().
 */
export function extrude({ P, COUNT, STEP, SEAM }, profile, a, b, side, { uLength = 4 } = {}) {
  const pos = [], uv = [], idx = [], m = profile.length;
  for (let k = a; k <= b; k++) {
    const p = P[((k % COUNT) + COUNT) % COUNT];
    profile.forEach(([l, y, v], j) => {
      pos.push(p.x + p.nx * l * side, p.y + y, p.z + p.nz * l * side); uv.push(k * STEP / uLength, v);
      if (k < b && j < m - 1 && (k + 1) % COUNT !== SEAM) { const q = (k - a) * m + j, r = q + m; side > 0 ? idx.push(q, r, q + 1, q + 1, r, r + 1) : idx.push(q, q + 1, r, q + 1, r + 1, r); }
    });
  }
  return { pos, uv, idx };
}
/** One shadow-casting mesh from extrude() parts. */
export function merge(parts, material) {
  const pos = [], uv = [], idx = [];
  for (const p of parts) { const o = pos.length / 3; for (const v of p.pos) pos.push(v); for (const v of p.uv) uv.push(v); for (const i of p.idx) idx.push(i + o); }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); g.setIndex(idx); g.computeVertexNormals();
  const mesh = new Mesh(g, material); mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

const F = BARRIER_OFFSET; // barrier faces sit exactly on the physics limit
const RAIL = [[F + 0.10, 0.42, 0], [F + 0.02, 0.46, 0], [F, 0.50, 0], [F, 0.54, 0], [F + 0.075, 0.60, 0], [F + 0.075, 0.63, 0], [F, 0.69, 0], [F, 0.73, 0], [F + 0.02, 0.77, 0], [F + 0.10, 0.81, 0]];
const railMaterial = () => new MeshStandardMaterial({ color: 0xc9ced2, metalness: 0.85, roughness: 0.38 });
/** Built-in barrier types. A theme adds its own of the same form in theme.barriers.types. */
const BARRIERS = {
  rail: {
    profiles: [RAIL, [[F + 0.12, 0.81, 0], [F + 0.12, 0.42, 0]]],
    material: () => patch(railMaterial(), 'rail', { fPars: NOISE, fColor: 'diffuseColor.rgb *= 0.86 + 0.2 * vnoise(vW.xz * 1.7 + vW.y * 9.0);' }),
    posts: { every: 2, lateral: F + 0.2, geometry: () => new CylinderGeometry(0.065, 0.065, 1.3, 8).translate(0, 0.2, 0), material: () => patch(railMaterial(), 'post') },
  },
  wall: { // dry stone, holds the bank behind it
    profiles: [[[F, -0.3, 0], [F + 0.12, 1.15, 0.75], [F + 0.12, 1.15, 0.75], [F + 0.6, 1.17, 1], [F + 0.6, 1.17, 1], [F + 0.62, 0, 1.6]]], uLength: 2,
    material: async (kit) => patch(new MeshStandardMaterial({ map: await kit.texture('stonewall_d.webp'), normalMap: await kit.texture('stonewall_n.webp', { srgb: false }), roughness: 0.9, color: 0xe6e2d8 }), 'stone', {
      fPars: NOISE, fColor: 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.10, 0.15, 0.04) , smoothstep(0.55, 0.85, vnoise(vW.xz * 0.9 + vW.y * 1.3)) * 0.55);' }),
  },
  concrete: {
    profiles: [[[F, 0, 0], [F, 0.08, 0], [F + 0.13, 0.33, 0], [F + 0.13, 0.33, 0], [F + 0.19, 1.0, 0], [F + 0.19, 1.0, 0], [F + 0.4, 1.0, 0], [F + 0.4, 1.0, 0], [F + 0.55, 0, 0]]],
    material: () => patch(new MeshStandardMaterial({ color: 0xb9b8b2, roughness: 0.8 }), 'concrete', { fPars: NOISE, fColor: 'diffuseColor.rgb *= 0.8 + 0.25 * vnoise(vW.xz * 0.8 + vW.y * 3.0);' }),
  },
};

export async function createTrackVisual(kit) {
  const { P, COUNT, theme: { barriers = {} } } = kit, group = new Group(), types = { ...BARRIERS, ...barriers.types };
  group.add(await createRoad(kit));

  const runs = {}; // type -> [chunk, from, to, side]
  for (let c = 0; c < COUNT; c += CH) for (const side of [1, -1]) {
    const end = Math.min(c + CH, COUNT), typeAt = (k) => (barriers.at ? barriers.at(kit, k, side) : 'rail');
    let a = c, type = typeAt(c);
    for (let k = c + 1; k <= end; k++) {
      const t = k < end ? typeAt(k) : undefined;
      if (t === type) continue;
      if (type) (runs[type] ??= []).push([c, a, k, side]);
      a = k; type = t;
    }
  }
  await Promise.all(Object.entries(runs).map(async ([type, list]) => {
    const { profiles, uLength, material, posts } = types[type], shared = await material(kit);
    for (const chunk of new Set(list.map((r) => r[0]))) group.add(merge(list.filter((r) => r[0] === chunk).flatMap(([, a, b, side]) => profiles.map((p) => extrude(kit, p, a, b, side, { uLength }))), shared));
    if (!posts) return;
    const at = list.flatMap(([, a, b, side]) => { const q = []; for (let k = a; k < b; k += posts.every) q.push([k, side]); return q; }), o = new Object3D();
    const mesh = new InstancedMesh(posts.geometry(kit), await posts.material(kit), at.length);
    at.forEach(([k, side], i) => { const p = P[k], l = posts.lateral * side; o.position.set(p.x + p.nx * l, p.y, p.z + p.nz * l); o.rotation.y = p.heading + (side > 0 ? 0 : Math.PI); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix); });
    mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; group.add(mesh);
  }));
  kit.root.add(group);
}

/** Surface presets; theme.road adds to them. The GLSL runs inside the road shader, see README.md for the variables. */
const SURFACES = {
  dry: {},
  wet: {
    fPars: 'float gWet;',
    fColor: `gWet = smoothstep(0.42, 0.66, vnoise(p * vec2(0.07, 0.35) + 9.0) * 0.6 + vnoise(p * vec2(0.4, 0.9)) * 0.4) * (1.0 - gKerb * 0.7);
      base *= mix(0.55, 0.32, gWet);`,
    fRough: 'roughnessFactor = mix(roughnessFactor * 0.55, 0.05, gWet);',
    fNormal: 'normal = normalize(mix(normal, normalize(vNormal), gWet));',
    specular: 1, dust: null,
  },
  cold: {
    fColor: `base = mix(vec3(dot(base, vec3(0.33))), base, 0.4) * vec3(1.02, 1.08, 1.16);
      base = mix(base, vec3(0.74, 0.79, 0.86), smoothstep(5.6, 8.0, al + n2 * 1.6 + n3 * 0.8) * 0.75);`,
    dust: null,
  },
};
const PAINT = { color: [0.78, 0.78, 0.75], edge: [6.62, 6.80], centre: 'dash', centreColor: null, dash: [12, 6] };
const vec = (c) => `vec3(${c.map((v) => v.toFixed(3)).join(', ')})`;

async function createRoad(kit) {
  const { P, COUNT, STEP, LENGTH, SEAM, FINISH } = kit, theme = kit.theme.road ?? {}, preset = SURFACES[theme.surface ?? 'dry'], look = { kerb: [[0.74, 0.73, 0.70], [0.58, 0.025, 0.02]], dust: [0.16, 0.14, 0.10], specular: 0.5, ...preset, ...theme };
  const glsl = (name) => (preset[name] ?? '') + '\n' + (theme[name] ?? ''), paint = { ...PAINT, ...look.paint }, [fileD, fileN, fileR] = look.textures ?? ['asphalt_d.webp', 'asphalt_n.webp', 'asphalt_r.webp'];
  const [aD, aN, aR] = await Promise.all([kit.texture(fileD, { anisotropy: 16 }), kit.texture(fileN, { srgb: false, anisotropy: 16 }), kit.texture(fileR, { srgb: false })]);
  const group = new Group();
  const LAT = [-8.25, -8, -7.5, -7, -3.5, 0, 3.5, 7, 7.5, 8, 8.25], m = LAT.length;
  const TILE = 3.2, reps = Math.round(LENGTH / TILE);
  // Racing line: towards the inside at corners, smoothed.
  const line = Array.from({ length: COUNT }, (_, i) => Math.max(-4.6, Math.min(4.6, around(kit, i, 9) * 620)));
  const mat = new MeshStandardMaterial({ map: aD, normalMap: aN, roughnessMap: aR, roughness: 1, envMapIntensity: 1, ...look.material });
  const slots = Array.from({ length: 6 }, (_, i) => D.gridSlot(i)).map((g) => `slot(p, vec2(${(D.deltaS(0, g.s) + 2.75).toFixed(2)}, ${g.lateral.toFixed(1)}))`).join(' + ');
  patch(mat, 'road-' + kit.id, {
    uniforms: look.uniforms,
    vPars: 'attribute vec4 road; varying vec4 vRoad; attribute vec2 kerb; varying vec2 vKerb;',
    vBegin: 'vRoad = road; vKerb = kerb;',
    fPars: NOISE + /* glsl */ `
      varying vec4 vRoad; varying vec2 vKerb;
      const float directGlare = ${look.specular.toFixed(2)};
      float gPaint, gRubber, gKerb;
      float band(float x, float a, float b){ float w = fwidth(x) * 0.75 + 0.002; return smoothstep(a - w, a + w, x) * (1.0 - smoothstep(b - w, b + w, x)); }
      float slot(vec2 p, vec2 c){ vec2 q = p - c; q.y = abs(q.y);
        return band(q.y, 0.0, 1.25) * band(q.x, -0.16, 0.0) + band(q.y, 1.11, 1.25) * band(q.x, -1.6, -0.16); }
      ` + glsl('fPars'),
    fColor: /* glsl */ `
      float s = vRoad.x > ${(SEAM < 0 ? LENGTH / 2 : (SEAM - 0.5) * STEP).toFixed(2)} ? vRoad.x - ${LENGTH.toFixed(3)} : vRoad.x, lat = vRoad.y, al = abs(lat);
      vec2 p = vec2(s, lat);
      float n1 = vnoise(p * vec2(0.05, 0.35)), n2 = vnoise(p * vec2(0.6, 1.3)), n3 = vnoise(p * vec2(0.013, 0.12) + 5.0);
      vec3 base = diffuseColor.rgb;
      base = mix(base, texture2D(map, vMapUv * 0.23 + 0.37).rgb, 0.4); base = mix(vec3(dot(base, vec3(0.33))), base, 0.25) * vec3(0.95, 1.0, 1.07); base = mix(vec3(0.03), base, 0.62) * 2.3;
      base *= 0.82 + 0.26 * n1 + 0.14 * n3;
      // resurfaced patches with tar seams
      float cell = floor(s / 46.0), seam = 1.0 - band(fract(s / 46.0) * 46.0, 0.05, 45.95);
      base *= 0.93 + 0.14 * h21(vec2(cell, lat > 0.0 ? 1.0 : 2.0));
      base *= 1.0 - 0.45 * max(seam, band(lat, -0.035, 0.035) * 0.7);
      // rubbered racing line, two tyre tracks
      float dl = lat - vRoad.z;
      gRubber = exp(-dl * dl / 3.4) * 0.38 + (exp(-pow(abs(dl) - 0.8, 2.0) / 0.10)) * 0.26;
      gRubber *= 0.65 + 0.5 * vnoise(p * vec2(0.03, 2.2));
      // braking and launch marks
      float mk = vnoise(vec2(s * 0.02 + 3.0, floor(lat * 3.2))) * step(0.72, h21(vec2(floor(s / 34.0), floor(lat * 3.2))));
      gRubber = clamp(gRubber + mk * 0.34 * band(fract(lat * 3.2), 0.14, 0.8) * smoothstep(0.0, 0.3, fract(s / 34.0)) * smoothstep(1.0, 0.8, fract(s / 34.0)), 0.0, 0.85);
      base = mix(base, vec3(0.022, 0.022, 0.025), gRubber);
      // paint
      float edge = ${paint.edge ? `band(al, ${paint.edge.map((v) => v.toFixed(2)).join(', ')})` : '0.0'};
      float dash = ${{ dash: `band(lat, -0.075, 0.075) * band(fract(s / ${paint.dash[0].toFixed(1)}) * ${paint.dash[0].toFixed(1)}, 0.0, ${paint.dash[1].toFixed(1)})`, solid: 'band(lat, -0.075, 0.075)', double: 'band(abs(lat), 0.07, 0.20)' }[paint.centre] ?? '0.0'} * step(170.0, abs(s));
      float grid = ${slots};
      float start = band(s, 0.0, 0.42), sf = abs(s) < abs(s - ${FINISH.toFixed(2)}) ? s : s - ${FINISH.toFixed(2)};
      float wear = 1.0 - 0.45 * smoothstep(0.55, 0.95, n2) - 0.35 * gRubber;
      gPaint = clamp(max(max(edge, dash), grid), 0.0, 1.0) * step(al, 7.0) * wear;
      base = mix(base, mix(${vec(paint.color)}, ${vec(paint.centreColor ?? paint.color)}, clamp(dash, 0.0, 1.0)), gPaint);
      float chk = band(sf, -0.8, 1.6) * step(al, 6.6), cc = mod(floor((sf + 0.8) / 0.6) + floor((lat + 60.0) / 0.6), 2.0);
      base = mix(base, mix(vec3(0.02), vec3(0.8), cc), chk * wear); gPaint = max(gPaint, chk);
      // kerbs and paved shoulder
      gKerb = smoothstep(7.0 - fwidth(al), 7.0 + fwidth(al), al);
      float k = lat > 0.0 ? vKerb.x : vKerb.y; float on = step(0.5, k);
      float st = fract(s / 2.4), stripe = smoothstep(0.0, 0.02, st) * (1.0 - smoothstep(0.5, 0.52, st));
      vec3 kc = mix(${vec((look.kerb ?? [[0, 0, 0], [0, 0, 0]])[0])}, ${vec((look.kerb ?? [[0, 0, 0], [0, 0, 0]])[1])}, stripe) * (0.72 + 0.34 * n2) ;
      kc = mix(kc, vec3(0.03), smoothstep(0.55, 1.0, vnoise(p * vec2(0.25, 3.0))) * 0.45);
      vec3 shoulder = (vec3(dot(diffuseColor.rgb, vec3(0.33))) * 1.5 + 0.02) * (1.0 + 0.4 * n2);
      base = mix(base, mix(shoulder, kc, on), gKerb);
      gPaint = mix(gPaint, on * 0.8, gKerb);
      // Dust and debris creep in from the verge.
      ${look.dust ? `base = mix(base, ${vec(look.dust)}, smoothstep(6.8, 8.3, al + n2 * 0.9) * 0.35 * (1.0 - on * 0.6));` : ''}
      ${glsl('fColor')}
      diffuseColor.rgb = base;`,
    fRough: /* glsl */ `
      float macroR = vnoise(vRoad.xy * vec2(0.09, 0.7));
      roughnessFactor = mix(0.47 + 0.2 * roughnessFactor, 0.66, gRubber) - 0.12 * macroR;
      roughnessFactor = mix(roughnessFactor, 0.36, gPaint * 0.8);
      roughnessFactor = clamp(roughnessFactor + gKerb * 0.12, 0.2, 1.0);
      ${glsl('fRough')}`,
    fEmissive: glsl('fEmissive'), fOut: glsl('fOut'),
    edit: (s) => { s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directSpecular *= directGlare;'); }, // calmer glare into the sun
    fNormal: 'normal = normalize(mix(normal, normalize(vNormal), max(gPaint * 0.6, smoothstep(4.0, 45.0, length(vViewPosition)))));\n' + glsl('fNormal'),
  });
  for (let c = 0; c < COUNT; c += CH) {
    const n = Math.min(CH, COUNT - c) + 1, pos = [], uv = [], road = [], kerb = [], idx = [];
    for (let i = 0; i < n; i++) {
      const k = (c + i) % COUNT, q = P[k], kl = look.kerb ? kerbAt(kit, k, 1) : 0, kr = look.kerb ? kerbAt(kit, k, -1) : 0;
      LAT.forEach((l, j) => {
        const on = l > 0 ? kl : kr, a = Math.abs(l), y = a > 8.1 ? -0.08 : a === 7.5 ? 0.022 * on : a === 8 ? 0.03 * on : 0;
        pos.push(q.x + q.nx * l, q.y + y, q.z + q.nz * l);
        uv.push(l / TILE, (c + i) / COUNT * reps); road.push((c + i) * STEP, l, line[k], 0); kerb.push(kl, kr);
        if (i < n - 1 && j < m - 1 && k + 1 !== SEAM) { const a0 = i * m + j, b = a0 + m; idx.push(a0, b, a0 + 1, a0 + 1, b, b + 1); }
      });
    }
    const g = new BufferGeometry();
    for (const [name, data, size] of [['position', pos, 3], ['uv', uv, 2], ['road', road, 4], ['kerb', kerb, 2]]) g.setAttribute(name, new BufferAttribute(new Float32Array(data), size));
    g.setIndex(idx); g.computeVertexNormals();
    const mesh = new Mesh(g, mat); mesh.receiveShadow = true; mesh.renderOrder = 2; group.add(mesh);
  }
  return group;
}
