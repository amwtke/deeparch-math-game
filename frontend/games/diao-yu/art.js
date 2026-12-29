// === 海底钓鱼 (diao-yu) 的画 ===
// 全是代码画的像素画:先在很小的画布上画形状,再去掉半透明、描一圈黑边,放大后就是像素风。
// window.DiaoYuArt = { FISH, sprite(kind), boat(), scenery(w, h, 水面 y), PEARL }

(function () {
const INK = '#1d2b45';

// 小画布的画笔:椭圆、多边形、方块
function pen(c) {
  return {
    c,
    oval(x, y, rx, ry, color, rot = 0) { c.fillStyle = color; c.beginPath(); c.ellipse(x, y, rx, ry, rot, 0, 7); c.fill(); },
    poly(color, ...p) { c.fillStyle = color; c.beginPath(); for (let i = 0; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.fill(); },
    box(x, y, w, h, color) { c.fillStyle = color; c.fillRect(x, y, w, h); },
    // 只在椭圆身体里面画 (条纹、肚皮)
    inside(x, y, rx, ry, draw) { c.save(); c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, 7); c.clip(); draw(); c.restore(); },
    eye(x, y, big = 2) { c.fillStyle = '#fff'; c.fillRect(x, y, big + 1, big + 1); c.fillStyle = INK; c.fillRect(x + 1, y + 1, big - 1 || 1, big - 1 || 1); },
  };
}
function canvas(w, h) { const e = document.createElement('canvas'); e.width = w; e.height = h; return e; }

function pixelate(w, h, draw, outline = true) {
  const e = canvas(w, h), c = e.getContext('2d', { willReadFrequently: true }); draw(pen(c));
  const img = c.getImageData(0, 0, w, h), d = img.data, solid = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) { solid[i] = d[i * 4 + 3] > 120 ? 1 : 0; d[i * 4 + 3] = solid[i] * 255; }
  if (outline) {
    const ink = [29, 43, 69];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x; if (solid[i]) continue;
      if ((x && solid[i - 1]) || (x < w - 1 && solid[i + 1]) || (y && solid[i - w]) || (y < h - 1 && solid[i + w])) { d.set(ink, i * 4); d[i * 4 + 3] = 255; }
    }
  }
  c.putImageData(img, 0, 0); return e;
}

