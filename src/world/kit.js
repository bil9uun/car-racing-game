// The per-world context handed to a theme: the active track, terrain queries, resource ownership and frame hooks. See README.md.
import { ClampToEdgeWrapping, DataTexture, Group, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, Object3D, Vector3 } from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import * as D from '../track/trackData.js';
import { loadTexture, mix, shared, smooth, url } from './lib.js';

/** Half size of the live sun shadow, metres. */
export const SHADOW_HALF = 78;

/** Reads the active track, so call it right after setTrack(id). */
export function createKit(theme, id, renderer) {
  const { COUNT, STEP, LENGTH, FINISH, SEAM } = D, ground = theme.terrain ?? {};
  const P = Array.from({ length: COUNT }, (_, i) => ({ ...D.sample(i * STEP) }));
  const lo = { x: Infinity, z: Infinity }, hi = { x: -Infinity, z: -Infinity };
  for (const p of P) for (const a of ['x', 'z']) { lo[a] = Math.min(lo[a], p[a]); hi[a] = Math.max(hi[a], p[a]); }
  const center = ground.center ?? { x: Math.round((lo.x + hi.x) / 2), z: Math.round((lo.z + hi.z) / 2) };
  const box = ground.box ?? { x: Math.floor(lo.x) - 260, z: Math.floor(lo.z) - 260, w: Math.ceil(hi.x - lo.x) + 520, h: Math.ceil(hi.z - lo.z) + 520 };
  const root = new Group(), owned = new Set(), updates = [], [from, to] = ground.blend ?? [17, 75], out = {};
  const { dir, color = 0xffffff, intensity = 3 } = theme.sun;

  const kit = {
    id, theme, renderer, root, P, COUNT, STEP, LENGTH, FINISH, SEAM, center, box,
    sun: { dir: new Vector3(...dir).normalize(), color, intensity },
    envIntensity: theme.env?.intensity ?? 1,
    splat: createSplat(box),
    /** Registers anything with dispose() that is not reachable from kit.root, and returns it. */
    own(x) { owned.add(x); return x; },
    texture: async (name, options) => kit.own(await loadTexture(name, options)),
    hdr: async (path) => kit.own(await new HDRLoader().loadAsync(url(path))),
    /** fn({ dt, time, camera, focus }) runs every frame. */
    onUpdate(fn) { updates.push(fn); },
    update(frame) { for (const fn of updates) fn(frame); },

    /** Nearest track point: i = sample index, lat = signed lateral, d = distance, y = road height here, base = smoothed track elevation. Returns ONE shared object: copy it to keep it. */
    nearest(x, z) {
      let bd = Infinity, b = 0, sw = 0, sy = 0;
      for (let i = 0; i < COUNT; i += 6) {
        const p = P[i], d2 = (p.x - x) ** 2 + (p.z - z) ** 2, w = 1 / (d2 + 300) ** 2;
        if (d2 < bd) { bd = d2; b = i; }
        sw += w; sy += w * p.y;
      }
      const c = b;
      for (let k = c - 6; k <= c + 6; k++) { const i = (k + COUNT) % COUNT, p = P[i], d2 = (p.x - x) ** 2 + (p.z - z) ** 2; if (d2 < bd) { bd = d2; b = i; } }
      const p = P[b], dx = x - p.x, dz = z - p.z;
      out.i = b; out.lat = dx * p.nx + dz * p.nz; out.d = Math.max(Math.abs(out.lat), Math.sqrt(bd));
      out.y = p.y + p.slope * (dx * p.tx + dz * p.tz); out.base = sy / sw;
      return out;
    },
    /** Rise of the ground beside the road, reached 22 m from the centre line. side: 1 left, -1 right. */
    bank: (i, side) => ground.bank?.(kit, i, side) ?? 0,
    /** Ground height anywhere. */
    height(x, z, n = kit.nearest(x, z)) {
      if (ground.height) return ground.height(kit, x, z, n);
      const near = n.y - 0.012 + kit.bank(n.i, Math.sign(n.lat) || 1) * smooth(12.9, 22, n.d);
      if (n.d <= 13) return near;
      const { d, base } = n;
      return mix(near, base + (ground.hills?.(kit, x, z, n) ?? 0), smooth(from, to, d));
    },
    /** Matrix beside the track: lateral l (left positive), y offset from the road (or the ground). Local -Z faces oncoming cars, +X is left. */
    frame(s, l, y = 0, yaw = 0, onGround = false) {
      const p = D.sample(s), o = new Object3D(), x = p.x + p.nx * l, z = p.z + p.nz * l;
      o.position.set(x, (onGround ? kit.height(x, z) : p.y) + y, z); o.rotation.y = p.heading + yaw; o.updateMatrix();
      return o.matrix;
    },
    /** Frees everything under root and everything owned. */
    dispose() {
      root.removeFromParent(); kit.splat.texture.dispose();
      disposeTree(root);
      for (const x of owned) x.dispose();
      owned.clear(); updates.length = 0;
    },
  };
  return kit;
}

/** Frees the geometries, materials and textures of everything under root, except the textures all worlds share. */
export function disposeTree(root) {
  const keep = Object.values(shared).map((u) => u.value);
  const free = (m) => { m.dispose(); for (const x of [...Object.values(m), ...Object.values(m.uniforms ?? {}).map((u) => u.value)]) if (x?.isTexture && !keep.includes(x)) x.dispose(); };
  root.traverse((o) => {
    o.geometry?.dispose();
    for (const m of [o.material, o.customDepthMaterial].flat()) if (m) free(m);
    if (o.isInstancedMesh || o.isLight) o.dispose();
  });
}

/** RGBA mask over kit.box, 1024 texels wide, more for a very long box. What the channels mean is up to the theme's ground and grass GLSL. */
function createSplat(box) {
  const W = box.w > 3000 ? 4096 : 1024, H = Math.round(W * box.h / box.w), data = new Uint8Array(W * H * 4), px = box.w / W;
  const texture = new DataTexture(data, W, H);
  Object.assign(texture, { magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter, generateMipmaps: true, wrapS: ClampToEdgeWrapping, wrapT: ClampToEdgeWrapping, colorSpace: NoColorSpace });
  return {
    texture,
    /** Adds a soft disc of the given radius in metres. */
    stamp(x, z, radius, channel, amount) {
      const cx = (x - box.x) / px, cz = (z - box.z) / px, R = radius / px;
      for (let j = Math.max(0, Math.floor(cz - R)); j <= Math.min(H - 1, cz + R); j++) for (let i = Math.max(0, Math.floor(cx - R)); i <= Math.min(W - 1, cx + R); i++) {
        const k = (j * W + i) * 4 + channel, t = 1 - Math.hypot(i - cx, j - cz) / R; if (t > 0) data[k] = Math.min(255, data[k] + 255 * amount * Math.min(1, t * 1.8));
      }
    },
    /** Sets a channel to fn(x, z) (0..1) everywhere. */
    fill(channel, fn) {
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) data[(j * W + i) * 4 + channel] = 255 * Math.max(0, Math.min(1, fn(box.x + (i + 0.5) * px, box.z + (j + 0.5) * px)));
    },
  };
}
