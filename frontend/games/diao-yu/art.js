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

// 每种鱼:名字、画布大小、住多深 (0 浅 1 中 2 深)、要摇几圈、是不是稀有、怎么画 (头朝右;t 是尾巴摆动,0 或 1)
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
  seahorse: { name: '海马', w: 26, h: 36, depth: 0, turns: 3, rare: true, draw(p, t) {
    p.poly('#ff8f00', 7, 13, 1, 10 + t * 2, 2, 20 - t * 2, 7, 22); p.poly('#ff8f00', 11, 6, 12, 1, 15, 3, 17, 5); p.oval(12, 27, 3.5, 5, '#ffb300'); p.oval(15, 32, 4, 2.5, '#ffb300'); p.box(17, 28, 2, 4, '#ffb300');
    p.oval(12, 18, 6, 8, '#ffca28'); p.inside(12, 18, 6, 8, () => { for (let y = 12; y < 26; y += 4) p.box(6, y, 12, 1, '#ff8f00'); p.oval(17, 19, 4, 7, '#fff3c4'); }); p.oval(14, 8, 5.5, 4.5, '#ffca28'); p.box(18, 8, 6, 3, '#ffb300'); p.eye(14, 6); } },
  octopus: { name: '章鱼', w: 42, h: 38, depth: 1, turns: 4.5, rare: true, draw(p, t) {
    for (let i = 0; i < 5; i++) { const x = 8 + i * 6.5, s = (i % 2 ? 1 : -1) * (t ? 2 : -1); p.poly('#d81b60', x - 3, 20, x + 3, 20, x + 2 + s, 32, x + 4 + s, 35, x - 1 + s, 35, x - 2 + s, 31); }
    p.oval(21, 14, 14, 12, '#f06292'); p.inside(21, 14, 14, 12, () => { p.oval(17, 5, 7, 4, '#f8a5c2'); [[10, 14], [13, 19], [9, 9]].forEach(([x, y]) => p.box(x, y, 3, 2, '#d81b60')); }); p.eye(21, 12, 3); p.eye(29, 12, 3); p.box(25, 19, 4, 1, INK); } },
  whale: { name: '蓝鲸', w: 76, h: 40, depth: 2, turns: 6, rare: true, draw(p, t) {
    p.poly('#1e88e5', 14, 24, 7, 17, 1, 9 + t * 3, 10, 11 + t * 2, 14, 15, 18, 8 + t * 2, 22, 12, 18, 22); p.oval(45, 25, 29, 12, '#42a5f5'); p.inside(45, 25, 29, 12, () => { p.oval(52, 37, 28, 11, '#e3f2fd'); for (let x = 40; x < 72; x += 5) p.box(x, 30, 1, 8, '#90b8d8'); p.oval(48, 14, 20, 3, '#7cc4fa'); });
    p.poly('#1e88e5', 38, 31, 32, 39 - t, 46, 34); p.eye(62, 21, 3); p.box(50, 4, 2, 8, '#b3e5fc'); p.box(46, 2 + t, 4, 2, '#b3e5fc'); p.box(52, 2 + t, 4, 2, '#b3e5fc'); } },
  silver: { name: '银鱼', w: 18, h: 12, depth: 0, turns: 0, draw(p, t) {
    p.poly('#8fb3cf', 6, 6, 1, 2 + t, 1, 10 - t); p.oval(10, 6, 6, 3.6, '#cfe6f5'); p.box(6, 7, 9, 1, '#fff'); p.box(13, 5, 1, 1, INK); } },
};
const cache = {};
// 一种鱼的两帧 (尾巴摆动)
function sprite(kind) { return cache[kind] ||= [0, 1].map(t => pixelate(FISH[kind].w, FISH[kind].h, p => FISH[kind].draw(p, t))); }

// 小渔船 + 拿鱼竿的小猫。鱼竿尖在 (ROD.x, ROD.y)
const ROD = { x: 66, y: 9 };
function boat() {
  return cache.boat ||= pixelate(72, 52, p => {
    p.box(21, 3, 2, 33, '#7a4f28'); for (let i = 0; i < 4; i++) p.poly(i % 2 ? '#fff' : '#ff5d6c', 20, 5 + i * 6, 20, 11 + i * 6, 5 - i, 11 + i * 6, 7 - i, 5 + i * 6); p.poly('#ffd600', 23, 2, 30, 4, 23, 7);
    p.poly('#a8682f', 1, 35, 60, 35, 53, 50, 8, 50); p.box(1, 34, 60, 3, '#d99a55'); p.poly('#7a4f28', 5, 43, 57, 43, 56, 45, 6, 45); [18, 30, 42].forEach(x => { p.oval(x, 40, 2, 2, '#ffe9b8'); });
    p.box(36, 24, 10, 11, '#29a3dc'); p.oval(41, 18, 7, 6, '#ffb74d'); p.poly('#ffb74d', 35, 15, 35, 9, 40, 13); p.poly('#ffb74d', 42, 13, 47, 9, 47, 15); p.box(38, 17, 2, 2, INK); p.box(43, 17, 2, 2, INK); p.box(40, 20, 2, 1, '#c2585f'); p.box(45, 26, 7, 3, '#ffb74d');
    p.poly('#5d3a1a', 49, 30, 51, 31, ROD.x + 1, ROD.y, ROD.x - 1, ROD.y - 1);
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

window.DiaoYuArt = { FISH, sprite, boat, ROD, scenery, PEARL, INK };
})();