// 每种鱼:名字、画布大小、住多深 (0 浅 1 中 2 深)、要摇几圈、是不是稀有 (rare)、要用哪根鱼竿 (rod)、几级才行 (lv)、是不是远古的 (ancient)、怎么画 (头朝右;t 是尾巴摆动,0 或 1)
const FISH = {
  clown: { name: '小丑鱼', w: 32, h: 22, depth: 0, turns: 2.5, draw(p, t) {
    p.poly('#f4511e', 9, 11, 2, 4 + t * 2, 2, 18 - t * 2); p.poly('#f4511e', 13, 5, 19, 1, 23, 5); p.poly('#f4511e', 15, 16, 19, 20, 21, 16);
    p.oval(18, 11, 11, 7, '#ff7a2f'); p.inside(18, 11, 11, 7, () => { p.box(9, 0, 3, 22, '#fff'); p.box(20, 0, 3, 22, '#fff'); p.oval(18, 19, 10, 4, '#ffa463'); }); p.eye(24, 7); } },
  tang: { name: '黄金鱼', w: 30, h: 26, depth: 0, turns: 2.5, draw(p, t) {
    p.poly('#f9a825', 8, 13, 1, 6 + t * 2, 1, 20 - t * 2); p.poly('#f9a825', 8, 7, 17, 1, 23, 7); p.poly('#f9a825', 8, 19, 17, 25, 23, 19);
    p.oval(17, 13, 10, 8, '#ffd83d'); p.inside(17, 13, 10, 8, () => { p.box(7, 12, 9, 2, '#fff'); p.oval(17, 20, 10, 4, '#ffec8a'); }); p.eye(22, 9); } },
  parrot: { name: '彩虹鱼', w: 34, h: 24, depth: 0, turns: 3, draw(p, t) {
    p.poly('#ec407a', 10, 12, 2, 4 + t * 2, 2, 20 - t * 2); p.poly('#7e57c2', 11, 7, 20, 1, 26, 7);
    p.oval(20, 12, 12, 7, '#26c6da'); p.inside(20, 12, 12, 7, () => { p.box(8, 5, 26, 3, '#7e57c2'); p.box(8, 14, 26, 2, '#ffee58'); p.box(8, 16, 26, 5, '#ec407a'); }); p.poly('#ff8f00', 17, 12, 13, 17, 20, 15); p.eye(27, 8); } },
  puffer: { name: '河豚', w: 34, h: 32, depth: 1, turns: 3.5, draw(p, t) {
    for (let i = 0; i < 14; i++) { const a = i / 14 * 6.283, x = 18 + Math.cos(a) * 11, y = 16 + Math.sin(a) * 11; p.poly('#8d6e4f', x + Math.cos(a + 1.4) * 2, y + Math.sin(a + 1.4) * 2, x + Math.cos(a) * 4, y + Math.sin(a) * 4, x + Math.cos(a - 1.4) * 2, y + Math.sin(a - 1.4) * 2); }
    p.poly('#c79a5b', 7, 16, 1, 11 + t * 2, 1, 21 - t * 2); p.oval(18, 16, 11, 11, '#e0b36c'); p.inside(18, 16, 11, 11, () => { p.oval(19, 25, 12, 8, '#fff3d6'); [[12, 8], [17, 6], [22, 9], [14, 13], [10, 14]].forEach(([x, y]) => p.box(x, y, 2, 2, '#8d6e4f')); });
    p.eye(22, 11, 3); p.box(27, 17, 2, 2, '#c2585f'); } },
  turtle: { name: '海龟', w: 44, h: 28, depth: 1, turns: 4, draw(p, t) {
    p.oval(37, 12, 6, 5, '#8bc34a'); p.oval(29, 21 + t * 2, 4, 7, '#7cb342', -.7); p.oval(9, 19 - t, 4, 5, '#7cb342', .9); p.poly('#7cb342', 7, 15, 1, 16, 7, 18);
    p.oval(20, 13, 15, 10, '#4b8b3b'); p.inside(20, 13, 15, 10, () => { p.box(4, 17, 34, 8, '#d9c98a'); [[9, 6], [17, 4], [25, 6], [12, 12], [21, 11], [29, 12]].forEach(([x, y]) => p.box(x, y, 5, 4, '#7fbf5a')); }); p.eye(38, 9); } },
  sail: { name: '旗鱼', w: 56, h: 28, depth: 1, turns: 4, draw(p, t) {
    p.poly('#1e4f8f', 11, 17, 2, 7 + t * 2, 6, 17, 2, 27 - t * 2); p.poly('#ff8a3d', 15, 14, 17, 2, 26, 1, 35, 6, 37, 14); for (let x = 19; x < 35; x += 4) p.box(x, 3, 1, 10, '#c4541a');
    p.poly('#1e4f8f', 40, 15, 55, 17, 40, 19); p.oval(26, 17, 17, 6, '#2f7fd6'); p.inside(26, 17, 17, 6, () => p.box(8, 19, 40, 6, '#dcecfb')); p.poly('#1e4f8f', 28, 21, 23, 27, 32, 22); p.eye(37, 13); } },
  shark: { name: '鲨鱼', w: 64, h: 30, depth: 2, turns: 5, draw(p, t) {
    p.poly('#4a6a8a', 13, 16, 2, 4 + t * 2, 8, 16, 3, 26 - t * 2); p.poly('#4a6a8a', 26, 10, 31, 0, 39, 10); p.poly('#4a6a8a', 34, 20, 27, 29, 42, 21);
    p.oval(35, 15, 26, 8, '#6d92b5'); p.inside(35, 15, 26, 8, () => { p.oval(38, 23, 26, 8, '#f3f8fc'); }); for (let x = 42; x < 48; x += 2) p.box(x, 13, 1, 5, '#3d5a78'); p.box(51, 18, 8, 1, INK); [52, 55, 58].forEach(x => p.box(x, 19, 1, 1, '#fff')); p.eye(53, 11); } },
  ray: { name: '蝠鲼', w: 56, h: 36, depth: 2, turns: 5, draw(p, t) {
    p.poly('#3b3f7a', 14, 18, 0, 17, 0, 19, 14, 20); const f = t * 3; p.poly('#4a4f96', 16, 18, 26, 2 + f, 32, 2 + f, 44, 14, 44, 22, 32, 34 - f, 26, 34 - f); p.oval(36, 18, 14, 7, '#5a60b0');
    p.box(48, 11, 5, 2, '#4a4f96'); p.box(48, 23, 5, 2, '#4a4f96'); p.oval(28, 10 + f / 2, 3, 2, '#e8eaff'); p.oval(28, 26 - f / 2, 3, 2, '#e8eaff'); p.eye(43, 13); p.eye(43, 20); } },
  angler: { name: '灯笼鱼', w: 46, h: 38, depth: 2, turns: 6, draw(p, t) {
    p.poly('#5b3f73', 10, 23, 1, 14 + t * 2, 1, 32 - t * 2); p.poly('#5b3f73', 13, 14, 20, 7, 25, 13); p.box(30, 6, 1, 7, '#8a6aa6'); p.box(31, 5, 6, 1, '#8a6aa6'); p.oval(39, 6, 3.5, 3.5, t ? '#fff59d' : '#ffe14d');
    p.oval(24, 23, 15, 12, '#7b579a'); p.inside(24, 23, 15, 12, () => { p.oval(24, 34, 15, 8, '#a583c0'); p.poly('#2a1838', 27, 25, 42, 20, 42, 31, 28, 29); }); [30, 34].forEach(x => { p.poly('#fff', x, 24, x + 2, 27, x + 4, 23); p.poly('#fff', x, 30, x + 2, 26, x + 4, 30); }); p.eye(29, 15, 3); } },
  jelly: { name: '水母', w: 28, h: 34, depth: 0, turns: 2.5, draw(p, t) {
    for (let i = 0; i < 4; i++) for (let y = 0; y < 14 - (i % 3 ? 0 : 3); y++) p.box(6 + i * 5 + Math.round(Math.sin(y / 2 + i + t * 2)), 16 + y, 2, 1, i % 2 ? '#ce93d8' : '#f3b6e6');
    p.oval(14, 12, 11, 9, '#e1a4f0'); p.inside(14, 12, 11, 9, () => { p.oval(11, 7, 6, 3, '#f8dcff'); p.box(3, 17, 22, 5, '#ba68c8'); }); p.eye(14, 11); p.eye(19, 11); p.box(17, 15, 2, 1, INK); } },
  angel: { name: '神仙鱼', w: 32, h: 36, depth: 0, turns: 3, draw(p, t) {
    p.poly('#5c6bc0', 9, 18, 2, 12 + t * 2, 2, 24 - t * 2); p.poly('#7986cb', 12, 13, 8, 1, 14, 3, 24, 12); p.poly('#7986cb', 12, 23, 8, 35, 14, 33, 24, 24);
    p.oval(18, 18, 11, 9, '#e8eaf6'); p.inside(18, 18, 11, 9, () => { p.box(11, 0, 3, 36, '#3949ab'); p.box(18, 0, 3, 36, '#3949ab'); p.box(26, 17, 5, 4, '#ffca28'); }); p.eye(23, 14); } },
  flying: { name: '飞鱼', w: 44, h: 28, depth: 0, turns: 3, draw(p, t) {
    p.poly('#1976d2', 9, 17, 1, 9 + t * 2, 5, 17, 1, 26 - t); p.oval(24, 17, 16, 5, '#42a5f5'); p.inside(24, 17, 16, 5, () => p.box(6, 18, 36, 6, '#e3f2fd'));
    const y = t * 4; p.poly('#b3e5fc', 30, 15, 24, 1 + y, 17, 2 + y, 14, 7 + y, 22, 16); p.poly('#4fc3f7', 29, 15, 22, 2 + y, 21, 2 + y, 26, 15); p.poly('#4fc3f7', 25, 15, 16, 5 + y, 15, 6 + y, 22, 15); p.poly('#b3e5fc', 24, 20, 14, 26, 19, 20); p.eye(34, 13); } },
  sunfish: { name: '翻车鱼', w: 38, h: 40, depth: 1, turns: 4, draw(p, t) {
    p.poly('#78909c', 12, 11, 9 + t * 2, 1, 14 + t * 2, 1, 22, 10); p.poly('#78909c', 12, 29, 9 + t * 2, 39, 14 + t * 2, 39, 22, 30); p.oval(8, 20, 4, 9, '#90a4ae');
    p.oval(21, 20, 14, 12, '#b0bec5'); p.inside(21, 20, 14, 12, () => { p.oval(24, 30, 14, 7, '#eceff1'); [[12, 13], [17, 11], [13, 19], [21, 14]].forEach(([x, y]) => p.box(x, y, 2, 2, '#dfe7ea')); }); p.poly('#78909c', 21, 19, 15, 17 + t, 15, 23 - t); p.eye(27, 14, 3); p.box(33, 21, 2, 2, '#c2585f'); } },
  squid: { name: '鱿鱼', w: 50, h: 26, depth: 1, turns: 3.5, draw(p, t) {
    p.poly('#e64a19', 12, 13, 5, 2 + t, 20, 8); p.poly('#e64a19', 12, 13, 5, 24 - t, 20, 18); for (let i = 0; i < 4; i++) { const y = 8 + i * 3, s = (i % 2 ? 1 : -1) * (t ? 1 : 0); p.box(34, y, 8, 2, '#ff8a65'); p.box(41, y + s, 5 + i % 2 * 2, 2, '#ff8a65'); }
    p.poly('#ff7043', 2, 13, 14, 7, 30, 7, 30, 19, 14, 19); [[12, 11], [18, 9], [17, 15], [23, 12]].forEach(([x, y]) => p.box(x, y, 2, 2, '#ffab91')); p.oval(32, 13, 6, 6, '#ff8a65'); p.eye(31, 10, 3); } },
  lion: { name: '狮子鱼', w: 44, h: 36, depth: 1, turns: 4, draw(p, t) {
    for (let i = 0; i < 6; i++) { const x = 15 + i * 4; p.poly(i % 2 ? '#fff3e0' : '#c62828', x, 14, x - 5 + t, 1 + Math.abs(i - 2), x - 3 + t, 1 + Math.abs(i - 2), x + 3, 14); }
    p.poly('#ef9a9a', 11, 19, 2, 11 + t * 2, 2, 27 - t * 2); p.oval(24, 19, 14, 7, '#d84343'); p.inside(24, 19, 14, 7, () => { for (let x = 11; x < 32; x += 5) p.box(x, 8, 2, 22, '#fff3e0'); });
    for (let i = 0; i < 4; i++) p.poly(i % 2 ? '#c62828' : '#ffccbc', 26, 20, 11 + i * 5, 32 + i % 2 * 2 - t, 14 + i * 5, 33 + i % 2 * 2 - t, 29, 21); p.eye(32, 15); } },
  hammer: { name: '锤头鲨', w: 64, h: 34, depth: 2, turns: 5, draw(p, t) {
    p.poly('#546e7a', 13, 18, 2, 5 + t * 2, 8, 18, 3, 28 - t * 2); p.poly('#546e7a', 25, 12, 29, 1, 38, 12); p.poly('#546e7a', 33, 21, 26, 32, 41, 22);
    p.oval(33, 17, 23, 7, '#78909c'); p.inside(33, 17, 23, 7, () => p.oval(36, 24, 23, 7, '#eceff1')); for (let x = 40; x < 46; x += 2) p.box(x, 15, 1, 5, '#455a64');
    p.oval(56, 17, 5, 13, '#78909c'); p.oval(58, 17, 2, 10, '#90a4ae'); p.eye(56, 6); p.eye(56, 25); } },
  eel: { name: '海鳗', w: 60, h: 28, depth: 2, turns: 4.5, draw(p, t) {
    for (let x = 3; x < 46; x++) { const y = 14 + Math.sin(x / 6 + t * 1.2) * 5 * (1 - x / 70), r = 2 + Math.min(4, x / 8); p.box(x, y - r - 2, 1, 3, '#558b2f'); p.box(x, y - r, 1, r * 2, x % 7 < 2 ? '#c0ca33' : '#8bc34a'); p.box(x, y + r - 2, 1, 2, '#e6ee9c'); }
    p.oval(48, 13, 9, 7, '#8bc34a'); p.poly('#4a1f2b', 49, 15, 59, 12, 58, 18, 50, 18); [52, 55].forEach(x => p.box(x, 15, 1, 2, '#fff')); p.eye(48, 8, 3); } },
  crab: { name: '螃蟹', w: 46, h: 32, depth: 2, turns: 4, draw(p, t) {
    [0, 1, 2].forEach(i => { const s = (i % 2 ? 1 : -1) * t; p.poly('#c62828', 13 + i * 2, 20, 4 + i * 3 + s, 25 + i * 2, 5 + i * 3 + s, 30, 8 + i * 3 + s, 26 + i, 16 + i * 2, 23); p.poly('#c62828', 33 - i * 2, 20, 42 - i * 3 - s, 25 + i * 2, 41 - i * 3 - s, 30, 38 - i * 3 - s, 26 + i, 30 - i * 2, 23); });
    p.poly('#c62828', 11, 18, 5, 13, 8, 10, 14, 16); p.poly('#c62828', 35, 18, 41, 13, 38, 10, 32, 16); p.oval(7, 8, 5.5, 5.5, '#ef5350'); p.oval(39, 8, 5.5, 5.5, '#ef5350'); p.c.clearRect(6, 1, 2, 6 - t * 2); p.c.clearRect(38, 1, 2, 6 - t * 2);
    p.box(18, 8, 2, 6, '#c62828'); p.box(26, 8, 2, 6, '#c62828'); p.oval(23, 19, 13, 8, '#ef5350'); p.inside(23, 19, 13, 8, () => { p.oval(19, 14, 7, 2, '#ff8a80'); p.box(9, 24, 28, 4, '#ffccbc'); }); p.eye(17, 6); p.eye(26, 6); p.box(21, 20, 5, 1, INK); } },
  seahorse: { name: '海马', w: 26, h: 36, depth: 0, turns: 3, rare: true, draw(p, t) {
    p.poly('#ff8f00', 7, 13, 1, 10 + t * 2, 2, 20 - t * 2, 7, 22); p.poly('#ff8f00', 11, 6, 12, 1, 15, 3, 17, 5); p.oval(12, 27, 3.5, 5, '#ffb300'); p.oval(15, 32, 4, 2.5, '#ffb300'); p.box(17, 28, 2, 4, '#ffb300');
    p.oval(12, 18, 6, 8, '#ffca28'); p.inside(12, 18, 6, 8, () => { for (let y = 12; y < 26; y += 4) p.box(6, y, 12, 1, '#ff8f00'); p.oval(17, 19, 4, 7, '#fff3c4'); }); p.oval(14, 8, 5.5, 4.5, '#ffca28'); p.box(18, 8, 6, 3, '#ffb300'); p.eye(14, 6); } },
  octopus: { name: '章鱼', w: 42, h: 38, depth: 1, turns: 4.5, rare: true, draw(p, t) {
    for (let i = 0; i < 5; i++) { const x = 8 + i * 6.5, s = (i % 2 ? 1 : -1) * (t ? 2 : -1); p.poly('#d81b60', x - 3, 20, x + 3, 20, x + 2 + s, 32, x + 4 + s, 35, x - 1 + s, 35, x - 2 + s, 31); }
    p.oval(21, 14, 14, 12, '#f06292'); p.inside(21, 14, 14, 12, () => { p.oval(17, 5, 7, 4, '#f8a5c2'); [[10, 14], [13, 19], [9, 9]].forEach(([x, y]) => p.box(x, y, 3, 2, '#d81b60')); }); p.eye(21, 12, 3); p.eye(29, 12, 3); p.box(25, 19, 4, 1, INK); } },
  whale: { name: '蓝鲸', w: 76, h: 40, depth: 2, turns: 6, rare: true, draw(p, t) {
    p.poly('#1e88e5', 14, 24, 7, 17, 1, 9 + t * 3, 10, 11 + t * 2, 14, 15, 18, 8 + t * 2, 22, 12, 18, 22); p.oval(45, 25, 29, 12, '#42a5f5'); p.inside(45, 25, 29, 12, () => { p.oval(52, 37, 28, 11, '#e3f2fd'); for (let x = 40; x < 72; x += 5) p.box(x, 30, 1, 8, '#90b8d8'); p.oval(48, 14, 20, 3, '#7cc4fa'); });
    p.poly('#1e88e5', 38, 31, 32, 39 - t, 46, 34); p.eye(62, 21, 3); p.box(50, 4, 2, 8, '#b3e5fc'); p.box(46, 2 + t, 4, 2, '#b3e5fc'); p.box(52, 2 + t, 4, 2, '#b3e5fc'); } },
  dolphin: { name: '海豚', w: 56, h: 32, depth: 0, turns: 4, rare: true, draw(p, t) {
    p.poly('#1e88e5', 11, 19, 1, 14 + t * 4, 4, 19 + t * 2, 2, 25 + t * 2, 12, 22); p.poly('#1e88e5', 23, 11, 22, 1, 34, 10); p.oval(29, 17, 20, 8, '#4fa8ee'); p.oval(43, 16, 8, 7, '#4fa8ee'); p.oval(50, 19, 5, 2.4, '#4fa8ee');
    p.inside(31, 17, 20, 8, () => p.oval(34, 25, 19, 6, '#e8f4fd')); p.poly('#1e88e5', 32, 21, 25, 30 - t, 38, 23); p.eye(43, 12); p.box(46, 19, 8, 1, INK); } },
  narwhal: { name: '独角鲸', w: 68, h: 34, depth: 1, turns: 5, rare: true, draw(p, t) {
    p.poly('#6f86a8', 11, 21, 1, 12 + t * 3, 5, 20 + t, 2, 28 - t, 12, 24); p.poly('#ffd54f', 48, 13, 67, 2, 50, 17); [[53, 11], [57, 8], [61, 6]].forEach(([x, y]) => p.box(x, y, 1, 2, '#c78f1e'));
    p.oval(31, 21, 22, 10, '#9fb4d0'); p.oval(46, 20, 8, 8, '#9fb4d0'); p.inside(31, 21, 22, 10, () => { p.oval(34, 31, 22, 7, '#f1f5fb'); [[16, 15], [22, 13], [28, 15], [34, 13], [21, 18], [31, 19]].forEach(([x, y]) => p.box(x, y, 3, 2, '#6f86a8')); });
    p.poly('#6f86a8', 32, 26, 25, 33 - t, 39, 28); p.eye(45, 17, 3); p.box(49, 24, 4, 1, INK); p.box(43, 22, 3, 2, '#f4a6b8'); } },
  orca: { name: '虎鲸', w: 72, h: 38, depth: 2, turns: 6, rare: true, draw(p, t) {
    p.poly('#34435e', 13, 23, 1, 14 + t * 4, 6, 23 + t, 2, 31 - t, 14, 27); p.poly('#34435e', 29, 15, 31, 2, 36, 3, 43, 15); p.oval(41, 23, 28, 11, '#34435e');
    p.inside(41, 23, 28, 11, () => { p.oval(50, 34, 22, 7, '#fff'); p.oval(24, 28, 7, 4, '#fff'); p.oval(33, 14, 7, 2, '#7f8fa9'); }); p.oval(55, 18, 5, 2.6, '#fff'); p.poly('#26324a', 42, 28, 34, 37 - t, 50, 31); p.eye(61, 19); p.box(62, 25, 6, 1, INK); } },
  // 鱼竿引来的鱼:装上 rod 那根鱼竿、升到 lv 级才会现身。ancient 是远古的,都要 2 级以上
  blob: { name: '水滴鱼', w: 40, h: 32, depth: 2, turns: 4, rod: 'bubble', lv: 1, draw(p, t) {
    p.poly('#e59aa8', 10, 19, 1, 13 + t * 2, 1, 27 - t * 2); p.poly('#e59aa8', 16, 27, 11, 31, 22, 29); p.oval(22, 17, 14, 12, '#f8bbd0'); p.inside(22, 17, 14, 12, () => { p.oval(17, 9, 8, 3, '#fde3ec'); p.oval(24, 29, 14, 5, '#f09cb5'); });
    p.oval(31, 17, 5, 4, '#f48fb1'); p.eye(23, 10); p.eye(33, 10); p.box(26, 24, 8, 1, INK); p.box(25, 25, 1, 1, INK); p.box(34, 25, 1, 1, INK); } },
  ammonite: { name: '菊石', w: 40, h: 32, depth: 0, turns: 3.5, rod: 'bubble', lv: 2, ancient: true, draw(p, t) {
    for (let i = 0; i < 4; i++) { const y = 17 + i * 3, s = (i % 2 ? 1 : -1) * t; p.box(26, y, 8, 2, '#f4a7a0'); p.box(33, y + s, 5 - i % 2 * 2, 2, '#f4a7a0'); } p.oval(27, 20, 5, 6, '#ffccbc'); p.oval(15, 15, 13, 13, '#c97b3d');
    p.inside(15, 15, 13, 13, () => { for (let i = 0; i < 14; i++) { const a = i / 14 * 6.283; p.poly('#eab676', 15, 15, 15 + Math.cos(a) * 15, 15 + Math.sin(a) * 15, 15 + Math.cos(a + .22) * 15, 15 + Math.sin(a + .22) * 15); } p.oval(15, 15, 8, 8, '#8a4b20'); p.oval(15, 15, 7, 7, '#d99350'); p.oval(16, 15, 4.5, 4.5, '#8a4b20'); p.oval(16, 15, 3.4, 3.4, '#f0c890'); p.box(16, 15, 2, 1, '#8a4b20'); }); p.eye(26, 15); } },
  penguin: { name: '企鹅', w: 44, h: 28, depth: 0, turns: 3, rod: 'ice', lv: 1, draw(p, t) {
    p.poly('#ff9800', 8, 14, 1, 10 + t * 2, 2, 14, 9, 17); p.poly('#ff9800', 8, 17, 1, 20 - t * 2, 3, 23 - t, 10, 20); p.oval(20, 15, 14, 8, '#2f3e5c'); p.inside(20, 15, 14, 8, () => p.oval(23, 21, 14, 6, '#fff')); p.oval(33, 12, 7, 7, '#2f3e5c'); p.oval(35, 14, 4, 4, '#fff'); p.poly('#ffb300', 38, 11, 44, 14, 38, 16);
    p.poly('#1d2940', 25, 14, 12, t ? 24 : 5, 11, t ? 21 : 8, 19, 16); p.eye(34, 9); } },
  trilobite: { name: '三叶虫', w: 44, h: 30, depth: 2, turns: 4, rod: 'ice', lv: 2, ancient: true, draw(p, t) {
    for (let i = 0; i < 7; i++) { const x = 7 + i * 4, s = (i + t) % 2; p.box(x - s, 3 + Math.abs(3 - i) * .6, 1, 5, '#6d4c33'); p.box(x - s, 22 - Math.abs(3 - i) * .6, 1, 5, '#6d4c33'); } p.box(36, 9 - t, 7, 1, '#6d4c33'); p.box(36, 20 + t, 7, 1, '#6d4c33');
    p.oval(19, 15, 16, 10, '#a1784f'); p.inside(19, 15, 16, 10, () => { p.box(2, 11, 28, 8, '#c79a69'); for (let x = 5; x < 28; x += 4) p.box(x, 3, 1, 24, '#6d4c33'); }); p.oval(32, 15, 7, 10, '#b88a5a'); p.oval(33, 15, 4, 5, '#d9b07c'); p.eye(32, 6); p.eye(32, 21); } },
  lava: { name: '岩浆鱼', w: 40, h: 30, depth: 1, turns: 4, rod: 'fire', lv: 1, draw(p, t) {
    p.poly('#ff6d00', 11, 16, 1, 6 + t * 2, 5, 14, 0, 17, 5, 20, 1, 27 - t * 2); p.poly('#ff6d00', 13, 9, 14, 1 + t, 19, 6, 22, 0 + t, 26, 6, 30, 2 + t, 31, 10); p.oval(23, 17, 13, 9, '#4a2c2a');
    p.inside(23, 17, 13, 9, () => { p.poly('#ff9100', 10, 12, 16, 14, 19, 9, 21, 9, 18, 16, 11, 14); p.poly('#ffd740', 14, 24, 18, 19, 24, 21, 28, 17, 29, 19, 25, 23, 19, 21, 16, 26); p.box(24, 12, 2, 4, '#ff9100'); p.box(22, 11, 3, 2, '#ff9100'); }); p.poly('#ff6d00', 21, 19, 15, 23 + t, 19, 25); p.eye(29, 12, 3); p.box(32, 20, 4, 1, '#ffd740'); } },
  anomalo: { name: '奇虾', w: 62, h: 32, depth: 1, turns: 4.5, rod: 'fire', lv: 2, ancient: true, draw(p, t) {
    p.poly('#ef6c00', 10, 15, 1, 6 + t, 4, 5 + t, 14, 13); p.poly('#ef6c00', 10, 17, 1, 26 - t, 4, 27 - t, 14, 19); for (let i = 0; i < 7; i++) { const x = 11 + i * 5, s = (i + t) % 2 * 2; p.poly('#ffb74d', x, 13, x - 3, 5 + s, x + 3, 5 + s, x + 5, 13); p.poly('#ffb74d', x, 19, x - 3, 27 - s, x + 3, 27 - s, x + 5, 19); }
    p.oval(26, 16, 18, 6, '#f4703a'); p.inside(26, 16, 18, 6, () => { for (let x = 10; x < 44; x += 5) p.box(x, 9, 1, 14, '#b53d12'); }); p.oval(43, 16, 7, 7, '#f4703a');
    p.poly('#d84315', 47, 11, 56, 8 + t, 61, 12 + t, 59, 15 + t, 55, 12 + t, 48, 14); p.poly('#d84315', 47, 21, 56, 24 - t, 61, 20 - t, 59, 17 - t, 55, 20 - t, 48, 18); p.oval(42, 6, 3.5, 3.5, '#ffe0b2'); p.oval(42, 26, 3.5, 3.5, '#ffe0b2'); p.eye(41, 5); p.eye(41, 25); } },
  bunny: { name: '海兔', w: 40, h: 28, depth: 0, turns: 3, rod: 'rainbow', lv: 1, draw(p, t) {
    ['#ff5252', '#ffb300', '#66bb6a', '#29b6f6', '#ab47bc'].forEach((v, i) => p.oval(7 + i * 5, 12 - (i % 2 ? 2 : 0) - t * (i % 2), 3.5, 5, v)); p.poly('#f8bbd0', 27, 10, 25 - t, 1, 29 - t, 1, 31, 10); p.poly('#f8bbd0', 32, 10, 33 + t, 1, 37 + t, 2, 35, 11);
    p.oval(19, 18, 17, 6, '#fff'); p.oval(31, 14, 7, 7, '#fff'); p.inside(19, 18, 17, 6, () => { p.box(0, 21, 40, 5, '#f8bbd0'); [[8, 17], [14, 16], [20, 17]].forEach(([x, y]) => p.box(x, y, 2, 2, '#29b6f6')); }); p.eye(32, 11); p.box(31, 17, 2, 1, '#f48fb1'); } },
  ichthyo: { name: '鱼龙', w: 66, h: 32, depth: 1, turns: 5, rod: 'rainbow', lv: 3, ancient: true, draw(p, t) {
    p.poly('#00796b', 13, 17, 2, 4 + t * 2, 8, 16, 2, 29 - t * 2); p.poly('#00796b', 26, 10, 27, 1, 37, 10); p.oval(31, 17, 20, 8, '#26a69a'); p.oval(46, 16, 8, 6, '#26a69a'); p.poly('#26a69a', 48, 13, 65, 17, 65, 19, 48, 21);
    p.inside(31, 17, 20, 8, () => { p.oval(35, 25, 21, 6, '#e0f2f1'); for (let x = 16; x < 40; x += 6) p.box(x, 9, 2, 6, '#00796b'); }); p.box(52, 18, 12, 1, INK); for (let x = 53; x < 63; x += 3) p.box(x, 19, 1, 1, '#fff'); p.poly('#00796b', 37, 21, 28, 31 - t, 42, 24); p.eye(45, 12, 4); } },
  volt: { name: '电鳗', w: 64, h: 28, depth: 1, turns: 4.5, rod: 'thunder', lv: 1, draw(p, t) {
    for (let x = 2; x < 52; x++) { const y = 15 + Math.sin(x / 7 + t * 1.3) * 5 * (1 - x / 80), r = 2 + Math.min(3.5, x / 9); p.box(x, y - r, 1, r * 2, '#3949ab'); p.box(x, y + r - 2, 1, 3, '#7986cb'); if (x % 9 < 3) p.box(x, y - 2 + x % 9, 1, 2, '#ffe14d'); }
    p.oval(53, 13, 9, 6, '#3949ab'); p.box(55, 16, 7, 1, INK); p.eye(54, 8, 3); for (const [x, y] of [[14, 2], [32, 1], [44, 22]]) { const q = y + t * 2; p.poly('#ffe14d', x + 3, q, x, q + 3, x + 2, q + 3, x, q + 6, x + 5, q + 2, x + 3, q + 2); } } },
  helico: { name: '旋齿鲨', w: 68, h: 34, depth: 2, turns: 5.5, rod: 'thunder', lv: 3, ancient: true, draw(p, t) {
    p.poly('#4a5d8f', 13, 16, 1, 3 + t * 2, 8, 15, 3, 28 - t * 2); p.poly('#4a5d8f', 26, 9, 29, 1, 38, 9); p.poly('#4a5d8f', 32, 20, 24, 31, 40, 21); p.oval(35, 15, 24, 8, '#7189c4'); p.poly('#7189c4', 48, 8, 67, 13, 66, 16, 48, 17); p.poly('#7189c4', 44, 21, 50, 28, 60, 28, 62, 23, 52, 18);
    p.inside(35, 15, 24, 8, () => p.oval(34, 24, 24, 7, '#eef2fb')); p.poly('#5a1f33', 49, 17, 66, 16, 61, 22, 51, 21); for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283 + t * .35; p.poly('#fff', 57 + Math.cos(a - .4) * 3, 21 + Math.sin(a - .4) * 3, 57 + Math.cos(a) * 6.5, 21 + Math.sin(a) * 6.5, 57 + Math.cos(a + .4) * 3, 21 + Math.sin(a + .4) * 3); } p.oval(57, 21, 3.5, 3.5, '#d7dff2'); p.oval(57, 21, 1.6, 1.6, '#8a3350'); p.eye(50, 10, 3); for (let x = 40; x < 46; x += 2) p.box(x, 13, 1, 5, '#4a5d8f'); } },
  starry: { name: '星空海星', w: 36, h: 34, depth: 0, turns: 3.5, rod: 'galaxy', lv: 1, draw(p, t) {
    const pts = []; for (let i = 0; i < 10; i++) { const a = i * .6283 - 1.571 + (t ? .1 : -.1), r = i % 2 ? 8 : 16; pts.push(18 + Math.cos(a) * r, 18 + Math.sin(a) * r); } p.poly('#5e35b1', ...pts); p.oval(18, 18, 9, 9, '#7e57c2'); p.oval(15, 14, 4, 2, '#b39ddb');
    [[18, 5], [7, 14], [28, 14], [11, 28], [25, 28]].forEach(([x, y], i) => p.box(x - 1, y, 2, 2, (i + t) % 2 ? '#fff59d' : '#fff')); p.eye(13, 16); p.eye(20, 16); p.box(16, 22, 4, 1, INK); } },
  plesio: { name: '蛇颈龙', w: 74, h: 40, depth: 1, turns: 5.5, rod: 'galaxy', lv: 3, ancient: true, draw(p, t) {
    p.poly('#5a4bb0', 14, 26, 1, 22 + t * 3, 14, 31); for (let x = 38; x < 64; x++) { const k = (x - 38) / 26, y = 24 - Math.sin(k * 1.6) * 14, r = 5 - k * 2; p.box(x, y - r, 1, r * 2, '#8c7ae6'); p.box(x, y + r - 2, 1, 2, '#e4defc'); }
    p.oval(28, 26, 17, 9, '#8c7ae6'); p.inside(28, 26, 17, 9, () => { p.oval(30, 35, 18, 6, '#e4defc'); [[18, 21], [24, 19], [30, 21], [36, 20], [21, 26]].forEach(([x, y]) => p.box(x, y, 2, 2, '#fff59d')); }); p.poly('#5a4bb0', 37, 29, 30, 39 - t * 3, 43, 32); p.poly('#5a4bb0', 20, 30, 10, 38 - t * 3, 26, 33); p.oval(65, 9, 7, 4.5, '#8c7ae6'); p.box(66, 11, 7, 1, INK); p.eye(64, 5); } },
  golden: { name: '金龙鱼', w: 58, h: 28, depth: 1, turns: 4.5, rod: 'dragon', lv: 1, draw(p, t) {
    p.poly('#e53935', 12, 15, 1, 6 + t * 2, 4, 15, 1, 25 - t * 2); p.poly('#e53935', 14, 10, 18, 3, 32, 9); p.poly('#e53935', 14, 19, 18, 26, 32, 20); p.oval(29, 15, 19, 7, '#ffb300'); p.oval(43, 14, 7, 6, '#ffca28');
    p.inside(29, 15, 19, 7, () => { for (let y = 0; y < 4; y++) for (let x = 0; x < 8; x++) p.box(12 + x * 4 + y % 2 * 2, 9 + y * 3, 2, 2, '#ffe57f'); p.box(8, 20, 40, 3, '#fff3c4'); }); p.poly('#e53935', 38, 18, 31, 24 - t, 40, 21); p.box(49, 15, 6, 1, '#c62828'); p.box(54, 13 - t, 3, 2 + t, '#c62828'); p.box(48, 18, 5, 1, '#c62828'); p.box(52, 18, 3, 2 + t, '#c62828'); p.eye(43, 10, 3); } },
  dunk: { name: '邓氏鱼', w: 62, h: 38, depth: 1, turns: 5.5, rod: 'dragon', lv: 2, ancient: true, draw(p, t) {
    p.poly('#7d5a3c', 14, 20, 1, 9 + t * 2, 6, 20, 1, 31 - t * 2); p.poly('#7d5a3c', 20, 12, 24, 4, 32, 11); p.oval(26, 20, 16, 9, '#a67c52'); p.inside(26, 20, 16, 9, () => p.oval(24, 29, 16, 6, '#e8d3b0')); p.poly('#7d5a3c', 27, 25, 22, 35 - t, 34, 28);
    p.oval(44, 19, 14, 14, '#8d99a6'); p.inside(44, 19, 14, 14, () => { p.oval(42, 10, 10, 4, '#b7c1cb'); p.box(38, 4, 1, 30, '#5b6773'); p.box(30, 20, 14, 1, '#5b6773'); p.poly('#4a1f2b', 44, 21, 60, 18, 60, 27, 47, 27); }); p.poly('#fff', 49, 20, 58, 18, 55, 25); p.poly('#fff', 48, 27, 57, 28, 53, 22); p.eye(46, 11, 4); } },
  megalo: { name: '巨齿鲨', w: 76, h: 40, depth: 2, turns: 6, rod: 'dragon', lv: 3, ancient: true, draw(p, t) {
    p.poly('#3f4a5a', 14, 20, 1, 4 + t * 2, 9, 20, 2, 36 - t * 2); p.poly('#3f4a5a', 30, 10, 34, 1, 45, 10); p.poly('#3f4a5a', 40, 28, 31, 39, 50, 29); p.oval(43, 20, 31, 12, '#66758a'); p.inside(43, 20, 31, 12, () => { p.oval(46, 33, 31, 11, '#f3f6fa'); p.poly('#7a1f35', 54, 22, 76, 17, 76, 27, 58, 28); });
    for (let i = 0; i < 5; i++) { p.poly('#fff', 56 + i * 3.4, 22 - i * .7, 60 + i * 3.4, 21 - i * .7, 58 + i * 3.4, 25 - i * .5); if (i < 4) p.poly('#fff', 58 + i * 3.4, 29 - i * .6, 62 + i * 3.4, 28 - i * .6, 60 + i * 3.4, 25 - i * .3); } for (let x = 45; x < 53; x += 3) p.box(x, 16, 1, 7, '#3f4a5a'); p.poly('#c94b4b', 36, 13, 42, 11, 41, 13, 37, 15); p.eye(59, 13, 3); p.box(58, 11, 5, 1, INK); } },
  mosa: { name: '沧龙', w: 76, h: 36, depth: 2, turns: 6, rod: 'dragon', lv: 3, ancient: true, draw(p, t) {
    for (let x = 3; x < 26; x++) { const y = 19 + Math.sin(x / 6 + t * 1.4) * 4 * (1 - x / 26), r = 1.5 + x / 6; p.box(x, y - r, 1, r * 2, '#2e7d5b'); p.box(x, y + r - 1, 1, 2, '#d7e8a8'); } p.poly('#1b5e43', 10, 16 + t, 1, 6 + t * 3, 3, 20, 2, 27 - t, 9, 21);
    p.oval(36, 18, 18, 9, '#2e7d5b'); p.inside(36, 18, 18, 9, () => p.oval(38, 28, 20, 7, '#d7e8a8')); for (let x = 20; x < 50; x += 5) p.poly('#1b5e43', x, 11, x + 2, 6 + Math.abs(x - 35) / 6, x + 5, 11); p.poly('#1b5e43', 42, 23, 34, 34 - t, 49, 26); p.poly('#1b5e43', 26, 24, 19, 32 - t, 31, 26);
    p.oval(54, 15, 9, 7, '#2e7d5b'); p.poly('#2e7d5b', 54, 8, 74, 12, 75, 16, 54, 18); p.poly('#7a1f35', 54, 16, 74, 16, 71, 22, 56, 22); p.poly('#3c9670', 52, 20, 71, 23, 69, 27, 52, 24); for (let x = 59; x < 73; x += 4) { p.poly('#fff', x, 16, x + 3, 16, x + 1, 20); p.poly('#fff', x - 1, 23, x + 2, 23, x, 20); } p.eye(56, 9, 3); } },
  silver: { name: '银鱼', w: 18, h: 12, depth: 0, turns: 0, draw(p, t) {
    p.poly('#8fb3cf', 6, 6, 1, 2 + t, 1, 10 - t); p.oval(10, 6, 6, 3.6, '#cfe6f5'); p.box(6, 7, 9, 1, '#fff'); p.box(13, 5, 1, 1, INK); } },
};
const cache = {};
// 一种鱼的两帧 (尾巴摆动)
function sprite(kind) { return cache[kind] ||= [0, 1].map(t => pixelate(FISH[kind].w, FISH[kind].h, p => FISH[kind].draw(p, t))); }

