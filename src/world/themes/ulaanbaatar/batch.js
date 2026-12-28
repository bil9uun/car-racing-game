// One mesh per material and stretch of the avenue, so that the camera and the shadow pass can skip most of them. Same use as createBatch() in shapes.js.
import { DoubleSide, MeshBasicMaterial, MeshStandardMaterial } from 'three';
import { NOISE, patch } from '../../lib.js';
import { merged } from '../../shapes.js';
import { CHUNK } from './buildings.js';
import { HAZE_FOG } from './land.js';

/** Lists: solid, metal, glass and glow (lamps) take paint()ed shapes, signs and ads (lit from inside) take sign() planes. */
export function createChunks(kit, atlas) {
  const materials = {
    solid: patch(new MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: DoubleSide }), 'ub-solid', { fPars: NOISE, fColor: 'diffuseColor.rgb *= 0.8 + 0.26 * vnoise(vW.xz * 1.1 + vW.y * 0.9);' + HAZE_FOG }),
    metal: patch(new MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.7 }), 'ub-metal', { fColor: HAZE_FOG }),
    glass: patch(new MeshStandardMaterial({ vertexColors: true, roughness: 0.08 }), 'ub-glass', { fPars: NOISE, fColor: HAZE_FOG, fEmissive: 'vec2 room = floor(vec2(vW.x + vW.z, vW.y) / 3.1); totalEmissiveRadiance += vec3(1.0, 0.66, 0.34) * 0.4 * step(0.72, h21(room));' }),
    glow: new MeshBasicMaterial({ vertexColors: true }),
    signs: patch(new MeshStandardMaterial({ map: atlas.tex, roughness: 0.8 }), 'ub-signs', { fColor: HAZE_FOG }),
    ads: patch(new MeshStandardMaterial({ map: atlas.tex, roughness: 0.8 }), 'ub-ads', { fColor: HAZE_FOG, fEmissive: 'totalEmissiveRadiance += diffuseColor.rgb * 0.75;' }),
  };
  materials.glow.color.setScalar(3.2);
  const batch = { atlas, add: (list, m, ...geos) => { for (const g of geos) list.push(m ? g.applyMatrix4(m) : g); } };
  for (const name of Object.keys(materials)) {
    const chunks = {};
    batch[name] = { chunks, push: (...geos) => { for (const g of geos) (chunks[Math.floor(g.attributes.position.getX(0) / CHUNK)] ??= []).push(g); } };
  }
  batch.finish = () => { for (const [name, material] of Object.entries(materials)) for (const list of Object.values(batch[name].chunks)) merged(kit, list, material, name === 'solid' || name === 'metal' || name === 'glass'); };
  return batch;
}
