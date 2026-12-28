// Drift score of the player. No three.js, no DOM.
// A chain collects points for metres driven sideways along the track. It is banked shortly after the slide ends, and lost with
// a hit, off the road or at a stop. The longer the chain and the more drifts it links, the higher its multiplier.
const MIN_ANGLE = 0.2, LINK = 1.2, SHOW = 1.8; // rad; s to link the next drift; s the outcome stays on screen
const PER_METRE = 10, STEP_UP = 60, MOST = 5; // points per metre and rad; metres of drift per multiplier step

export const newDrift = () => ({
  total: 0, best: 0, // banked: everything, the best chain
  points: 0, multiplier: 1, metres: 0, // the running chain
  sliding: false, angle: 0, link: 0, // link: 1..0, time left to link the next drift
  outcome: '', outcomePoints: 0, outcomeLeft: 0, // 'banked' | 'lost'
});

function end(d, outcome) {
  const points = Math.round(d.points * d.multiplier);
  if (points >= 50 || outcome === 'banked') { d.outcome = outcome; d.outcomePoints = points; d.outcomeLeft = SHOW; }
  if (outcome === 'banked') { d.total += points; d.best = Math.max(d.best, points); }
  Object.assign(d, { points: 0, multiplier: 1, metres: 0, sliding: false, link: 0 });
}

/** Banks what is still running, at the finish line. */
export function closeDrift(d) { if (d.points >= 1) end(d, 'banked'); else d.sliding = false; }

export function updateDrift(d, v, dt) {
  d.outcomeLeft = Math.max(0, d.outcomeLeft - dt);
  const forward = v.vx * v.frame.tx + v.vz * v.frame.tz; // along the track, so circles on the spot earn nothing
  const off = v.wheels[2].surface === 'grass' && v.wheels[3].surface === 'grass';
  d.angle = Math.abs(v.drift);
  d.sliding = !!v.driftDir && d.angle > MIN_ANGLE && forward > 5 && !off;
  if (d.points > 0 && (v.impact > 3 || off || Math.abs(v.speed) < 4)) { end(d, 'lost'); return; }
  if (d.sliding) {
    const metres = forward * dt;
    if (d.link < 1 && d.points > 0 && d.link > 0) d.metres = Math.min(d.metres + STEP_UP / 2, STEP_UP * MOST); // a linked drift: half a step at once
    d.metres += metres; d.points += metres * d.angle * PER_METRE; d.link = 1;
    d.multiplier = Math.min(MOST, 1 + Math.floor(d.metres / STEP_UP));
  } else if (d.points > 0 && (d.link -= dt / LINK) <= 0) end(d, 'banked');
}
