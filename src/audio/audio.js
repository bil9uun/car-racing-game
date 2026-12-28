// Synthesised race audio (WebAudio only, no samples).
// Engines are periodic waves at the engine CYCLE frequency (rpm / 120), so harmonic k = "k pulses per
// two crank turns" and harmonic = cylinder count is the firing frequency. Half orders give each engine its character.

const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const num = (v, d = 0) => (Number.isFinite(v) ? v : d);

/** on/off: {harmonic: amplitude} under load / overrun. formants: [freq, Q, dB]. bright: low-pass range in Hz. */
const PROFILES = {
  gtr: { // 3.8 V6 twin turbo: uneven bank pulses give a hard, raspy bark
    on: { 1: .05, 2: .06, 3: .42, 6: 1, 9: .5, 12: .55, 15: .3, 18: .36, 21: .18, 24: .2, 30: .13, 36: .08 },
    off: { 1: .12, 2: .14, 3: .5, 5: .1, 6: 1, 7: .1, 9: .3, 12: .22, 18: .08 },
    formants: [[190, 1.1, 5], [720, 1.4, 5]], bright: [900, 5200], drive: 1.6, intake: .5,
    turbo: { gain: .05, f0: 2600, f1: 8200, hiss: .12, spool: 2.6, bov: .5 }, crackle: .8, level: 1,
  },
  supra: { // 3.0 inline six single turbo: very even firing, smooth and warm
    on: { 1: .02, 3: .1, 6: 1, 9: .1, 12: .6, 18: .34, 24: .2, 30: .1, 36: .06 },
    off: { 1: .06, 3: .2, 6: 1, 9: .1, 12: .25, 18: .08 },
    formants: [[150, 1, 5], [480, 1.2, 4]], bright: [750, 3900], drive: 1.2, intake: .35,
    turbo: { gain: .04, f0: 2200, f1: 6800, hiss: .1, spool: 2, bov: .7 }, crackle: 1, level: 1,
  },
  aventador: { // 6.5 V12 naturally aspirated: two sixes, dense upper harmonics, screams to 8000+
    on: { 1: .02, 3: .1, 6: .5, 9: .08, 12: 1, 18: .34, 24: .62, 30: .16, 36: .4, 48: .24, 60: .12, 72: .06 },
    off: { 1: .08, 3: .2, 6: .55, 9: .12, 12: 1, 18: .2, 24: .3, 36: .1 },
    formants: [[380, 1, 4], [1350, 1.3, 6]], bright: [1100, 7500], drive: 1.5, intake: .7,
    turbo: null, crackle: 1, level: .95,
  },
  veyron: { // 8.0 W16 quad turbo: deep, thick pulse train under a loud rush of air
    on: { 1: .06, 2: .1, 4: .34, 8: .62, 12: .2, 16: 1, 20: .12, 24: .26, 32: .42, 40: .1, 48: .2, 64: .1 },
    off: { 1: .1, 2: .16, 4: .4, 8: .62, 12: .2, 16: 1, 24: .14, 32: .14 },
    formants: [[110, .9, 6], [420, 1.1, 4]], bright: [650, 3600], drive: 1.7, intake: .8,
    turbo: { gain: .045, f0: 1700, f1: 5600, hiss: .3, spool: 1.5, bov: 1 }, crackle: .35, level: 1.05,
  },
  crown: { // 3.5 V6 naturally aspirated road car: refined, quiet, a little growl from the intake
    on: { 1: .02, 3: .2, 6: 1, 9: .22, 12: .42, 15: .1, 18: .2, 24: .1, 30: .05 },
    off: { 1: .05, 3: .25, 6: 1, 9: .12, 12: .16 },
    formants: [[170, 1, 4], [620, 1.2, 4]], bright: [600, 3600], drive: 1.1, intake: .4,
    turbo: null, crackle: .1, level: .85,
  },
  supra4: { // 3.0 inline six twin turbo: smooth, deep, strong whistle and a loud blow-off
    on: { 1: .02, 3: .14, 6: 1, 9: .12, 12: .72, 18: .4, 24: .26, 30: .13, 36: .08 },
    off: { 1: .06, 3: .22, 6: 1, 9: .1, 12: .3, 18: .1 },
    formants: [[130, 1, 6], [560, 1.2, 5]], bright: [750, 4300], drive: 1.4, intake: .45,
    turbo: { gain: .055, f0: 2000, f1: 7200, hiss: .14, spool: 1.5, bov: .95 }, crackle: .8, level: 1,
  },
  r34: { // 2.6 inline six twin turbo: higher and more metallic, revs to 8000
    on: { 1: .02, 3: .18, 6: 1, 9: .24, 12: .6, 15: .12, 18: .5, 24: .34, 30: .2, 36: .13, 48: .06 },
    off: { 1: .07, 3: .26, 6: 1, 9: .16, 12: .3, 18: .14 },
    formants: [[210, 1.1, 4], [980, 1.5, 6]], bright: [850, 5600], drive: 1.5, intake: .5,
    turbo: { gain: .05, f0: 2700, f1: 8600, hiss: .13, spool: 2.1, bov: .8 }, crackle: .9, level: 1,
  },
  rx7: { // twin rotor: 4 pulses per cycle (one per rotor and shaft turn), hollow buzz with strong odd multiples, lumpy off the throttle
    on: { 1: .04, 2: .16, 4: 1, 6: .1, 8: .4, 12: .62, 16: .26, 20: .44, 28: .3, 36: .18, 44: .1, 52: .06 },
    off: { 1: .2, 2: .42, 3: .14, 4: 1, 6: .2, 8: .3, 12: .3, 20: .12 },
    formants: [[260, 1.2, 4], [1150, 1.6, 6]], bright: [1000, 6400], drive: 1.9, intake: .45,
    turbo: { gain: .05, f0: 2500, f1: 8000, hiss: .13, spool: 1.9, bov: .8 }, crackle: 1, level: 1,
  },
  m4: { // 3.0 inline six twin turbo with a sports exhaust: even firing, hard and raspy on top
    on: { 1: .02, 3: .16, 6: 1, 9: .3, 12: .7, 15: .14, 18: .46, 24: .32, 30: .2, 36: .12, 48: .05 },
    off: { 1: .08, 3: .3, 6: 1, 9: .2, 12: .34, 18: .16 },
    formants: [[180, 1.1, 5], [840, 1.4, 6]], bright: [850, 5000], drive: 1.8, intake: .45,
    turbo: { gain: .035, f0: 2600, f1: 7800, hiss: .11, spool: 2.8, bov: .35 }, crackle: 1, level: 1,
  },
  gt3rs: { // 4.0 flat six naturally aspirated: two banks of three, metallic howl to 9000
    on: { 1: .03, 3: .5, 6: 1, 9: .34, 12: .7, 15: .2, 18: .52, 24: .42, 30: .26, 36: .2, 48: .1 },
    off: { 1: .1, 2: .08, 3: .5, 6: 1, 9: .26, 12: .4, 18: .16 },
    formants: [[330, 1.1, 4], [1250, 1.5, 7]], bright: [1100, 7800], drive: 1.6, intake: .75,
    turbo: null, crackle: .7, level: 1,
  },
  laferrari: { // 6.3 V12 naturally aspirated with an electric motor: the brightest V12, 9250 rpm
    on: { 1: .02, 3: .06, 6: .36, 9: .05, 12: 1, 18: .24, 24: .74, 30: .1, 36: .5, 48: .34, 60: .18, 72: .1 },
    off: { 1: .06, 3: .14, 6: .42, 9: .08, 12: 1, 18: .16, 24: .36, 36: .14 },
    formants: [[460, 1, 4], [1750, 1.4, 7]], bright: [1300, 8800], drive: 1.4, intake: .75,
    turbo: null, crackle: .8, level: .95,
  },
  p1: { // 3.8 flat-plane V8 twin turbo hybrid: hard even pulses under a very loud rush of boost
    on: { 1: .03, 2: .08, 4: .4, 8: 1, 12: .3, 16: .56, 20: .1, 24: .34, 32: .24, 40: .12, 48: .07 },
    off: { 1: .1, 2: .14, 4: .46, 8: 1, 12: .22, 16: .28, 24: .1 },
    formants: [[160, 1, 5], [680, 1.3, 5]], bright: [850, 5200], drive: 1.8, intake: .6,
    turbo: { gain: .06, f0: 2300, f1: 8400, hiss: .26, spool: 2.4, bov: 1 }, crackle: .8, level: 1,
  },
  prius: { // 1.8 inline four hybrid: thin, even drone with an electric whine on top
    on: { 1: .02, 2: .08, 4: 1, 6: .06, 8: .5, 12: .22, 16: .12, 24: .05, 44: .05 },
    off: { 1: .04, 2: .1, 4: 1, 8: .22, 12: .08, 44: .05 },
    formants: [[190, 1, 4], [700, 1.2, 3]], bright: [500, 2800], drive: 1, intake: .25,
    turbo: null, crackle: 0, level: .7,
  },
  is300: { // 3.0 inline six naturally aspirated (2JZ-GE): even, silky, brighter towards the top
    on: { 1: .02, 3: .1, 6: 1, 9: .1, 12: .56, 18: .32, 24: .18, 30: .08 },
    off: { 1: .05, 3: .2, 6: 1, 9: .08, 12: .22, 18: .07 },
    formants: [[160, 1, 5], [640, 1.2, 5]], bright: [700, 4200], drive: 1.2, intake: .5,
    turbo: null, crackle: .2, level: .92,
  },
  lc200: { // 4.6 cross-plane V8: soft, deep burble
    on: { 1: .06, 2: .12, 3: .16, 4: .34, 5: .14, 8: 1, 12: .3, 16: .4, 20: .1, 24: .18, 32: .08 },
    off: { 1: .1, 2: .16, 3: .2, 4: .4, 5: .16, 8: 1, 12: .18, 16: .18 },
    formants: [[120, 1, 6], [430, 1.1, 4]], bright: [550, 3200], drive: 1.4, intake: .4,
    turbo: null, crackle: .1, level: .95,
  },
  lc300: { // 3.5 V6 twin turbo: deep and muffled, whistle under load
    on: { 1: .03, 3: .26, 6: 1, 9: .24, 12: .44, 15: .1, 18: .2, 24: .1, 30: .05 },
    off: { 1: .06, 3: .3, 6: 1, 9: .14, 12: .16 },
    formants: [[130, 1, 6], [500, 1.2, 4]], bright: [550, 3400], drive: 1.3, intake: .4,
    turbo: { gain: .035, f0: 1900, f1: 6200, hiss: .12, spool: 1.9, bov: .3 }, crackle: .05, level: .92,
  },
};

