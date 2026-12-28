// Exchange wheels for tuned cars, built in code from wheelDesigns.js and fitted to the tyre and the brake caliper of every hub.
import { BufferAttribute, BufferGeometry, Matrix4, Vector3 } from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { loft } from './spoilers.js';
import { bars, HUB, wheelDesign } from './wheelDesigns.js';

const DISC = [[0.3, 0.3, 0.31], 0.35, 1], HAT = [[0.05, 0.05, 0.055], 0.5, 0.6], NUT = [[0.35, 0.35, 0.36], 0.25, 1], CAP = [[0.01, 0.01, 0.012], 0.25, 0];
const METAL = 0.022; // thickness of the spokes, m

/** Space for a wheel at one hub, in metres; x points out of the car. Also the tyre without the parts of it that lie inside the rim. */
function measure(scene, name) {
  const node = scene.getObjectByName('wheel_' + name), v = new Vector3(), hub = new Vector3().setFromMatrixPosition(node.matrixWorld), out = Math.sign(hub.x);
  const points = (root, fn) => root?.traverse(o => { if (o.isMesh) { const P = o.geometry.attributes.position; for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld).sub(hub); fn(v.x * out, Math.hypot(v.y, v.z), o, i); } } });
  const tyre = []; let side = 0, brake = 0, back = 0, reach = 0, R = 9;
  points(node, (x, r, o, i) => { if (o.material.name === 'tyre') { tyre.push([x, r, o, i]); side = Math.max(side, x); } });
  let lip = 0; for (const [x, r] of tyre) if (x > side - 0.035 && r < R) { R = r; lip = x; }
  points(scene.getObjectByName('caliper_' + name), (x, r) => { brake = Math.max(brake, x); back = Math.min(back, x); reach = Math.max(reach, r); });
  const bare = {}, radius = new Map(); for (const [, r, o, i] of tyre) { if (!radius.has(o)) radius.set(o, []); radius.get(o)[i] = r; }
  for (const [o, r] of radius) {
    const g = bare[o.name] = new BufferGeometry(), idx = o.geometry.index.array;
    for (const k in o.geometry.attributes) g.setAttribute(k, o.geometry.attributes[k]);
    g.setIndex(new BufferAttribute(idx.filter((_, i) => { const t = i - i % 3; return Math.max(r[idx[t]], r[idx[t + 1]], r[idx[t + 2]]) > R + 0.002; }), 1));
    g.boundingBox = o.geometry.boundingBox; g.boundingSphere = o.geometry.boundingSphere;
  }
  return { out, R, lip: lip + 0.003, brake, disc: { x: (brake + back) / 2, r: Math.min(reach - 0.012, R * 0.78) }, bare, toNode: new Matrix4().copy(node.matrixWorld).setPosition(0, 0, 0).invert() };
}

/** Surface of revolution about x from a profile of [x, r]. Seen from the side to the left of its direction. */
function lathe(out, profile, finish, seg) {
  const p = ([x, r], i) => { const a = i / seg * Math.PI * 2; return [x, r * Math.cos(a), r * Math.sin(a)]; };
  for (let k = 1; k < profile.length; k++) for (let i = 0; i < seg; i++) {
    const [a, b, c, d] = [p(profile[k - 1], i), p(profile[k - 1], i + 1), p(profile[k], i + 1), p(profile[k], i)];
    for (const t of [[a, b, c], [a, c, d]]) { if (new Set(t.map(String)).size < 3) continue; for (const q of t) out.pos.push(...q); out.finish.push(finish, finish, finish); }
  }
}

