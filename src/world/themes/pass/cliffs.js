// Rock cuts beside the road, finely tessellated in front of the coarse terrain.
import { BufferAttribute, BufferGeometry, Mesh, MeshStandardMaterial } from 'three';
import * as D from '../../../track/trackData.js';
import { fbm, mix, noise, patch, smooth } from '../../lib.js';
import { CLIFFS, cliffAt } from './land.js';
import { PARS, SPARKLE } from './snow.js';

/** Fractured blocks: every cell of a jittered grid stands out by its own amount and leans its own way. */
const blocks = (u, v, seed) => {
  let best = 9, out = 0; const a = Math.floor(u), b = Math.floor(v);
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const p = a + i, q = b + j, h1 = noise(p * 1.7 + seed, q * 2.3), h2 = noise(p * 2.1, q * 1.3 + seed), dx = u - p - h1, dy = v - q - h2, d = Math.abs(dx) + Math.abs(dy) * 1.2;
    if (d < best) { best = d; out = noise(p * 3.1 + 7, q * 2.7 + seed) + dx * (h2 - 0.5) * 0.9 + dy * (h1 - 0.7) * 0.9; }
  }
  return out;
};

export function createCliffs(kit, uniforms) {
  const material = patch(new MeshStandardMaterial({ roughness: 0.9, envMapIntensity: 0.85 }), 'cliff', {
    uniforms, vPars: 'varying vec3 vWN; attribute float hollow; attribute vec3 cp, cn; attribute vec2 along; varying float vHollow; varying vec3 vC, vCN; varying vec2 vAlong;', vBegin: 'vWN = normal; vHollow = hollow; vC = cp; vCN = cn; vAlong = along;', fPars: PARS + 'varying vec3 vWN; varying float vHollow; varying vec3 vC, vCN; varying vec2 vAlong;',
    fColor: `gDist = length(vViewPosition); gN = normalize(vWN); vec3 cw = blendW(normalize(vCN)), crag = triplanar(cragD, vC / 6.0, cw), wide = texture2D(rockD, vC.xy / 27.0).rgb; // mapped in road coordinates (along, up, out), so the joints stay straight
      vec3 rock = crag * mix(vec3(1.0), wide * 3.6, 0.6) * 0.86; rock = mix(vec3(dot(rock, vec3(0.33))), rock, 0.4) * (0.8 + 0.4 * vnoise(vec2(vC.x * 0.05, vC.y * 0.5)));
      float nz = vnoise(vW.xz * 0.8 + vW.y * 0.6) * 0.6 + vnoise(vW.xz * 3.7 + vW.y * 2.9) * 0.4;
      gSnow = smoothstep(0.50, 0.66, gN.y + (nz - 0.5) * 0.5 + smoothstep(0.12, 0.03, dot(rock, vec3(0.33))) * 0.1);
      float wet = smoothstep(0.62, 0.9, vnoise(vec2(vW.x + vW.z, vW.y * 0.08) * 0.7)); rock *= 1.0 - 0.45 * wet; // meltwater streaks
      gSky = 0.45 + 0.55 * vHollow; diffuseColor.rgb = mix(rock * (0.55 + 0.45 * vHollow), snowColor(vW.xz), gSnow);`,
    fRough: 'roughnessFactor = mix(0.72, 0.92, gSnow);',
    fNormal: `normal = normalize((viewMatrix * vec4(gN, 0.0)).xyz);
      { vec3 cw = blendW(normalize(vCN)), a = texture2D(cragN, vC.xy / 6.0).xyz - 0.5, a2 = texture2D(cragN, vC.zy / 6.0).xyz - 0.5, b = texture2D(rockN, vC.xy / 27.0).xyz - 0.5, c = texture2D(snowN, vW.xz * 0.21).xyz - 0.5, t = vec3(vAlong.x, 0.0, vAlong.y), o = vec3(vAlong.y, 0.0, -vAlong.x);
        vec3 r = t * (a.x * 2.2 + b.x * 1.6) * cw.z + o * a2.x * 2.2 * cw.x + vec3(0.0, (a.y * cw.z + a2.y * cw.x) * 2.2 + b.y * 1.6 * cw.z, 0.0); normal = normalize((viewMatrix * vec4(normalize(gN + mix(r, vec3(c.x, 0.0, -c.y) * 0.7, gSnow)), 0.0)).xyz); }`, fOut: 'outgoingLight -= reflectedLight.indirectDiffuse * (1.0 - gSky);\n' + SPARKLE,
  });
  const ROWS = 34, FACE = 25;
  for (const [from, to, top] of CLIFFS) {
    const n = Math.round((to - from + 44) / 0.75), pos = [], idx = [], hol = [], cp = [], along = [], w = ROWS + 1;
    for (let i = 0; i <= n; i++) {
      const s = from - 22 + i * 0.75, p = D.sample(s), env = cliffAt(s) / top, crest = top * env * (0.86 + 0.42 * fbm(s / 17, top, 3)) + 0.2;
      for (let j = 0; j <= ROWS; j++) {
        const f = Math.min(1, j / FACE), back = Math.max(0, (j - FACE) / (ROWS - FACE));
        let y = f * crest - 0.4, l = 13.3 + f * f * 2.2 + f * 0.7 * noise(s / 9, 5) + back * 8.4;
        const big = blocks(s / 6.5, y / 4.6 + s * 0.03, top), small = blocks(s / 1.9 + 40, y / 1.35, top + 3), bulge = noise(s / 21, y / 9) * 2.2;
        const k = env * (1 - back) * smooth(0, 0.08, f);
        l += k * (big * 2.6 + small * 0.9 + bulge - 1.9); l = Math.max(12.85, l);
        y += (1 - back) * f * (small - 0.5) * 0.35;
        if (back) { const x = p.x - p.nx * l, z = p.z - p.nz * l; y = mix(y, kit.height(x, z) - p.y - 0.25, smooth(0.15, 1, back)) + env * 0.7 * Math.sin(back * 3.14) * noise(s / 3, 2); }
        pos.push(p.x - p.nx * l, p.y + y, p.z - p.nz * l); cp.push(s, y, l); along.push(p.tx, p.tz); hol.push(back ? 1 : Math.min(1, 0.25 + 0.55 * (1 - big) + 0.35 * (1 - small)));
        if (i < n && j < ROWS) { const a = i * w + j, b = a + w; idx.push(a, a + 1, b, a + 1, b + 1, b); }
      }
    }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('hollow', new BufferAttribute(new Float32Array(hol), 1)); g.setAttribute('cp', new BufferAttribute(new Float32Array(cp), 3)); g.setAttribute('along', new BufferAttribute(new Float32Array(along), 2)); g.setIndex(idx); g.computeVertexNormals();
    const nor = g.attributes.normal, cn = new Float32Array(pos.length); for (let i = 0; i < nor.count; i++) { const tx = along[i * 2], tz = along[i * 2 + 1], x = nor.getX(i), z = nor.getZ(i); cn.set([x * tx + z * tz, nor.getY(i), -(x * tz - z * tx)], i * 3); } g.setAttribute('cn', new BufferAttribute(cn, 3));
    const m = new Mesh(g, material); m.castShadow = m.receiveShadow = true; m.renderOrder = 3; kit.root.add(m);
  }
}
