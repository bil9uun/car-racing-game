// Tuning: what a player can change on a car, and what it does to the figures. No three.js, no DOM; the server uses it too.
// A tune is a flat object: option numbers for the parts, a hex colour or null (as built) for rims and glow. The body colour is separate.
import { CARS } from './specs.js';
import { COMMON } from './wheelDesigns.js';

/** Option names by number; 0 is always the car as built. */
export const LOOKS = {
  finish: { name: 'Будгийн төрөл', options: ['Үйлдвэрийн', 'Матт', 'Сувдан', 'Хром'] },
  stripes: { name: 'Судал', options: ['Байхгүй', 'Хос судал', 'Хажуугийн'] },
  spoiler: { name: 'Спойлер', options: ['Үйлдвэрийн', 'Намхан', 'Спорт', 'GT'] },
  wheels: { name: 'Обуд', options: ['Үйлдвэрийн', 'Өөрийн 1', 'Өөрийн 2', ...COMMON.map((d) => d.name)] }, // see wheelDesign()
  front: { name: 'Урд гупер', options: ['Үйлдвэрийн', 'Спорт', 'Уралдааны'] },
  skirts: { name: 'Хажуугийн босго', options: ['Үйлдвэрийн', 'Спорт', 'Уралдааны'] },
  rear: { name: 'Арын гупер', options: ['Үйлдвэрийн', 'Спорт', 'Уралдааны'] },
  arches: { name: 'Дугуйн хүрээ', options: ['Үйлдвэрийн', 'Өргөн', 'Өргөн, хар'] },
  height: { name: 'Өндөр', options: ['Үйлдвэрийн', 'Нам', 'Маш нам', 'Өндөр'] },
  tint: { name: 'Шилний тон', options: ['Үйлдвэрийн', 'Бараан', 'Хар'] },
};
export const COLOURS = {
  rims: { name: 'Обудны өнгө', options: ['#0b0b0d', '#5a5e62', '#c9ccce', '#efefed', '#b98a3e', '#b0121c', '#1b4fae'] },
  glow: { name: 'Доод гэрэл', options: ['#ff2f6d', '#8a3cff', '#2f7bff', '#19e0ff', '#2bff7a', '#ffd21a', '#ffffff'] },
};
export const UPGRADES = {
  engine: { name: 'Мотор', options: ['Үйлдвэрийн', 'Чип', 'Турбо', 'Уралдааны'] },
  tyres: { name: 'Дугуй', options: ['Үйлдвэрийн', 'Спорт', 'Хагас слик', 'Слик'] },
  weight: { name: 'Жин', options: ['Үйлдвэрийн', 'Хөнгөн', 'Илүү хөнгөн', 'Карбон'] },
  gearbox: { name: 'Хурдны хайрцаг', options: ['Үйлдвэрийн', 'Спорт', 'Уралдааны'] },
};
const NUMBERS = { ...LOOKS, ...UPGRADES };
export const STOCK = Object.freeze({ ...Object.fromEntries(Object.keys(NUMBERS).map((k) => [k, 0])), rims: null, glow: null });

const HEX = /^#[0-9a-f]{6}$/i;
/** A complete tune with only known, valid values; anything else becomes stock. Safe for data from storage or the network. */
export function cleanTune(value) {
  const tune = { ...STOCK };
  if (!value || typeof value !== 'object') return tune;
  for (const k in NUMBERS) if (Number.isInteger(value[k]) && value[k] >= 0 && value[k] < NUMBERS[k].options.length) tune[k] = value[k];
  for (const k in COLOURS) if (typeof value[k] === 'string' && HEX.test(value[k])) tune[k] = value[k].toLowerCase();
  return tune;
}
/** The same upgrades with the look of a stock car: AI rivals get the player's level. */
export const upgradesOf = (tune) => { const t = cleanTune(tune), out = { ...STOCK }; for (const k in UPGRADES) out[k] = t[k]; return out; };
export const upgradeKey = (tune) => { const t = cleanTune(tune); return Object.keys(UPGRADES).map((k) => t[k]).join(''); };

/** What the upgrades multiply. */
export function effects(tune) {
  const t = cleanTune(tune), power = [1, 1.1, 1.22, 1.35][t.engine];
  return { power, grip: [1, 1.04, 1.08, 1.12][t.tyres], mass: [1, 0.96, 0.92, 0.88][t.weight], shift: [1, 0.65, 0.35][t.gearbox], top: power ** (1 / 3) };
}
/** CARS[id] with the upgrades worked in. 0-100 is an estimate from power, weight and grip. */
export function tunedSpec(id, tune) {
  const spec = CARS[id], e = effects(tune);
  if (upgradeKey(tune) === '0000') return spec;
  // A quick rear-wheel-drive car is limited by its tyres, a slow or all-wheel-drive one by its engine. Fitted to the physics, see tests/tuning.test.js.
  const t0 = spec.zeroTo100, rear = spec.drive === 'RWD', engine = rear ? Math.min(0.85, Math.max(0, (t0 - 2.9) / 5)) : Math.min(0.9, 0.55 + (t0 - 2.5) / 10), tyre = rear ? 1 - engine : 0.2;
  return {
    ...spec, powerPs: Math.round(spec.powerPs * e.power), torqueNm: Math.round(spec.torqueNm * e.power), mass: Math.round(spec.mass * e.mass),
    topSpeed: Math.round(spec.topSpeed * e.top), zeroTo100: +(t0 * (e.mass / e.power) ** engine / e.grip ** tyre).toFixed(1),
    finalDrive: spec.finalDrive / e.top, // longer gearing, so the extra top speed is within the rev range
  };
}
