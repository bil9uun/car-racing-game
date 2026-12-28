// Pure track geometry (no three.js), shared by physics, AI and visuals.
// Lateral offset is positive to the LEFT of the driving direction. Curvature is positive when turning left.
// setTrack(id) switches the active track; LENGTH, COUNT and STEP are live bindings, so do not copy them at module load.
// points: x, z, elevation (metres) of a closed Catmull-Rom loop; the first point is the start line.
export const TRACKS = {
  sakura: { name: 'Сакура уул', points: [
  [0, -420, 0], [0, -150, 0], [0, 180, 1], [10, 460, 4], [90, 660, 9], [270, 730, 14],
  [450, 650, 17], [520, 470, 15], [450, 310, 12], [500, 160, 12], [660, 90, 15], [830, 130, 20],
  [960, 40, 23], [980, -140, 21], [880, -290, 16], [700, -330, 12], [560, -260, 9], [430, -330, 7],
  [420, -500, 5], [480, -660, 4], [420, -810, 3], [260, -850, 1], [100, -780, 0], [15, -620, 0],
] },
  steppe: { name: 'Тал нутаг', points: [
    [0, -500, 0], [0, -200, 0], [0, 150, 1], [-10, 480, 3], [60, 800, 7], [260, 1010, 12], [540, 1060, 17], [800, 940, 20],
    [910, 700, 18], [840, 450, 13], [690, 260, 9], [680, 40, 7], [840, -130, 9], [1090, -190, 14], [1290, -340, 18],
    [1310, -600, 17], [1130, -800, 12], [850, -850, 8], [590, -760, 5], [400, -860, 3], [190, -960, 1], [40, -800, 0],
  ] },
  city: { name: 'Шөнийн хот', paved: true, points: [ // paved up to the barriers
    [0, -330, 0], [0, -120, 0], [0, 110, 0], [0, 330, 0], [35, 430, 0], [135, 465, 0], [330, 465, 2], [480, 460, 5], [560, 395, 6],
    [570, 270, 6], [610, 170, 5], [720, 130, 3], [850, 120, 2], [920, 50, 1], [925, -120, 0], [920, -330, 0], [860, -420, 0],
    [740, -430, 0], [660, -370, 0], [590, -270, 0], [480, -240, 0], [390, -300, 0], [350, -420, 0], [290, -530, 0], [160, -560, 0], [40, -510, 0],
  ] },
  pass: { name: 'Цаст даваа', points: [
    [0, -300, 0], [0, -100, 0], [0, 120, 3], [15, 330, 10], [90, 490, 19], [230, 540, 27], [350, 460, 33], [350, 320, 38],
    [290, 200, 43], [330, 80, 47], [460, 50, 50], [580, 130, 53], [620, 280, 57], [690, 420, 62], [830, 460, 65], [930, 370, 64],
    [930, 220, 60], [860, 90, 54], [840, -60, 47], [900, -200, 40], [870, -340, 32], [740, -400, 25], [610, -330, 19], [480, -260, 14],
    [350, -320, 10], [280, -450, 6], [150, -520, 2], [35, -450, 0],
  ] },
};
export const HALF_WIDTH = 7; // asphalt half width
export const BARRIER_OFFSET = 12.5; // |lateral| of the barriers

const catmull = (a, b, c, d, t) =>
  0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);

export let trackId, LENGTH, COUNT, STEP; // metres (horizontal), number of samples, about 2 m between samples
let X, Y, Z, TX, TZ, SLOPE, K;
const w = (i) => ((i % COUNT) + COUNT) % COUNT;
const built = {};

export function setTrack(id) {
  trackId = id;
  ({ LENGTH, COUNT, STEP, X, Y, Z, TX, TZ, SLOPE, K } = built[id] ??= build(TRACKS[id].points));
}

