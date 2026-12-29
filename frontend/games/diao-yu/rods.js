// === 海底钓鱼 (diao-yu) 的鱼竿和特效 ===
// 每根鱼竿:名字、颜色、鱼线怎么画、冒什么粒子、鱼身上的光、3 级的大招。全是代码画的,没有素材文件。
// 价格和收线快慢在 backend/diao_yu.py 的 RODS;这里只管好看。
// 1 级:鱼线和水花有特效;2 级:鱼身上也有,粒子更多;3 级:鱼上船时放大招。
// window.DiaoYuRods = { RODS, icon(kind), boat(kind), fx(calm) }

(function () {
const { pixelate, boat: plainBoat, ROD, INK } = window.DiaoYuArt;
const TAU = Math.PI * 2, RAINBOW = ['#ff5252', '#ff9d3c', '#ffe14d', '#66e07a', '#4fc3f7', '#b388ff'];
const MAX_BITS = 320; // 同时最多几个粒子,旧平板也要跑得动
const rnd = (a, b) => a + Math.random() * (b - a), pick = a => a[Math.floor(Math.random() * a.length)];

/* ---------- 大招里的像素小动物 ---------- */
const art = {};
const phoenix = t => (art['p' + t] ||= pixelate(64, 48, p => {
  p.poly('#ff7043', 22, 26, 2, 30 + t * 3, 10, 26, 0, 20 + t * 2, 14, 20); p.poly('#ffb300', 22, 25, 6, 25 + t * 3, 16, 22);
  const y = t ? 40 : 4; p.poly('#e53935', 24, 24, 20, y, 30, y + (t ? -5 : 5), 40, y + (t ? -4 : 6), 42, 22); p.poly('#ff8f00', 27, 24, 25, t ? 34 : 10, 38, t ? 32 : 13, 39, 23);
  p.oval(34, 24, 13, 6, '#ff7043'); p.oval(34, 26, 10, 3, '#ffca28'); p.oval(48, 19, 6, 5, '#ff7043'); p.poly('#ffd600', 53, 17, 61, 20, 53, 22); p.poly('#ffd600', 46, 15, 40, 7, 49, 13, 48, 6, 52, 15); p.eye(49, 17);
}));
const dragonHead = () => (art.d ||= pixelate(44, 36, p => {
  p.poly('#e53935', 14, 10, 1, 4, 8, 14, 0, 18, 9, 21, 2, 29, 16, 27); p.poly('#fff3c4', 16, 11, 9, 1, 21, 9); p.poly('#fff3c4', 22, 10, 19, 0, 27, 9);
  p.oval(20, 18, 10, 9, '#ffc107'); p.poly('#ffc107', 22, 12, 40, 14, 42, 20, 24, 22); p.poly('#c62828', 25, 21, 40, 21, 36, 25, 24, 26); p.poly('#ffb300', 20, 24, 36, 25, 34, 29, 20, 29); [28, 33, 38].forEach(x => p.poly('#fff', x, 20, x + 3, 20, x + 1, 24));
  p.box(37, 14, 3, 2, '#c77800'); p.eye(24, 12, 4);
}));

/* ---------- 画特效的小工具 ---------- */
function curve(sc) { // 鱼线:从竿尖到鱼钩的弧线。返回"走到百分之几时在哪里"
  const [x0, y0] = sc.top, [x1, y1] = sc.hook, mx = (x0 + x1) / 2 + (sc.shake || 0), my = (y0 + y1) / 2, len = Math.hypot(x1 - x0, y1 - y0) || 1, nx = -(y1 - y0) / len, ny = (x1 - x0) / len;
  const at = (k, side = 0) => { const a = (1 - k) * (1 - k), b = 2 * k * (1 - k), c = k * k; return [a * x0 + b * mx + c * x1 + nx * side, a * y0 + b * my + c * y1 + ny * side]; };
  return { at, len };
}
function stroke(c, ln, width, color, side = () => 0, step = 10) {
  c.strokeStyle = color; c.lineWidth = width; c.beginPath(); const n = Math.max(2, Math.ceil(ln.len / step)); for (let i = 0; i <= n; i++) c.lineTo(...ln.at(i / n, side(i / n, i))); c.stroke();
}
// color 要写成六位 (#ff9800),后面会接透明度
function glow(c, x, y, r, color, a = 1) { const q = c.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, color); q.addColorStop(1, color + '00'); c.globalAlpha *= a; c.fillStyle = q; c.fillRect(x - r, y - r, r * 2, r * 2); c.globalAlpha /= a; }
function star(c, x, y, r, rot = 0) { c.beginPath(); for (let i = 0; i < 10; i++) { const a = rot + i * TAU / 10, q = i % 2 ? r * .45 : r; c.lineTo(x + Math.sin(a) * q, y - Math.cos(a) * q); } c.fill(); }
function flake(c, x, y, r, rot, w) { c.lineWidth = w; c.beginPath(); for (let i = 0; i < 6; i++) { const a = rot + i * TAU / 6, X = Math.cos(a), Y = Math.sin(a); c.moveTo(x, y); c.lineTo(x + X * r, y + Y * r); for (const s of [-1, 1]) { const b = a + s * .75; c.moveTo(x + X * r * .55, y + Y * r * .55); c.lineTo(x + X * r * .55 + Math.cos(b) * r * .35, y + Y * r * .55 + Math.sin(b) * r * .35); } } c.stroke(); }
function bubble(c, x, y, r, color) { c.strokeStyle = color; c.lineWidth = Math.max(1.5, r * .12); c.globalAlpha *= .25; c.fillStyle = color; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); c.globalAlpha *= 4; c.stroke(); c.fillStyle = '#fff'; c.fillRect(x - r * .5, y - r * .55, r * .3, r * .3); }
function bolt(c, x0, y0, x1, y1, seed, wide, size) { // 一道闪电。seed 不变形状就不变
  const n = 9, at = i => { const k = i / n, v = Math.sin(seed * 12.9 + i * 78.2) * 43758.5, j = i && i < n ? (v - Math.floor(v) - .5) * size : 0; return [x0 + (x1 - x0) * k + j, y0 + (y1 - y0) * k]; };
  for (const [w, col] of [[wide * 3.2, '#5b8cff88'], [wide * 1.6, '#ffe14d'], [wide * .7, '#fff']]) { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); for (let i = 0; i <= n; i++) c.lineTo(...at(i)); c.stroke(); }
}

