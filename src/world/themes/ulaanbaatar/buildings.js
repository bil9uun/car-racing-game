// Every building of the map in one mesh: footprints and heights from OpenStreetMap (map.json), facades from the shader below.
import { BufferAttribute, BufferGeometry, Color, Mesh, MeshStandardMaterial, ShapeUtils, Vector2 } from 'three';
import { NOISE, patch, random } from '../../lib.js';
import { HAZE_FOG } from './land.js';
import data from './map.json';

export const CHUNK = 400;
const COLORS = [
  ['#d9c48f', '#e3d3ae', '#d8b98c', '#c9a489', '#e6e0d2', '#cfd3c6', '#d9a07c', '#c7b7a2'], // plaster
  ['#cfc8ba', '#d8cfbd', '#c4c2bc', '#dcc9a8', '#c9d0d0'], // panel blocks
  ['#7fa6c0', '#6a94b4', '#93b0bd', '#5f8bab', '#a3b4b8'], // glass
  ['#d6cdbb', '#b9a48c', '#c8c4bc', '#a9674e', '#dcd6c6', '#93a5a8'], // shops
  ['#eeeae0'], // gers
  ['#efe9da', '#e9d6b4', '#e4c0a8'], // public buildings
];

const FACADE = /* glsl */ `
  float kind = floor(vB.x + 0.5), H = vB.y, seed = vB.z, L = vB.w, lamp = 0.0; gMetal = 0.0; gGlass = 0.0; gPane = vec2(0.0); gLit = vec3(0.0);
  vec3 wall = diffuseColor.rgb * (0.86 + 0.16 * vnoise(vW.xz * 0.35 + vW.y * 0.23) + 0.06 * vnoise(vW.xz * 2.1 + vW.y * 1.7));
  if (vUvw.y < -0.5) wall = mix(wall * 0.45, vec3(0.13, 0.125, 0.12), 0.7) * (0.8 + 0.4 * vnoise(vW.xz * 0.4)); // flat roof
  else if (kind != 4.0) {
    float x = vUvw.x, y = vUvw.y, tall = kind == 2.0 ? 3.5 : 3.3, wide = kind == 2.0 ? 1.7 : kind == 5.0 ? 4.0 : kind == 1.0 ? 3.1 : 2.9;
    float n = max(1.0, floor(L / wide)), cw = L / n, floors = max(1.0, floor((H - 0.6) / tall)), fh = (H - 0.6) / floors;
    vec2 q = vec2(x / cw, y / fh), id = floor(q), f = fract(q), w = fwidth(q) * 0.75 + 0.001;
    float blur = smoothstep(0.35, 0.9, max(w.x, w.y)), r1 = h21(id + seed * 91.0), column = h21(vec2(id.x, seed * 57.0)), top = step(floors, id.y + 0.01);
    // Windows lie behind the wall: what is seen of the pane shifts with the view.
    vec3 eye = normalize(cameraPosition - vW); vec2 sink = 0.17 * vec2(dot(eye, vec3(vWall.z, 0.0, -vWall.x)), eye.y) / max(dot(eye, vWall), 0.25) / vec2(cw, fh), g = f + sink * (1.0 - blur);
    #define HOLE(a, b, c, d) (smoothstep(a - w.x, a + w.x, g.x) * (1.0 - smoothstep(b - w.x, b + w.x, g.x)) * smoothstep(c - w.y, c + w.y, g.y) * (1.0 - smoothstep(d - w.y, d + w.y, g.y)))
    #define BOX(a, b, c, d) (smoothstep(a - w.x, a + w.x, f.x) * (1.0 - smoothstep(b - w.x, b + w.x, f.x)) * smoothstep(c - w.y, c + w.y, f.y) * (1.0 - smoothstep(d - w.y, d + w.y, f.y)))
    vec3 pane = mix(vec3(0.035, 0.05, 0.065), vec3(0.16, 0.15, 0.13), step(0.72, r1) * 0.7); float win = 0.0;
    if (kind == 2.0) {
      win = BOX(0.03, 0.97, 0.16, 1.0); pane = diffuseColor.rgb * 0.7 * (0.85 + 0.3 * r1); wall = mix(diffuseColor.rgb * 0.5, vec3(0.42), 0.35);
      win = mix(win, 0.8, blur); gMetal = 0.75 * win * (1.0 - top); lamp = 0.8 * step(0.75, r1) * step(0.45, h21(vec2(id.y, seed * 31.0)));
    } else if (kind == 5.0) {
      win = BOX(0.3, 0.7, 0.14, 0.86); float post = abs(f.x - 0.02 - step(0.5, f.x) * 0.96) * cw; // half columns between tall windows
      wall *= mix(1.0, 0.72 + 0.4 * sqrt(clamp(1.0 - post * post / 0.3, 0.0, 1.0)), step(post, 0.55) * (1.0 - blur) * step(1.0, id.y)); win = mix(win, 0.29, blur);
    } else {
      bool balcony = kind == 1.0 ? column < 0.42 : column < 0.16 && floors > 2.5;
      if (balcony && id.y > 0.5) { // closed balconies, no two in the same colour
        float rail = 1.0 - smoothstep(0.36 - w.y, 0.36 + w.y, f.y); vec3 board = mix(wall * 1.12, mix(vec3(0.32, 0.4, 0.45), vec3(0.5, 0.36, 0.25), h21(id + 7.0)), 0.45 * step(0.5, r1));
        win = BOX(0.05, 0.95, 0.4, 0.92) * (1.0 - 0.8 * BOX(0.47, 0.53, 0.0, 1.0)); wall = mix(wall * 0.8, board, rail); win = mix(win, 0.45, blur); lamp = step(0.7, r1);
      } else {
        float frame = BOX(0.2, 0.8, 0.2, 0.86), hole = BOX(0.25, 0.75, 0.26, 0.8), back = HOLE(0.25, 0.75, 0.26, 0.8); win = hole * back * (1.0 - 0.85 * HOLE(0.485, 0.515, 0.0, 1.0)) * (1.0 - 0.85 * HOLE(0.0, 1.0, 0.62, 0.64));
        wall *= 1.0 + 0.16 * (frame - hole) * (1.0 - blur); wall *= mix(1.0, 0.62 + 0.5 * step(g.y, 0.27), hole * (1.0 - back)); // reveal and sill
        wall *= 1.0 - 0.3 * vnoise(vec2(x * 2.6, y * 0.12)) * BOX(0.22, 0.78, 0.0, 0.24) * (1.0 - blur); // streaks below the sill
        lamp = step(0.66, r1); win = mix(win, 0.25, blur);
        pane *= 1.0 - 0.55 * smoothstep(0.66, 0.8, f.y) * (1.0 - blur); // shade of the lintel
      }
      if (kind == 1.0) wall *= 1.0 - 0.22 * max(1.0 - smoothstep(0.0, 0.02 + w.y, f.y), 1.0 - smoothstep(0.0, 0.02 + w.x, f.x)) * (1.0 - blur);
      if (seed > 0.35 && kind != 1.0 && L > 9.0) { // shop windows at street level
        float shop = step(id.y, 0.5); float glass = smoothstep(0.05 - w.x, 0.05 + w.x, f.x) * (1.0 - smoothstep(0.95 - w.x, 0.95 + w.x, f.x)) * step(0.45, y) * step(y, 2.55);
        win = mix(win, glass, shop); pane = mix(pane, vec3(0.07, 0.075, 0.08) + 0.12 * r1 * vec3(1.0, 0.85, 0.6), shop); lamp = mix(lamp, step(0.2, r1) * (0.25 + 1.5 * smoothstep(0.25, 0.8, vnoise(vec2(x * 1.7, y * 2.6) + seed * 90.0))) * (1.0 - 0.8 * step(abs(fract(x / 1.4) - 0.5), 0.03)) * smoothstep(0.4, 1.3, y), shop); wall = mix(wall, wall * mix(vec3(0.6), vec3(0.75, 0.7, 0.66), seed), shop);
      }
    }
    win *= 1.0 - top; wall *= 1.0 + 0.13 * top; // cornice
    wall *= 0.68 + 0.32 * smoothstep(0.0, 1.1, y) ; wall = mix(wall, wall * vec3(0.8, 0.77, 0.72), (1.0 - smoothstep(0.0, 7.0, y)) * 0.4 * vnoise(vec2(x * 0.7, y * 0.3)));
    // Rooms with the light on: some warm, some cold, darker towards the floor.
    vec3 tone = mix(vec3(1.0, 0.55, 0.2), vec3(0.75, 0.88, 1.0), step(0.7, h21(id + 19.0 + seed * 7.0)));
    gLit = tone * win * lamp * mix(1.15 * (0.45 + 0.55 * smoothstep(0.2, 0.8, f.y)) * (0.7 + 0.5 * vnoise(vec2(x * 2.0, y * 2.0))), 0.3, blur);
    gGlass = win; gPane = (vec2(h21(id + 3.0 + seed), h21(id + 11.0 + seed)) - 0.5) * (kind == 2.0 ? 0.035 : 0.06) * (1.0 - blur); wall = mix(wall, pane, win);
  } else wall *= 0.9 + 0.1 * step(0.12, fract(vUvw.y * 0.9)); // ropes of a ger
  diffuseColor.rgb = wall;
` + HAZE_FOG;

