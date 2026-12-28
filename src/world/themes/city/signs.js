// Every sign of the city in one atlas. All names are invented; the Japanese words are generic (noodles, hotel, pharmacy, ...).
import { BufferAttribute, MeshBasicMaterial, PlaneGeometry } from 'three';
import { patch } from '../../lib.js';
import { createAtlas, sign } from '../../shapes.js';

const SIZE = 4096;
export const SHOPS = [
  ['ЗҮҮДНИЙ КАФЕ', '#1d120c', '#ffd9a0'], ['ラーメン 夜の灯', '#b3140f', '#fff4dc'], ['БУУЗ 24 ЦАГ', '#f6b21a', '#5b1206'], ['居酒屋 ほたる', '#20130b', '#ff9a3c'], ['НОМЫН ГУДАМЖ', '#0e3a2c', '#f2e6c4'], ['くすり 薬局', '#f4f7f5', '#0a8f4c'],
  ['ТЭНГЭР КАРАОКЕ', '#2a0b45', '#ff6fd0'], ['カラオケ 星の間', '#101a52', '#ffe14a'], ['САРАН ДЭЛГҮҮР', '#f3f6fa', '#1251b5'], ['喫茶 みなと', '#3a2114', '#f7dcae'], ['ГОЁ ҮСЧИН', '#f7e9ec', '#c2185b'], ['焼肉 あかり', '#170d0a', '#ff4a2a'],
  ['АЯЛГУУ ХӨГЖИМ', '#0d0f16', '#37e2d5'], ['花と緑の店', '#e9f3e4', '#1d6b34'], ['ГЭРЭЛ ЦАХИЛГААН', '#0a57c2', '#ffffff'], ['駐車場 24H', '#1448a8', '#ffffff'], ['ХУРДАН ЗАСВАР', '#e4570c', '#ffffff'], ['寿司 しおかぜ', '#f5f0e2', '#1b2a4a'],
  ['НАРАН ЗОЧИД БУУДАЛ', '#16110a', '#ffcf6b'], ['ホテル つきかげ', '#241038', '#ffd7f2'], ['ШӨНИЙН ЗАХ', '#c4161c', '#ffffff'], ['雑貨 とんぼ', '#f1e7d2', '#7a3b12'], ['ЦАЙНЫ ГЭР', '#123d3a', '#e8f5d0'], ['ゲームの森', '#08162e', '#4dff9d'],
];
const COLUMNS = [
  ['ラーメン', '#c2170f', '#fff6e0', 0], ['КАРАОКЕ', '#12061f', '#ff5fc8', 1], ['居酒屋', '#f4e9d2', '#a3150e', 0], ['БУУДАЛ', '#0b1230', '#7fd4ff', 1], ['くすり', '#f5faf6', '#0a9a4e', 0], ['カラオケ', '#f7c71c', '#c01414', 0], ['ХООЛ', '#1a0a06', '#ff8a3a', 1],
  ['喫茶店', '#4a2a17', '#ffe7bf', 0], ['НОМ', '#0f4a38', '#f7f0d8', 0], ['ホテル', '#190a26', '#ff9be0', 1], ['ТОГЛООМ', '#0a1020', '#53ffa1', 1], ['焼肉', '#120806', '#ff4b2b', 1], ['ХАЛУУН УС', '#0c4da2', '#ffffff', 0], ['ゲーム', '#10183f', '#ffe34d', 1],
  ['ЭМИЙН САН', '#ffffff', '#0a8f4c', 0], ['寿司', '#0f1a33', '#ffffff', 0], ['ЗАХ', '#d11a1a', '#ffffff', 0], ['美容室', '#fbeef2', '#c2185b', 0], ['ХӨГЖИМ', '#0b0d14', '#3ce6da', 1], ['駐車場', '#1650b8', '#ffffff', 0],
];
export const COLUMN_COLORS = COLUMNS.map(([, bg, fg, neon]) => (neon ? fg : bg === '#4a2a17' || bg === '#0f1a33' ? fg : bg));

