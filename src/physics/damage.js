// Damage from collisions: eight zones round the body, each 0 (whole) to 1 (crushed). No three.js.
// Zone i lies at i * 45 degrees from the nose towards the left: nose, front left, left, rear left, tail, rear right, right, front right.
const ZONES = 8, HARMLESS = 3, CRUSHING = 24; // m/s of speed change: nothing below, a zone is gone at HARMLESS + CRUSHING
const POWER_LOSS = 0.35;

export const whole = () => new Array(ZONES).fill(0);

/** A hit at world point (px, pz) that changed the speed of the car by dv m/s. */
export function hurt(v, px, pz, dv) {
  if (!v.damage || dv <= HARMLESS) return;
  const dx = px - v.x, dz = pz - v.z, sh = Math.sin(v.heading), ch = Math.cos(v.heading);
  const at = (Math.atan2((dx * ch - dz * sh) / v.spec.width, (dx * sh + dz * ch) / v.spec.length) / (Math.PI / 4) + ZONES) % ZONES;
  const i = Math.floor(at), share = at - i, amount = (dv - HARMLESS) / CRUSHING;
  for (const [k, part] of [[i % ZONES, 1 - share], [(i + 1) % ZONES, share]]) v.damage[k] = Math.min(1, v.damage[k] + amount * part);
}

/** How badly the front is crushed, 0..1. */
export const frontDamage = (d) => Math.min(1, (d[0] + d[1] + d[7]) / 2);
/** Share of the engine power that is left: a wreck still reaches the finish. */
export const powerLeft = (d) => 1 - POWER_LOSS * frontDamage(d);
/** Whole car, 0..1, for the display. */
export const totalDamage = (d) => Math.min(1, d.reduce((a, b) => a + b, 0) / 4);

/** All zones in one integer below 2^32, in steps of 1/15. */
export const packDamage = (d) => d.reduce((n, x) => n * 16 + Math.round(x * 15), 0);
export const unpackDamage = (n) => whole().map((_, i) => (Math.floor(n / 16 ** (ZONES - 1 - i)) % 16) / 15);