/** Facade material; the landmarks use it too. Geometry needs uvw (metres along, metres up; -1 = roof), b (style, height, seed, wall length) and color. */
export const facade = () => patch(new MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), 'ub-facade', {
  vPars: 'attribute vec2 uvw; attribute vec4 b; varying vec2 vUvw; varying vec4 vB; varying vec3 vWall;', vBegin: 'vUvw = uvw; vB = b; vWall = normal;',
  fPars: NOISE + 'varying vec2 vUvw; varying vec4 vB; varying vec3 vWall; float gMetal, gGlass; vec2 gPane; vec3 gLit;', fColor: FACADE,
  fRough: 'roughnessFactor = mix(roughnessFactor, gMetal > 0.1 ? 0.2 : 0.08, gGlass);', fEmissive: 'totalEmissiveRadiance += gLit;', fOut: 'outgoingLight = min(outgoingLight, vec3(1.9));', // no glare from a whole glass front fNormal: 'normal = normalize(normal + vec3(gPane, 0.0) * gGlass);',
  edit: (s) => { s.fragmentShader = s.fragmentShader.replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = gMetal;'); },
});

/** Collects walls and roofs. prism(ring, y0, height, style, colour, seed, roofY?): ring = [[x, z]...] anticlockwise; roofY = height of the roof, lower than the walls behind a parapet. */
export function createWalls() {
  const chunks = {}, c = new Color(); let pos, nor, uvw, b, col; // one mesh for every CHUNK metres, so that the camera and the shadow pass can skip most of them
  const open = (x) => ({ pos, nor, uvw, b, col } = chunks[Math.floor(x / CHUNK)] ??= { pos: [], nor: [], uvw: [], b: [], col: [] });
  const vertex = (x, y, z, n, u, v, info) => { pos.push(x, y, z); nor.push(...n); uvw.push(u, v); b.push(...info); col.push(c.r, c.g, c.b); };
  return {
    prism(ring, y0, height, style, color, seed, roofY = height) {
      open(ring[0][0]); c.set(color); const y1 = y0 + height, n = ring.length;
      for (let i = 0; i < n; i++) {
        const p = ring[i], q = ring[(i + 1) % n], dx = q[0] - p[0], dz = q[1] - p[1], L = Math.hypot(dx, dz); if (L < 0.05) continue;
        const N = [dz / L, 0, -dx / L], info = [style, height, seed, L], P = [p[0], y0, p[1], N, L, 0, info], Q = [q[0], y0, q[1], N, 0, 0, info], P1 = [p[0], y1, p[1], N, L, height, info], Q1 = [q[0], y1, q[1], N, 0, height, info];
        for (const v of [Q, P, P1, Q, P1, Q1]) vertex(...v);
      }
      const flat = ring.map(([x, z]) => new Vector2(x, z)), info = [style, height, seed, 1], up = [0, 1, 0], y = y0 + Math.min(height, roofY);
      for (const f of ShapeUtils.triangulateShape(flat, [])) for (const k of [f[0], f[2], f[1]]) vertex(ring[k][0], y, ring[k][1], up, 0, -1, info);
    },
    mesh(kit) {
      const material = facade();
      for (const { pos, nor, uvw, b, col } of Object.values(chunks)) {
        const g = new BufferGeometry(); for (const [k, a, n] of [['position', pos, 3], ['normal', nor, 3], ['uvw', uvw, 2], ['b', b, 4], ['color', col, 3]]) g.setAttribute(k, new BufferAttribute(new Float32Array(a), n));
        const m = new Mesh(g, material); m.castShadow = m.receiveShadow = true; kit.root.add(m);
      }
    },
  };
}

