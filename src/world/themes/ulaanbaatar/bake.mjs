// Makes map.json (buildings, streets, trees, bus stops, crossings... around the ulaanbaatar track) from two OpenStreetMap extracts.
// Usage: node src/world/themes/ulaanbaatar/bake.mjs <osm.json> <details.json>     The queries are in CREDITS-ulaanbaatar.md. Run again when the track moves.
import { readFileSync, writeFileSync } from 'node:fs';
import * as D from '../../../track/trackData.js';

D.setTrack('ulaanbaatar');
const { elements } = JSON.parse(readFileSync(process.argv[2])), LAT = 47.9189, LON = 106.9176, KY = 111320, KX = KY * Math.cos(LAT * Math.PI / 180);
const point = (g) => [-(g.lon - LON) * KX, (g.lat - LAT) * KY]; // +X west, +Z north, origin at the statue on the square
const line = []; for (let s = 0; s < D.LENGTH; s += 4) { const p = D.sample(s); line.push([p.x, p.z]); }
const near = (x, z) => { let d = Infinity; for (const p of line) d = Math.min(d, Math.hypot(p[0] - x, p[1] - z)); return d; };
const area = (r) => r.reduce((a, [x, z], i) => { const q = r[(i + 1) % r.length]; return a + (x * q[1] - q[0] * z) / 2; }, 0);
const inside = (r, x, z) => { let hit = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > z) !== (r[j][1] > z) && x < (r[j][0] - r[i][0]) * (z - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) hit = !hit; return hit; };
const onEdge = (r, x, z) => { let best = [Infinity]; r.forEach((a, i) => { const b = r[(i + 1) % r.length], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))), px = a[0] + dx * t, pz = a[1] + dz * t, d = Math.hypot(px - x, pz - z); if (d < best[0]) best = [d, px, pz]; }); return best; };

/** The game road is wider than some of the real streets: move a building off it (up to 14 m) or drop it. */
function clear(ring) {
  const CLEAR = 17; let mx = 0, mz = 0;
  for (let n = 0; n < 40; n++) {
    let worst = null;
    for (const [x, z] of line) {
      const [d, px, pz] = onEdge(ring, x, z), within = inside(ring, x, z), depth = within ? CLEAR + d : CLEAR - d;
      if (depth > 0.05 && (!worst || depth > worst.depth)) { const k = (within ? -1 : 1) / (d || 1); worst = { depth, x: (px - x) * k, z: (pz - z) * k }; }
    }
    if (!worst) return ring;
    mx += worst.x * worst.depth; mz += worst.z * worst.depth;
    if (Math.hypot(mx, mz) > 14) return null;
    ring = ring.map(([x, z]) => [x + worst.x * worst.depth, z + worst.z * worst.depth]);
  }
  return null;
}
const simple = (ring) => { // drop points that hardly bend the outline
  let r = ring.slice(); if (Math.hypot(r[0][0] - r.at(-1)[0], r[0][1] - r.at(-1)[1]) < 0.1) r.pop();
  for (let i = 0; i < r.length && r.length > 3;) { const a = r[(i + r.length - 1) % r.length], b = r[(i + 1) % r.length]; if (onEdge([a, b], ...r[i])[0] < 0.35) r.splice(i, 1); else i++; }
  return r;
};

// Style numbers are read by buildings.js: 0 plaster, 1 panel block, 2 glass, 3 low shop or garage, 4 ger, 5 public building with columns.
const PUBLIC = new Set([4432623, 220892826, 155550794, 155433850, 220888144, 154431812]), SKIP = new Set([242033144]); // the Blue Sky tower is modelled in landmarks.js
const HEIGHTS = { 4432623: 24, 242440690: 19, 220892826: 17 }; // palace, foot of the Central Tower, opera: missing or for the whole complex in the data
const FLOORS = { apartments: 5, dormitory: 5, residential: 5, office: 5, hotel: 6, commercial: 4, university: 4, hospital: 4, school: 3, kindergarten: 2, retail: 2, public: 3, museum: 3, house: 2, terrace: 2, ger: 0, garage: 1, garages: 1, hut: 1, service: 1 };
const buildings = [], streets = [], parks = []; let moved = 0, dropped = 0;
for (const e of elements) {
  const t = e.tags ?? {}, rings = e.type === 'relation' ? e.members.filter((m) => m.role === 'outer' && m.geometry).map((m) => m.geometry) : e.geometry ? [e.geometry] : [];
  if (t.highway) { const p = e.geometry.map(point); if (p.some(([x, z]) => near(x, z) < 700)) streets.push([{ trunk: 9, primary: 8, secondary: 6.5 }[t.highway] ?? 5, ...p.flat().map(Math.round)]); continue; }
  if (!t.building) { if (/park|garden/.test(t.leisure) && e.geometry) { const r = simple(e.geometry.map(point)); if (r.length > 2 && near(...r[0]) < 700) parks.push(r.flat().map(Math.round)); } continue; }
  if (SKIP.has(e.id) || t.building === 'roof' || t.building === 'construction') continue;
  for (const g of rings) {
    let r = simple(g.map(point)); if (r.length < 3) continue;
    const size = Math.abs(area(r)), d = near(...r[0]); if (size < 14 || d > 750 || (d > 300 && size < 200)) continue;
    if (d < 220) { const c = clear(r); if (!c) { dropped++; continue; } if (c !== r) moved++; r = c; }
    if (area(r) < 0) r.reverse();
    const floors = parseFloat(t['building:levels']) || (FLOORS[t.building] ?? (size > 900 ? 4 : size > 350 ? 3 : size > 120 ? 2 : 1)), height = HEIGHTS[e.id] ?? (t.building === 'ger' ? 2.4 : parseFloat(t.height) || floors * 3.3 + 0.9);
    const style = PUBLIC.has(e.id) ? 5 : t.building === 'ger' ? 4 : height > 42 || e.id === 242440690 || (floors > 6 && /office|commercial|hotel/.test(t.building)) ? 2 : floors <= 2 ? 3 : t.building === 'apartments' && floors > 5 ? 1 : 0;
    buildings.push([style, Math.round(height * 10) / 10, ...r.flat().map((v) => Math.round(v * 10) / 10)]);
  }
}

