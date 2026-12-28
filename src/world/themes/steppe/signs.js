// One canvas with all lettering, ornaments and flags. Brands are fictional.
import { createAtlas } from '../../shapes.js';
import { drawCornerSigns } from '../../parts.js';

const GOLD = '#f4c22b', BLUE = '#1b54a8', RED = '#c4272f';

/** Endless knot in a square of size a, top left at x, y. */
function ulzii(g, x, y, a, color, width) {
  g.save(); g.translate(x + a / 2, y + a / 2); g.rotate(Math.PI / 4); g.scale(a / 100, a / 100); g.strokeStyle = color; g.lineWidth = width; g.lineJoin = 'round';
  for (const k of [-17, 0, 17]) { g.beginPath(); g.moveTo(k, -34); g.lineTo(k, 34); g.moveTo(-34, k); g.lineTo(34, k); g.stroke(); }
  g.beginPath(); for (const [p, q] of [[-17, 0], [0, 17]]) for (const s of [-1, 1]) { g.moveTo(p, s * 34); g.arc((p + q) / 2, s * 34, Math.abs(q - p) / 2, s > 0 ? Math.PI : Math.PI, s > 0 ? 0 : 0, s > 0); g.moveTo(s * 34, p); g.lineTo(s * 43, p); g.lineTo(s * 43, q); g.lineTo(s * 34, q); } g.stroke(); g.restore();
}
/** Alkhan khee: running key pattern. */
function meander(g, x, y, w, h, color) {
  const n = Math.round(w / (h * 1.6)), s = w / n; g.save(); g.strokeStyle = color; g.lineWidth = h * 0.13; g.beginPath();
  for (let i = 0; i < n; i++) { const a = x + i * s, X = (k) => a + k * s, Y = (k) => y + k * h; g.moveTo(X(0), Y(0.9)); g.lineTo(X(0), Y(0.1)); g.lineTo(X(0.72), Y(0.1)); g.lineTo(X(0.72), Y(0.66)); g.lineTo(X(0.32), Y(0.66)); g.lineTo(X(0.32), Y(0.4)); g.moveTo(X(0), Y(0.9)); g.lineTo(X(1), Y(0.9)); g.lineTo(X(1), Y(0.1)); }
  g.stroke(); g.restore();
}
/** State flag: red, blue, red with the golden soyombo in the hoist band. */
function mongolFlag(g, w, h) {
  g.fillStyle = '#c4272f'; g.fillRect(0, 0, w, h); g.fillStyle = '#015197'; g.fillRect(w / 3, 0, w / 3, h);
  const k = h / 100, cx = w / 6; g.save(); g.translate(cx, h * 0.12); g.scale(k * 0.76, k * 0.76); g.fillStyle = g.strokeStyle = '#f9cf02';
  g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(7, 6, 9, 10, 6, 15); g.bezierCurveTo(4, 19, -4, 19, -6, 15); g.bezierCurveTo(-9, 10, -4, 8, 0, 0); g.fill(); // flame
  g.beginPath(); g.arc(0, 25, 6.4, 0, 7); g.fill(); g.beginPath(); g.arc(0, 23.5, 11, 0.12, Math.PI - 0.12); g.arc(0, 20.5, 11.2, Math.PI - 0.38, 0.38, true); g.fill(); // sun and crescent
  g.fillRect(-25, 40, 7, 60); g.fillRect(18, 40, 7, 60);
  const tri = (y) => { g.beginPath(); g.moveTo(-15, y); g.lineTo(15, y); g.lineTo(0, y + 8.5); g.fill(); }; tri(40); g.fillRect(-15, 51, 30, 4); g.fillRect(-15, 85, 30, 4); tri(91.5);
  g.beginPath(); g.arc(0, 70, 13, 0, 7); g.fill(); g.strokeStyle = g.fillStyle = '#c4272f'; g.lineWidth = 1.8; g.beginPath(); g.arc(0, 63.5, 6.5, -Math.PI / 2, Math.PI / 2); g.arc(0, 76.5, 6.5, -Math.PI / 2, Math.PI / 2, true); g.stroke(); g.beginPath(); g.arc(0, 63.5, 1.7, 0, 7); g.arc(0, 76.5, 1.7, 0, 7); g.fill(); g.restore();
}