/* ---------- 鱼竿 ---------- */
// sc 是这一刻的画面:{ t 时间, S 缩放, lv 等级, state, top 竿尖, hook 鱼钩, fish 钩住的鱼 { x, y, r } 或没有, W, H, sea 水面 }
// bit(b) 冒一个粒子;act(秒, 画法) 放一段动画,画法收到 k (0→1) 和 sc
const RODS = {
  wood: { name: '木头竿', c: '#29a3dc', hi: '#81d4fa', lo: '#04588f', shaft: ['#5d3a1a', '#7a4f28'], say: ['老朋友，稳稳的'], deco() {} },

  bubble: { name: '泡泡竿', c: '#ff80ab', hi: '#ffc1d9', lo: '#ad1457', shaft: ['#ff80ab', '#80deea'], say: ['一串彩色泡泡', '鱼住进泡泡里', '大招：巨大泡泡！'],
    sound: [523, 659, 784, 1047, 1319],
    deco(p) { [[31, 24, 5, '#80deea'], [20, 13, 4, '#f8bbd0'], [38, 29, 3, '#b39ddb']].forEach(([x, y, r, c]) => { p.oval(x, y, r, r, c); p.box(x - r / 2, y - r / 2, 2, 2, '#fff'); }); },
    line(c, sc, ln) { stroke(c, ln, 2, '#ffffffaa'); const n = Math.ceil(ln.len / (26 * sc.S)); for (let i = 0; i <= n; i++) { const k = ((i + sc.t * 1.2) % (n + 1)) / (n + 1), [x, y] = ln.at(k, Math.sin(sc.t * 4 + i * 2) * 4 * sc.S); bubble(c, x, y, (5 + i % 3 * 2.5) * sc.S, RAINBOW[i % 6]); } },
    emit(fx, sc, ln) { const [x, y] = ln.at(Math.random(), rnd(-6, 6)); fx.bit({ x, y, vx: rnd(-20, 20), vy: rnd(-70, -30), life: rnd(.8, 1.5), size: rnd(4, 9), color: pick(RAINBOW), shape: 'bubble' }); },
    aura(c, sc, f) { bubble(c, f.x, f.y, f.r * (1.12 + Math.sin(sc.t * 5) * .04), RAINBOW[Math.floor(sc.t * 3) % 6]); },
    burst: { shape: 'bubble', colors: RAINBOW, up: -60, size: 10 },
    big(fx, sc) { for (let i = 0; i < 7; i++) { const x = sc.W * (.1 + i * .13), r = rnd(38, 80) * sc.S, d = rnd(0, .3), col = RAINBOW[i % 6]; fx.act(2, (c, k, s) => { const q = Math.max(0, k - d) / (1 - d); if (!q) return; if (q > .85) { c.globalAlpha = (1 - q) / .15; c.strokeStyle = col; flake(c, x, s.H - (s.H + r) * q * .9, r * 1.3, 0, 4); return; } bubble(c, x + Math.sin(q * 9 + i) * 16 * s.S, s.H - (s.H + r) * q * .9, r * Math.min(1, .4 + q * 2), col); }); } } },

  ice: { name: '冰霜竿', c: '#4dd0e1', hi: '#e0f7fa', lo: '#00838f', shaft: ['#b2ebf2', '#4dd0e1'], say: ['冰晶鱼线，飘雪花', '鱼冻成大冰块', '大招：暴风雪！'],
    sound: [1568, 1319, 1760, 2093, 2637],
    deco(p) { p.poly('#e0f7fa', 26, 21, 24, 8, 30, 15, 37, 9, 35, 18, 43, 20, 33, 25); p.poly('#80deea', 28, 21, 29, 14, 32, 20); },
    line(c, sc, ln) { stroke(c, ln, 7 * sc.S, '#80deea66'); stroke(c, ln, 3 * sc.S, '#e0f7fa'); const n = Math.ceil(ln.len / (22 * sc.S)); c.fillStyle = '#b2ebf2'; for (let i = 1; i < n; i++) { const s = i % 2 ? 1 : -1, k = i / n, a = ln.at(k - .2 / n), b = ln.at(k + .2 / n), t = ln.at(k + .25 / n, s * (9 + i % 3 * 3) * sc.S); c.beginPath(); c.moveTo(...a); c.lineTo(...t); c.lineTo(...b); c.fill(); } },
    emit(fx, sc, ln) { const [x, y] = ln.at(Math.random(), rnd(-8, 8)); fx.bit({ x, y, vx: rnd(-25, 25), vy: rnd(15, 60), life: rnd(.9, 1.6), size: rnd(5, 10), color: pick(['#fff', '#b2ebf2', '#e0f7fa']), shape: 'flake', spin: rnd(-2, 2) }); },
    aura(c, sc, f) { const r = f.r * 1.12; c.fillStyle = '#b2ebf280'; c.strokeStyle = '#e0f7fa'; c.lineWidth = 4 * sc.S; c.beginPath(); for (let i = 0; i < 8; i++) { const a = i * TAU / 8 + .3, q = r * (i % 2 ? .92 : 1.08); c.lineTo(f.x + Math.cos(a) * q, f.y + Math.sin(a) * q); } c.closePath(); c.fill(); c.stroke(); c.fillStyle = '#ffffffcc'; c.fillRect(f.x - r * .6, f.y - r * .55, r * .4, 5 * sc.S); c.fillRect(f.x - r * .6, f.y - r * .38, r * .18, 5 * sc.S); },
    burst: { shape: 'flake', colors: ['#fff', '#80deea', '#b2ebf2'], up: 0, size: 11 },
    big(fx, sc) { fx.act(1.7, (c, k, s) => { c.globalAlpha = Math.min(1, (1 - k) * 2); const r = Math.min(s.W, s.H) * .42 * Math.min(1, k * 2.6), x = s.top[0], y = s.sea + (s.H - s.sea) * .4; for (const [w, col] of [[16, '#4dd0e1'], [7, '#fff']]) { c.strokeStyle = col; flake(c, x, y, r, k * 1.4, w * s.S); } });
      for (let i = 0; i < 70; i++) fx.bit({ x: rnd(-sc.W * .3, sc.W), y: rnd(-sc.H * .5, sc.H * .5), vx: rnd(120, 260), vy: rnd(160, 320), life: rnd(1.2, 2), size: rnd(6, 14), color: pick(['#fff', '#b2ebf2']), shape: 'flake', spin: 3 }); } },

  fire: { name: '火焰竿', c: '#ff7043', hi: '#ffcc80', lo: '#a12a0c', shaft: ['#e53935', '#ff9800'], say: ['鱼线会着火', '鱼变成火球', '大招：火凤凰！'],
    sound: [220, 294, 392, 587, 880],
    deco(p) { p.poly('#e53935', 21, 23, 20, 12, 26, 16, 29, 3, 35, 13, 40, 9, 40, 22, 32, 28); p.poly('#ffb300', 25, 22, 25, 15, 29, 18, 31, 10, 35, 19, 33, 25); p.poly('#fff59d', 28, 22, 31, 16, 32, 23); },
    line(c, sc, ln) { const w = k => Math.sin(k * 26 - sc.t * 13) * 3 * sc.S; stroke(c, ln, 13 * sc.S, '#ff3d0055', w); stroke(c, ln, 7 * sc.S, '#ff7a1a', w); stroke(c, ln, 3 * sc.S, '#fff176', w); },
    emit(fx, sc, ln) { const [x, y] = ln.at(Math.random(), rnd(-3, 3)); fx.bit({ x, y, vx: rnd(-16, 16), vy: rnd(-130, -60), life: rnd(.35, .75), size: rnd(6, 13), color: '#fff176', to: ['#ff9800', '#e53935'], shape: 'box' }); },
    aura(c, sc, f) { glow(c, f.x, f.y, f.r * 1.9, '#ff6d00', .75); }, auraBits(fx, sc, f) { const a = rnd(0, TAU); fx.bit({ x: f.x + Math.cos(a) * f.r * .8, y: f.y + Math.sin(a) * f.r * .6, vx: rnd(-20, 20), vy: rnd(-170, -80), life: rnd(.3, .7), size: rnd(8, 16), color: '#fff176', to: ['#ff9800', '#e53935'], shape: 'box' }); },
    burst: { shape: 'box', colors: ['#fff176', '#ff9800', '#e53935'], up: -120, size: 13 },
    big(fx) { fx.act(1.9, (c, k, s) => { const x = -s.W * .15 + s.W * 1.3 * k, y = s.sea + (s.H - s.sea) * .55 - Math.sin(k * Math.PI) * s.H * .4, q = Math.min(6, 4.6 * s.S), b = phoenix(Math.floor(k * 14) % 2); glow(c, x, y, 190 * s.S, '#ff9800', .6); c.save(); c.translate(x, y); c.rotate(-.45 + k * .9); c.drawImage(b, -b.width * q / 2, -b.height * q / 2, b.width * q, b.height * q); c.restore();
      for (let i = 0; i < (fx.calm ? 1 : 4); i++) fx.bit({ x: x - rnd(20, 120) * s.S, y: y + rnd(-26, 30) * s.S, vx: rnd(-60, 0), vy: rnd(-50, 60), life: rnd(.4, .9), size: rnd(8, 18), color: '#fff176', to: ['#ff9800', '#e53935'], shape: 'box' }); }); } },

  rainbow: { name: '彩虹竿', c: '#b388ff', hi: '#e6d6ff', lo: '#5e35b1', shaft: RAINBOW, say: ['七彩鱼线，撒星星', '鱼披上彩虹', '大招：彩虹桥！'],
    sound: [523, 587, 659, 784, 880, 1047],
    deco(p) { RAINBOW.slice(0, 5).forEach((c, i) => { p.c.strokeStyle = c; p.c.lineWidth = 2.4; p.c.beginPath(); p.c.arc(30, 24, 15 - i * 2.2, Math.PI, TAU); p.c.stroke(); }); p.oval(16, 25, 4, 3, '#fff'); p.oval(43, 25, 4, 3, '#fff'); },
    line(c, sc, ln) { RAINBOW.forEach((col, i) => stroke(c, ln, 2.6 * sc.S, col, k => ((i - 2.5) * 2.5 + Math.sin(k * 14 - sc.t * 7) * 5 * Math.sin(k * Math.PI)) * sc.S)); },
    emit(fx, sc, ln) { const [x, y] = ln.at(Math.random(), rnd(-8, 8)); fx.bit({ x, y, vx: rnd(-45, 45), vy: rnd(-45, 45), life: rnd(.6, 1.2), size: rnd(6, 11), color: pick(RAINBOW), shape: 'star', spin: rnd(-4, 4) }); },
    aura(c, sc, f) { c.lineWidth = 5 * sc.S; RAINBOW.forEach((col, i) => { c.strokeStyle = col; c.beginPath(); c.arc(f.x, f.y, f.r * .95 + i * 5 * sc.S, sc.t * 3 + i * .25, sc.t * 3 + i * .25 + 4.4); c.stroke(); }); },
    burst: { shape: 'star', colors: RAINBOW, up: -60, size: 13 },
    big(fx, sc) { fx.act(2, (c, k, s) => { const R = Math.min(s.W * .48, (s.H - s.sea) * .95), w = R * .062, x = s.W / 2, y = s.sea + R * .98; c.globalAlpha = Math.min(1, (1 - k) * 3) * .92; c.lineWidth = w + 1; RAINBOW.forEach((col, i) => { c.strokeStyle = col; c.beginPath(); c.arc(x, y, R - i * w, Math.PI, Math.PI + Math.PI * Math.min(1, k * 2.4)); c.stroke(); }); });
      for (let i = 0; i < 50; i++) fx.bit({ x: rnd(0, sc.W), y: rnd(-sc.H * .4, sc.H * .3), vx: 0, vy: rnd(120, 260), life: rnd(1.2, 2), size: rnd(9, 18), color: pick(RAINBOW), shape: 'star', spin: rnd(-3, 3) }); } },

  thunder: { name: '闪电竿', c: '#ffd600', hi: '#fff59d', lo: '#3949ab', shaft: ['#ffd600', '#3949ab'], say: ['鱼线变成闪电', '鱼带电，噼里啪啦', '大招：雷神之锤！'],
    sound: [110, 1760, 147, 1319, 98],
    deco(p) { p.poly('#ffd600', 33, 2, 21, 17, 29, 17, 24, 30, 41, 12, 32, 12, 39, 3); p.poly('#fff9c4', 33, 5, 26, 15, 31, 14, 34, 9); },
    line(c, sc, ln) { const no = Math.floor(sc.t * 9), j = i => { const v = Math.sin((no * 7 + i) * 127.1) * 43758.5; return (v - Math.floor(v) - .5) * 20 * sc.S; }; stroke(c, ln, 9 * sc.S, '#5b8cff66', (k, i) => k && k < 1 ? j(i) : 0, 20 * sc.S); stroke(c, ln, 4.5 * sc.S, '#ffe14d', (k, i) => k && k < 1 ? j(i) : 0, 20 * sc.S); stroke(c, ln, 2 * sc.S, '#fff', (k, i) => k && k < 1 ? j(i) : 0, 20 * sc.S); },
    emit(fx, sc, ln) { const [x, y] = ln.at(Math.random()); fx.bit({ x, y, vx: rnd(-150, 150), vy: rnd(-150, 150), life: rnd(.15, .4), size: rnd(4, 8), color: pick(['#fff', '#ffe14d', '#8fb0ff']), shape: 'box' }); },
    aura(c, sc, f) { glow(c, f.x, f.y, f.r * 1.7, '#5b8cff', .7); const no = Math.floor(sc.t * 9); for (let i = 0; i < 4; i++) { const a = no * 1.7 + i * TAU / 4, b = a + .9, r = f.r * 1.15; bolt(c, f.x + Math.cos(a) * r, f.y + Math.sin(a) * r, f.x + Math.cos(b) * r, f.y + Math.sin(b) * r, no + i, 2 * sc.S, 18 * sc.S); } },
    burst: { shape: 'box', colors: ['#fff', '#ffe14d', '#8fb0ff'], up: 0, size: 8, fast: 2 },
    big(fx, sc) { if (!fx.calm) fx.act(.5, (c, k, s) => { c.globalAlpha = .4 * (1 - k); c.fillStyle = '#fffbe0'; c.fillRect(0, 0, s.W, s.H); }); // 只柔柔地亮一次,不连着闪,免得晃眼
      [.5, .16, .84, .32, .68].forEach((x, i) => fx.act(.55 + i * .35, (c, k, s) => { const q = (k * (.55 + i * .35) - i * .35) / .55; if (q < 0) return; c.globalAlpha = Math.min(1, (1 - q) * 2); const X = s.W * x, Y = s.sea + (s.H - s.sea) * (.55 + i % 2 * .25); bolt(c, X + 40 * s.S, 0, X, Y, i + 3, 6 * s.S, 90 * s.S); glow(c, X, Y, 110 * s.S, '#ffe14d', .8); })); } },

  galaxy: { name: '星空竿', c: '#7c4dff', hi: '#d1c4e9', lo: '#1a1050', shaft: ['#311b92', '#7c4dff', '#e040fb'], say: ['鱼线是一条银河', '星星绕着鱼转', '大招：流星雨！'],
    sound: [392, 523, 784, 1175, 1568, 2093],
    deco(p) { p.oval(31, 16, 8, 8, '#7c4dff'); p.oval(29, 13, 4, 3, '#b39ddb'); p.c.strokeStyle = '#ffd54f'; p.c.lineWidth = 2.4; p.c.beginPath(); p.c.ellipse(31, 16, 14, 4, -.4, 0, TAU); p.c.stroke(); p.oval(32, 13, 6, 3.5, '#7c4dff'); p.box(16, 7, 2, 2, '#fff59d'); p.box(42, 25, 2, 2, '#fff59d'); },
    line(c, sc, ln) { stroke(c, ln, 15 * sc.S, '#7c4dff44'); stroke(c, ln, 8 * sc.S, '#311b92'); stroke(c, ln, 2.5 * sc.S, '#e040fb', k => Math.sin(k * 20 - sc.t * 6) * 5 * sc.S); stroke(c, ln, 2.5 * sc.S, '#80d8ff', k => -Math.sin(k * 20 - sc.t * 6) * 5 * sc.S); const n = Math.ceil(ln.len / (24 * sc.S)); c.fillStyle = '#fff'; for (let i = 0; i < n; i++) { const [x, y] = ln.at(((i + sc.t * 2) % n) / n); star(c, x, y, (3 + i % 3 * 1.5) * sc.S, sc.t * 2 + i); } },
    emit(fx, sc, ln) { const [x, y] = ln.at(Math.random(), rnd(-14, 14)); fx.bit({ x, y, vx: rnd(-24, 24), vy: rnd(-24, 24), life: rnd(.6, 1.4), size: rnd(4, 9), color: pick(['#fff', '#fff59d', '#e040fb', '#80d8ff']), shape: 'star', spin: 2 }); },
    aura(c, sc, f) { glow(c, f.x, f.y, f.r * 1.9, '#7c4dff', .8); for (let i = 0; i < 9; i++) { const a = sc.t * 3.2 + i * TAU / 9, r = f.r * (1.1 + i % 3 * .16); c.fillStyle = ['#fff59d', '#e040fb', '#80d8ff'][i % 3]; star(c, f.x + Math.cos(a) * r, f.y + Math.sin(a) * r * .62, (6 + i % 3 * 2) * sc.S, a); } },
    burst: { shape: 'star', colors: ['#fff', '#fff59d', '#e040fb', '#80d8ff'], up: 0, size: 12, fast: 1.3 },
    big(fx) { fx.act(2, (c, k, s) => { c.globalAlpha = .5 * Math.sin(k * Math.PI); c.fillStyle = '#12093a'; c.fillRect(0, 0, s.W, s.H); }); // 天黑下来,流星才好看
      for (let i = 0; i < 12; i++) { const x0 = rnd(.2, 1.3), d = i * .055, col = pick(['#fff59d', '#e040fb', '#80d8ff', '#ffffff']); fx.act(2, (c, k, s) => { const q = (k - d) / .34; if (q < 0 || q > 1) return; const L = 210 * s.S, x = s.W * x0 - q * s.H * .7, y = q * s.H * 1.15 - 60, g = c.createLinearGradient(x, y, x + L * .52, y - L * .85); g.addColorStop(0, col); g.addColorStop(1, col + '00'); c.strokeStyle = g; c.lineWidth = 9 * s.S; c.beginPath(); c.moveTo(x, y); c.lineTo(x + L * .52, y - L * .85); c.stroke(); c.fillStyle = '#fff'; star(c, x, y, 15 * s.S, k * 20); }); } } },

  dragon: { name: '神龙竿', c: '#ffb300', hi: '#fff3c4', lo: '#b71c1c', shaft: ['#ffc107', '#e53935'], say: ['小金龙绕着鱼线飞', '龙珠围着鱼转', '大招：神龙出海！'],
    sound: [147, 196, 294, 392, 587, 784],
    deco(p) { p.c.drawImage(dragonHead(), 12, 0, 32, 26); },
    line(c, sc, ln) { stroke(c, ln, 9 * sc.S, '#ffb30055'); stroke(c, ln, 3.5 * sc.S, '#ffe082'); const n = 12, span = Math.min(.8, 150 * sc.S / ln.len), head = (sc.t * .55 % 1) * (1 + span); if (ln.len < 110 * sc.S) return; // 线太短时龙会挤成一团,不画
      let hx, hy, px, py; for (let i = n; i >= 0; i--) { const k = head - i / n * span; if (k < 0 || k > 1) continue; const [x, y] = ln.at(k, Math.sin(k * ln.len / (17 * sc.S)) * 13 * sc.S), r = (4 + (1 - i / n) * 4) * sc.S; c.fillStyle = INK; c.fillRect(x - r - 2, y - r - 2, r * 2 + 4, r * 2 + 4); c.fillStyle = i % 2 ? '#ffc107' : '#ff8f00'; c.fillRect(x - r, y - r, r * 2, r * 2); [px, py, hx, hy] = [hx ?? x, hy ?? y, x, y]; } if (hx != null && head <= 1) dragon(c, hx, hy, Math.atan2(hy - py, hx - px), sc.S * .85); },
    emit(fx, sc, ln) { const [x, y] = ln.at(Math.random(), rnd(-12, 12)); fx.bit({ x, y, vx: rnd(-25, 25), vy: rnd(-70, -20), life: rnd(.5, 1.1), size: rnd(4, 9), color: pick(['#fff176', '#ffc107', '#ff7043']), shape: 'box' }); },
    aura(c, sc, f) { glow(c, f.x, f.y, f.r * 1.9, '#ffb300', .8); for (let i = 0; i < 7; i++) { const a = sc.t * 3 + i * TAU / 7, x = f.x + Math.cos(a) * f.r * 1.2, y = f.y + Math.sin(a) * f.r * .8, r = 8 * sc.S; c.fillStyle = INK; c.beginPath(); c.arc(x, y, r + 2, 0, TAU); c.fill(); c.fillStyle = '#ff9800'; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); c.fillStyle = '#fff3c4'; c.fillRect(x - r * .5, y - r * .5, r * .5, r * .5); } },
    burst: { shape: 'box', colors: ['#fff176', '#ffc107', '#ff7043'], up: -100, size: 12, fast: 1.3 },
    big(fx) { fx.act(2.3, (c, k, s) => { // 大金龙从水里钻出来,一扭一扭飞过去
        const q = 2.6 * s.S, at = u => [-s.W * .1 + s.W * 1.35 * u, s.sea + (s.H - s.sea) * .5 - Math.sin(u * Math.PI) * s.H * .2 + Math.sin(u * 15) * 46 * s.S], head = k * 1.45, n = 34;
        for (let i = n; i > 0; i--) { const [x, y] = at(head - i * .0125), r = (i > n - 8 ? 6 + (n - i) * 2 : 22) * s.S; c.fillStyle = INK; c.beginPath(); c.arc(x, y, r + 3, 0, TAU); c.fill(); c.fillStyle = i % 2 ? '#ffc107' : '#ffb300'; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); c.fillStyle = '#e53935'; if (i % 3 === 0) { c.beginPath(); c.moveTo(x - r * .6, y - r * .8); c.lineTo(x - r * .2, y - r * 1.7); c.lineTo(x + r * .5, y - r * .8); c.fill(); } c.fillStyle = '#fff3c4'; c.fillRect(x - r * .4, y + r * .35, r * .8, r * .3); }
        const [x, y] = at(head), [x1, y1] = at(head - .02); glow(c, x, y, 150 * s.S, '#ffe082', .5); dragon(c, x, y, Math.atan2(y - y1, x - x1), q);
        if (!fx.calm) for (let i = 0; i < 3; i++) { const [a, b] = at(head - rnd(0, .4)); fx.bit({ x: a, y: b, vx: rnd(-40, 40), vy: rnd(-90, 20), life: rnd(.4, .9), size: rnd(6, 13), color: pick(['#fff176', '#ffc107', '#ff7043']), shape: 'box' }); } }); } },
};
function dragon(c, x, y, rot, q) { const h = dragonHead(); c.save(); c.translate(x, y); c.rotate(rot); if (Math.cos(rot) < 0) c.scale(1, -1); c.drawImage(h, -h.width * q * .4, -h.height * q / 2, h.width * q, h.height * q); c.restore(); }

