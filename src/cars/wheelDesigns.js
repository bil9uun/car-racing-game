// Wheel designs: plain data plus the outline of the spokes. No three.js, no DOM. wheels.js builds the models from it and the tuning panel its pictures.
// n: repeats around the wheel. spoke: [width at the hub, width at the rim]. split: two arms from this share of the way out. twin: two bars side by side, this far apart.
// cross: bars lean both ways and form a mesh. swirl: how far the spokes lead at the rim, rad. deep: how far the centre sits behind the lip. cone: how far the hub sits behind the rim end of the spokes.
// tone: colour of the spokes; lip: the outer ring keeps its own colour; lock: one centre nut. Widths are shares of the rim radius.
const SILVER = [0.62, 0.63, 0.65], GREY = [0.13, 0.135, 0.145], BLACK = [0.012, 0.012, 0.014], WHITE = [0.8, 0.8, 0.78], BRONZE = [0.27, 0.15, 0.055], GOLD = [0.55, 0.33, 0.09], RED = [0.4, 0.012, 0.018], BLUE = [0.02, 0.08, 0.32];
const design = (name, n, spoke, tone, more) => ({ name, n, spoke, tone, split: 0, spread: 0, twin: 0, cross: 0, swirl: 0, deep: 0.08, cone: 0.5, lip: null, lock: false, ...more });

/** On every car. */
export const COMMON = [
  design('5 хигээс', 5, [0.3, 0.2], SILVER),
  design('6 хигээс', 6, [0.21, 0.17], BRONZE, { cone: 0.25 }),
  design('Хос хигээс', 5, [0.1, 0.09], GREY, { twin: 0.21 }),
  design('Y хигээс', 7, [0.15, 0.085], BLACK, { split: 0.42, spread: 0.2 }),
  design('Торон', 15, [0.05, 0.045], GOLD, { cross: 0.3, lip: SILVER, deep: 0.3, cone: 0.15 }),
  design('Нарийн 10', 10, [0.11, 0.07], WHITE, { cone: 0.7 }),
  design('Турбин', 14, [0.11, 0.13], GREY, { swirl: 0.55, cone: 0.35 }),
  design('Гүн', 5, [0.34, 0.24], BLACK, { deep: 0.75, cone: 0.1, lip: SILVER }),
];

/** Two for each car, on no other. */
export const OWN = {
  prius: [design('Эко', 9, [0.17, 0.33], SILVER, { cone: 0.1 }), design('Салхи', 12, [0.1, 0.2], WHITE, { swirl: 0.35, cone: 0.2 })],
  is300: [design('Алтезза', 11, [0.1, 0.09], SILVER, { cone: 0.3 }), design('Дрифт 6', 6, [0.09, 0.08], WHITE, { twin: 0.17, deep: 0.5, lip: SILVER })],
  lc200: [design('Говь', 6, [0.28, 0.24], BLACK, { deep: 0.35, cone: 0.1 }), design('Хаан', 6, [0.13, 0.12], SILVER, { twin: 0.24, cone: 0.2 })],
  lc300: [design('Тал', 8, [0.18, 0.15], BRONZE, { deep: 0.3, cone: 0.1 }), design('Элс', 6, [0.2, 0.11], GREY, { split: 0.3, spread: 0.27, cone: 0.2 })],
  crown: [design('Титэм', 10, [0.07, 0.06], SILVER, { twin: 0.1, cone: 0.25 }), design('Ордон', 20, [0.055, 0.06], SILVER, { deep: 0.4, cone: 0.1, lip: SILVER })],
  supra4: [design('Домог', 5, [0.24, 0.17], SILVER, { swirl: 0.12, cone: 0.3 }), design('Дөрвөлж', 4, [0.13, 0.14], WHITE, { twin: 0.32, deep: 0.45, lip: SILVER })],
  r34: [design('Шөнө', 6, [0.1, 0.09], GREY, { twin: 0.2, cone: 0.35 }), design('Хурд 5', 5, [0.17, 0.11], WHITE, { split: 0.5, spread: 0.24, cone: 0.4 })],
  rx7: [design('Ротор', 3, [0.42, 0.5], GREY, { deep: 0.2, cone: 0.2 }), design('Уул', 7, [0.14, 0.12], BRONZE, { deep: 0.4, cone: 0.25, lip: SILVER })],
  supra: [design('Сум', 5, [0.2, 0.1], BLACK, { split: 0.28, spread: 0.3 }), design('Луу', 9, [0.1, 0.08], RED, { swirl: 0.22, cone: 0.6 })],
  gtr: [design('Токио', 10, [0.12, 0.075], GREY, { split: 0.6, spread: 0.11, cone: 0.55 }), design('Аврага', 7, [0.17, 0.13], BRONZE, { cone: 0.75 })],
  m4: [design('Гурвалжин', 5, [0.1, 0.075], GREY, { split: 0.12, spread: 0.36, cone: 0.6 }), design('Мотор', 10, [0.06, 0.055], GOLD, { twin: 0.12, cone: 0.65 })],
  gt3rs: [design('Тойрог', 6, [0.12, 0.08], BLACK, { split: 0.35, spread: 0.2, cone: 0.6, lock: true }), design('Салаа', 10, [0.1, 0.07], RED, { twin: 0.1, cone: 0.7, lock: true })],
  aventador: [design('Бух', 5, [0.17, 0.09], BLACK, { split: 0.45, spread: 0.33, swirl: 0.14, cone: 0.7, lock: true }), design('Од', 6, [0.3, 0.06], BRONZE, { cone: 0.65, lock: true })],
  laferrari: [design('Гал', 5, [0.11, 0.08], SILVER, { twin: 0.17, swirl: 0.1, cone: 0.7, lock: true }), design('Азарга', 10, [0.09, 0.06], GOLD, { split: 0.5, spread: 0.13, cone: 0.6, lock: true })],
  p1: [design('Нисгэгч', 9, [0.12, 0.06], GREY, { split: 0.65, spread: 0.12, swirl: 0.18, cone: 0.7, lock: true }), design('Цахилгаан', 5, [0.26, 0.12], BLUE, { swirl: 0.32, cone: 0.6, lock: true })],
  veyron: [design('Хан', 16, [0.075, 0.07], SILVER, { cone: 0.3, lock: true }), design('Мөнх', 8, [0.14, 0.09], BLUE, { split: 0.55, spread: 0.15, deep: 0.25, lip: SILVER, lock: true })],
};

