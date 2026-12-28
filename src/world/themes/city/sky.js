// Low clouds lit from below by the city, and the street canyon that the cars reflect.
import { BackSide, BoxGeometry, Color, Mesh, MeshBasicMaterial, PlaneGeometry, Scene, ShaderMaterial, SphereGeometry } from 'three';
import { random, shared } from '../../lib.js';

const SKY = /* glsl */ `
float h2(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h2(i), h2(i + vec2(1,0)), f.x), mix(h2(i + vec2(0,1)), h2(i + vec2(1,1)), f.x), f.y); }
float fb(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * n2(p); p = p * 2.03 + 17.0; a *= 0.5; } return s; }
vec3 sky(vec3 d, float t){
  float el = max(d.y, 0.0);
  vec3 c = mix(vec3(0.060, 0.058, 0.082), vec3(0.008, 0.012, 0.026), smoothstep(0.0, 0.55, el));
  vec2 p = d.xz / (el + 0.12) * 0.9 + t * 0.004; float k = smoothstep(0.42, 0.78, fb(p) );
  c = mix(c, mix(vec3(0.150, 0.112, 0.112), vec3(0.046, 0.048, 0.068), smoothstep(0.05, 0.6, el)) * (0.5 + 0.9 * fb(p * 2.3 + 4.0)), k * 0.85);
  return c;
}`;

export function createSky() {
  const m = new Mesh(new SphereGeometry(100, 40, 24), new ShaderMaterial({
    side: BackSide, depthWrite: false, fog: false, uniforms: { uTime: shared.uTime },
    // Rotation only, so it is also right in the mirror pass.
    vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0)).xyww; }',
    fragmentShader: `uniform float uTime; varying vec3 d; ${SKY} void main(){ gl_FragColor = vec4(sky(normalize(d), uTime), 1.0); }`,
  }));
  m.frustumCulled = false; m.renderOrder = 8;
  return m;
}

/** Everything within 95 m of the origin; the street runs along Z. */
export function envScene() {
  const scene = new Scene(), r = random(5), add = (w, h, d, x, y, z, color, k) => { const m = new Mesh(new BoxGeometry(w, h, d), new MeshBasicMaterial({ color: new Color(color).multiplyScalar(k) })); m.position.set(x, y, z); scene.add(m); };
  scene.add(new Mesh(new SphereGeometry(95, 32, 16), new ShaderMaterial({ side: BackSide, vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: `varying vec3 d; ${SKY} void main(){ gl_FragColor = vec4(sky(normalize(d), 0.0) * 1.6, 1.0); }` })));
  const ground = new Mesh(new PlaneGeometry(190, 190).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: new Color(0.045, 0.045, 0.05) })); ground.position.y = -1; scene.add(ground);
  for (const side of [-1, 1]) for (let z = -78; z < 78; z += 13) {
    const h = 14 + r() * 40, wall = new Mesh(new PlaneGeometry(12.4, h), new ShaderMaterial({
      uniforms: { k: { value: r() * 50 } }, vertexShader: 'varying vec2 p; void main(){ p = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float k; varying vec2 p; ${SKY} void main(){ vec2 c = p / vec2(2.0, 3.3) + k, f = fract(c); float w = step(0.15, f.x) * step(0.3, f.y), h = h2(floor(c));
        gl_FragColor = vec4(vec3(0.02, 0.022, 0.028) + w * step(0.6, h) * mix(vec3(1.0, 0.72, 0.4), vec3(0.75, 0.9, 1.0), fract(h * 9.0)) * (0.35 + fract(h * 31.0)), 1.0); }` }));
    wall.position.set(side * 21, h / 2 - 1, z); wall.rotation.y = -side * Math.PI / 2; scene.add(wall);
    add(0.3, 2.6, 11, side * 20.6, 1.6, z, r() < 0.6 ? 0xffe2bd : 0xe6f0ff, 1.3); // shop fronts
    if (r() < 0.75) add(0.3, 2 + r() * 6, 1 + r() * 5, side * (17 + r() * 3), 6 + r() * 9, z, ['#ff3b2f', '#ffffff', '#22b7ff', '#ffb020', '#ff4fa0', '#35e08a'][Math.floor(r() * 6)], 3.2);
  }
  for (let z = -72, i = 0; z <= 72; z += 24, i++) for (const side of i % 2 ? [1] : [-1]) add(1.8, 0.12, 0.6, side * 8.5, 9, z, 0xffe8c8, 46);
  return scene;
}