function makeWave(ctx, harmonics) {
  const n = 80, re = new Float32Array(n), im = new Float32Array(n);
  let sum = 0;
  for (const [k, a] of Object.entries(harmonics)) {
    const ph = k * k * 2.399; // spread phases: lower crest factor, less buzz
    re[k] = a * Math.cos(ph); im[k] = a * Math.sin(ph); sum += a * a;
  }
  const g = .5 / Math.sqrt(sum); // equal power for every engine
  for (let i = 0; i < n; i++) { re[i] *= g; im[i] *= g; }
  return ctx.createPeriodicWave(re, im, { disableNormalization: true });
}

function curve(fn) {
  const c = new Float32Array(2049);
  for (let i = 0; i < c.length; i++) c[i] = fn(i / 1024 - 1);
  return c;
}

export function createAudio(context) {
  let ctx = context || null, G = null; // G: shared graph, built on first use
  let volume = .8, player = null, playerCar = null, squealPhase = 0;
  const others = new Map(); // vehicle -> engine voice

  const set = (param, v, tau = .03) => { if (Number.isFinite(v)) param.setTargetAtTime(v, ctx.currentTime, tau); };
  const gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
  const filter = (type, f, q, to, db = 0) => {
    const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.gain.value = db;
    if (to) b.connect(to); return b;
  };

  function build() {
    if (G) return true;
    if (!ctx) {
      const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC({ latencyHint: 'interactive' });
    }
    G = { waves: {} };
    // buses -> compressor -> trim -> soft clip (linear below 0.8) -> volume -> out
    G.master = gain(volume, ctx.destination);
    const clip = ctx.createWaveShaper();
    clip.curve = curve((x) => { const a = Math.abs(x); return a < .8 ? x : Math.sign(x) * (.8 + .17 * Math.tanh((a - .8) / .17)); });
    clip.connect(G.master);
    G.trim = gain(.8, clip); // compensates the compressor's automatic make-up gain
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.knee.value = 12; comp.ratio.value = 6; comp.attack.value = .004; comp.release.value = .16;
    comp.connect(G.trim);
    G.bus = gain(1, comp);
    G.world = gain(0, G.bus); // everything that is silent without a car

    const len = ctx.sampleRate * 3, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    G.noiseBuf = buf;
    G.noise = ctx.createBufferSource(); G.noise.buffer = buf; G.noise.loop = true; G.noise.start();

    const noiseLayer = (type, f, q, to = G.world) => { const g = gain(0, to), b = filter(type, f, q, g); G.noise.connect(b); return { g: g.gain, f: b.frequency }; };
    G.windLow = noiseLayer('lowpass', 300, .3);
    G.windHigh = noiseLayer('bandpass', 1500, .5);
    G.road = noiseLayer('lowpass', 160, .7);
    G.grass = noiseLayer('bandpass', 420, .6);
    // kerb: rumble gated by the ridge frequency
    G.kerbGate = gain(0, G.world); G.kerb = noiseLayer('lowpass', 420, .8, G.kerbGate);
    G.kerbOsc = ctx.createOscillator(); G.kerbOsc.type = 'triangle'; G.kerbOsc.frequency.value = 40; G.kerbOsc.connect(G.kerbGate.gain); G.kerbOsc.start();
    // tyres: a few narrow resonances of noise plus a soft tone; the low-pass keeps it from being shrill
    const soft = filter('lowpass', 2600, .3, G.world);
    G.squeal = [760, 1130, 1690].map((f) => ({ base: f, ...noiseLayer('bandpass', f, 16, soft) }));
    G.scrub = noiseLayer('bandpass', 620, .7);
    return true;
  }

  const wavesFor = (id) => (G.waves[id] ??= { on: makeWave(ctx, PROFILES[id].on), off: makeWave(ctx, PROFILES[id].off) });

  function createEngine(id, isPlayer) {
    const p = PROFILES[id] || PROFILES.gtr, w = wavesFor(PROFILES[id] ? id : 'gtr'), sources = [];
    const osc = (wave, detune) => {
      const o = ctx.createOscillator(); if (wave) o.setPeriodicWave(wave); o.frequency.value = 8; o.detune.value = detune;
      o.start(); sources.push(o); return o;
    };
    const pan = ctx.createStereoPanner(); pan.connect(G.world);
    const out = gain(0, pan), tone = filter('lowpass', 1200, .5, out);
    let head = tone;
    for (const [f, q, db] of p.formants) head = filter('peaking', f, q, head, db);
    const shaper = ctx.createWaveShaper(); shaper.curve = curve((x) => Math.tanh(x * p.drive) / p.drive); shaper.connect(head);
    const on = gain(0, shaper), off = gain(0, shaper);
    const oscs = [osc(w.on, 0), osc(w.off, 0)];
    oscs[0].connect(on); oscs[1].connect(off);
    // slow random pitch wander, so a held rpm does not sound like an organ
    const wander = gain(isPlayer ? 260 : 160), slow = filter('lowpass', 7, .5, wander); G.noise.connect(slow);
    for (const o of oscs) wander.connect(o.detune);
    // intake/exhaust noise, amplitude-modulated by the engine pulses
    const intake = gain(0, out), intakeBand = filter('bandpass', 500, .7, intake), pulse = gain(0, intake.gain);
    G.noise.connect(intakeBand); shaper.connect(pulse);
    const v = { id, p, boost: 0, lastThrottle: 0, crackle: 0, cut: 1, pan, out };
    if (isPlayer) {
      if (p.turbo) {
        v.whistle = osc(null, 0); v.whistleGain = gain(0, G.world); v.whistle.connect(v.whistleGain);
        v.hissGain = gain(0, G.world); v.hiss = filter('bandpass', 3000, 2.5, v.hissGain); G.noise.connect(v.hiss);
      }
    }

    v.update = (car, { level, dt, doppler = 1, panTo = 0, muffled = false }) => {
      const spec = car.spec, idle = num(spec?.idleRpm, 850), red = num(spec?.redlineRpm, 7000);
      const rpm = clamp(num(car.rpm, idle), idle * .6, red * 1.05), r = clamp((rpm - idle) / (red - idle));
      const thr = clamp(num(car.throttle)), load = car.shifting ? 0 : thr;
      v.load = num(v.load) + (load - num(v.load)) * Math.min(1, dt * 18);
      const f = (rpm / 120) * doppler;
      for (const o of oscs) set(o.frequency, f, .018);
      set(on.gain, .15 + .85 * v.load, .02); set(off.gain, (1 - v.load) * .75, .02);
      const bright = p.bright[0] + (p.bright[1] - p.bright[0]) * (.12 + .88 * r) * (.35 + .65 * v.load);
      set(tone.frequency, bright * (muffled ? .55 : 1), .03);
      const loud = p.level * (.3 + .7 * Math.pow(r, .8)) * (.5 + .5 * v.load) * (car.shifting ? .45 : 1);
      set(out.gain, loud * level, .02);
      set(pan.pan, clamp(panTo, -1, 1), .05);
      set(intakeBand.frequency, 350 + 1500 * r, .05);
      const air = p.intake * (.06 + .5 * v.load * (.3 + .7 * r)) * (muffled ? 1.3 : 1);
      set(intake.gain, air * .35, .03); set(pulse.gain, air * 1.3, .03);
      if (!isPlayer) return;

      const lifted = v.lastThrottle > .5 && thr < .2;
      if (p.turbo) {
        const target = thr * clamp((r - .08) * 2.6);
        v.boost += (target - v.boost) * Math.min(1, dt * (target > v.boost ? p.turbo.spool : 3.5));
        const b = v.boost, t = p.turbo;
        set(v.whistle.frequency, t.f0 + (t.f1 - t.f0) * b, .06); set(v.whistleGain.gain, t.gain * b * b * level, .05);
        set(v.hiss.frequency, 1400 + 2600 * b, .06); set(v.hissGain.gain, t.hiss * b * b * level * (.4 + .6 * thr), .05);
        if (lifted && b > .35) { burst({ type: 'bandpass', f: 2600, f2: 900, q: 1.1, peak: t.bov * .42 * b * level, attack: .015, decay: .34 }); v.boost *= .3; }
      }
      if (lifted && r > .45) v.crackle = .35 + .75 * r; // seconds of overrun pops
      if (thr > .3) v.crackle = 0;
      if (v.crackle > 0) {
        v.crackle -= dt;
        if (Math.random() < dt * 24 * p.crackle) {
          burst({ type: 'bandpass', f: 260 + Math.random() * 700, q: 1, peak: (.25 + Math.random() * .5) * p.crackle * level, attack: .001, decay: .03 + Math.random() * .04 });
        }
      }
      v.lastThrottle += (thr - v.lastThrottle) * (thr > v.lastThrottle ? 1 : Math.min(1, dt * 12)); // tolerant of analogue lifts
      if (lifted) v.lastThrottle = 0;
    };

    v.dispose = () => {
      set(out.gain, 0, .04);
      for (const g of [v.whistleGain, v.hissGain]) if (g) set(g.gain, 0, .04);
      const nodes = [pan, out, slow, intakeBand, wander, v.whistleGain, v.hiss, v.hissGain];
      sources.at(-1).onended = () => { for (const n of [slow, intakeBand, v.hiss]) if (n) G.noise.disconnect(n); for (const n of nodes) n?.disconnect(); };
      for (const s of sources) s.stop(ctx.currentTime + .3);
    };
    return v;
  }

  /** One-shot filtered noise. */
  function burst({ type, f, f2 = f, q, peak, attack, decay, pan = 0 }) {
    if (!(peak > .001)) return;
    const t = ctx.currentTime, s = ctx.createBufferSource(), p = ctx.createStereoPanner(), g = gain(0, p), b = filter(type, f, q, g);
    p.pan.value = clamp(num(pan), -1, 1); p.connect(G.bus);
    s.buffer = G.noiseBuf; s.connect(b);
    b.frequency.setValueAtTime(f, t); b.frequency.exponentialRampToValueAtTime(f2, t + attack + decay);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + attack); g.gain.setTargetAtTime(0, t + attack, decay / 3);
    s.onended = () => p.disconnect();
    s.start(t, Math.random() * 2, attack + decay * 2.5);
  }

  function tone(freq, freq2, peak, attack, decay, type = 'sine') {
    const t = ctx.currentTime, o = ctx.createOscillator(), g = gain(0, G.bus);
    o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(freq2, t + decay);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + attack); g.gain.setTargetAtTime(0, t + decay * .6, decay * .15);
    o.connect(g); o.onended = () => g.disconnect(); o.start(t); o.stop(t + decay * 1.8);
  }

  function updateSurfaces(car, dt, inside) {
    const speed = Math.abs(num(car.speed)), sp = clamp(speed / 90), wheels = car.wheels || [];
    set(G.windLow.g, sp * sp * (inside ? .5 : .75), .1); set(G.windLow.f, 180 + 500 * sp, .1);
    set(G.windHigh.g, sp * sp * sp * (inside ? .1 : .2), .1); set(G.windHigh.f, 900 + 1300 * sp, .1);
    let slip = 0, grass = 0, kerb = 0;
    for (const w of wheels) {
      const sf = w.surface || 'asphalt';
      if (sf === 'grass') grass += .25; else if (sf === 'kerb') kerb += .25;
      if (sf !== 'grass') slip = Math.max(slip, num(w.slip));
    }
    const moving = clamp(speed / 8), sq = clamp((slip - .92) / .7) * clamp(speed / 6);
    squealPhase += dt;
    G.squeal.forEach((s, i) => {
      set(s.g, sq * [2, 1.5, .6][i], .05);
      set(s.f, s.base * (.9 + .16 * sq + .03 * Math.sin(squealPhase * (7 + i * 3))), .04);
    });
    set(G.scrub.g, clamp((slip - .75) / .9) * moving * .2, .05);
    set(G.road.g, clamp(speed / 60) * .55 * (1 - grass), .08); set(G.road.f, 90 + 130 * sp, .1);
    set(G.grass.g, grass * moving * (.25 + .35 * sp), .05);
    set(G.kerbOsc.frequency, clamp(speed / .7, 8, 90), .03);
    set(G.kerb.g, kerb > 0 ? moving * (.6 + kerb) : 0, .02); set(G.kerbGate.gain, kerb > 0 ? .6 : 0, .02);
  }

  function updateOthers(race, me, dt) {
    const near = [];
    for (const e of race?.entries || []) {
      const v = e.vehicle; if (e.isPlayer || v === me) continue; // me may be an interpolated copy
      const dx = v.x - me.x, dz = v.z - me.z, d = Math.hypot(dx, dz);
      if (d < 140) near.push({ v, dx, dz, d, key: others.has(v) ? d * .85 : d }); // hysteresis
    }
    near.sort((a, b) => a.key - b.key); near.length = Math.min(near.length, 3);
    for (const [v, voice] of others) if (!near.some((n) => n.v === v)) { voice.dispose(); others.delete(v); }
    const lx = Math.cos(me.heading), lz = -Math.sin(me.heading); // left vector
    for (const { v, dx, dz, d } of near) {
      if (!others.has(v)) others.set(v, createEngine(v.id, false));
      const closing = d > 1 ? -((v.vx - me.vx) * dx + (v.vz - me.vz) * dz) / d : 0;
      others.get(v).update(v, {
        dt, level: .5 * clamp(1 - d / 140) / (1 + d / 14), doppler: clamp(1 + num(closing) / 343, .75, 1.3),
        panTo: -(dx * lx + dz * lz) / (d + 4) * .85,
      });
    }
  }

  return {
    /** Call from a user gesture. */
    resume() { if (build() && ctx.state === 'suspended') return ctx.resume(); },
    update(race, vehicle, cameraMode, dt) {
      if (!G) return; // nothing is audible before resume()
      dt = clamp(num(dt), 0, .1);
      set(G.world.gain, vehicle ? 1 : 0, .08);
      if (playerCar !== vehicle?.id) { player?.dispose(); playerCar = vehicle?.id; player = vehicle ? createEngine(vehicle.id, true) : null; }
      if (!vehicle) { for (const v of others.values()) v.dispose(); others.clear(); return; }
      const inside = cameraMode === 'cockpit';
      player.update(vehicle, { level: cameraMode === 'far' ? .5 : .62, dt, muffled: inside });
      updateSurfaces(vehicle, dt, inside);
      updateOthers(race, vehicle, dt);
    },
    event(e) {
      if (!G) return;
      if (e.type === 'count') tone(520, 520, .3, .008, .22, 'triangle');
      else if (e.type === 'go') tone(1040, 1040, .34, .008, .6, 'triangle');
      if (!e.entry?.isPlayer) return;
      if (e.type === 'hit') {
        const k = clamp(num(e.value) / 14);
        if (k < .03) return;
        tone(95, 38, .25 + .5 * k, .003, .16 + .12 * k);
        burst({ type: 'lowpass', f: 1500 + 1800 * k, f2: 220, q: .6, peak: .2 + .6 * k, attack: .002, decay: .14 + .2 * k });
      } else if (e.type === 'shift') burst({ type: 'bandpass', f: 1100, f2: 500, q: 1.5, peak: .12, attack: .002, decay: .05 });
      else if (e.type === 'lap') tone(780, 780, .14, .01, .2);
      else if (e.type === 'finalLap') { tone(780, 780, .14, .01, .3); tone(1170, 1170, .1, .01, .3); }
      else if (e.type === 'finish') { tone(520, 520, .14, .01, .8); tone(780, 780, .12, .01, .8); tone(1040, 1040, .1, .01, .8); }
    },
    setVolume(v) { volume = clamp(num(v)); if (G) set(G.master.gain, volume, .03); },
    setPaused(p) { if (G) return p ? ctx.suspend() : ctx.resume(); },
    /** Node just before the soft clip, for level checks in tests. */
    get preClip() { return G?.trim; },
  };
}