/* ---------- 特效引擎:游戏和商城的预览都用它 ---------- */
function fx(calm) {
  let bits = [], acts = [], due = 0;
  const me = {
    calm,
    bit(b) { if (bits.length < MAX_BITS) bits.push({ ...b, t: b.life, rot: 0 }); },
    act(life, draw) { acts.push({ life, t: 0, draw }); },
    clear() { bits = []; acts = []; },
    // 每一帧:鱼线在水里 (下钩、收线) 时冒粒子
    step(dt, sc) {
      const R = RODS[sc.rod], busy = sc.state === 'cast' || sc.state === 'bite' || sc.state === 'reel';
      if (R.emit) {
        const ln = curve(sc); due = Math.min(6, due + dt * (calm ? 5 : busy ? 14 + 16 * sc.lv : 3)); for (; due > 1; due--) { R.emit(me, sc, ln); if (busy && sc.fish && sc.lv > 1) R.auraBits?.(me, sc, sc.fish); }
      }
      for (const b of bits) { b.t -= dt; b.x += b.vx * dt * sc.S; b.y += b.vy * dt * sc.S; b.rot += (b.spin || 0) * dt; } bits = bits.filter(b => b.t > 0);
      for (const a of acts) a.t += dt; acts = acts.filter(a => a.t < a.life);
    },
    line(c, sc) { c.save(); c.lineJoin = 'round'; const ln = curve(sc); RODS[sc.rod].line(c, sc, ln); if (sc.red > .02) stroke(c, ln, (2.5 + sc.red * 3), `rgba(255,40,40,${Math.min(1, .3 + sc.red)})`); c.restore(); }, // 线绷紧时中间变红,换了鱼竿也看得出来要松手
    aura(c, sc) { if (sc.lv < 2 || !sc.fish || !RODS[sc.rod].aura) return; c.save(); RODS[sc.rod].aura(c, sc, sc.fish); c.restore(); },
    front(c, sc) {
      for (const a of acts) { c.save(); a.draw(c, a.t / a.life, sc); c.restore(); }
      c.save(); for (const b of bits) {
        const q = b.t / b.life, s = b.size * sc.S * (b.shape === 'box' ? .4 + q * .6 : 1), col = b.to ? (q > .66 ? b.color : b.to[q > .33 ? 0 : 1]) : b.color; c.globalAlpha = Math.min(1, q * 2);
        if (b.shape === 'box') { c.fillStyle = col; c.fillRect(b.x - s / 2, b.y - s / 2, s, s); } else if (b.shape === 'star') { c.fillStyle = col; star(c, b.x, b.y, s, b.rot); } else if (b.shape === 'flake') { c.strokeStyle = col; flake(c, b.x, b.y, s, b.rot, 2 * sc.S); } else bubble(c, b.x, b.y, s, col);
      } c.restore();
    },
    burst(sc, x, y, n) { // 炸开一圈
      const B = RODS[sc.rod].burst; if (!B) return; n = Math.round(n * (.7 + sc.lv * .3) * (calm ? .3 : 1)); for (let i = 0; i < n; i++) { const a = rnd(0, TAU), v = rnd(60, 260) * (B.fast || 1); me.bit({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v + B.up, life: rnd(.4, 1), size: rnd(.5, 1.2) * B.size, color: pick(B.colors), shape: B.shape, spin: rnd(-4, 4) }); }
    },
    big(sc) { if (sc.lv < 3 || !RODS[sc.rod].big) return false; RODS[sc.rod].big(me, sc); return true; },
  };
  return me;
}