/** Option numbers of a tune: 0 as built, 1 and 2 the car's own, then the common ones. */
export const FIRST_COMMON = 3;
export const wheelDesign = (id, number) => (number ? (number < FIRST_COMMON ? OWN[id][number - 1] : COMMON[number - FIRST_COMMON]) : null);

export const HUB = 0.26; // radius of the centre, share of the rim radius
/** The bars of one repeat: at(t) gives { r, side, w, turn } from the hub (t = 0) to the rim (t = 1); side is the distance from the spoke's own line. */
export function bars({ spoke: [w0, w1], split, spread, twin, cross, swirl }) {
  const bar = (from, side, w = (t) => w0 + (w1 - w0) * t, lean = 0) => (t) => { const s = from + (1 - from) * t, r = HUB * 0.8 + (1 - HUB * 0.8) * s; return { r, side: side(s), w: w(s), turn: swirl * s * s + lean * s }; };
  if (cross) return [-1, 1].map((k) => bar(0, () => 0, undefined, k * cross));
  if (twin) return [-1, 1].map((k) => bar(0, () => k * twin / 2));
  if (!split) return [bar(0, () => 0)];
  const arm = (k) => bar(split * 0.85, (s) => { const u = Math.max(0, (s - split * 0.85) / (1 - split * 0.85)); return k * (w0 * 0.22 * (1 - u) + spread * u); }, (s) => w1 + (w0 * 0.55 - w1) * Math.max(0, 1 - (s - split * 0.85) * 3));
  const stem = bar(0, () => 0, () => w0);
  return [(t) => stem(t * split * 1.05), arm(-1), arm(1)];
}

const css = (c) => `rgb(${c.map((x) => Math.round(255 * Math.min(1, x * 1.15) ** (1 / 2.2))).join(' ')})`;
/** The wheel from the side as an SVG picture. */
export function wheelPicture(d) {
  const R = 40, list = bars(d); let path = '';
  for (let i = 0; i < d.n; i++) for (const at of list) {
    const edge = (k) => [0, 0.25, 0.5, 0.75, 1].map((t) => { const { r, side, w, turn } = at(t), a = i / d.n * Math.PI * 2 + turn, x = side + k * w / 2; return `${((r * Math.sin(a) + x * Math.cos(a)) * R).toFixed(1)} ${((x * Math.sin(a) - r * Math.cos(a)) * R).toFixed(1)}`; });
    path += `M${[...edge(-1), ...edge(1).reverse()].join('L')}Z`;
  }
  return `<svg viewBox="-50 -50 100 100" aria-hidden="true"><circle r="49" fill="#17181b"/><circle r="40" fill="#3a3d43"/><circle r="26" fill="#74787e"/><path d="${path}" fill="${css(d.tone)}"/><circle r="${HUB * R}" fill="${css(d.tone)}"/><circle r="40" fill="none" stroke="${css(d.lip ?? d.tone)}" stroke-width="${3 + d.deep * 6}"/><circle r="4" fill="#17181b"/></svg>`;
}