// 小渔船 + 拿鱼竿的小猫。鱼竿尖在 (ROD.x, ROD.y)
const ROD = { x: 66, y: 9 };
function boat(noRod) { // noRod:不画鱼竿,换别的鱼竿时用 (rods.js)
  return cache[noRod ? 'boat0' : 'boat'] ||= pixelate(72, 52, p => {
    p.box(21, 3, 2, 33, '#7a4f28'); for (let i = 0; i < 4; i++) p.poly(i % 2 ? '#fff' : '#ff5d6c', 20, 5 + i * 6, 20, 11 + i * 6, 5 - i, 11 + i * 6, 7 - i, 5 + i * 6); p.poly('#ffd600', 23, 2, 30, 4, 23, 7);
    p.poly('#a8682f', 1, 35, 60, 35, 53, 50, 8, 50); p.box(1, 34, 60, 3, '#d99a55'); p.poly('#7a4f28', 5, 43, 57, 43, 56, 45, 6, 45); [18, 30, 42].forEach(x => { p.oval(x, 40, 2, 2, '#ffe9b8'); });
    p.box(36, 24, 10, 11, '#29a3dc'); p.oval(41, 18, 7, 6, '#ffb74d'); p.poly('#ffb74d', 35, 15, 35, 9, 40, 13); p.poly('#ffb74d', 42, 13, 47, 9, 47, 15); p.box(38, 17, 2, 2, INK); p.box(43, 17, 2, 2, INK); p.box(40, 20, 2, 1, '#c2585f'); p.box(45, 26, 7, 3, '#ffb74d');
    if (!noRod) p.poly('#5d3a1a', 49, 30, 51, 31, ROD.x + 1, ROD.y, ROD.x - 1, ROD.y - 1);
  });
}
const PEARL = () => cache.pearl ||= pixelate(16, 16, p => { p.oval(8, 8, 6, 6, '#f3eefc'); p.oval(9, 10, 4, 3, '#d9cdf0'); p.box(5, 4, 3, 2, '#fff'); });

