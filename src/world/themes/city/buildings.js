// The city blocks: placement along the road and behind it, and one instanced facade shader with lit rooms behind the glass.
import { BoxGeometry, Color, InstancedBufferAttribute, InstancedMesh, MeshStandardMaterial, Object3D } from 'three';
import * as D from '../../../track/trackData.js';
import { noise, NOISE, random } from '../../lib.js';
import { lit } from './light.js';

export const SHOP_H = 4.4;
const BLANK = 0, OFFICE = 1, RIBBON = 2, GLASS = 3, HOME = 4;

/** Oriented rectangles on the ground: { x, z, yaw, w, d }, d along the local Z. */
const corners = ({ x, z, yaw, w, d }) => { const c = Math.cos(yaw), s = Math.sin(yaw); return [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, -1], [0, 1], [1, 0], [-1, 0]].map(([a, b]) => { const u = a * w / 2, v = b * d / 2; return [x + u * c + v * s, z - u * s + v * c]; }); };
function overlap(a, b) {
  const R = (Math.hypot(a.w, a.d) + Math.hypot(b.w, b.d)) / 2; if ((a.x - b.x) ** 2 + (a.z - b.z) ** 2 > R * R) return false;
  const A = corners(a).slice(0, 4), B = corners(b).slice(0, 4);
  for (const q of [a, b]) for (const t of [q.yaw, q.yaw + Math.PI / 2]) {
    const ax = Math.cos(t), az = -Math.sin(t), pa = A.map(([x, z]) => x * ax + z * az), pb = B.map(([x, z]) => x * ax + z * az);
    if (Math.max(...pa) <= Math.min(...pb) + 0.05 || Math.max(...pb) <= Math.min(...pa) + 0.05) return false;
  }
  return true;
}

/** reserved: rectangles to keep free. Returns { fronts, all, streets }. */
export function layout(kit, reserved, skip) {
  const r = random(2024), taken = [...reserved], fronts = [], back = [], streets = [], { P, COUNT, STEP, center } = kit;
  const fits = (q, min) => corners(q).every(([x, z]) => kit.nearest(x, z).d >= min) && !taken.some((t) => overlap(q, t));
  for (const side of [1, -1]) {
    let run = 0;
    for (let s = 6; s < D.LENGTH - 6;) {
      if (skip(s, side)) { s += 4; run = 0; continue; }
      if (run > 95 + r() * 40) { const p = D.sample(s + 8); streets.push({ s: s + 8, side, x: p.x, z: p.z, heading: p.heading }); taken.push({ x: p.x + p.nx * side * 80, z: p.z + p.nz * side * 80, yaw: p.heading, w: 120, d: 13 }); s += 16.5; run = 0; continue; }
      const down = noise(s / 260 + 3, side + 9); let done = false;
      for (let w = 11 + r() ** 1.5 * 22; w > 7 && !done; w -= 4) for (const depth of [15 + r() * 9, 11]) {
        const p = D.sample(s + w / 2), face = 19.6 + r() * 0.8, l = side * (face + depth / 2), q = { x: p.x + p.nx * l, z: p.z + p.nz * l, yaw: p.heading, w: depth, d: w - 0.12 };
        if (!fits(q, 18.9)) continue;
        const h = SHOP_H + 3.4 * Math.round(3 + r() * 7 + down * down * 26 * r());
        taken.push(q); fronts.push({ ...q, s: s + w / 2, side, face, h, y: p.y, front: true }); s += w; run += w; done = true; break;
      }
      if (!done) { s += 5; run += 5; }
    }
  }
  // Blocks behind the street, then the wider city.
  for (const [step, from, to, min, tall] of [[33, 0, 900, 47, 1], [62, 780, 1500, 60, 1.25]]) for (let gx = -to; gx < to; gx += step) for (let gz = -to; gz < to; gz += step) {
    const x = center.x + gx + (r() - 0.5) * step * 0.5, z = center.z + gz + (r() - 0.5) * step * 0.5, rad = Math.hypot(gx, gz); if (rad < from || rad > to) continue;
    const n = kit.nearest(x, z); if (n.d < min) continue;
    const i = n.i, near = n.d < 150, q = { x, z, yaw: near ? P[i].heading : 0.12, w: step * (0.5 + r() * 0.34), d: step * (0.5 + r() * 0.34) }; if (!fits(q, 44)) continue;
    const down = noise(x / 330 + 40, z / 330 + 40); taken.push(q);
    back.push({ ...q, y: near ? P[i].y : 0, h: (24 + r() ** 2 * 60 + down ** 3 * 190 * (0.35 + r())) * tall });
  }
  return { fronts, back, streets };
}