/** Is a point in a polygon [x, z, x, z...]? */
export const inside = (r, x, z) => { let hit = false; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if ((r[i + 1] > z) !== (r[j + 1] > z) && x < (r[j] - r[i]) * (z - r[i + 1]) / (r[j + 1] - r[i + 1]) + r[i]) hit = !hit; return hit; };

/** (x, z) => the polygons [x, z, x, z...] whose box, grown by `margin` metres, may hold the point. */
export function grid(list, margin = 0) {
  const cells = new Map(), none = [], C = 50;
  for (const r of list) {
    let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity; for (let i = 0; i < r.length; i += 2) { a = Math.min(a, r[i]); b = Math.max(b, r[i]); c = Math.min(c, r[i + 1]); d = Math.max(d, r[i + 1]); }
    for (let i = Math.floor((a - margin) / C); i <= Math.floor((b + margin) / C); i++) for (let j = Math.floor((c - margin) / C); j <= Math.floor((d + margin) / C); j++) { const k = i * 4096 + j; if (cells.has(k)) cells.get(k).push(r); else cells.set(k, [r]); }
  }
  return (x, z) => cells.get(Math.floor(x / C) * 4096 + Math.floor(z / C)) ?? none;
}

/** All mapped buildings. fronts = walls that face the road, for shop signs. */
export function createBuildings(kit, walls) {
  const r = random(77), fronts = [];
  for (const [style, height, ...flat] of data.buildings) {
    const ring = []; for (let i = 0; i < flat.length; i += 2) ring.push([flat[i], flat[i + 1]]);
    const ys = ring.map(([x, z]) => kit.height(x, z)), low = Math.min(...ys), y0 = low - 0.6, base = Math.max(...ys), list = COLORS[style], color = list[Math.floor(r() * list.length)], seed = r();
    const H = height + 0.6 + (base - low) * 0.5;
    if (style === 4) ger(walls, ring, y0, color, seed); else walls.prism(ring, y0, H, style, color, seed, H - 0.7);
    ring.forEach((p, i) => {
      const q = ring[(i + 1) % ring.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]), x = (p[0] + q[0]) / 2, z = (p[1] + q[1]) / 2; if (style !== 4) for (let k = 0; k < L; k += 4) kit.splat.stamp(p[0] + (q[0] - p[0]) * k / L, p[1] + (q[1] - p[1]) * k / L, 4.5, 2, 0.3);
      if (L < 9 || style === 4 || style === 5) return;
      const n = { ...kit.nearest(x, z) }, t = kit.P[n.i], nx = (q[1] - p[1]) / L, nz = -(q[0] - p[0]) / L, face = ((t.x - x) * nx + (t.z - z) * nz) / (Math.hypot(t.x - x, t.z - z) || 1);
      if (n.d < 60 && face > 0.75) fronts.push({ x: x + nx * 0.12, z: z + nz * 0.12, y: kit.height(x + nx, z + nz), height, yaw: Math.atan2(nx, nz), length: L, d: n.d, s: n.i * kit.STEP, side: Math.sign(n.lat), style, color, seed, H, y0 });
    });
  }
  const solid = grid(data.buildings.map((q) => q.slice(2)), 6);
  /** True when a building is closer than m metres (up to 6). */
  const built = (x, z, m) => solid(x, z).some((r) => {
    if (inside(r, x, z)) return true;
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) { const dx = r[i] - r[j], dz = r[i + 1] - r[j + 1], t = Math.max(0, Math.min(1, ((x - r[j]) * dx + (z - r[j + 1]) * dz) / (dx * dx + dz * dz))); if (Math.hypot(r[j] + dx * t - x, r[j + 1] + dz * t - z) < m) return true; }
    return false;
  });
  return { fronts, built };
}
function ger(walls, ring, y0, color, seed) {
  const x = ring.reduce((a, p) => a + p[0], 0) / ring.length, z = ring.reduce((a, p) => a + p[1], 0) / ring.length, disc = (k) => Array.from({ length: 14 }, (_, i) => [x + Math.cos(i / 14 * 6.283) * k, z + Math.sin(i / 14 * 6.283) * k]);
  walls.prism(disc(2.9), y0, 2.2, 4, color, seed); for (let i = 1; i < 5; i++) walls.prism(disc(2.9 - i * 0.52), y0 + 2.2, i * 0.24, 4, color, seed);
}