function build(points) {
  const n = points.length, dense = [], cum = [0];
  for (let i = 0; i < n; i++) {
    const p = [-1, 0, 1, 2].map((k) => points[(i + k + n) % n]);
    for (let j = 0; j < 400; j++) dense.push([0, 1, 2].map((a) => catmull(p[0][a], p[1][a], p[2][a], p[3][a], j / 400)));
  }
  for (let i = 1; i <= dense.length; i++) {
    const a = dense[i - 1], b = dense[i % dense.length];
    cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const LENGTH = cum[dense.length], COUNT = Math.round(LENGTH / 2), STEP = LENGTH / COUNT;
  const w = (i) => ((i % COUNT) + COUNT) % COUNT;
  const [X, Y, Z, TX, TZ, SLOPE, K] = Array.from({ length: 7 }, () => new Float64Array(COUNT));
  for (let i = 0, j = 0; i < COUNT; i++) {
    const s = i * STEP;
    while (cum[j + 1] < s) j++;
    const t = (s - cum[j]) / (cum[j + 1] - cum[j]), a = dense[j], b = dense[(j + 1) % dense.length];
    X[i] = a[0] + (b[0] - a[0]) * t; Z[i] = a[1] + (b[1] - a[1]) * t; Y[i] = a[2] + (b[2] - a[2]) * t;
  }
  for (let i = 0; i < COUNT; i++) {
    const dx = X[w(i + 1)] - X[w(i - 1)], dz = Z[w(i + 1)] - Z[w(i - 1)], l = Math.hypot(dx, dz);
    TX[i] = dx / l; TZ[i] = dz / l; SLOPE[i] = (Y[w(i + 1)] - Y[w(i - 1)]) / l;
  }
  const raw = Array.from({ length: COUNT }, (_, i) => {
    const a = w(i - 1), b = w(i + 1);
    return Math.asin(TZ[a] * TX[b] - TX[a] * TZ[b]) / (2 * STEP);
  });
  for (let i = 0; i < COUNT; i++) { let sum = 0; for (let k = -4; k <= 4; k++) sum += raw[w(i + k)]; K[i] = sum / 9; }
  return { LENGTH, COUNT, STEP, X, Y, Z, TX, TZ, SLOPE, K };
}
setTrack('sakura');

export const wrap = (s) => ((s % LENGTH) + LENGTH) % LENGTH;
/** Shortest signed distance from a to b along the loop. */
export const deltaS = (a, b) => { const d = wrap(b - a); return d > LENGTH / 2 ? d - LENGTH : d; };

/** Centreline frame at s. (tx,tz) unit tangent, (nx,nz) unit LEFT normal, slope = dy/ds. */
export function sample(s, out = {}) {
  const f = wrap(s) / STEP, i = Math.floor(f) % COUNT, j = (i + 1) % COUNT, t = f - Math.floor(f), m = (A) => A[i] + (A[j] - A[i]) * t;
  let tx = m(TX), tz = m(TZ); const l = Math.hypot(tx, tz); tx /= l; tz /= l;
  out.x = m(X); out.y = m(Y); out.z = m(Z); out.tx = tx; out.tz = tz; out.nx = tz; out.nz = -tx;
  out.slope = m(SLOPE); out.curvature = m(K); out.heading = Math.atan2(tx, tz);
  return out;
}
/** Project world x,z to track coordinates. Pass the previous s as hint for speed (searches +-40 m). */
export function project(x, z, hint, out = {}) {
  let best = 0, bd = Infinity;
  const from = hint == null ? 0 : Math.floor(wrap(hint) / STEP) - 20, to = hint == null ? COUNT : from + 41;
  for (let k = from; k < to; k++) { const i = w(k), d = (X[i] - x) ** 2 + (Z[i] - z) ** 2; if (d < bd) { bd = d; best = i; } }
  const dx = x - X[best], dz = z - Z[best];
  out.s = wrap(best * STEP + dx * TX[best] + dz * TZ[best]);
  const c = sample(out.s);
  out.lateral = (x - c.x) * c.nx + (z - c.z) * c.nz; out.y = c.y; out.slope = c.slope; out.heading = c.heading;
  return out;
}
/** 'asphalt' | 'kerb' | 'grass' at a lateral offset. */
export const surfaceAt = (lateral) => {
  const a = Math.abs(lateral);
  return a <= HALF_WIDTH || TRACKS[trackId].paved ? 'asphalt' : a <= HALF_WIDTH + 1 ? 'kerb' : 'grass';
};
/** Grid slot i (0 = pole) as { s, lateral }. */
export const gridSlot = (i) => ({ s: wrap(-12 - i * 9), lateral: i % 2 ? -3 : 3 });