/* ---------- 鱼竿的样子 ---------- */
function shaft(p, colors, x0, y0, x1, y1, w0, w1) { // 一节一节的竿子,从粗到细
  const n = 9, len = Math.hypot(x1 - x0, y1 - y0), nx = -(y1 - y0) / len, ny = (x1 - x0) / len, at = (k, s) => { const w = (w0 + (w1 - w0) * k) * s; return [x0 + (x1 - x0) * k + nx * w, y0 + (y1 - y0) * k + ny * w]; };
  for (let i = 0; i < n; i++) p.poly(colors[i % colors.length], ...at(i / n, 1), ...at((i + 1) / n, 1), ...at((i + 1) / n, -1), ...at(i / n, -1));
}
const icons = {}, boats = {};
// 商城里的大图标
function icon(kind) { const R = RODS[kind]; return icons[kind] ||= pixelate(56, 50, p => { shaft(p, R.shaft, 6, 46, 52, 5, 2.6, 1); p.poly(R.lo, 3, 47, 7, 43, 13, 38, 15, 41, 6, 49); p.oval(20, 38, 5, 5, R.c); p.oval(20, 38, 2, 2, R.hi); R.deco(p); }); }
// 小猫手里的鱼竿换成这一根
function boat(kind) {
  if (kind === 'wood') return plainBoat(); const R = RODS[kind];
  return boats[kind] ||= (() => { const b = plainBoat(true), e = document.createElement('canvas'), c = e.getContext('2d'); e.width = b.width; e.height = b.height; c.drawImage(b, 0, 0); c.drawImage(pixelate(b.width, b.height, p => { shaft(p, R.shaft, 49, 32, ROD.x, ROD.y, 2, 1); p.oval(52, 29, 3, 3, R.c); p.box(51, 28, 2, 2, R.hi); p.oval(ROD.x, ROD.y, 2, 2, R.hi); }), 0, 0); return e; })();
}

window.DiaoYuRods = { RODS, icon, boat, fx };
})();