// ---- details: everything smaller than a building
const details = JSON.parse(readFileSync(process.argv[3])).elements, trees = [], lawns = [], parking = [], water = [], fences = [], statues = [], shops = [], crossings = [], signals = [], stops = [];
const track = (e) => { const [x, z] = point(e), q = D.project(x, z); return { x, z, s: Math.round(q.s > D.SEAM * D.STEP ? q.s - D.LENGTH : q.s), l: q.lateral, d: near(x, z) }; }, flat = (r) => r.flat().map(Math.round);
/** Shop sign (name in street.js) for the tags of a shop. The names of real shops are left out. */
const SHOP = { pharmacy: 'pharmacy', supermarket: 'food', convenience: 'food', kiosk: 'food', cafe: 'cafe', bank: 'bank', bureau_de_change: 'bank', hairdresser: 'beauty', beauty: 'beauty', cosmetics: 'beauty', restaurant: 'restaurant', fast_food: 'buuz', pub: 'pub', bar: 'pub', nightclub: 'karaoke', karaoke_box: 'karaoke', books: 'books', stationery: 'books', library: 'books', mobile_phone: 'phone', pawnbroker: 'pawn', dentist: 'dentist', clinic: 'clinic', hospital: 'clinic', clothes: 'clothes', shoes: 'clothes', department_store: 'clothes', mall: 'mall', hotel: 'hotel', hostel: 'hotel', guest_house: 'hotel', optician: 'optician', florist: 'flowers', gift: 'gifts', jewelry: 'gifts', computer: 'computer', video_games: 'computer', internet_cafe: 'computer', bakery: 'bakery' };
const HALF = { residential: 4, unclassified: 4, living_street: 3, service: 3, pedestrian: 3, footway: 1.2, cycleway: 1.2, path: 1 };
for (const e of details) {
  const t = e.tags ?? {}, at = e.type === 'node' ? track(e) : null, kind = t.shop ?? t.amenity ?? t.tourism;
  if (at) {
    if (t.natural === 'tree' && at.d < 600 && at.d > 14.5) trees.push(Math.round(at.x), Math.round(at.z));
    if (t.highway === 'crossing' && Math.abs(at.l) < 9) crossings.push(at.s);
    if (t.highway === 'traffic_signals' && Math.abs(at.l) < 16) signals.push(at.s);
    if (t.highway === 'bus_stop' && Math.abs(at.l) < 25) stops.push([at.s, Math.sign(at.l), t['name:mn'] ?? t.name ?? '']);
    if ((SHOP[kind] || t.shop) && at.d < 70) shops.push([SHOP[kind] ?? 'shop', at.s, Math.sign(at.l)]);
    if ((/memorial|monument/.test(t.historic) || t.tourism === 'artwork') && at.d > 19 && at.d < 110 && Math.hypot(at.x, at.z) > 12) statues.push([Math.round(at.x), Math.round(at.z)]);
    continue;
  }
  if (!e.geometry) continue;
  const line = e.geometry.map(point), d = Math.min(...line.map(([x, z]) => near(x, z)));
  if (d > 650) continue;
  if (HALF[t.highway]) { if (d < (HALF[t.highway] < 2 ? 160 : 450) && t.tunnel !== 'yes') streets.push([HALF[t.highway], ...flat(line)]); continue; }
  if (t.natural === 'tree_row') { for (let i = 0; i + 1 < line.length; i++) { const [a, b] = [line[i], line[i + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]); for (let k = 0; k < L; k += 7) { const x = a[0] + (b[0] - a[0]) * k / L, z = a[1] + (b[1] - a[1]) * k / L; if (near(x, z) > 14.5) trees.push(Math.round(x), Math.round(z)); } } continue; }
  if (/fence|wall/.test(t.barrier)) { if (d < 110) fences.push([t.barrier === 'fence' ? 0 : 1, ...flat(line)]); continue; }
  const r = simple(line); if (r.length < 3) continue;
  if (t.natural === 'water') water.push(flat(r));
  else if (t.amenity === 'parking') { if (d < 200) parking.push(flat(r)); }
  else if (/grass|forest|village_green|flowerbed/.test(t.landuse) || t.natural === 'wood') lawns.push(flat(r));
}
/** One value for each group of nodes that lie within `gap` metres. */
const groups = (list, gap) => list.sort((a, b) => a - b).reduce((out, s) => { const last = out.at(-1); if (last && s - last.at(-1) < gap) last.push(s); else out.push([s]); return out; }, []).map((g) => Math.round((g[0] + g.at(-1)) / 2));
const map = { buildings, streets, parks, trees, lawns, parking, water, fences, statues, shops, stops: stops.sort((a, b) => a[0] - b[0]), crossings: groups(crossings, 12), signals: groups(signals, 30) };
writeFileSync(new URL('map.json', import.meta.url), JSON.stringify(map));
console.log({ ...Object.fromEntries(Object.entries(map).map(([k, v]) => [k, v.length])), crossings: map.crossings.join(), signals: map.signals.join(), moved, dropped, styles: buildings.reduce((a, b) => (a[b[0]]++, a), [0, 0, 0, 0, 0, 0]) });