export function createSigns(kit) {
  return createAtlas(kit, SIZE, ({ g, cell, text }) => {
    const plate = (w, h, bg) => { g.fillStyle = bg; g.fillRect(0, 0, w, h); const s = g.createLinearGradient(0, 0, 0, h); s.addColorStop(0, 'rgba(0,0,0,.28)'); s.addColorStop(0.3, 'rgba(255,255,255,.10)'); s.addColorStop(0.7, 'rgba(255,255,255,.06)'); s.addColorStop(1, 'rgba(0,0,0,.32)'); g.fillStyle = s; g.fillRect(0, 0, w, h); };
    const neon = (fn, color, px) => { g.save(); g.shadowColor = color; g.lineJoin = 'round'; for (const [b, w, c] of [[px * 0.5, 0.075, color], [px * 0.18, 0.06, color], [0, 0.026, '#fff']]) { g.shadowBlur = b; g.strokeStyle = c; g.lineWidth = px * w; fn(); } g.restore(); };
    const face = '"Hiragino Kaku Gothic StdN", "Hiragino Sans", "Arial Black", "Helvetica Neue", sans-serif';
    const fit = (t, px, max) => { g.font = `900 ${px}px ${face}`; g.textAlign = 'center'; g.textBaseline = 'middle'; const k = Math.min(1, max / g.measureText(t).width); g.font = `900 ${px * k}px ${face}`; };
    SHOPS.forEach(([t, bg, fg], i) => cell('shop' + i, (i % 4) * 1024, Math.floor(i / 4) * 170, 1020, 166, (w, h) => {
      plate(w, h, bg); if (i % 5 === 3) { fit(t, 96, w - 160); neon(() => g.strokeText(t, w / 2, h / 2 + 4), fg, 96); } else { fit(t, 108, w - 170); g.fillStyle = fg; g.fillText(t, w / 2, h / 2 + 5); }
      g.fillStyle = fg; if (i % 3 === 0) { g.beginPath(); g.arc(52, h / 2, 24, 0, 7); g.fill(); } else if (i % 3 === 1) { g.fillRect(0, h - 12, w, 12); } else { g.fillRect(26, 22, 9, h - 44); g.fillRect(w - 35, 22, 9, h - 44); }
    }));
    COLUMNS.forEach(([t, bg, fg, tube], i) => cell('col' + i, i * 204, 1030, 200, 900, (w, h) => {
      plate(w, h, bg); g.strokeStyle = fg; g.lineWidth = tube ? 5 : 8; if (tube) neon(() => g.strokeRect(16, 16, w - 32, h - 32), fg, 80); else g.strokeRect(12, 12, w - 24, h - 24);
      const letters = [...t].filter((c) => c !== ' '), step = Math.min(190, (h - 80) / letters.length), px = Math.min(150, step * 0.96);
      letters.forEach((c, k) => { const y = h / 2 + (k - (letters.length - 1) / 2) * step, long = c === 'ー'; g.save(); g.translate(w / 2, y + 4); if (long) g.rotate(Math.PI / 2); g.font = `900 ${px}px ${face}`; g.textAlign = 'center'; g.textBaseline = 'middle'; if (tube) neon(() => g.strokeText(c, 0, 0), fg, px); else { g.fillStyle = fg; g.fillText(c, 0, 0); } g.restore(); });
    }));
    const boards = [
      ['ТЭНГЭР УС', 'Уулын булгийн цэвэр амт', ['#04203f', '#0b7fc4', '#bff0ff']], ['НҮҮДЭЛ МОТОР', 'Замд гарах цаг', ['#1a0508', '#b3121d', '#ffb14a']], ['夜を走れ', 'Шөнийг туул', ['#07060f', '#3a1d7a', '#ff5fa8']], ['АЛТАН ЦАЙ', 'Өглөө бүрийн дулаан', ['#2b1503', '#c9771a', '#ffe6a3']],
      ['ОД РАДИО 98.6', 'Хотын хэмнэл', ['#03211f', '#0fa08c', '#d9ff6a']], ['ШИНЭ САР', 'Гэрийн гэрэлтүүлэг', ['#0a0f26', '#2c4a9a', '#fff3cf']], ['星のうた', 'Зуны концерт', ['#1c0524', '#9a1f7c', '#ffd1ec']], ['САЛХИ АЯЛАЛ', 'Дараагийн буудал хаана вэ?', ['#06262e', '#2b8f7a', '#f7f2c8']],
    ];
    boards.forEach(([t, sub, c], i) => cell('ad' + i, (i % 4) * 1024, 1940 + Math.floor(i / 4) * 560, 1020, 556, (w, h) => {
      const gr = g.createLinearGradient(0, 0, w * 0.7, h); c.forEach((k, j) => gr.addColorStop(j * 0.42, k)); gr.addColorStop(1, c[1]); g.fillStyle = gr; g.fillRect(0, 0, w, h);
      g.globalAlpha = 0.55; g.fillStyle = c[2]; g.strokeStyle = c[2];
      if (i % 4 === 0) for (let k = 0; k < 5; k++) { g.globalAlpha = 0.12 + k * 0.05; g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w; x += 20) g.lineTo(x, h * (0.5 + k * 0.1) + Math.sin(x / 120 + k * 1.7) * 46); g.lineTo(w, h); g.fill(); }
      else if (i % 4 === 1) for (let k = 0; k < 16; k++) { g.globalAlpha = 0.1 + (k % 4) * 0.1; g.beginPath(); g.moveTo(w * 0.72, h * 0.42); g.lineTo(-60, h * (k / 15) * 1.6 - 120); g.lineTo(-60, h * (k / 15) * 1.6 - 108 + k); g.fill(); }
      else if (i % 4 === 2) for (let k = 0; k < 7; k++) { g.globalAlpha = 0.5 - k * 0.06; g.lineWidth = 12 - k; g.beginPath(); g.arc(w * 0.78, h * 0.42, 40 + k * 44, 0, 7); g.stroke(); }
      else { g.globalAlpha = 0.8; g.beginPath(); g.arc(w * 0.8, h * 0.36, 120, 0, 7); g.fill(); g.globalAlpha = 0.35; for (let k = 0; k < 6; k++) g.fillRect(0, h * 0.66 + k * 30, w, 8 + k * 3); }
      g.globalAlpha = 1; text(t, 60, h * 0.56, 128, '#fff', w * 0.72, 900, 'left'); text(sub, 64, h * 0.76, 50, 'rgba(255,255,255,.88)', w * 0.8, 600, 'left');
    }));
    for (let v = 0; v < 4; v++) cell('vend' + v, v * 256, 3070, 252, 500, (w, h) => {
      g.fillStyle = ['#c9151b', '#f2f5f8', '#0d4fb4', '#f2f5f8'][v]; g.fillRect(0, 0, w, h); g.fillStyle = '#eef8ff'; g.fillRect(16, 18, w - 32, 268);
      for (let y = 0; y < 3; y++) { for (let x = 0; x < 7; x++) { g.fillStyle = ['#d8232a', '#1a7f3c', '#f0b71d', '#2456c4', '#7a3b1a', '#e8e8e8', '#e4702a'][(x * 3 + y * 5 + v) % 7]; g.fillRect(27 + x * 29, 32 + y * 86, 18, 58); g.fillStyle = 'rgba(255,255,255,.5)'; g.fillRect(30 + x * 29, 34 + y * 86, 4, 54); g.fillStyle = '#2b7de0'; g.fillRect(28 + x * 29, 96 + y * 86, 16, 6); } g.fillStyle = '#9fb0bd'; g.fillRect(16, 104 + y * 86, w - 32, 3); }
      g.fillStyle = 'rgba(0,0,0,.65)'; g.fillRect(28, 400, w - 56, 66); g.fillRect(w - 66, 300, 44, 76); text('УНДАА 飲料', w / 2 - 22, 336, 27, v % 2 ? '#222' : '#fff', w - 90);
    });
    const routes = [[['Хойд гүүр', '北橋', '↑'], ['Боомт', '港', '↗']], [['Төв талбай', '中央広場', '↑'], ['Зүүн хороолол', '東町', '←']], [['Тэнгэрийн цамхаг', '天空の塔', '↑'], ['Шөнийн зах', '夜市', '→']]];
    routes.forEach((rows, i) => cell('route' + i, 1024 + i * 1024, 3070, 1020, 500, (w, h) => { g.fillStyle = i === 1 ? '#0a6b45' : '#0b46a6'; g.fillRect(0, 0, w, h); g.strokeStyle = '#fff'; g.lineWidth = 8; g.strokeRect(14, 14, w - 28, h - 28); rows.forEach(([mn, jp, ar], k) => { const y = 135 + k * 230; text(ar, 110, y, 170, '#fff'); text(mn, 230, y - 38, 92, '#fff', 740, 800, 'left'); text(jp, 232, y + 58, 66, '#dfe9ff', 740, 600, 'left'); }); }));
    cell('title', 0, 3580, 2040, 250, (w, h) => { g.fillStyle = '#05060c'; g.fillRect(0, 0, w, h); g.fillStyle = '#ff3d2e'; for (let i = 0; i < 9; i++) { g.beginPath(); g.moveTo(40 + i * 42, h - 36); g.lineTo(100 + i * 42, 36); g.lineTo(122 + i * 42, 36); g.lineTo(62 + i * 42, h - 36); g.fill(); g.beginPath(); g.moveTo(w - 480 + i * 42, h - 36); g.lineTo(w - 420 + i * 42, 36); g.lineTo(w - 398 + i * 42, 36); g.lineTo(w - 458 + i * 42, h - 36); g.fill(); } text('ШӨНИЙН ХОТ', w / 2, h / 2 + 6, 168, '#fff', 1000); });
    cell('tunnel', 2048, 3580, 1500, 170, (w, h) => { g.fillStyle = '#0c1015'; g.fillRect(0, 0, w, h); text('САЛХИН ХОНГИЛ  風のトンネル', w / 2, h / 2 + 5, 92, '#ffd9a0', w - 80); });
    cell('arcade', 2048, 3756, 1500, 200, (w, h) => { plate(w, h, '#a8130f'); text('ГЭРЭЛТ ГУДАМЖ  灯り通り', w / 2, h / 2 + 6, 112, '#fff1c9', w - 90); });
    cell('exit', 3560, 3580, 260, 130, (w, h) => { g.fillStyle = '#078a45'; g.fillRect(0, 0, w, h); text('ГАРЦ →', w / 2, h / 2 + 4, 58, '#fff', w - 24); });
  });
}

