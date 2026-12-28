import { BufferAttribute, BufferGeometry, LinearFilter, Mesh, ShaderMaterial } from 'three';
import { NOISE, shared, url } from '../../lib.js';

/** Snow-capped volcano north of the start straight. Self-lit shader with its own aerial perspective, so it reads at 7 km. */
export async function createVolcano(kit) {
  const [normalMap, bin] = await Promise.all([
    kit.texture('volcano_n.webp', { srgb: false, repeat: false }),
    fetch(url('textures/world/volcano.bin')).then((r) => { if (!r.ok) throw new Error(`volcano.bin: ${r.status}`); return r.arrayBuffer(); }),
  ]);
  const M = 257, S = 12000, h = new Uint16Array(bin), pos = [], uv = [], idx = [];
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
    pos.push((i / (M - 1) - 0.5) * S, h[j * M + i] / 65535 * 2500, (j / (M - 1) - 0.5) * S); uv.push(i / (M - 1), j / (M - 1));
    if (i < M - 1 && j < M - 1) { const a = j * M + i, b = a + M; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); g.setIndex(idx);
  normalMap.flipY = false; normalMap.magFilter = LinearFilter;
  const mat = new ShaderMaterial({
    uniforms: { map: { value: normalMap }, grain: shared.grain, sun: { value: kit.sun.dir } },
    vertexShader: 'varying vec2 vUv; varying float y; void main(){ vUv = uv; y = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: NOISE + /* glsl */ `
      uniform sampler2D map; uniform vec3 sun; varying vec2 vUv; varying float y;
      void main() {
        vec3 t = texture2D(map, vUv).rgb; vec2 gr = (t.rg - 0.502) * 255.0 / 80.0; float gully = (t.b - 0.5) * 2.0;
        vec3 n = normalize(vec3(gr.x * 1.35, 1.0, gr.y * 1.35));
        vec2 p = vUv * 12000.0;
        float nz = vnoise(p / 260.0) * 0.6 + vnoise(p / 70.0) * 0.4;
        float snow = smoothstep(0.0, 1.0, (y - 1010.0 + 420.0 * (nz - 0.5) + 520.0 * gully) / 170.0);
        snow *= mix(1.0, smoothstep(0.62, 0.8, n.y + 0.25 * nz), 0.55 * (1.0 - smoothstep(1350.0, 1750.0, y)));
        vec3 rock = mix(vec3(0.09, 0.075, 0.08), vec3(0.17, 0.13, 0.12), nz);
        rock = mix(vec3(0.05, 0.085, 0.045), rock, smoothstep(520.0, 900.0, y + 250.0 * (nz - 0.5)));
        vec3 albedo = mix(rock, vec3(0.86, 0.89, 0.94), snow);
        float d = max(dot(n, sun), 0.0);
        vec3 c = albedo * (vec3(1.45, 1.28, 1.06) * d * 1.1 + vec3(0.30, 0.40, 0.60) * (0.8 + 0.5 * gully));
        float haze = mix(0.86, 0.30, smoothstep(50.0, 1500.0, y));
        c = mix(c, mix(vec3(0.60, 0.72, 0.88), vec3(0.40, 0.56, 0.86), smoothstep(300.0, 1800.0, y)), haze);
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const m = new Mesh(g, mat);
  m.position.set(620, -130, 7400); m.renderOrder = 7;
  kit.root.add(m);
}