const TINTS = ['#8d8a84', '#a39c90', '#6f7479', '#b5b0a6', '#5a5f68', '#8a7566', '#9aa0a3', '#4b4d53', '#7b6a5c', '#c2beb4'];

/** Turns each block into a few boxes: masses, crowns, plant rooms, fins, balconies, air conditioners. */
export async function createBuildings(kit, { fronts, back }) {
  const r = random(77), near = [], far = [], o = new Object3D(), color = new Color();
  const put = (list, b, u, y, v, w, h, d, style, tint, seed, shop = 0) => { // u, v = local offsets; v runs along the road
    const c = Math.cos(b.yaw), s = Math.sin(b.yaw); list.push({ x: b.x + u * c + v * s, y: b.y + y, z: b.z - u * s + v * c, yaw: b.yaw, w, h, d, style, tint, seed, shop });
  };
  for (const b of [...fronts, ...back]) {
    const list = b.front ? near : far, tint = TINTS[Math.floor(r() * TINTS.length)], seed = r(), tall = b.h > 70, k = r(), { w, d, h } = b;
    const style = tall ? (k < 0.45 ? GLASS : k < 0.75 ? RIBBON : OFFICE) : k < 0.34 ? HOME : k < 0.62 ? OFFICE : k < 0.86 ? RIBBON : GLASS; b.style = style;
    const y0 = -7, top = h; // foundations reach below sloping ground
    if (tall && r() < 0.6) { // setback tower on its podium
      const m = h * (0.55 + r() * 0.25), a = 0.72 + r() * 0.16;
      put(list, b, 0, 0, 0, w, m, d, style, tint, seed, b.front ? 1 : 0); put(list, b, 0, m, 0, w * a, h - m, d * a, style, tint, seed);
      put(list, b, 0, h, 0, w * a * 0.55, 5, d * a * 0.5, BLANK, tint, seed);
    } else { put(list, b, 0, 0, 0, w, h, d, style, tint, seed, b.front ? 1 : 0); put(list, b, (r() - 0.5) * w * 0.3, h, (r() - 0.5) * d * 0.3, w * 0.36, 3.2, d * 0.34, BLANK, tint, seed); }
    put(list, b, 0, y0, 0, w + 0.1, -y0 + 0.25, d + 0.1, BLANK, '#77756f', seed);
    if (!b.front) continue;
    const f = -b.side; // direction of the street in local u
    put(list, b, 0, top - 0.1, 0, w + 0.3, 0.9, d + 0.02, BLANK, tint, seed); // parapet
    put(list, b, f * w / 2, SHOP_H - 0.28, 0, 0.9, 0.3, d - 0.1, BLANK, '#3a3c40', seed); // ledge over the shops
    if (style === HOME) for (let y = SHOP_H; y < h - 1.5; y += 3.4) { put(list, b, f * (w / 2 + 0.55), y - 0.1, 0, 1.1, 0.16, d - 0.7, BLANK, '#a9a69e', seed); put(list, b, f * (w / 2 + 1.07), y + 0.06, 0, 0.07, 1.02, d - 0.7, BLANK, r() < 0.15 ? '#3a3f46' : tint, seed); if (r() < 0.8) put(list, b, f * (w / 2 + 0.5), y + 0.06, (r() - 0.5) * (d - 3), 0.36, 0.66, 0.85, BLANK, '#c9c9c4', seed); }
    else if (style === OFFICE && r() < 0.6) for (let i = 0, n = Math.max(2, Math.round(d / 4)); i <= n; i++) put(list, b, f * (w / 2 + 0.16), SHOP_H, (i / n - 0.5) * (d - 0.5), 0.34, h - SHOP_H, 0.42, BLANK, tint, seed);
    else if (style === RIBBON) for (let y = SHOP_H + 3.4; y < h; y += 3.4) put(list, b, f * (w / 2 + 0.07), y - 0.32, 0, 0.16, 0.5, d, BLANK, tint, seed);
    for (let i = 0; i < 3; i++) put(list, b, (r() - 0.5) * w * 0.7, h + 0.5, (r() - 0.5) * d * 0.7, 1.4 + r() * 1.6, 1 + r() * 1.3, 1.4 + r() * 1.6, BLANK, '#8b8e90', seed);
    if (r() < 0.8) put(list, b, f * (w / 2 + 0.08), SHOP_H, (r() < 0.5 ? 1 : -1) * (d / 2 - 0.35), 0.14, h - SHOP_H - 0.5, 0.14, BLANK, '#55585c', seed); // drain pipe
  }

  const [rooms, tilesD, concreteD] = await Promise.all([kit.texture('city/interiors.webp', { repeat: false, anisotropy: 1 }), kit.texture('city/tiles_d.webp'), kit.texture('city/concrete_d.webp')]);
  const material = facade({ rooms: { value: rooms }, tilesD: { value: tilesD }, concreteD: { value: concreteD } });
  for (const [list, order] of [[near, 0], [far, 5]]) {
    const g = new BoxGeometry(1, 1, 1).translate(0, 0.5, 0), n = list.length, A = new Float32Array(n * 4), B = new Float32Array(n * 2), m = new InstancedMesh(g, material, n);
    list.forEach((q, i) => {
      o.position.set(q.x, q.y, q.z); o.rotation.y = q.yaw; o.scale.set(q.w, q.h, q.d); o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, color.set(q.tint));
      A.set([q.w, q.h, q.d, q.style], i * 4); B.set([q.seed, q.shop], i * 2);
    });
    g.setAttribute('aSize', new InstancedBufferAttribute(A, 4)); g.setAttribute('aSeed', new InstancedBufferAttribute(B, 2));
    m.frustumCulled = false; m.receiveShadow = false; m.renderOrder = order; kit.root.add(m); // no shadow: the moon would leave the whole street in the dark
  }
  return near.length + far.length;
}