/** A glowing atlas plane; power multiplies the picture. */
export const glowSign = (atlas, name, w, h, m, power) => { const g = sign(atlas, name, w, h, m), n = g.attributes.position.count; g.setAttribute('color', new BufferAttribute(new Float32Array(n * 3).fill(power), 3)); return g; };
export const signMaterial = (atlas) => new MeshBasicMaterial({ map: atlas.tex, vertexColors: true });

/** LED screen of w x h metres; mode 0..1 picks the animation. */
export const screen = (w, h, m, mode) => {
  const g = new PlaneGeometry(w, h), n = g.attributes.position.count, c = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.set([mode, w / 40, h / 40], i * 3);
  g.setAttribute('color', new BufferAttribute(c, 3)); return g.applyMatrix4(m);
};
export const screenMaterial = () => { const m = patch(new MeshBasicMaterial({ vertexColors: true }), 'led', {
  fColor: /* glsl */ `
    float md = vColor.r, t = uTime * 0.35 + md * 40.0; vec2 sz = vColor.gb * 40.0, q = vUv * sz, c = (vUv - 0.5) * sz / sz.y; float sc = fract(md * 3.0 + floor(t * 0.16) * 0.37);
    float pal = fract(md * 7.0); vec3 A = pal < 0.34 ? vec3(0.02, 0.10, 0.42) : pal < 0.67 ? vec3(0.34, 0.02, 0.13) : vec3(0.01, 0.20, 0.22), B = pal < 0.34 ? vec3(0.35, 0.85, 1.0) : pal < 0.67 ? vec3(1.0, 0.42, 0.16) : vec3(0.75, 1.0, 0.72); vec3 col;
    if (sc < 0.34) { float w = sin(c.x * 3.0 + t * 2.0 + sin(c.y * 4.0 + t) * 1.3) + sin(c.y * 5.0 - t * 1.6 + c.x * 2.0); col = mix(A, B, 0.5 + 0.25 * w); col *= 0.35 + 0.65 * smoothstep(-0.4, 1.4, w); }
    else if (sc < 0.67) { float r = length(c - vec2(0.3 * sin(t), 0.1)); float ring = pow(0.5 + 0.5 * cos((r * 2.1 - t) * 6.2832), 3.0) * exp(-r * 0.7); col = mix(A * 0.12, B, ring) + vec3(0.9) * exp(-r * r * 40.0); }
    else { float hz = smoothstep(0.0, 0.8, vUv.y), sun = smoothstep(0.31, 0.30, length(c - vec2(0.0, 0.08))) * step(0.18, fract(c.y * 11.0 + t * 0.6) + smoothstep(-0.1, 0.25, c.y)); col = mix(A * 1.6, A * 0.25, hz); col = mix(col, B, sun); float wv = 0.26 + 0.05 * sin(c.x * 6.0 + t * 1.5) + 0.03 * sin(c.x * 13.0 - t * 2.0); col = mix(col, A * 0.5 + B * 0.25 * smoothstep(wv - 0.03, wv, vUv.y), step(vUv.y, wv)); }
    vec2 px = q / 0.11, fw = fwidth(px); vec2 f = abs(fract(px) - 0.5); float dot_ = smoothstep(0.5, 0.3, max(f.x, f.y)) * 1.35; dot_ = mix(dot_, 0.85, smoothstep(0.25, 0.7, max(fw.x, fw.y)));
    diffuseColor.rgb = col * dot_ * 1.9;`,
  }); m.defines = { USE_UV: '' }; return m; };
