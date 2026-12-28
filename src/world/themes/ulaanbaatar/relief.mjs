// Makes public/textures/ulaanbaatar/relief.bin (real elevation round the ulaanbaatar track) and prints the elevation of the track points for trackData.js.
// Usage: node src/world/themes/ulaanbaatar/relief.mjs <folder with Terrarium tiles 12_<x>_<y>.png>     The tiles are listed in CREDITS-ulaanbaatar.md.
import { readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';
import * as D from '../../../track/trackData.js';

const LAT = 47.9189, LON = 106.9176, KY = 111320, KX = KY * Math.cos(LAT * Math.PI / 180), dir = process.argv[2], tiles = {};
for (const f of readdirSync(dir)) { const m = /^12_(\d+)_(\d+)\.png$/.exec(f); if (m) tiles[`${m[1]}_${m[2]}`] = await sharp(`${dir}/${f}`).removeAlpha().raw().toBuffer(); }
const pixel = (i, j) => { const b = tiles[`${i >> 8}_${j >> 8}`]; if (!b) throw new Error(`tile 12_${i >> 8}_${j >> 8}.png is missing`); const k = ((j & 255) * 256 + (i & 255)) * 3; return b[k] * 256 + b[k + 1] + b[k + 2] / 256 - 32768; };
/** Metres above the sea at x (west), z (north) from the statue on the square. */
function elevation(x, z) {
  const n = 4096 * 256, lat = (LAT + z / KY) * Math.PI / 180, px = (LON - x / KX + 180) / 360 * n - 0.5, py = (1 - Math.asinh(Math.tan(lat)) / Math.PI) / 2 * n - 0.5, i = Math.floor(px), j = Math.floor(py), a = px - i, b = py - j;
  return (pixel(i, j) * (1 - a) + pixel(i + 1, j) * a) * (1 - b) + (pixel(i, j + 1) * (1 - a) + pixel(i + 1, j + 1) * a) * b;
}

D.setTrack('ulaanbaatar');
const { points } = D.TRACKS.ulaanbaatar;
// The data has roofs and noise in it: along the road only the long rise is kept.
const raw = points.map(([x, z]) => { let sum = 0, n = 0; for (let a = -120; a <= 120; a += 40) for (let b = -120; b <= 120; b += 40) { sum += elevation(x + a, z + b); n++; } return sum / n; });
const y = raw.map((_, i) => { let sum = 0, w = 0; raw.forEach((v, j) => { const k = Math.exp(-(((i - j) / 6) ** 2)); sum += v * k; w += k; }); return sum / w; });
const start = y[5], text = points.map(([x, z], i) => `[${x}, ${z}, ${+(y[i] - start).toFixed(2)}]`);
for (let i = 0; i < text.length; i += 9) console.log(`    ${text.slice(i, i + 9).join(', ')},`);

/** Grid of N x N heights above the start line in decimetres, CELL metres apart, first the south-east corner; read by land.js. Smooth in the city, as measured in the mountains. */
const CELL = 60, N = 240, X0 = 0 - N * CELL / 2, Z0 = -300 - N * CELL / 2, grid = new Float64Array(N * N), out = new Int16Array(N * N);
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) grid[j * N + i] = elevation(X0 + i * CELL, Z0 + j * CELL) - start;
const near = (x, z) => { let d = Infinity; for (const p of points) d = Math.min(d, Math.hypot(p[0] - x, p[1] - z)); return d; };
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
  const d = near(X0 + i * CELL, Z0 + j * CELL), r = Math.round(6 * Math.max(0, Math.min(1, (2600 - d) / 1700))); let sum = 0, w = 0;
  for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) { const v = grid[Math.max(0, Math.min(N - 1, j + b)) * N + Math.max(0, Math.min(N - 1, i + a))], k = Math.exp(-2 * (a * a + b * b) / (r * r || 1)); sum += v * k; w += k; }
  out[j * N + i] = Math.round(sum / w * 10);
}
const folder = new URL('../../../../public/textures/ulaanbaatar/', import.meta.url); mkdirSync(folder, { recursive: true }); writeFileSync(new URL('relief.bin', folder), Buffer.from(out.buffer));