function facade(uniforms) {
  return lit(new MeshStandardMaterial({ roughness: 0.8 }), 'facade', {
    uniforms, up: 8,
    vPars: 'attribute vec4 aSize; attribute vec2 aSeed; varying vec4 vF; varying vec4 vS; varying vec3 vV; varying vec2 vD;',
    vBegin: `{ vec3 p = position * aSize.xyz; vec3 T, N = normalize(mat3(instanceMatrix) * (normal / 1.0) ); vec3 ax = normalize(instanceMatrix[0].xyz), az = normalize(instanceMatrix[2].xyz);
        float along; if (abs(normal.x) > 0.5) { T = az * -normal.x; vF.x = -normal.x * p.z + aSize.z * 0.5; along = aSize.z; N = ax * normal.x; } else { T = ax * normal.z; vF.x = normal.z * p.x + aSize.x * 0.5; along = aSize.x; N = az * normal.z; }
        vF.y = p.y; vF.z = along; vF.w = abs(normal.y) > 0.5 ? -1.0 : aSize.w; vS = vec4(aSeed, aSize.y, fract(aSeed.x * 7.31 + dot(normal, vec3(0.13, 0.0, 0.37)) + 0.5));
        vec3 w = (instanceMatrix * vec4(position, 1.0)).xyz, v = w - cameraPosition; vV = vec3(dot(v, T), v.y, -dot(v, N)); vD = vec2(length(v), 0.0); }`,
    fPars: NOISE + /* glsl */ `
      uniform sampler2D rooms, tilesD, concreteD; varying vec4 vF; varying vec4 vS; varying vec3 vV; varying vec2 vD; vec3 gLight; float gGlass;
      /** A room of size b behind the glass; p = point on the glass, d = view direction, both in room space (z inwards). */
      vec3 room(vec3 p, vec3 d, vec3 b, float id, float turn, float lod){
        d += step(abs(d), vec3(1e-4)) * 1e-4; vec3 t = (step(0.0, d) * b - p) / d; float k = min(t.x, min(t.y, t.z)); vec3 h = (p + d * k) / b - vec3(0.5, 0.44, 0.35);
        h.xz *= vec2(1.0, 1.35); float yaw = atan(h.x, h.z) / 6.2831853 + turn; float el = asin(clamp(normalize(h).y, -1.0, 1.0)) / 3.14159265 + 0.5;
        vec2 cell = vec2(mod(id, 4.0), 3.0 - floor(id / 4.0)), e = vec2(0.002, 0.012);
        return textureLod(rooms, (cell + clamp(vec2(fract(yaw), el), e, 1.0 - e)) * 0.25, lod).rgb * (1.0 - 0.35 * k * d.z / b.z);
      }
      float inside(float x, float a, float b, float w){ return smoothstep(a - w, a + w, x) * (1.0 - smoothstep(b - w, b + w, x)); }`,
    fColor: /* glsl */ `
      gLight = vec3(0.0); gGlass = 0.0; float style = vF.w, u = vF.x, v = vF.y, face = vS.w;
      vec3 wall = mix(texture2D(concreteD, vec2(u, v) * 0.21).rgb, texture2D(tilesD, vec2(u, v) * 0.3).rgb, step(0.45, vS.x) * step(0.5, style));
      diffuseColor.rgb *= mix(vec3(dot(wall, vec3(0.33))), wall, 0.25) * 2.0 * (0.72 + 0.4 * vnoise(vec2(u * 0.5 + vS.x * 90.0, v * 0.09))) ;
      vec3 vdir = normalize(vV);
      float shopTop = vS.y > 0.5 ? ${SHOP_H.toFixed(1)} : 0.0;
      if (style > 0.5 && v > shopTop) {
        float cw = style < 1.5 ? 2.5 : style < 2.5 ? 3.2 : style < 3.5 ? 1.7 : 3.6; float n = max(1.0, floor(vF.z / cw)); cw = vF.z / n;
        float fh = 3.4; vec2 c = vec2(u / cw, (v - shopTop) / fh), id = floor(c), f = fract(c), fw = max(fwidth(c), vec2(1e-4)); float px = max(fw.x, fw.y);
        vec4 q = style < 1.5 ? vec4(0.18, 0.82, 0.26, 0.80) : style < 2.5 ? vec4(0.015, 0.985, 0.28, 0.80) : style < 3.5 ? vec4(0.03, 0.97, 0.05, 0.96) : vec4(0.12, 0.88, 0.05, 0.70);
        float top = step((id.y + 1.0) * fh + shopTop, vS.z - 0.2);
        float w = inside(f.x, q.x, q.y, fw.x * 0.7) * inside(f.y, q.z, q.w, fw.y * 0.7) * top; gGlass = w;
        // Lamps: offices by floor, homes one by one.
        float span = style > 3.5 ? 1.0 : style < 1.5 ? 2.0 : style > 2.5 ? 4.0 : 3.0, rid = floor(id.x / span), h = h21(vec2(rid + face * 91.0, id.y + vS.x * 57.0)), fl = h21(vec2(id.y * 1.7, vS.x * 131.0 + 3.0));
        float p = style > 3.5 ? 0.46 : mix(0.10, 0.80, fl * fl); p *= 0.55 + 0.75 * fract(vS.x * 13.7); float on = step(h, p), h3 = fract(h * 77.7), h4 = fract(h * 311.3);
        vec3 warm = vec3(1.0, 0.68, 0.36), cool = vec3(0.80, 0.93, 1.0), tone = style > 3.5 ? mix(warm, vec3(1.0, 0.85, 0.66), step(0.6, h3)) : mix(vec3(1.0, 0.88, 0.70), cool, step(0.4, fract(vS.x * 5.3)));
        float far = smoothstep(0.22, 0.6, px); vec3 lamp = tone * (0.35 + 0.8 * h3);
        if (on > 0.5 && far < 1.0) {
          float blind = step(0.62, h4), rw = cw * span; vec3 b = vec3(rw, fh, style > 3.5 ? 4.0 : 6.5), at = vec3((fract(c.x / span)) * rw, f.y * fh, 0.0);
          vec3 rm = pow(room(at, vdir, b, 8.0 + floor(h4 * 7.99), h3, log2(max(1.0, px * 190.0))), vec3(1.25)) * tone * 1.9 * (0.5 + 0.7 * h3);
          vec3 shade = tone * (0.30 + 0.35 * h3) * (0.8 + 0.2 * sin(f.x * cw * 34.0) * (1.0 - smoothstep(0.02, 0.06, px)));
          lamp = mix(mix(rm, shade, blind), lamp * 0.75, far);
        }
        gLight = lamp * on * w;
        float cover = (q.y - q.x) * (q.w - q.z), all = smoothstep(0.6, 1.5, px); // far away: the mean of a floor
        gLight = mix(gLight, tone * 0.55 * p * cover * top, all);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012, 0.016, 0.022), max(w, all * cover));
      } else if (style > 0.5 && vS.y > 0.5) { // shop fronts
        float cw = 6.2, n = max(1.0, floor(vF.z / cw + 0.35)); cw = vF.z / n; vec2 c = vec2(u / cw, v), fw = max(fwidth(c), vec2(1e-4)); float id = floor(c.x), f = fract(c.x), h = h21(vec2(id + face * 37.0, vS.x * 77.0)), h2 = fract(h * 53.7);
        float w = inside(f, 0.05, 0.95, fw.x) * inside(v, 0.32, 3.25, fw.y), m = 1.0 - inside(fract(f * 4.0), 0.02, 0.98, fw.x * 4.0) * (1.0 - inside(v, 2.42, 2.5, fw.y)); w *= 1.0 - m; float shut = step(0.86, h2);
        vec3 b = vec3(cw, 3.3, 7.0), tone = h2 < 0.35 ? vec3(0.92, 0.98, 1.0) : h2 < 0.7 ? vec3(1.0, 0.90, 0.74) : vec3(1.0, 0.76, 0.48);
        vec3 rm = room(vec3(f * cw, v, 0.0), vdir, b, floor(h * 7.99), h2, log2(max(1.0, max(fw.x * 5.0, fw.y) * 110.0))); rm = pow(rm, vec3(1.15)) * tone * 3.1 + tone * 0.10;
        vec3 metal = vec3(0.32, 0.33, 0.34) * (0.7 + 0.3 * smoothstep(0.0, 0.5, fract(v * 9.0))); diffuseColor.rgb = mix(mix(diffuseColor.rgb, vec3(0.05), inside(v, 0.0, 3.4, fw.y) * 0.7), vec3(0.015), w * (1.0 - shut)); diffuseColor.rgb = mix(diffuseColor.rgb, metal, w * shut);
        gLight = rm * w * (1.0 - shut); gGlass = w * (1.0 - shut);
      }`,
    fRough: 'roughnessFactor = mix(roughnessFactor, 0.06, gGlass);',
    fEmissive: 'totalEmissiveRadiance += gLight;',
  });
}