export const signAtlas = (kit) => createAtlas(kit, 2048, (atlas) => {
  const { g, cell, text } = atlas;
  [['ХУРД', RED, '#fff', GOLD], ['ТЭНГЭР ТОС', BLUE, '#fff', '#4fb3e8'], ['ХАРХОРУМ ДУГУЙ', '#f2ecdc', '#7a1f2b', GOLD], ['ТАЛЫН САЛХИ ЭНЕРЖИ', '#1f6b47', '#fff', GOLD], ['НҮҮДЭЛ МОТОР', '#e58a1c', '#1b1510', '#fff2cf'], ['ХҮЛЭГ', '#4a2a6a', '#fff', GOLD], ['ӨНДӨР УУЛ', '#0f6f86', '#fff', GOLD], ['МӨНХ ХӨХ', '#2f8fe0', '#fff', '#fff']].forEach(([t, bg, fg, ac], i) => cell('ad' + i, (i % 2) * 1024, Math.floor(i / 2) * 100, 1024, 100, (w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h); meander(g, 14, 22, 150, h - 44, ac); meander(g, w - 164, 22, 150, h - 44, ac); text(t, w / 2, h / 2 + 4, 74, fg, w - 380);
  }));
  cell('title', 0, 400, 2048, 176, (w, h) => { g.fillStyle = BLUE; g.fillRect(0, 0, w, h); meander(g, 16, 14, w - 32, 26, GOLD); meander(g, 16, h - 40, w - 32, 26, GOLD); for (const x of [90, w - 190]) ulzii(g, x, h / 2 - 50, 100, GOLD, 5); text('НААДАМ · ТАЛ НУТАГ', w / 2, h / 2 + 4, 104, '#fff', w - 480); });
  cell('mongol', 0, 580, 1024, 512, (w, h) => mongolFlag(g, w, h));
  cell('ulzii', 1030, 580, 240, 240, (w, h) => { g.fillStyle = '#efe9dc'; g.fillRect(0, 0, w, h); g.strokeStyle = GOLD; g.lineWidth = 14; g.strokeRect(12, 12, w - 24, h - 24); ulzii(g, 30, 30, w - 60, BLUE, 6); });
  [['ОРХОНЫ ХӨНДИЙ', '14', 'ХАРХОРИН', '48'], ['ОВООНЫ ДАВАА', '1', 'НУУРЫН ЭРЭГ', '2'], ['ХАД ЧУЛУУТ', '1', 'НААДМЫН ТАЛБАЙ', '4'], ['НААДМЫН ТАЛБАЙ', '1', 'УЛААНБААТАР', '360']].forEach(([a, n, c, k], i) => cell('road' + i, 1280 + (i % 2) * 384, 580 + Math.floor(i / 2) * 194, 380, 190, (w, h) => {
    g.fillStyle = '#0b4aa0'; g.fillRect(0, 0, w, h); g.strokeStyle = '#fff'; g.lineWidth = 5; g.strokeRect(8, 8, w - 16, h - 16); for (const [t, d, y] of [[a, n, 62], [c, k, 130]]) { text(t, 26, y, 34, '#fff', 262, 700, 'left'); text(d, w - 26, y, 38, '#fff', 74, 700, 'right'); }
  }));
  drawCornerSigns(atlas, 0, 1096);
  [['НААДАМ', RED, '#fff'], ['ХУРД', BLUE, '#fff'], ['ТАЛ НУТАГ', GOLD, '#7a1f2b'], ['МОРЬТОН', '#f2ecdc', BLUE], ['ЯЛАЛТ', '#1f6b47', '#fff'], ['САЛХИ', '#2f8fe0', '#fff'], ['ХҮЛЭГ', '#e58a1c', '#1b1510'], ['ЭРИЙН ЗОРИГ', '#7a1f2b', GOLD]].forEach(([t, bg, fg], i) => cell('flag' + i, i * 170, 1360, 168, 680, (w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h); meander(g, 10, 12, w - 20, 30, fg); meander(g, 10, h - 42, w - 20, 30, fg); ulzii(g, w / 2 - 42, h - 140, 84, fg, 5);
    const s = Math.min(112, 470 / t.length); [...t].forEach((ch, k) => text(ch, w / 2, 62 + s * (k + 0.5), s * 0.92, fg, w - 26));
  }));
});