// 背景:天空、海水、光柱、远处的山、沙地、珊瑚。缩小 4 倍画,放大后是大像素
function scenery(W, H, sea) {
  const k = 4, w = Math.ceil(W / k), h = Math.ceil(H / k), s = Math.round(sea / k), e = canvas(w, h), c = e.getContext('2d'), p = pen(c);
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const bands = (y0, y1, colors) => { const n = (y1 - y0) / colors.length; colors.forEach((v, i) => p.box(0, Math.floor(y0 + i * n), w, Math.ceil(n) + 1, v)); };
  bands(0, s, ['#6cc4f2', '#86d0f5', '#a3ddf8', '#c4ebfb']);
  bands(s, h, ['#2fa8e0', '#2797d4', '#2087c7', '#1a77b8', '#1668a8', '#125997', '#0f4b86', '#0c3f75']);
  c.globalAlpha = .09; for (let i = 0; i < 5; i++) { const x = w * (.08 + i * .22); p.poly('#fff', x, s, x + w * .05, s, x + w * .05 - h * .22, h, x - w * .04 - h * .22, h); }
  c.globalAlpha = .45; for (let i = 0; i < 7; i++) p.oval(w * i / 6, h, w * (.08 + rnd() * .08), h * (.1 + rnd() * .2), '#0b3a6b'); c.globalAlpha = 1;
  const floor = h - 9; p.box(0, floor, w, 9, '#d8b878'); for (let x = 0; x < w; x += 3) p.box(x, floor - (rnd() * 3 | 0), 3, 3, '#d8b878'); for (let i = 0; i < w / 3; i++) p.box(rnd() * w | 0, floor + (rnd() * 8 | 0), 2, 1, rnd() < .5 ? '#b8965a' : '#f0d7a0');
  for (let i = 0; i < w / 14; i++) { // 珊瑚和石头
    const x = rnd() * w | 0, v = rnd();
    if (v < .35) { const col = ['#ff7f9e', '#ff9d5c', '#c77dff'][rnd() * 3 | 0]; p.box(x, floor - 7, 2, 9, col); p.box(x - 3, floor - 5, 2, 4, col); p.box(x - 3, floor - 2, 4, 2, col); p.box(x + 3, floor - 8, 2, 5, col); p.box(x + 1, floor - 4, 4, 2, col); } else if (v < .6) p.oval(x, floor + 1, 3 + rnd() * 3, 3, '#5f7489');
  }
  return e;
}

window.DiaoYuArt = { pixelate, FISH, sprite, boat, ROD, scenery, PEARL, INK };
})();