function build(d, { R, lip, brake, disc, out: side, toNode }, fine) {
  const out = { pos: [], finish: [] }, seg = fine ? 72 : 36, tone = d.tone, metal = Math.max(...tone) > 0.7 ? 0.05 : Math.max(...tone) < 0.02 ? 0.3 : 0.85;
  const paint = Object.assign([tone, 0.27, metal], { rim: 1 }), ring = d.lip ? [d.lip, 0.14, 1] : paint;
  // Depth: the back of the spokes stays clear of the caliper, the rim end sits behind the lip by `deep`, the hub behind that by `cone`.
  const low = Math.min(lip - 0.008, brake + 0.005 + METAL), end = lip - 0.006 - (lip - 0.006 - low) * d.deep, hub = end - (end - low) * d.cone, wall = R - 0.016;
  const front = r => hub + (end - hub) * Math.max(0, (r / R - HUB) / (1 - HUB)) ** 1.5;
  lathe(out, [[-lip, R + 0.006], [-lip, wall - 0.004], [end - 0.03, wall - 0.004], [end, wall], [lip - 0.008, R - 0.011], [lip, R - 0.007], [lip + 0.003, R - 0.002], [lip + 0.002, R + 0.004], [lip - 0.004, R + 0.008]].reverse(), ring, seg);
  // spokes
  const steps = fine ? 10 : 5, list = bars(d);
  for (let i = 0; i < d.n; i++) for (const at of list) {
    const turn = i / d.n * Math.PI * 2, rings = [];
    for (let k = 0; k <= steps; k++) {
      const b = at(k / steps), r = b.r * wall, a = turn + b.turn, w = b.w * R / 2, c = Math.min(0.005, w * 0.4), x = front(r);
      rings.push([[-w, x - METAL], [-w, x - c], [c - w, x], [w - c, x], [w, x - c], [w, x - METAL]].map(([t, q]) => { t += b.side * R; return [q, r * Math.cos(a) - t * Math.sin(a), r * Math.sin(a) + t * Math.cos(a)]; }));
    }
    loft(out, rings, paint);
  }
  // centre, nuts, brake disc
  const rh = HUB * R, face = hub + 0.002, inner = Math.min(face - 0.03, disc.x + 0.03);
  lathe(out, [[face - 0.004, 0], [face - 0.004, rh * 0.42], [face, rh * 0.5], [face, rh - 0.005], [face - 0.005, rh], [inner, rh]], paint, fine ? 48 : 24);
  if (d.lock) lathe(out, [[face + 0.012, 0], [face + 0.012, 0.018], [face + 0.009, 0.026], [face - 0.006, 0.029]], NUT, 6);
  else {
    lathe(out, [[face + 0.003, 0], [face + 0.003, rh * 0.34], [face - 0.005, rh * 0.38]], CAP, 24);
    for (let i = 0; i < 5; i++) { const from = out.pos.length; lathe(out, [[face + 0.008, 0], [face + 0.008, 0.007], [face - 0.001, 0.009]], NUT, 6); const a = (i + 0.5) / 5 * Math.PI * 2; for (let k = from; k < out.pos.length; k += 3) { out.pos[k + 1] += Math.cos(a) * rh * 0.7; out.pos[k + 2] += Math.sin(a) * rh * 0.7; } }
  }
  const { x, r } = disc;
  lathe(out, [[x + 0.02, 0], [x + 0.02, r * 0.55], [x + 0.013, r * 0.552]], HAT, seg);
  lathe(out, [[x + 0.014, r * 0.54], [x + 0.014, r], [x - 0.014, r], [x - 0.014, 0]], DISC, seg);

  const raw = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(out.pos), 3)), geo = toCreasedNormals(raw, 0.6), n = out.finish.length;
  const color = new Float32Array(n * 4), uv = new Float32Array(n * 2), rim = new Float32Array(n);
  out.finish.forEach((f, i) => {
    const depth = Math.min(1, Math.max(0, (end - out.pos[i * 3]) / (end + lip))); // light hardly reaches the back of the wheel
    color.set([...f[0], 1 - 0.75 * depth ** 0.7], i * 4); uv.set([(f[1] * 31 + 0.5) / 32, (f[2] * 31 + 0.5) / 32], i * 2); rim[i] = f.rim ?? 0;
  });
  geo.setAttribute('color', new BufferAttribute(color, 4)); geo.setAttribute('uv', new BufferAttribute(uv, 2)); geo.setAttribute('rim', new BufferAttribute(rim, 1));
  if (side < 0) geo.rotateY(Math.PI);
  return geo.applyMatrix4(toNode);
}

/** One wheel: { geo, bare: { tyreMeshName: geometry } } in the space of the node wheel_<name>. Shared by all cars of the model. */
export function wheelFor(template, id, name, number, detail) {
  template.scene.updateMatrixWorld(true);
  const fit = ((template.fits ??= {})[name] ??= measure(template.scene, name)), cache = (template.wheels ??= {});
  return { geo: cache[name + number] ??= build(wheelDesign(id, number), fit, detail === 'high'), bare: fit.bare };
}
