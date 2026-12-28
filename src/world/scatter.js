// Instanced objects with distance LODs, and random placement through a density mask.
import { Color, Frustum, InstancedBufferAttribute, InstancedMesh, Matrix4, Object3D, Sphere, Vector3 } from 'three';
import { random } from './lib.js';

/**
 * Random placement. density(x, z, n) -> 0..1, n = kit.nearest(x, z). area defaults to kit.box; positions closer than minD to the centre line are skipped.
 * Returns [{ x, y, z, yaw, scale }], y on the ground.
 */
export function sprinkle(kit, { count, tries = count * 20, seed = 1, area = kit.box, minD = 15, scale = [0.8, 1.2], density = () => 1 }) {
  const r = random(seed), list = [];
  for (let i = 0; i < tries && list.length < count; i++) {
    const x = area.x + r() * area.w, z = area.z + r() * area.h, k = r(), n = kit.nearest(x, z);
    if (n.d < minD || k >= density(x, z, n)) continue;
    list.push({ x, y: kit.height(x, z, n), z, yaw: r() * 6.283, scale: scale[0] + r() * (scale[1] - scale[0]) });
  }
  return list;
}

/**
 * lods: [{ geometry, far }] from near to far; nothing is drawn beyond the last far. material: one for all, or lods[i].material.
 * items: [{ x, y, z, yaw?, scale?, color? }] or [{ matrix, color? }].
 */
export function createScatter(kit, { lods, material, items, cast = true, receive = true }) {
  const n = items.length, o = new Object3D(), c = new Color(), colored = items.some((t) => t.color !== undefined), matrices = new Float32Array(n * 16), colors = new Float32Array(n * 3).fill(1), at = [];
  if (!n) return;
  items.forEach((t, i) => {
    let m = t.matrix;
    if (!m) { o.position.set(t.x, t.y, t.z); o.rotation.set(0, t.yaw ?? 0, 0); o.scale.setScalar(t.scale ?? 1); o.updateMatrix(); m = o.matrix; }
    m.toArray(matrices, i * 16); if (t.color !== undefined) c.set(t.color).toArray(colors, i * 3);
    at.push(new Vector3().setFromMatrixPosition(m));
  });
  const meshes = lods.map((l, k) => {
    const mesh = new InstancedMesh(l.geometry, l.material ?? material, n);
    if (colored) mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(colors), 3);
    mesh.instanceMatrix.array.set(matrices); mesh.count = k === lods.length - 1 ? n : 0; // complete for the static sun map
    mesh.castShadow = cast; mesh.receiveShadow = receive; mesh.frustumCulled = false; kit.root.add(mesh);
    return mesh;
  });
  lods[0].geometry.computeBoundingSphere();
  const { center, radius } = lods[0].geometry.boundingSphere, size = items.map((t, i) => new Vector3().setFromMatrixScale(new Matrix4().fromArray(matrices, i * 16)).length() / Math.sqrt(3) * (radius + center.length()));
  const frustum = new Frustum(), view = new Matrix4(), ball = new Sphere();
  kit.onUpdate(({ camera }) => {
    frustum.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const m of meshes) m.count = 0;
    for (let i = 0; i < n; i++) {
      const d = at[i].distanceTo(camera.position), k = lods.findIndex((l) => d < l.far); if (k < 0) continue;
      ball.center.copy(at[i]); ball.radius = size[i] + (cast && d < 130 ? 40 : 0); // casters just outside the view still throw shadows into it
      if (!frustum.intersectsSphere(ball)) continue;
      const m = meshes[k], e = m.instanceMatrix.array, a = m.count++ * 16, b = i * 16;
      for (let q = 0; q < 16; q++) e[a + q] = matrices[b + q];
      if (colored) for (let q = 0; q < 3; q++) m.instanceColor.array[a / 16 * 3 + q] = colors[i * 3 + q];
    }
    for (const m of meshes) { m.visible = m.count > 0; m.instanceMatrix.needsUpdate = true; if (colored) m.instanceColor.needsUpdate = true; }
  });
}
