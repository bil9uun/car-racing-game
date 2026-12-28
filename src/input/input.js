// Keyboard, gamepad and touch -> the contract's Input object.
const HELD = {
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right', Space: 'handbrake',
};
const EDGE = { KeyE: 'shiftUp', KeyQ: 'shiftDown', KeyR: 'reset', KeyC: 'camera', Escape: 'pause' };
// Standard mapping: 3 = Y, 4 = LB, 5 = RB, 8 = Back, 9 = Start
const PAD_EDGE = { 5: 'shiftUp', 4: 'shiftDown', 3: 'camera', 8: 'reset', 9: 'pause' };
const EDGES = Object.values(EDGE);
const DEAD = 0.12;
const EDGE_TTL = 500; // ms: presses made while nobody reads (menus) do not fire later

export function createInput(target = window) {
  const keys = new Set(), touch = new Set();
  const latched = {}, padWas = {};
  const latch = (name) => { latched[name] = performance.now(); };

  const inForm = (e) => /^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(e.target?.tagName || '');
  function down(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    // e.code, not e.key: WASD must work on a Cyrillic layout.
    if (HELD[e.code]) {
      // A focused menu control keeps its own arrow/space behaviour, but the key still counts for driving.
      if ((e.code === 'Space' || e.code.startsWith('Arrow')) && !inForm(e)) e.preventDefault();
      keys.add(e.code);
    }
    if (EDGE[e.code] && !e.repeat) latch(EDGE[e.code]);
  }
  // macOS drops the keyup of keys released while Cmd is held.
  const up = (e) => { if (e.key === 'Meta') keys.clear(); else keys.delete(e.code); };
  const release = () => { keys.clear(); touch.clear(); };
  target.addEventListener('keydown', down);
  target.addEventListener('keyup', up);
  target.addEventListener('blur', release);

  const overlay = globalThis.matchMedia?.('(pointer: coarse)').matches ? createTouch(touch, latch) : null;
  let lastRead = 0, watch = 0, active = true;
  // The overlay is only visible while the game is reading input, so it never covers the menus.
  if (overlay) watch = setInterval(() => { overlay.hidden = !active || performance.now() - lastRead > 400; if (overlay.hidden) touch.clear(); }, 200);

  function read() {
    const now = performance.now();
    lastRead = now;
    if (overlay?.hidden && active) overlay.hidden = false;
    const held = (name) => {
      for (const code of keys) if (HELD[code] === name) return true;
      return touch.has(name);
    };
    const out = {
      throttle: held('up') ? 1 : 0, brake: held('down') ? 1 : 0,
      steer: (held('right') ? 1 : 0) - (held('left') ? 1 : 0),
      handbrake: held('handbrake'),
    };
    const pads = navigator.getGamepads?.();
    const pad = pads && Array.prototype.find.call(pads, (p) => p && p.connected !== false && p.mapping === 'standard');
    if (pad) {
      const stick = pad.axes[0] || 0, mag = Math.abs(stick);
      if (mag > DEAD) {
        const value = Math.min(1, (mag - DEAD) / (1 - DEAD));
        out.steer = Math.sign(stick) * value ** 1.4; // finer control around the centre
      }
      const button = (i) => pad.buttons[i]?.value || (pad.buttons[i]?.pressed ? 1 : 0);
      const trigger = (i) => { const x = button(i); return x < 0.04 ? 0 : x; };
      out.throttle = Math.max(out.throttle, trigger(7));
      out.brake = Math.max(out.brake, trigger(6));
      out.handbrake = out.handbrake || button(0) > 0.5 || button(1) > 0.5;
      for (const i in PAD_EDGE) {
        const on = button(i) > 0.5;
        if (on && !padWas[i]) latch(PAD_EDGE[i]);
        padWas[i] = on;
      }
    }
    for (const name of EDGES) {
      out[name] = name in latched && now - latched[name] < EDGE_TTL;
      delete latched[name];
    }
    return out;
  }

  return {
    read,
    /** false while a menu is up (pause, results): hides the touch overlay and drops held keys. */
    setActive(on) {
      active = on;
      if (on) document.activeElement?.blur?.(); // so Space does not press the button that started the race
      else release();
      if (overlay && !on) overlay.hidden = true;
    },
    dispose() {
      target.removeEventListener('keydown', down);
      target.removeEventListener('keyup', up);
      target.removeEventListener('blur', release);
      clearInterval(watch);
      overlay?.remove();
    },
  };
}

function createTouch(touch, latch) {
  const root = document.createElement('div');
  root.className = 'touch-controls';
  root.hidden = true;
  root.innerHTML = `<style>
    .touch-controls{position:fixed;inset:0;z-index:20;pointer-events:none;font:600 15px system-ui,sans-serif;
      --pad:max(18px,env(safe-area-inset-left));user-select:none;-webkit-user-select:none}
    .touch-controls[hidden]{display:none}
    .touch-controls button{position:absolute;pointer-events:auto;touch-action:none;color:#fff;font:inherit;
      background:rgba(14,20,30,.36);border:1.5px solid rgba(255,255,255,.55);border-radius:999px;
      -webkit-tap-highlight-color:transparent;backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);padding:0}
    .touch-controls button.on{background:rgba(255,120,170,.6)}
    .touch-controls [data-k=left],.touch-controls [data-k=right]{bottom:28px;width:92px;height:92px;font-size:34px}
    .touch-controls [data-k=left]{left:var(--pad)}.touch-controls [data-k=right]{left:calc(var(--pad) + 108px)}
    .touch-controls [data-k=up]{right:var(--pad);bottom:28px;width:104px;height:140px;border-radius:30px}
    .touch-controls [data-k=down]{right:calc(var(--pad) + 120px);bottom:28px;width:100px;height:92px;border-radius:28px}
    .touch-controls [data-k=handbrake]{right:calc(var(--pad) + 120px);bottom:134px;width:100px;height:56px;font-size:13px}
    .touch-controls .top{top:78px;height:44px;width:92px;font-size:13px}
    .touch-controls [data-k=pause]{right:var(--pad)}.touch-controls [data-k=camera]{right:calc(var(--pad) + 100px)}
    .touch-controls [data-k=reset]{right:calc(var(--pad) + 200px)}
  </style>
  <button data-k="left" aria-label="Зүүн">◀</button><button data-k="right" aria-label="Баруун">▶</button>
  <button data-k="up">Газ</button><button data-k="down">Тоормос</button><button data-k="handbrake">Гар тоормос</button>
  <button data-k="reset" class="top">Сэргээх</button><button data-k="camera" class="top">Камер</button>
  <button data-k="pause" class="top">Зогсоох</button>`;
  for (const b of root.querySelectorAll('button')) {
    const name = b.dataset.k, edge = name === 'pause' || name === 'camera' || name === 'reset';
    const off = () => { touch.delete(name); b.classList.remove('on'); };
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      b.setPointerCapture?.(e.pointerId);
      b.classList.add('on');
      if (edge) latch(name); else touch.add(name);
    });
    b.addEventListener('pointerup', off);
    b.addEventListener('pointercancel', off);
    b.addEventListener('lostpointercapture', off);
    b.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  document.body.appendChild(root);
  return root;
}
