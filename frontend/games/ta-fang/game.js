// === 蛋糕保卫战 (ta-fang) ===
// 3D 塔防 + 学习:"句子怪"带着几只背着词 (或数字) 的"单词怪"走过来,
// 点中正确的那只,所有小动物一起开火,句子怪的护盾就破了。
// 判题都在后端:加法走 Api.submitAnswer,乘除法走 Api.submitChengChuAnswer,去绝对值走 Api.submitAbsAnswer (题目和海底钓鱼共用),英语走 Api.submitGrammarAnswer (题目和三步闯关共用)。
// Three.js 放在 vendor/,进游戏时才加载,不联网也能玩。

(function () {
const BASE = document.currentScript.src.replace(/[^/]*$/, '');

/* ---------- 数值：想调难度就改这里 ---------- */
// ask(p) 出一道加法题,p 从 0 (第一波) 到 1 (最后一波),越往后数越大
const MODES = {
  easy: { hp: .8, gems: 120, ask: p => { const top = 13 + Math.round(5 * p); for (;;) { const a = 2 + rand(8), b = 2 + rand(8); if (a + b > 10 && a + b <= top) return [a, b]; } } }, // 20 以内进位:先 8 + 3,后 9 + 8
  hard: { hp: 1.1, gems: 120, ask: p => { const n = 25 + Math.round(44 * p); for (;;) { const a = 11 + rand(n), b = 11 + rand(n); if (a % 10 + b % 10 >= 10 && a + b < 100) return [a, b]; } } }, // 两位数进位:先 18 + 15,后 47 + 38
  mul:   { hp: .8, gems: 120, set: 'mul' },            // 乘法、除法、动脑筋:题目从后端拿 (backend/cheng_chu.py),由易到难
  div:   { hp: .8, gems: 120, set: 'div' },
  think: { hp: .8, gems: 120, set: 'think', slow: .5 }, // 应用题要读、要想,题没答完时大家走得慢:时间乘 slow
  // 去绝对值四关 (backend/jue_dui_zhi.py,和海底钓鱼共用)。levels:从第几波起出 1、2、3 级的题;chains:同一道题的三步连着出
  abs1: { hp: .8, gems: 120, set: 'abs1', abs: true, slow: .4 },
  abs2: { hp: .8, gems: 120, set: 'abs2', abs: true, slow: .4, chains: true },
  abs3: { hp: .8, gems: 120, set: 'abs3', abs: true, slow: .4, levels: [0, 2, 9] }, // 一道题有两个解,都点到护盾才破
  abs4: { hp: .8, gems: 120, set: 'abs4', abs: true, slow: .4, levels: [0, 2, 9] },
  u7:   { hp: 1, gems: 120, unit: 'U7' }, // 英语,只出第七单元的题,错过的考点多出现
  en:   { hp: 1, gems: 120 },                                                                                             // 英语填空,题目从后端拿
};
const rand = n => Math.floor(Math.random() * n);
const LIVES = 10, WIN = 25, WIN_HELPED = 12, RESCUE = 60, EASE = .8; // 一次点对得几颗宝石、点错过或看过提示得几颗、蛋糕吃光后送几颗、怪物血量乘多少 (过了这一波就恢复)
// 点错扣宝石,最少扣到 0:第一次扣 WRONG 颗,同一道题里再点错乘 WRONG_GROW;这道题以后出现又点错,每回也再乘一次 (最多乘 WRONG_STEPS 回,免得扣到没法玩)
const WRONG = 3, WRONG_GROW = 1.5, WRONG_STEPS = 4;
const AGAIN = 3, NEED = 2; // 答错的题隔几道题再出现、要几次一下就点对才不再出现
// 仿写整句:拼出来得 WIN_BUILD 颗,自己打出来得 WIN_TYPE 颗,这一波小动物的伤害再乘 TYPE_BOOST;拼词块的时候大家都走得慢,时间乘 WRITE_SLOW;自己打字的时候完全停下来等
const WIN_BUILD = 40, WIN_TYPE = 50, TYPE_BOOST = 1.5, WRITE_SLOW = .125;
const TOWERS = {
  frog:    { name: '泡泡蛙', cost: 40,  range: 2.2, rate: .6,  dmg: 7,  tip: '吐泡泡，打得快' },
  penguin: { name: '雪糕鹅', cost: 50,  range: 2.1, rate: 1.1, dmg: 6,  slow: 1.8, tip: '扔雪糕，怪物变慢' },
  bear:    { name: '西瓜熊', cost: 70,  range: 2.5, rate: 1.7, dmg: 15, splash: 1.3, tip: '扔西瓜，打一大片' },
  unicorn: { name: '彩虹马', cost: 110, range: 3.5, rate: 1.9, dmg: 46, tip: '发彩虹，打得远' },
};
const MOBS = {
  word:     { hp: 26,  speed: .62, gem: 1,  bite: 1, top: .72 },               // 背着词的史莱姆,题没答对前有护盾
  reader:   { hp: 90,  speed: .62, gem: 6,  bite: 1, top: 1.0 },               // 句子怪
  slime:    { hp: 22,  speed: .95, gem: 1,  bite: 1, top: .72 },
  bunny:    { hp: 16,  speed: 1.6, gem: 1,  bite: 1, top: .95 },
  mushroom: { hp: 80,  speed: .62, gem: 3,  bite: 1, top: .85 },
  ghost:    { hp: 42,  speed: 1.0, gem: 2,  bite: 1, top: .9, noSlow: true },
  boss:     { hp: 520, speed: .46, gem: 20, bite: 3, top: 1.45 },
};
// 每一波:'q' 是一道题 (一个句子怪 + 三只单词怪);其余是 [怪物, 数量, 间隔秒]
const Q = 'q';
const WAVES = [
  [Q, ['slime', 3, 1.4], Q],
  [Q, ['slime', 5, 1.1], Q, ['slime', 4, .9]],
  [Q, ['bunny', 5, .9], Q, ['slime', 5, .8], Q],
  [Q, ['mushroom', 3, 1.8], Q, ['bunny', 6, .7], Q],
  [Q, ['slime', 8, .7], Q, ['boss', 1, 3]],
  [Q, ['ghost', 5, 1], Q, ['slime', 8, .6], Q],
  [Q, ['mushroom', 5, 1.4], Q, ['bunny', 8, .5], Q],
  [Q, ['ghost', 8, .8], Q, ['mushroom', 5, 1.2], Q],
  [Q, ['bunny', 10, .5], Q, ['ghost', 6, .7], Q, ['mushroom', 5, 1]],
  [Q, ['slime', 8, .5], ['boss', 1, 3], Q, ['ghost', 8, .7], Q],
  [Q, ['mushroom', 7, 1], Q, ['slime', 12, .45], Q],
  [Q, ['bunny', 12, .45], Q, ['ghost', 9, .7], Q],
  [Q, ['ghost', 8, .6], Q, ['mushroom', 8, .9], Q, ['bunny', 8, .5]],
  [Q, ['mushroom', 8, .9], Q, ['ghost', 10, .6], Q, ['slime', 12, .4]],
  [Q, ['bunny', 10, .45], ['boss', 1, 3], Q, ['ghost', 10, .6], Q],
  [Q, ['slime', 14, .4], Q, ['mushroom', 9, .85], Q],
  [Q, ['ghost', 11, .55], Q, ['bunny', 14, .4], Q],
  [Q, ['mushroom', 10, .8], Q, ['slime', 14, .4], Q, ['ghost', 8, .6]],
  [Q, ['bunny', 14, .4], Q, ['mushroom', 10, .8], Q, ['ghost', 10, .55]],
  [Q, ['slime', 12, .4], ['boss', 1, 3], Q, ['ghost', 11, .55], Q, ['boss', 1, 1]],
];
const GAP = 1.9; // 单词怪之间隔多远
const hpGrow = w => { const k = Math.min(w, 14); return 1 + .16 * k + .016 * k * k + .1 * (w - k); }; // 怪物血量一波比一波多;第 15 波以后涨得慢些,因为小动物最多 3 级
const SUM_LEVELS = [0, 4, 9];                      // 乘除法:从第几波起出 1、2、3 级的题 (0 是第一波)
const KIND_TIMES = { MUL: 5, DIV: 5, SIGN: 2 };    // 直接背口诀的题、大减小的题一轮出几道;别的题型一轮一道,试卷上错过的 (focus) 两道
const EASY_WAVES = 4, EASY_ITEMS = 12;             // 英语:前 4 波先出三步闯关第一关的句子,之后全部混着出
const upCost = t => Math.round(TOWERS[t.type].cost * (t.lvl === 1 ? .8 : 1.3) / 5) * 5;
const stat = (type, lvl) => { const T = TOWERS[type]; return { dmg: T.dmg * [1, 1.8, 3.2][lvl - 1], range: T.range + .25 * (lvl - 1), rate: T.rate * [1, .92, .84][lvl - 1] }; };

/* ---------- 地图 ---------- */
const COLS = 12, ROWS = 8, wx = c => c - 5.5, wz = r => r - 3.5, key = (c, r) => c + ',' + r;
const WAY = [[-1, 1], [3, 1], [3, 5], [6, 5], [6, 2], [9, 2], [9, 6], [10.25, 6]];
const road = new Set(), blocked = new Set(['11,5', '11,6', '11,7']);
for (let i = 1; i < WAY.length; i++) {
  const [a, b] = WAY[i - 1], [c, d] = WAY[i], n = Math.ceil(Math.abs(c - a) + Math.abs(d - b));
  for (let k = 0; k <= n; k++) road.add(key(Math.round(a + (c - a) * k / n), Math.round(b + (d - b) * k / n)));
}
road.forEach(k => blocked.add(k));
const TREES = [[0, 4], [1, 7], [5, 0], [7, 7], [11, 0], [11, 3]];
TREES.forEach(([c, r]) => blocked.add(key(c, r)));

let THREE, live = null, token = 0;
async function load() {
  if (THREE) return;
  THREE = await import(BASE + 'vendor/three.module.min.js');
}

const PIX = (d, w = 12) => `<svg viewBox="0 0 ${w} 12" fill="#2c2433"><path d="${d}"/></svg>`;
const ICON = { pause: PIX('M2 1h3v10H2zM7 1h3v10H7z'), play: PIX('M3 1h2v10H3zM5 2h2v8H5zM7 4h2v4H7zM9 5h1v2H9z'), on: PIX('M1 4h2v4H1zM3 3h2v6H3zM5 1h1v10H5zM8 4h1v4H8zM10 2h1v8h-1z'), off: PIX('M1 4h2v4H1zM3 3h2v6H3zM5 1h1v10H5zM8 4h1v1H8zM11 4h1v1h-1zM9 5h2v2H9zM8 7h1v1H8zM11 7h1v1h-1z'), home: PIX('M5 1h2v1H5zM4 2h4v1H4zM3 3h6v1H3zM2 4h8v1H2zM1 5h10v1H1zM2 6h3v5H2zM7 6h3v5H7zM5 6h2v2H5z') };

const HTML = `
<canvas class="tf-view" data-e="view" aria-label="游戏画面：方向键移动，回车放下或选中小动物"></canvas>
<div class="tf-top" data-e="top" hidden><div>
  <div class="tf-stat" aria-label="蛋糕上的草莓"><img data-i="berry" alt="草莓"><span class="tf-num" data-e="lives"></span></div>
  <div class="tf-stat" aria-label="绿宝石"><img data-i="gem" alt="绿宝石"><span class="tf-num" data-e="gems"></span></div>
  <div class="tf-stat" style="padding-left:10px"><span class="tf-num" data-e="wave"></span></div></div><div>
  <button class="tf-btn tf-num" data-e="speed" aria-label="切换快慢"></button>
  <button class="tf-btn" data-e="pause" aria-label="暂停"></button>
  <button class="tf-btn" data-e="mute" aria-label="开关声音"></button>
  <button class="tf-btn" data-e="home" aria-label="回到开头">${ICON.home}</button></div></div>
<div class="tf-board" data-e="board" role="status" hidden><div class="tf-line" data-e="line"></div><div class="tf-sub" data-e="sub"></div><button class="tf-btn tf-gold" data-e="help" hidden>帮帮我</button></div>
<div class="tf-signs" data-e="signs"></div>
<form class="tf-build" data-e="build" hidden><div class="tf-slots" data-e="slots"></div><input class="tf-type" data-e="type" aria-label="写出整句英语" placeholder="在这里打出整句" maxlength="200" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done"><div class="tf-tray" data-e="tray"></div><div class="tf-send"><span data-e="btip" role="status"></span><button class="tf-btn tf-green" data-e="send">发射！</button></div></form>
<div class="tf-bottom" data-e="bottom" hidden>
  <div class="tf-row"><div class="tf-dock" data-e="dock"></div>
    <div class="tf-panel" data-e="panel" hidden><img data-e="pimg" alt=""><div><b data-e="pname"></b><p data-e="pinfo"></p></div>
      <button class="tf-btn tf-gold" data-e="up"></button><button class="tf-btn" data-e="sell"></button><button class="tf-btn tf-green" data-e="close">好了</button></div>
    <div class="tf-acts"><button class="tf-btn tf-red" data-e="go"></button></div></div></div>
<div class="tf-cover" data-e="menu"><h1 class="tf-title">蛋糕保卫战</h1><div>
  <div class="tf-say" data-e="say">小怪物背着词来吃蛋糕啦！点中正确的那一只，小动物就一起开火。</div>
  <div class="tf-choices" data-e="modes" hidden><button class="tf-btn tf-green" data-mode="easy">加法<small class="tf-num">8+5</small></button><button class="tf-btn tf-gold" data-mode="hard">加法<small class="tf-num">28+15</small></button><button class="tf-btn tf-green" data-mode="mul">乘法<small class="tf-num">3×7</small></button><button class="tf-btn tf-gold" data-mode="div">除法<small class="tf-num">24÷8</small></button><button class="tf-btn tf-red" data-mode="think">乘除<small>动脑筋</small></button><button class="tf-btn tf-blue" data-abs>绝对值<small class="tf-math">|a-b|</small></button><button class="tf-btn tf-blue" data-mode="en">英语<small>句子填空</small></button><button class="tf-btn tf-red" data-mode="u7">英语<small>Unit 7 生日</small></button><button class="tf-btn" data-e="quit" hidden>退出</button></div>
  <div class="tf-choices" data-e="stages" hidden><button class="tf-btn tf-green" data-mode="abs1">第 1 关<small>正还是负</small></button><button class="tf-btn tf-gold" data-mode="abs2">第 2 关<small>去掉绝对值</small></button><button class="tf-btn tf-blue" data-mode="abs3">第 3 关<small>解方程</small></button><button class="tf-btn tf-red" data-mode="abs4">第 4 关<small>有几个解</small></button><button class="tf-btn" data-abs>返回</button></div></div></div>
<div class="tf-cover tf-end" data-e="end" hidden><h1 class="tf-title" data-e="etitle"></h1><div><div class="tf-stars" data-e="stars"></div><div class="tf-say" data-e="etext"></div>
  <div class="tf-choices"><button class="tf-btn tf-green" data-e="again"></button><button class="tf-btn" data-e="back">回到开头</button></div></div></div>
<div class="tf-quiz" data-e="quiz" role="dialog" aria-modal="true" aria-label="帮帮我" hidden><div class="tf-card">
  <div class="tf-ask tf-num" data-e="ask"></div><div class="tf-blocks" data-e="blocks"></div><div class="tf-tip" data-e="tip" role="status"></div>
  <button class="tf-btn tf-green" data-e="done">我知道了</button></div></div>`;

function create(host) {
const root = document.createElement('div'); root.className = 'tf-root'; root.innerHTML = HTML; host.append(root);
const $ = {}; root.querySelectorAll('[data-e]').forEach(e => $[e.dataset.e] = e);
const off = new AbortController(), on = (t, ev, f) => t.addEventListener(ev, f, { signal: off.signal });
const size = () => [root.clientWidth || 1, root.clientHeight || 1];
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;

const LANE = []; // 每 0.05 一个点，拐角磨圆
{
  const V = ([c, r]) => new THREE.Vector3(wx(c), 0, wz(r)), cp = new THREE.CurvePath(); let prev = V(WAY[0]);
  for (let i = 1; i < WAY.length; i++) {
    const p = V(WAY[i]); if (i === WAY.length - 1) { cp.add(new THREE.LineCurve3(prev, p)); break; }
    const q = V(WAY[i + 1]), a = p.clone().add(prev.clone().sub(p).setLength(.35)), b = p.clone().add(q.clone().sub(p).setLength(.35));
    cp.add(new THREE.LineCurve3(prev, a)); cp.add(new THREE.QuadraticBezierCurve3(a, p, b)); prev = b;
  }
  const n = Math.round(cp.getLength() / .05); for (let i = 0; i <= n; i++) LANE.push(cp.getPointAt(i / n));
}
const LANE_LEN = (LANE.length - 1) * .05, laneAt = d => LANE[Math.max(0, Math.min(LANE.length - 1, Math.round(d / .05)))];

/* ---------- 方块小工具：每个模型都是一堆上了色的盒子 ---------- */
const renderer = new THREE.WebGLRenderer({ canvas: $.view, antialias: true, alpha: true });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
const pixels = (w, h, f) => { // 像素贴图
  const cv = document.createElement('canvas'), g = cv.getContext('2d'); cv.width = w; cv.height = h; f(g);
  const t = new THREE.CanvasTexture(cv); t.magFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace; return t;
};
const grain = pixels(16, 16, g => { for (let x = 0; x < 16; x++) for (let y = 0; y < 16; y++) { const v = 255 - Math.floor(rnd() * 5) * 9; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, y, 1, 1); } });
grain.wrapS = grain.wrapT = THREE.RepeatWrapping;
const mat = new THREE.MeshLambertMaterial({ vertexColors: true, map: grain }), ghostly = new THREE.MeshLambertMaterial({ vertexColors: true, map: grain, transparent: true, opacity: .55 });
// box(宽, 高, 深, 颜色, [中心位置], [旋转])
const box = (w, h, d, col, p = [0, 0, 0], r) => {
  const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv, dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]], o = p[0] * .37 + p[1] * .53;
  for (let i = 0; i < 24; i++) { const [u, v] = dims[i >> 2]; uv.setXY(i, uv.getX(i) * u + o, uv.getY(i) * v + o); }
  if (r) g.rotateX(r[0]).rotateY(r[1]).rotateZ(r[2]); g.translate(...p); return { g, col: new THREE.Color(col) };
};
function kit(parts) {
  const n = parts.length, out = new THREE.BufferGeometry(), A = { position: 3, normal: 3, uv: 2 }, idx = [], col = new Float32Array(n * 72);
  for (const k in A) { const a = new Float32Array(n * 24 * A[k]); parts.forEach(({ g }, i) => a.set(g.attributes[k].array, i * 24 * A[k])); out.setAttribute(k, new THREE.BufferAttribute(a, A[k])); }
  parts.forEach(({ g, col: c }, i) => { for (let k = 0; k < 24; k++) c.toArray(col, (i * 24 + k) * 3); for (const v of g.index.array) idx.push(v + i * 24); });
  out.setAttribute('color', new THREE.BufferAttribute(col, 3)); out.setIndex(idx); return out;
}
const make = (k, m = mat) => { const o = new THREE.Mesh(k, m); o.castShadow = o.receiveShadow = m === mat; return o; };
const INK = '#2c2433';
const eyes = (dx, y, z, s) => [-1, 1].flatMap(k => [box(s, s * 1.15, .02, '#fff', [k * dx, y, z]), box(s * .6, s * .8, .02, INK, [k * dx * .93, y - s * .05, z + .012]), box(s * .24, s * .26, .02, '#fff', [k * dx * .93 + s * .13, y + s * .2, z + .022])]);
const blush = (dx, y, z) => [-1, 1].map(k => box(.09, .055, .02, '#ff8fae', [k * dx, y, z]));
const smile = (w, y, z) => [box(w, .035, .02, INK, [0, y, z]), box(.035, .035, .02, INK, [-w / 2, y + .035, z]), box(.035, .035, .02, INK, [w / 2, y + .035, z])];
const both = (x, f) => [f(-x), f(x)];

/* ---------- 小动物 ---------- */
const RAIN = ['#ff5d6c', '#ff9f38', '#ffe03b', '#5ccb62', '#4bb4f0', '#a774f0'];
const stand = (c, d) => kit([box(.84, .34, .84, c, [0, .2, 0]), box(.92, .1, .92, d, [0, .05, 0]), box(.9, .08, .9, '#fff0cf', [0, .4, 0]), ...both(.3, x => box(.1, .1, .02, '#fff0cf', [x, .21, .425]))]);
const ANIMAL = {
  frog: { top: .62, stand: stand('#f58a3c', '#b9571a'), body: kit([box(.66, .42, .52, '#5fc944', [0, .24, 0]), box(.5, .17, .02, '#e4f7a4', [0, .13, .265]), ...both(.2, x => box(.22, .2, .24, '#5fc944', [x, .53, .08])), ...eyes(.2, .54, .205, .15), ...smile(.26, .27, .27), ...blush(.25, .3, .27),
    ...both(.36, x => box(.12, .24, .2, '#469f30', [x, .14, .1])), ...both(.2, x => box(.22, .08, .22, '#469f30', [x, .04, .3]))]) },
  penguin: { top: .84, stand: stand('#f3719f', '#b23c69'), body: kit([box(.54, .74, .46, '#3f6fd0', [0, .45, 0]), box(.42, .4, .02, '#fff', [0, .3, .235]), box(.44, .2, .02, '#fff', [0, .63, .235]), ...eyes(.12, .63, .25, .11), box(.16, .08, .14, '#ffa726', [0, .5, .29]), ...blush(.19, .5, .25),
    box(.08, .36, .26, '#2f56aa', [-.31, .42, .02]), box(.08, .26, .26, '#2f56aa', [.31, .48, .12], [-.9, 0, 0]), ...both(.14, x => box(.2, .08, .26, '#ffa726', [x, .04, .14])),
    box(.12, .2, .12, '#dda257', [.4, .42, .3]), box(.22, .16, .22, '#ffa3c4', [.4, .59, .3]), box(.14, .08, .14, '#fff', [.4, .7, .3]), box(.07, .07, .07, '#ff4668', [.4, .77, .3])]) },
  bear: { top: 1.0, stand: stand('#4fb3dd', '#1f719b'), body: kit([box(.5, .4, .4, '#a8682f', [0, .24, 0]), box(.32, .26, .02, '#ffdfae', [0, .24, .205]), box(.6, .46, .48, '#c07a3b', [0, .67, 0]), ...both(.24, x => box(.18, .16, .12, '#c07a3b', [x, .95, 0])), ...both(.24, x => box(.09, .08, .02, '#ffb59c', [x, .95, .065])),
    box(.28, .18, .08, '#ffdfae', [0, .56, .27]), box(.11, .07, .03, INK, [0, .62, .32]), box(.035, .05, .02, INK, [0, .56, .315]), ...eyes(.18, .73, .245, .12), ...blush(.24, .59, .245), ...both(.15, x => box(.18, .1, .24, '#8d5423', [x, .05, .16])), box(.12, .28, .16, '#8d5423', [-.3, .26, .06]), box(.12, .14, .3, '#8d5423', [.3, .32, .16]),
    box(.3, .3, .3, '#3fae49', [.36, .5, .36]), ...[-.1, .04].flatMap(x => [box(.05, .31, .31, '#1f7a35', [.36 + x, .5, .36])])]) },
  unicorn: { top: .98, stand: stand('#a77bf3', '#6440b0'), body: kit([box(.44, .32, .62, '#fff', [0, .36, -.06]), ...[[-.14, .16], [.14, .16], [-.14, -.28], [.14, -.28]].flatMap(([x, z]) => [box(.14, .2, .14, '#fff', [x, .14, z]), box(.16, .08, .16, '#a77bf3', [x, .04, z])]),
    box(.46, .44, .42, '#fff', [0, .75, .12]), box(.34, .18, .12, '#ffcbdc', [0, .63, .37]), ...both(.08, x => box(.04, .04, .02, '#b0527a', [x, .66, .435])), ...eyes(.15, .81, .335, .13), ...blush(.2, .67, .335), ...both(.17, x => box(.1, .14, .08, '#ffcbdc', [x, 1.03, .06])),
    box(.12, .12, .12, '#ffd600', [0, 1.02, .2]), box(.09, .12, .09, '#ffe85c', [0, 1.13, .22]), box(.05, .12, .05, '#fff3a8', [0, 1.24, .24]), ...RAIN.map((c, i) => box(.2, .1, .16, c, [0, .99 - i * .1, -.12 - (i > 3 ? .02 : 0)])), ...RAIN.slice(0, 5).map((c, i) => box(.12, .08, .1, c, [0, .5 - i * .07, -.42 - Math.min(i, 2) * .02]))]) },
};
const BOW = kit([...both(.09, x => box(.13, .14, .08, '#ff4668', [x, 0, 0])), box(.07, .07, .1, '#ffd600')]);
const CROWN = kit([box(.34, .09, .34, '#ffd600'), ...[-1, 1].flatMap(x => [-1, 1].map(z => box(.08, .1, .08, '#ffd600', [x * .13, .09, z * .13]))), box(.08, .07, .02, '#ff4668', [0, 0, .175])]);
function makeAnimal(type, lvl = 1, m) {
  const A = ANIMAL[type], g = new THREE.Group(), body = new THREE.Group(); g.add(make(A.stand, m)); body.position.y = .44; body.add(make(A.body, m)); g.add(body);
  if (lvl > 1) { const b = make(BOW, m); b.position.set(-.24, A.top + .04, .16); body.add(b); }
  if (lvl > 2) { const c = make(CROWN, m); c.position.set(0, A.top + (type === 'frog' ? .06 : .05), type === 'unicorn' ? -.1 : 0); body.add(c); }
  g.scale.setScalar([1, 1.08, 1.16][lvl - 1]); g.userData.body = body; return g;
}

/* ---------- 怪物：圆圆眼睛，一点也不吓人 ---------- */
const slime = (c, d) => kit([box(.56, .48, .52, c, [0, .24, 0]), box(.6, .1, .56, d, [0, .05, 0]), box(.14, .07, .02, '#fff', [-.17, .41, .265]), ...eyes(.14, .29, .265, .13), ...smile(.12, .14, .265), ...blush(.23, .17, .265), box(.05, .1, .05, '#4b7a26', [0, .53, 0]), box(.14, .05, .1, '#7cc93f', [.07, .6, 0])]);
const MOB_KIT = {
  reader: [kit([box(.84, .8, .12, '#2f6fd6', [0, .52, .2]), box(.84, .8, .12, '#2f6fd6', [0, .52, -.2]), box(.76, .72, .3, '#fff6df', [.03, .52, 0]), box(.1, .8, .5, '#1f4f9f', [-.4, .52, 0]), box(.6, .08, .02, '#ffd600', [.04, .82, .265]), box(.6, .05, .02, '#ffd600', [.04, .2, .265]),
    ...eyes(.16, .6, .265, .17), ...smile(.16, .4, .265), ...blush(.29, .47, .265), ...both(.2, x => box(.18, .12, .3, '#1f4f9f', [x, .06, .06])), box(.12, .22, .04, '#ff4668', [.2, .1, .02])])],
  slime: [slime('#b48bff', '#8a5fe0'), slime('#ff86b3', '#d9588a'), slime('#ffb04d', '#dd8420')],
  bunny: [kit([box(.44, .42, .4, '#ffe066', [0, .28, 0]), ...both(.12, x => box(.13, .4, .1, '#ffe066', [x, .68, -.04])), ...both(.12, x => box(.06, .28, .02, '#ff9bb5', [x, .68, .02])), ...eyes(.11, .33, .205, .11), box(.06, .04, .02, '#ff7a9c', [0, .25, .21]), box(.1, .07, .02, '#fff', [0, .19, .21]), ...blush(.17, .24, .205), box(.14, .14, .1, '#fff', [0, .2, -.23]), ...both(.12, x => box(.14, .08, .24, '#e5b92f', [x, .04, .08]))])],
  mushroom: [kit([box(.44, .4, .4, '#ffe9c4', [0, .22, 0]), box(.8, .22, .76, '#e8463d', [0, .5, 0]), box(.58, .14, .54, '#e8463d', [0, .67, 0]), box(.74, .04, .7, '#ffcfa3', [0, .38, 0]), box(.16, .12, .02, '#fff', [-.2, .51, .385]), box(.1, .1, .02, '#fff', [.24, .49, .385]), box(.18, .02, .18, '#fff', [.1, .745, .06]), box(.12, .02, .12, '#fff', [-.16, .745, -.1]), box(.02, .12, .16, '#fff', [.405, .5, -.1]), box(.02, .12, .16, '#fff', [-.405, .5, 0]),
    ...eyes(.11, .26, .205, .11), ...smile(.1, .13, .205), ...blush(.18, .17, .205), ...both(.13, x => box(.16, .08, .22, '#c99a63', [x, .04, .06]))])],
  ghost: [kit([box(.5, .5, .42, '#e4f4ff', [0, .55, 0]), ...[-.18, 0, .18].map((x, i) => box(.13, .16 - (i % 2) * .06, .36, '#cbe6f8', [x, .24 + (i % 2) * .03, 0])), ...eyes(.12, .6, .215, .13), box(.1, .1, .02, INK, [0, .42, .215]), ...blush(.19, .47, .215), ...both(.31, x => box(.14, .12, .14, '#e4f4ff', [x, .5, .12]))])],
  boss: [kit([box(1.02, .92, .8, '#2fc4b2', [0, .58, 0]), box(.72, .42, .02, '#c8f5e4', [0, .36, .405]), box(.9, .12, .7, '#25a898', [0, 1.08, 0]), ...[-.3, -.1, .1, .3].map((x, i) => box(.12, .14, .12, '#7cf0d9', [x, 1.19, (i % 2) * .14 - .1])), ...both(.42, x => box(.14, .22, .14, '#ffd600', [x, 1.2, 0])), ...both(.42, x => box(.08, .12, .08, '#fff3a8', [x, 1.36, 0])),
    ...eyes(.23, .84, .41, .24), box(.44, .1, .02, INK, [0, .55, .415]), ...both(.12, x => box(.09, .08, .03, '#fff', [x, .565, .425])), ...blush(.4, .66, .41), ...both(.6, x => box(.2, .46, .3, '#25a898', [x, .5, .08])), ...both(.26, x => box(.34, .14, .44, '#1c8a7c', [x, .07, .12]))])],
};
const SHIELD = new THREE.BoxGeometry(1, 1, 1), shieldMat = new THREE.MeshLambertMaterial({ color: '#8fe6ff', transparent: true, opacity: .32, emissive: '#4fc3f7', emissiveIntensity: .4, depthWrite: false });
const SCOOP = kit([box(.36, .14, .36, '#bfeaff', [0, 0, 0]), box(.22, .1, .22, '#e6f8ff', [0, .11, 0]), box(.08, .08, .08, '#ff4668', [0, .2, 0]), box(.08, .14, .08, '#bfeaff', [.16, -.1, .16]), box(.08, .1, .08, '#bfeaff', [-.12, -.08, .17])]);

/* ---------- 场景 ---------- */
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(28, 1, 1, 80);
scene.add(new THREE.HemisphereLight('#ffffff', '#c9d8b0', 1.9));
const sun = new THREE.DirectionalLight('#fff0cc', 2.3); sun.position.set(-5, 11, 6); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 30 }); sun.shadow.bias = -.0008; sun.shadow.normalBias = .02; scene.add(sun);
{ // 小岛：上面一张像素草地，下面是一层层方块
  const W = COLS + 2, H = ROWS + 2, S = 16, pickOf = a => a[Math.floor(rnd() * a.length)];
  const tex = pixels(W * S, H * S, g => {
    for (let c = 0; c < W; c++) for (let r = 0; r < H; r++) {
      const isRoad = road.has(key(c - 1, r - 1)) || (c === 0 && r === 2), odd = (c + r) % 2;
      const pal = isRoad ? ['#e3bd7c', '#dcb471', '#e9c88b', '#d5aa66'] : odd ? ['#79c04a', '#73ba45', '#80c851', '#6fb441'] : ['#86cb55', '#80c550', '#8dd35d', '#7bc04b'];
      for (let x = 0; x < S; x++) for (let y = 0; y < S; y++) { g.fillStyle = pickOf(pal); g.fillRect(c * S + x, r * S + y, 1, 1); }
      if (isRoad) { // 路边的草和小石子
        for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) { const cc = c - 1 + dx, rr = r - 1 + dy; if (road.has(key(cc, rr)) || c + dx <= 0 || (c === 0 && dx > 0)) continue; for (let i = 0; i < S; i++) { const d = 1 + Math.floor(rnd() * 2); g.fillStyle = '#a9793f'; g.fillRect(c * S + (dx ? (dx > 0 ? S - d : 0) : i), r * S + (dy ? (dy > 0 ? S - d : 0) : i), dx ? d : 1, dy ? d : 1); } }
        for (let i = 0; i < 3; i++) { g.fillStyle = pickOf(['#c49a5c', '#f3dba8']); g.fillRect(c * S + 2 + Math.floor(rnd() * 11), r * S + 2 + Math.floor(rnd() * 11), 2, 1); }
      } else if (rnd() < .42) { const x = c * S + 3 + Math.floor(rnd() * 9), y = r * S + 3 + Math.floor(rnd() * 9); g.fillStyle = pickOf(['#fff', '#ffe03b', '#ff9bc0', '#d0aaff']); g.fillRect(x - 1, y, 3, 1); g.fillRect(x, y - 1, 1, 3); g.fillStyle = '#ffab2e'; g.fillRect(x, y, 1, 1); }
    }
  });
  const top = new THREE.Mesh(new THREE.PlaneGeometry(W, H).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: tex })); top.receiveShadow = true; scene.add(top);
  const cubes = []; const lay = (x, z, y, h, col) => cubes.push(box(1, h, 1, col, [x, y, z]));
  for (let c = 0; c < W; c++) for (let r = 0; r < H; r++) {
    const e = Math.min(c, r, W - 1 - c, H - 1 - r); if (e > 2) continue; const x = c - W / 2 + .5, z = r - H / 2 + .5;
    if (e === 0) { lay(x, z, -.13, .25, '#6fb441'); lay(x, z, -.63, .75, pickOf(['#a8713f', '#9d6838', '#b07a47'])); }
    if (e === 1 || (e === 0 && rnd() < .55)) lay(x, z, -1.5, 1, pickOf(['#96632f', '#8a5a2b', '#8b8b8b']));
    if (e === 2 || (e === 1 && rnd() < .5)) lay(x, z, -2.5, 1, pickOf(['#8b8b8b', '#7d7d7d', '#979797', '#4fc3f7']));
  }
  scene.add(new THREE.Mesh(kit(cubes), mat));
}
const put = (k, x, z, s = 1, ry = 0) => { const m = make(k); m.position.set(x, 0, z); m.scale.setScalar(s); m.rotation.y = ry; scene.add(m); return m; };
const tree = (c, d, f) => kit([box(.24, .6, .24, '#8a5a2b', [0, .3, 0]), box(.92, .46, .92, c, [0, .8, 0]), box(.6, .3, .6, d, [0, 1.16, 0]), ...[[.2, .86, .47], [-.24, .72, .47], [.47, .8, .1], [-.47, .86, -.1], [.05, 1.18, .31]].map(p => box(.12, .12, .06, f, p, [0, Math.abs(p[0]) > .4 ? Math.PI / 2 : 0, 0]))]);
const T1 = tree('#3f9b46', '#4db053', '#ff5148'), T2 = tree('#f796bd', '#ffb3d1', '#fff6e0');
TREES.forEach(([c, r], i) => put(i % 2 ? T2 : T1, wx(c), wz(r), .95));
[[-6.5, -4.5, 1], [-4.5, -4.5, .85], [2.5, -4.5, .9], [4.5, -4.5, 1], [6.5, -1.5, .8], [-6.5, .5, .85], [-6.5, 3.5, .9]].forEach(([x, z, s], i) => put(i % 3 ? T1 : T2, x, z, s));
const BUSH = kit([box(.6, .3, .5, '#4aa84d', [0, .15, 0]), box(.34, .16, .3, '#5cbb5c', [.05, .38, 0]), ...[[-.16, .2, .26], [.18, .14, .26], [.05, .38, .16]].map(p => box(.1, .1, .03, '#ff9bc0', p))]);
[[-4.5, 4.5], [-1.5, 4.5], [2.5, 4.5], [-1.5, -4.5], [6.5, -3.5]].forEach(([x, z]) => put(BUSH, x, z));
// 怪物从紫色传送门里走出来
const gateGlow = new THREE.Mesh(new THREE.PlaneGeometry(.94, 1.3).rotateY(Math.PI / 2), new THREE.MeshBasicMaterial({ map: pixels(12, 16, g => { for (let x = 0; x < 12; x++) for (let y = 0; y < 16; y++) { g.fillStyle = ['#b26bff', '#c98aff', '#9a4df0', '#dbaaff'][Math.floor(rnd() * 4)]; g.fillRect(x, y, 1, 1); } }), side: THREE.DoubleSide }));
gateGlow.position.set(wx(-1), .66, wz(1)); scene.add(gateGlow);
put(kit([...both(.6, z => box(.3, 1.5, .28, '#4b3a63', [0, .75, z])), box(.3, .3, 1.48, '#4b3a63', [0, 1.5, 0]), ...both(.6, z => box(.32, .12, .1, '#ffd600', [0, .9, z])), box(.34, .14, .14, '#ffd600', [0, 1.5, 0])]), wx(-1), wz(1));

// 蛋糕：草莓数量就是剩下的机会
const cake = new THREE.Group(), berries = [], drip = (R, y, n, col) => Array.from({ length: n }, (_, i) => { const t = (i + .5) / n * 2 * R - R, h = .1 + (i * 7 % 3) * .06; return [[t, R], [t, -R], [R, t], [-R, t]].map(([x, z]) => box(Math.abs(x) === R ? .05 : 2 * R / n, h, Math.abs(z) === R ? .05 : 2 * R / n, col, [x, y - h / 2, z])); }).flat();
const cakeMesh = make(kit([box(1.9, .1, 1.9, '#d8ecf5', [0, .05, 0]), box(1.6, .5, 1.6, '#f0b765', [0, .34, 0]), box(1.62, .1, 1.62, '#ff8fb8', [0, .3, 0]), box(1.66, .14, 1.66, '#fffafc', [0, .64, 0]), ...drip(.82, .6, 8, '#fffafc'),
  box(.86, .36, .86, '#f0b765', [0, .88, 0]), box(.92, .12, .92, '#ff8fb8', [0, 1.1, 0]), ...drip(.45, 1.06, 5, '#ff8fb8'), ...[[-.22, -.1, '#5fc3e8'], [.22, -.1, '#ffd600'], [0, .2, '#a77bf3']].flatMap(([x, z, c]) => [box(.09, .28, .09, c, [x, 1.3, z]), box(.07, .12, .07, '#ff8a1f', [x, 1.5, z])]),
  ...eyes(.3, .36, .87, .17), ...smile(.16, .22, .87), ...blush(.48, .26, .87)])); cake.add(cakeMesh);
const BERRY = kit([box(.17, .16, .17, '#ff4668', [0, .08, 0]), box(.1, .05, .1, '#d92c4c', [0, .0, 0]), box(.13, .04, .13, '#5fc34a', [0, .18, 0]), box(.03, .03, .02, '#ffe03b', [-.04, .1, .09]), box(.03, .03, .02, '#ffe03b', [.04, .06, .09])]);
[[-.64, .64], [-.22, .66], [.22, .66], [.64, .64], [.66, .1], [.66, -.4], [.2, -.66], [-.24, -.66], [-.66, -.4], [-.66, .1]].forEach(([x, z]) => { const b = make(BERRY); b.position.set(x, .71, z); cake.add(b); berries.push(b); });
cake.position.set(wx(11.05), 0, wz(6)); scene.add(cake);

const CLOUD = kit([box(2.4, .4, 1.1, '#fff'), box(1.4, .4, .8, '#fff', [-.2, .38, 0]), box(.7, .34, .8, '#fff', [1.4, -.05, .1])]), cloudMat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: '#cfeeff', emissiveIntensity: .4 });
const clouds = [[-10, -2.6, 1.5, 1], [10, -2.2, 2.6, 1], [-4, -3.8, 6.6, 1], [5.5, -3.6, 6.8, 1.2], [-9.4, -1, -6.4, .9], [9.4, -1.4, -5.6, 1], [0, -2, -8.5, 1.1]].map(([x, y, z, s]) => { const m = new THREE.Mesh(CLOUD, cloudMat); m.position.set(x, y, z); m.scale.setScalar(s); m.userData.x = x; scene.add(m); return m; });

/* ---------- 镜头：竖屏时把岛转过来 ---------- */
let yaw = 0;
function fit() {
  const [w, h] = size(); renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(w, h, false);
  yaw = w / h < .85 ? Math.PI / 2 : 0; const el = yaw ? 1.02 : .9, R = root.getBoundingClientRect(), px = e => e.hidden ? 0 : e.getBoundingClientRect().height, px2 = e => e.hidden ? 0 : e.getBoundingClientRect().width;
  const flat = h <= 480 && w > h; root.classList.toggle('tf-flat', flat); // 手机横屏：按钮放到右边
  cam.aspect = w / h; const x1 = flat ? 1 - 2 * (px2($.bottom) + 8) / w : 1; const top = 74 + px($.board) + 14, bot = flat ? 6 : px($.bottom) + 20, y0 = -1 + 2 * bot / h, y1 = 1 - 2 * top / h, pts = [];
  for (const x of [-7, 7]) for (const z of [-5, 5]) for (const y of [(yaw ? x : z) < 0 ? 1 : 0, 0]) pts.push(new THREE.Vector3(x, y, z));
  let d = 30, b;
  for (let i = 0; i < 9; i++) {
    cam.far = d + 40; cam.position.set(Math.sin(yaw) * Math.cos(el) * d, Math.sin(el) * d, Math.cos(yaw) * Math.cos(el) * d); cam.lookAt(0, 0, 0); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
    b = [9, -9, 9, -9]; for (const p of pts) { const q = p.clone().project(cam); b = [Math.min(b[0], q.x), Math.max(b[1], q.x), Math.min(b[2], q.y), Math.max(b[3], q.y)]; }
    d = Math.max(12, Math.min(90, d * Math.max((b[1] - b[0]) / (.97 * (x1 + 1)), (b[3] - b[2]) / Math.max(.3, y1 - y0))));
  }
  const e = cam.projectionMatrix.elements; e[8] = (b[0] + b[1]) / 2 - (x1 - 1) / 2; e[9] = (b[2] + b[3]) / 2 - (y0 + y1) / 2; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
}

/* ---------- 小图标：直接给模型拍照 ---------- */
const GEM = kit([box(.3, .7, .2, '#2fd27a'), box(.5, .46, .2, '#2fd27a'), box(.14, .34, .22, '#a8ffcf', [-.08, .06, 0]), box(.1, .3, .22, '#159a52', [.2, -.02, 0])]);
const STAR = kit([box(.24, .9, .2, '#ffd600'), box(.94, .24, .2, '#ffd600', [0, .12, 0]), box(.56, .5, .2, '#ffd600'), ...both(.24, x => box(.2, .26, .2, '#ffd600', [x, -.34, 0])), box(.2, .2, .22, '#fff59d', [-.1, .1, 0])]);
const FACE = {};
{
  const s = new THREE.Scene(), c = new THREE.PerspectiveCamera(24, 1.12, .1, 20), l = new THREE.DirectionalLight('#fff2d6', 2.3); l.position.set(-2, 4, 5); s.add(l, new THREE.HemisphereLight('#fff', '#d8c8b0', 1.9)); renderer.setPixelRatio(1); renderer.setSize(179, 160, false);
  const shoot = (name, o, y, dist) => { c.position.set(0, y + dist * .16, dist); c.lookAt(0, y, 0); s.add(o); renderer.render(s, c); FACE[name] = $.view.toDataURL(); s.remove(o); };
  for (const t in TOWERS) { const a = makeAnimal(t); a.rotation.y = -.35; shoot(t, a, .8, 4.1); }
  const g = make(GEM); g.rotation.y = -.4; shoot('gem', g, 0, 2.4); shoot('star', make(STAR), 0, 2.8); const b = make(BERRY); b.scale.setScalar(4); b.rotation.y = -.4; shoot('berry', b, .36, 2.6);
}
root.querySelectorAll('[data-i]').forEach(i => i.src = FACE[i.dataset.i]);
const gemImg = `<img src="${FACE.gem}" alt="绿宝石">`;

/* ---------- 声音：全部现场合成 ---------- */
let ac, master, nextNote = 0, noteI = 0; const muted = () => !!window.Audio?.isMuted?.(); // 静音开关和其他游戏共用
function wakeAudio() { window.Audio?.unlock?.(); try { if (!ac) { ac = new (window.AudioContext || window.webkitAudioContext)(); master = ac.createGain(); master.gain.value = .5; master.connect(ac.destination); } ac.resume(); } catch {} }
// 英语整句朗读:放提前录好的 voice/<题号>.mp3 (tools/make_ta_fang_voice.py 生成)。没有录音才用浏览器自带的声音
const clips = {}; let voice = null;
const loadClip = id => clips[id] ||= fetch(`${BASE}voice/${id}.mp3`).then(r => { if (!r.ok) throw new Error('没有录音 ' + id); return r.arrayBuffer(); }).then(b => ac.decodeAudioData(b)).catch(e => { console.warn(e); delete clips[id]; return null; });
function hush() { try { voice?.stop(); } catch {} voice = null; window.speechSynthesis?.cancel(); }
async function say(id, text) {
  if (!ac || muted()) return; hush(); const clip = await loadClip(id); if (off.signal.aborted || muted()) return;
  if (!clip) { try { const u = new SpeechSynthesisUtterance(text); u.lang = 'en-US'; u.rate = .85; speechSynthesis.speak(u); } catch {} return; }
  hush(); const at = ac.currentTime + .5, v = voice = ac.createBufferSource(), g = master.gain; v.buffer = clip; v.connect(ac.destination); v.start(at); // 等“答对”的音效响完再读
  g.cancelScheduledValues(0); g.setTargetAtTime(.08, at - .15, .05); // 读句子时把音乐和打怪的声音压低
  v.onended = () => { if (voice && voice !== v) return; voice = null; if (off.signal.aborted) return; g.cancelScheduledValues(0); g.setTargetAtTime(.5, ac.currentTime, .15); };
}
function tone(f, len = .12, type = 'square', vol = .08, to = f, at = 0) {
  if (!ac || muted() || game.demo) return; const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(to, t + len);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + len); o.connect(g).connect(master); o.start(t); o.stop(t + len);
}
const tune = (ns, gap = .1) => ns.forEach((n, i) => tone(n, .18, 'square', .09, n, i * gap));
const SFX = { frog: () => tone(420, .08, 'sine', .09, 900), penguin: () => tone(1200, .1, 'triangle', .07, 700), bear: () => tone(200, .16, 'triangle', .14, 90), unicorn: () => tune([880, 1108, 1318], .04), pop: () => tone(600, .09, 'square', .05, 1300), place: () => tune([392, 523]), up: () => tune([523, 659, 784, 1046], .07), no: () => tone(220, .14, 'triangle', .14, 170), bite: () => tone(320, .22, 'square', .06, 110), go: () => tune([392, 523, 659]), clear: () => tune([523, 659, 784, 1046, 784, 1046]), move: i => tone(500 + i * 60, .08) };
const SONG = [523, 0, 659, 784, 0, 659, 587, 0, 523, 0, 587, 659, 0, 523, 440, 0, 440, 0, 523, 659, 0, 587, 523, 0, 392, 0, 440, 523, 0, 587, 523, 0];
function music() {
  if (!ac || muted() || game.demo || game.paused || card) return; if (nextNote < ac.currentTime) nextNote = ac.currentTime + .05;
  while (nextNote < ac.currentTime + .15) { const at = nextNote - ac.currentTime, n = SONG[noteI % 32]; if (n) tone(n, .18, 'triangle', .05, n, at); if (noteI % 4 === 0) tone([131, 131, 175, 196][(noteI >> 3) % 4], .3, 'sine', .09, undefined, at); noteI++; nextNote += .19; }
}

/* ---------- 碎方块和飞来飞去的东西 ---------- */
const BITS = 220, bits = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial(), BITS), bit = Array.from({ length: BITS }, () => ({ t: 0 })), tmpC = new THREE.Color(); let bitI = 0;
bits.frustumCulled = false; for (let i = 0; i < BITS; i++) bits.setColorAt(i, tmpC.set('#fff')); scene.add(bits);
const PARTY = ['#ffe03b', '#ff86b3', '#7de0ff', '#a6ec6b', '#c9a5ff', '#fff'];
function burst(p, n, cols = PARTY, v = 2.4, s = .11) {
  for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, k = bitI++ % BITS; Object.assign(bit[k], { t: 1, life: .5 + Math.random() * .4, x: p.x, y: p.y, z: p.z, vx: Math.cos(a) * v * Math.random(), vy: 1 + Math.random() * v, vz: Math.sin(a) * v * Math.random(), s: s * (.6 + Math.random() * .8), r: a }); bits.setColorAt(k, tmpC.set(cols[i % cols.length])); }
  bits.instanceColor.needsUpdate = true;
}
const SHOT = { star: STAR, frog: kit([box(.22, .22, .22, '#8fe6ff'), box(.08, .08, .23, '#fff', [-.04, .04, 0])]), penguin: kit([box(.2, .18, .2, '#ffa3c4'), box(.1, .1, .1, '#ff4668', [0, .13, 0])]), bear: kit([box(.32, .32, .32, '#3fae49'), ...[-.1, .06].map(x => box(.05, .33, .33, '#1f7a35', [x, 0, 0]))]) };
const bubbleMat = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: .85, emissive: '#3aa8d8', emissiveIntensity: .4 }), rainMat = new THREE.MeshBasicMaterial({ vertexColors: true }), PLANK = kit(RAIN.map((c, i) => box(.06, .06, 1, c, [(i - 2.5) * .06, 0, 0])));
function rainbow(a, b) {
  const g = new THREE.Group(), mid = a.clone().lerp(b, .5), n = 12; mid.y += Math.max(.6, a.distanceTo(b) * .3); const cv = new THREE.QuadraticBezierCurve3(a, mid, b);
  for (let i = 0; i < n; i++) { const p = cv.getPoint(i / n), q = cv.getPoint((i + 1) / n), m = new THREE.Mesh(PLANK, rainMat); m.position.copy(p).lerp(q, .5); m.lookAt(q); m.scale.z = p.distanceTo(q); g.add(m); }
  scene.add(g); game.fx.push({ g, t: .34 });
}
const toScreen = p => { const v = p.clone().project(cam), [w, h] = size(); return [(v.x + 1) / 2 * w, (1 - v.y) / 2 * h]; };
function pop(p, text, cls = '') { if (game.demo || document.hidden) return; const [x, y] = toScreen(p), e = document.createElement('div'); e.className = `tf-pop ${cls}`; e.textContent = text; e.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%)`; root.append(e); setTimeout(() => e.remove(), 900); }

/* ---------- 游戏状态 ---------- */
const game = { demo: true, mode: 'easy', gems: 0, lives: LIVES, wave: 0, running: false, paused: false, speed: 1, over: false, towers: [], mobs: [], shots: [], fx: [], queue: [], wait: 0, q: null, pool: [], built: 0, right: 0, combo: 0 };
let pick = null, chosen = null, hover = null, saved = null, card = false, bank = null, sums = null, absBank = null; // bank 英语题,sums 乘除法题,absBank 去绝对值的题
const towerAt = (c, r) => game.towers.find(t => t.c === c && t.r === r);
const cellFree = (c, r) => c >= 0 && r >= 0 && c < COLS && r < ROWS && !blocked.has(key(c, r)) && !towerAt(c, r);
function clearAll() { for (const l of ['towers', 'mobs', 'shots', 'fx']) { game[l].forEach(o => scene.remove(o.g)); game[l] = []; } game.queue = []; dropSquad(); }
function dress(t) { if (t.g) scene.remove(t.g); t.g = makeAnimal(t.type, t.lvl); t.g.position.set(wx(t.c), 0, wz(t.r)); t.g.rotation.y = yaw; t.size = t.g.scale.x; scene.add(t.g); }
function addTower(type, c, r, lvl = 1, spent = TOWERS[type].cost) { const t = { type, c, r, lvl, spent, cool: 0, kick: 0, land: 1, face: yaw }; dress(t); game.towers.push(t); return t; }
function show(what) { $.menu.hidden = what !== 'menu'; $.end.hidden = what !== 'end'; $.top.hidden = what === 'menu'; $.bottom.hidden = $.board.hidden = what !== 'play'; $.quiz.hidden = true; card = false; }
function startGame(mode) {
  clearAll(); Object.assign(game, { demo: false, mode, gems: MODES[mode].gems, lives: LIVES, wave: 0, running: false, paused: false, over: false, built: 0, right: 0, combo: 0, pool: [], level: 0, seen: new Set(), ease: 1, boost: 1, first: false, copies: [], copied: [], asked: 0, wrongs: new Map(), lastAgain: false }); pick = chosen = null; show('play'); keep(); ui(); fit();
}
function startDemo() {
  clearAll(); Object.assign(game, { demo: true, lives: LIVES, wave: 2, running: true, paused: false, over: false }); pick = chosen = null; show('menu'); fit();
  addTower('frog', 2, 2); addTower('bear', 4, 4, 2); addTower('penguin', 7, 3); addTower('unicorn', 8, 5, 3); addTower('frog', 10, 4, 2); ui();
}
// 存档点：蛋糕被吃光时，从这一波开头接着玩
function keep() { saved = game.demo || game.over ? null : { mode: game.mode, gems: game.gems, lives: game.lives, wave: game.wave, right: game.right, towers: game.towers.map(({ type, c, r, lvl, spent }) => ({ type, c, r, lvl, spent })) }; }
function restore(s) { const { wrongs, asked, ease, copies, copied, seen } = game, rest = MODES[s.mode].chains ? { pool: game.pool, level: game.level } : null; startGame(s.mode); Object.assign(game, { wrongs, asked, ease, copies, copied, seen, ...rest, gems: s.gems, lives: s.lives, wave: s.wave, right: s.right || 0, built: s.towers.length }); s.towers.forEach(t => addTower(t.type, t.c, t.r, t.lvl, t.spent)); keep(); ui(); }
function sendWave() {
  if (game.running || game.over || game.demo || card) return; keep(); game.queue = [];
  for (const e of WAVES[game.wave]) if (e === Q) game.queue.push({ type: Q, gap: 5 }); else for (let i = 0; i < e[1]; i++) game.queue.push({ type: e[0], gap: e[2] });
  game.running = true; game.paused = false; game.wait = 0; game.boost = 1; game.first = true; board = null; SFX.go(); ui();
}
const BAR = new THREE.PlaneGeometry(1, 1), barBack = new THREE.MeshBasicMaterial({ color: INK, depthTest: false, transparent: true }), barFront = new THREE.MeshBasicMaterial({ color: '#ff5d6c', depthTest: false, transparent: true });
function spawn(type) {
  const M = MOBS[type], ks = MOB_KIT[type] || MOB_KIT.slime, g = new THREE.Group(), body = new THREE.Group(); body.add(make(ks[rand(ks.length)])); g.add(body);
  const bar = new THREE.Group(), w = type === 'boss' ? 1 : .56, back = new THREE.Mesh(BAR, barBack), front = new THREE.Mesh(BAR, barFront); back.scale.set(w + .07, .13, 1); front.scale.set(w, .07, 1); front.position.z = .01; front.renderOrder = 2; back.renderOrder = 1; bar.add(back, front); bar.position.y = M.top + .2; bar.visible = false; g.add(bar);
  const hp = M.hp * (game.demo ? 1.3 : MODES[game.mode].hp * game.ease * hpGrow(game.wave)), m = { type, M, g, body, bar, front, w, hp, max: hp, d: -.2, slow: 0, hit: 0, ph: Math.random() * 6 }; g.rotation.y = yaw + .8; scene.add(g); game.mobs.push(m); place(m); return m;
}
function place(m) {
  m.g.visible = m.d > -.3; // 还没走出传送门的先藏起来
  const p = laneAt(m.d), q = laneAt(m.d + .3); m.g.position.x = p.x; m.g.position.z = p.z;
  if (p !== q) { const want = Math.atan2(q.x - p.x, q.z - p.z), diff = ((want - yaw + 9.4248) % 6.2832) - 3.1416; m.g.rotation.y += ((yaw + diff * .5) - m.g.rotation.y) * .2; } // 半侧脸，看得见表情
  const b = Math.sin(m.ph), a = Math.abs(b), hop = m.type === 'bunny' ? .32 : m.type === 'boss' ? .06 : .13;
  if (m.type === 'ghost') { m.body.position.y = .12 + b * .08; m.body.scale.setScalar(1); }
  else { m.body.position.y = a * hop; const k = 1 - (.5 - a) * .16; m.body.scale.set(2 - k, k, 2 - k); if (m.type === 'mushroom' || m.type === 'boss') m.body.rotation.z = b * .08; }
  if (m.hit > 0) m.body.scale.multiplyScalar(1 + m.hit * .9);
  m.bar.quaternion.copy(m.g.quaternion).invert().multiply(cam.quaternion);
}
const leave = m => { m.gone = true; scene.remove(m.g); };
function hurt(m, dmg) {
  if (m.gone || m.shield) return; m.hp -= dmg; m.hit = .16; m.bar.visible = true; const f = Math.max(.001, m.hp / m.max); m.front.scale.x = m.w * f; m.front.position.x = -m.w * (1 - f) / 2; if (m.hp > 0) return;
  const p = m.g.position.clone().setY(.5), big = m.type === 'boss'; burst(p, big ? 50 : 14, PARTY, big ? 4 : 2.4, big ? .18 : .12); SFX.pop(); if (!game.demo) { game.gems += m.M.gem; pop(p, '+' + m.M.gem); ui(); } leave(m);
}
function fire(t, m) {
  const s = stat(t.type, t.lvl); s.dmg *= game.boost || 1; const from = t.g.position.clone().setY(1.1 * t.size); t.kick = 1; SFX[t.type]();
  if (t.type === 'unicorn') { from.y = 1.7 * t.size; const to = m.g.position.clone().setY(.4); rainbow(from, to); burst(to, 6); hurt(m, s.dmg); return; }
  const g = make(SHOT[t.type], t.type === 'frog' ? bubbleMat : mat); g.position.copy(from); scene.add(g); game.shots.push({ g, type: t.type, m, from, to: m.g.position.clone(), dmg: s.dmg, t: 0, len: Math.max(.16, from.distanceTo(m.g.position) / (t.type === 'bear' ? 4.5 : 8)) });
}
function step(dt) {
  if (game.demo && (game.wait -= dt) <= 0) { game.wait = 1.7; if (game.mobs.length < 14) spawn(['slime', 'bunny', 'reader', 'mushroom', 'ghost'][rand(5)]); }
  if (game.queue.length && (game.wait -= dt) <= 0 && !(game.queue[0].type === Q && game.q)) { const e = game.queue.shift(); game.wait = e.gap; if (e.type === Q) squad(); else spawn(e.type); }
  const rush = game.q && !game.q.solved && game.q.words.some(m => m.d < .4) ? 2.4 : 1; // 单词怪快步走出来,好让孩子早点看到全部选项
  for (const m of game.mobs) {
    m.slow -= dt; m.hit = Math.max(0, m.hit - dt); const k = m.slow > 0 ? .5 : 1; m.d += m.M.speed * k * (m.q ? rush : 1) * dt; m.ph += dt * k * (m.type === 'boss' ? 5 : m.type === 'bunny' ? 7 : 5.5);
    if (m.slow > 0 && !m.scoop) { m.scoop = make(SCOOP); m.scoop.position.y = m.M.top - (m.type === 'bunny' ? .4 : .02); m.body.add(m.scoop); } if (m.scoop) m.scoop.visible = m.slow > 0;
    if (m.d < LANE_LEN) { place(m); continue; }
    if (m.found || (m.q && m.q.hit === m)) { hitWord(m); continue; } // 已经点对了,星星还在飞:算打中,不咬蛋糕
    leave(m); if (game.demo) continue; if (m.q && !m.q.solved) missed(m.q); game.lives = Math.max(0, game.lives - m.M.bite); SFX.bite(); const p = cake.position.clone().setY(1.2); burst(p, 16, ['#ff8fb8', '#fff', '#ff4668']); pop(p, '啊呜！'); cakeHit = 1; ui(); if (!game.lives) { finish(false); return; }
  }
  for (const t of game.towers) {
    t.cool -= dt; if (t.cool > 0) continue; const s = stat(t.type, t.lvl); let best; for (const m of game.mobs) if (!m.gone && !m.shield && m.d > 0 && Math.hypot(m.g.position.x - wx(t.c), m.g.position.z - wz(t.r)) <= s.range && (!best || m.d > best.d)) best = m;
    if (best) { t.cool = s.rate; t.face = Math.atan2(best.g.position.x - wx(t.c), best.g.position.z - wz(t.r)); t.idle = 0; fire(t, best); }
  }
  for (const s of game.shots) {
    s.t += dt / s.len; if (!s.m.gone) s.to.copy(s.m.g.position).setY(.35); const k = Math.min(1, s.t); s.g.position.lerpVectors(s.from, s.to, k); s.g.position.y += Math.sin(k * Math.PI) * (s.type === 'bear' ? 1.3 : .25); s.g.rotation.x += dt * 8; if (k < 1) continue; s.gone = true; scene.remove(s.g);
    if (s.type === 'star') { if (!s.m.gone) hitWord(s.m); }
    else if (s.type === 'bear') { burst(s.to, 12, ['#ff4668', '#ff8a9c', '#3fae49'], 2.6); for (const m of game.mobs) if (!m.gone && Math.hypot(m.g.position.x - s.to.x, m.g.position.z - s.to.z) < TOWERS.bear.splash) hurt(m, s.dmg); }
    else { burst(s.to, 4, s.type === 'frog' ? ['#c5f4ff', '#fff'] : ['#ffa3c4', '#fff'], 1.6, .08); if (!s.m.gone) { if (s.type === 'penguin' && !s.m.M.noSlow && !s.m.shield) s.m.slow = TOWERS.penguin.slow; hurt(s.m, s.dmg); } }
  }
  for (const f of game.fx) { f.t -= dt; f.g.visible = f.t > .08 || Math.floor(f.t * 60) % 2 === 0; if (f.t <= 0) { f.gone = true; scene.remove(f.g); } }
  for (const l of ['mobs', 'shots', 'fx']) if (game[l].some(o => o.gone)) game[l] = game[l].filter(o => !o.gone);
  if (!game.demo && game.running && !game.queue.length && !game.mobs.length && !game.shots.length) {
    game.running = false; game.wave++; game.ease = 1; if (game.wave >= WAVES.length) { finish(true); return; } const bonus = 10 + 2 * (game.wave - 1); game.gems += bonus; SFX.clear(); pop(new THREE.Vector3(0, 1, 0), `挡住啦！+${bonus}`); keep(); ui();
  }
}
const whole = (q, text) => q.it?.chunks.length ? text : (q.it && !q.it.sets ? q.line.replace(/ *\([^)]*\)|\[\[|\]\]/g, '') : q.line).replace('{}', text); // 填好答案的整句
function wrongText() { // 错得最多的三道题，写上答案
  const top = [...game.wrongs.values()].filter(w => w.times && w.answer).sort((x, y) => y.times - x.times).slice(0, 3); if (!top.length) return '';
  return '\n再看看：' + top.map(({ base, answer }) => whole(base, answer) + (base.line.includes('[[') && !base.it.chunks.length ? `（${answer}）` : '')).join('\n');
}
// 没有“输”：蛋糕吃光就送宝石、补满草莓，这一波再来一次
function finish(win) {
  if (!win && MODES[game.mode].chains && board && !board.again && (!board.solved || board.missed)) game.pool.push(board.it); // 连着的三步没做完的那一步放回去,重来时接着做
  game.over = true; game.running = false; pick = chosen = null; dropSquad(); show('end'); SFX[win ? 'clear' : 'go']();
  if (win) saved = null; else { saved.lives = LIVES; saved.gems += RESCUE; game.ease *= EASE; }
  const n = game.lives >= 9 ? 3 : game.lives >= 5 ? 2 : 1;
  $.etext.classList.toggle('tf-math', !!MODES[game.mode].abs); $.etitle.textContent = win ? '蛋糕保住啦！' : '就差一点点！'; $.etext.textContent = win ? `你答对了 ${game.right} 道题，蛋糕上还有 ${game.lives} 颗草莓！${wrongText()}` : `小怪物吃饱回家了。送你 ${RESCUE} 颗绿宝石和一个新蛋糕，再来一次！`;
  $.stars.innerHTML = win ? [0, 1, 2].map(i => `<img src="${FACE.star}" alt="" class="${i < n ? '' : 'tf-off'}">`).join('') : ''; $.again.textContent = win ? '再玩一次' : '再来一次'; ui(); $.again.focus();
}

/* ---------- 题目：句子怪 + 单词怪 ---------- */
const shuffle = a => { for (let i = a.length; i-- > 1;) { const j = rand(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
let board = null; // 答完以后还要在木牌上留一会儿的题
const isEn = m => !MODES[m].ask && !MODES[m].set;
const isAbs = q => !!q?.it?.sets?.[0].startsWith('abs'), needs = q => q.it?.need || 1; // needs:要点对几只护盾才破 (解方程是 2)
const share = q => Math.round((q.helped ? WIN_HELPED : WIN) / needs(q)); // 点对一只得几颗宝石
const myItems = () => bank.filter(it => !it.chunks.length && (MODES[game.mode].unit ? it.id.startsWith(MODES[game.mode].unit) : !it.ask)); // 有 ask 的题只在单元玩法里出;仿写整句 (有 chunks 的) 另外出,见 copyQuestion
function dealItems() { // 从末尾开始出:简单的放末尾
  const all = shuffle(myItems());
  if (MODES[game.mode].unit) { // 错过的考点上半轮、下半轮各出一次,其余的只出一次
    const focus = all.filter(it => it.focus), rest = all.filter(it => !it.focus), half = rest.length >> 1;
    return [...shuffle([...focus, ...rest.slice(half)]), ...shuffle([...focus, ...rest.slice(0, half)])];
  }
  if (game.wave >= EASY_WAVES) return all;
  const easy = all.filter(it => it.id.startsWith('1')).slice(0, EASY_ITEMS); return [...all.filter(it => !easy.includes(it)), ...easy];
}
// 乘除法:一轮里每种题型都出到,先出这一波最难的那一级,没做过的先出
function dealSums() {
  const all = (MODES[game.mode].abs ? absBank : sums).filter(it => it.sets.includes(MODES[game.mode].set) && it.level <= game.level), out = [];
  for (const kind of new Set(all.map(it => it.kind))) {
    const mine = shuffle(all.filter(it => it.kind === kind)), rank = it => (game.seen.has(it.id) ? 10 : 0) - it.level;
    out.push(...mine.sort((x, y) => rank(x) - rank(y)).slice(0, KIND_TIMES[kind] || (mine[0].focus ? 2 : 1)));
  }
  return shuffle(out);
}
// 去掉绝对值:挑一道题,三步都放进去。等着重来的先跳过;从末尾开始出,所以倒着放
function dealChain(waiting) {
  const firsts = shuffle(absBank.filter(it => it.sets.includes(MODES[game.mode].set) && it.step === 1 && it.level <= game.level)), steps = c => absBank.filter(it => it.chain === c);
  const rank = it => (steps(it.chain).some(s => waiting(s.id)) ? 20 : 0) + (game.seen.has(it.id) ? 10 : 0) - it.level;
  return steps(firsts.sort((x, y) => rank(x) - rank(y))[0].chain).reverse();
}
const midChain = () => game.pool.at(-1)?.step > 1; // 三步还没出完
function sumQuestion(waiting) {
  const M = MODES[game.mode], level = (M.levels || SUM_LEVELS).filter(w => game.wave >= w).length; if (level !== game.level && !midChain()) { game.level = level; game.pool = []; }
  let it, n = 0; do { if (!game.pool.length) game.pool = M.chains ? dealChain(waiting) : dealSums(); it = game.pool.pop(); } while (!M.chains && (waiting(it.id) || it.id === game.lastId) && n++ < 200);
  game.lastId = it.id; game.seen.add(it.id); return { it, line: it.sentence, choices: shuffle([...it.choices]), clue: it.clue };
}
const idOf = q => q.it ? q.it.id : `${q.a}+${q.b}`;
// 仿写整句,每一波的第一道题:第 3 波起隔一波拼一句;有大怪的那几波自己打,尽量打前面拼过的句子
function copyQuestion() {
  const first = game.first, boss = game.wave % 5 === 4; game.first = false;
  if (!first || !MODES[game.mode].unit || !(boss || (game.wave >= 2 && game.wave % 2 === 0))) return null;
  let it = boss && game.copied.shift();
  if (!it) { if (!game.copies.length) game.copies = shuffle(bank.filter(i => i.chunks.length)); it = game.copies.pop(); if (!boss) game.copied.push(it); }
  return it && { it, line: it.sentence, choices: [], clue: it.clue, typing: boss };
}
function newQuestion() {
  game.asked++;
  const copy = copyQuestion(); if (copy) return copy;
  const due = game.lastAgain || midChain() ? [] : [...game.wrongs.values()].filter(w => w.need > 0 && w.due <= game.asked).sort((x, y) => x.due - y.due); // 旧题和新题岔开出,也不插进连着的三步中间
  game.lastAgain = due.length > 0;
  if (due.length) { const { base } = due[0]; return { ...base, choices: shuffle([...base.choices]), again: true }; }
  const waiting = id => game.wrongs.get(id)?.need > 0;
  if (isEn(game.mode)) {
    let it, n = 0; do { if (!game.pool.length) game.pool = dealItems(); it = game.pool.pop(); } while ((waiting(it.id) || it.id === game.lastId) && n++ < 200); // 等着重来的题先跳过,也不连着出同一题
    game.lastId = it.id;
    return { it, line: it.sentence, choices: shuffle([...it.choices]), clue: it.clue };
  }
  if (MODES[game.mode].set) return sumQuestion(waiting);
  let a, b, n = 0; do { [a, b] = MODES[game.mode].ask(game.wave / (WAVES.length - 1)); } while (waiting(`${a}+${b}`) && n++ < 20);
  const sum = a + b, side = Math.random() < .5 ? 1 : -1; // 忘了进位（差 10）是最常见的错
  return { a, b, line: `${a} + ${b} = {}`, choices: shuffle([sum, sum + side, sum > 20 ? sum - 10 : sum - side].map(String)), clue: `先算 ${a % 10} + ${b % 10}，凑成 10 试试` };
}
// 错题记录：times 是答错过几回，need 是还要几次一下就点对
function comeBack(q, need) {
  const id = idOf(q), w = game.wrongs.get(id) || { base: q.base, times: 0, need: 0 };
  w.need = Math.max(w.need, need); w.due = game.asked + AGAIN; game.wrongs.set(id, w); return w;
}
function squad() {
  const base = newQuestion(), q = game.q = { ...base, base: { ...base, typing: false }, words: [], solved: false, helped: false, busy: false, misses: 0, found: [], since: performance.now() };
  q.choices.forEach((text, i) => {
    const m = spawn('word'); m.d = -.2 - i * GAP; m.q = q; m.text = text; m.shield = true; m.i = i; q.words.push(m);
    const s = m.sign = el('button', 'tf-sign' + (isEn(game.mode) ? '' : isAbs(q) ? ' tf-math' : ' tf-num'), text); s.onpointerdown = e => { e.preventDefault(); shoot(m); }; s.onclick = e => { if (!e.detail) shoot(m); }; $.signs.append(s); place(m);
  });
  if (q.it?.chunks.length) { // 仿写整句:一只怪物走在前面,词块在木牌下面拼
    const m = spawn('word'); m.q = q; m.shield = true; q.words.push(m); q.tray = shuffle([...q.it.chunks]); q.put = []; q.tip = q.why = ''; q.tried = new Set(); $.type.value = '';
  }
  const r = q.reader = spawn('reader'); r.d = -.2 - q.words.length * GAP; r.q = q; r.shield = true; r.dome = new THREE.Mesh(SHIELD, shieldMat); r.dome.scale.set(1.15, 1.2, .95); r.dome.position.y = .56; r.g.add(r.dome); place(r);
  if (isEn(game.mode) && ac && !muted()) loadClip(q.it.id); // 先把这句的录音取好
  board = q; ui();
}
function dropSquad() { if (!game.q && !board) return; game.q = board = null; $.signs.innerHTML = ''; }
// 护盾没了：剩下的都变成普通怪物，小动物会自己打
function release(q) { for (const m of [...q.words, q.reader]) { m.sign?.remove(); m.sign = null; if (m.gone || m === q.hit || m.found) continue; m.shield = false; if (m.dome) { m.g.remove(m.dome); m.dome = null; burst(m.g.position.clone().setY(.6), 16, ['#c5f4ff', '#8fe6ff', '#fff'], 3); } } if (game.q === q) game.q = null; }
function missed(q) { q.solved = q.missed = true; comeBack(q, 1); game.wait = Math.max(game.wait, 2); release(q); ui(); }
async function judge(q, text) {
  const ms = Math.round(performance.now() - q.since), api = window.Api;
  if (isAbs(q)) return api.submitAbsAnswer({ item_id: q.it.id, user_answer: text, elapsed_ms: ms, used_hint: q.helped, current_combo: game.combo });
  if (q.it?.sets) return api.submitChengChuAnswer({ item_id: q.it.id, user_answer: text, elapsed_ms: ms, used_hint: q.helped, current_combo: game.combo });
  if (q.it?.ask) return api.submitTaFangAnswer({ item_id: q.it.id, user_answer: text, helped: q.helped, elapsed_ms: ms });
  if (isEn(game.mode)) return api.submitGrammarAnswer({ item_id: q.it.id, user_answer: text, mode: 'tafang', pred_misses: 0, cat_misses: q.helped ? 1 : 0, elapsed_ms: ms });
  return api.submitAnswer({ a: q.a, b: q.b, user_answer: +text, elapsed_ms: ms, used_hint: q.helped, current_combo: game.combo });
}
async function shoot(m) {
  const q = m.q; if (game.demo || game.over || game.paused || card || pick || !q || q.tray || q.solved || q.busy || m.no || m.found || !m.g.visible) return;
  q.busy = true; m.sign.classList.add('tf-aim'); let r;
  try { r = await judge(q, m.text); } catch (e) { console.error('判题失败', e); q.busy = false; m.sign?.classList.remove('tf-aim'); if (!off.signal.aborted) { q.note = '连不上服务器，再点一次试试'; ui(); } return; }
  q.busy = false; q.note = ''; if (off.signal.aborted || q.solved || m.gone) return; m.sign.classList.remove('tf-aim');
  if (!r.correct) { game.combo = 0; m.no = true; q.helped = true; m.sign.classList.add('tf-no'); m.hit = .16; window.Audio?.wrong?.(); fine(q, m); ui(); return; }
  if (q.found.length + 1 < needs(q)) { half(q, m, r); return; }
  cheer(q, m, r, share(q));
}
function half(q, m, r) { // 解方程点对了一个解:这一只先打掉,护盾还在,接着找另一个
  q.found.push(m.text); m.found = share(q); q.coins = (q.coins || 0) + (r.coins_earned || 0); game.combo = r.new_combo ?? game.combo + 1; m.sign?.classList.add('tf-yes'); SFX.go(); ui(); throwStars(m);
}
function cheer(q, m, r, gems) { // 答对了：所有小动物一起扔星星
  q.solved = true; q.hit = m; q.answer = [...q.found, m.text].sort((x, y) => x - y).join(' 或 '); learned(q, q.answer); q.got = gems; q.coins = (q.coins || 0) + (r.coins_earned || 0); game.combo = r.new_combo ?? game.combo + 1; game.right++; m.sign?.classList.add('tf-yes'); SFX.go(); ui(); throwStars(m);
}
function throwStars(m) {
  const from = game.towers.map(t => { t.kick = 1; t.idle = 0; t.face = Math.atan2(m.g.position.x - wx(t.c), m.g.position.z - wz(t.r)); return t.g.position.clone().setY(1.2); }); if (!from.length) from.push(cake.position.clone().setY(1.5));
  for (const p of from) { const g = make(STAR); g.scale.setScalar(.45); g.position.copy(p); scene.add(g); game.shots.push({ g, type: 'star', m, from: p, to: m.g.position.clone(), dmg: 0, t: 0, len: Math.max(.25, p.distanceTo(m.g.position) / 9) }); }
}
/* ---------- 仿写整句：点词块拼，或者自己打 ---------- */
const writing = () => !!game.q?.tray && !game.q.solved && game.q.reader.d > .3;
const thinking = () => !!MODES[game.mode].slow && !!game.q && !game.q.solved && game.q.words.every(m => m.gone || m.d > .4); // 三个答案都走出来了,还没答对
const wordsIn = t => t.trim().split(/\s+/).length;
const plain = t => t.toLowerCase().replace(/[‘’]/g, "'").replace(/[^a-z0-9']+/g, ' ').trim(); // 和后端一样,大小写、标点不算改动,撇号算 (they d → they'd)
async function send() {
  const q = game.q; if (!q?.tray || q.solved || q.busy || game.paused || game.over || card) return;
  const typed = q.typing, text = typed ? $.type.value.trim() : q.put.join(' '), m = q.words[0];
  if (!text) { q.tip = typed ? '先把句子打出来' : '先点下面的词块'; ui(); return; }
  if (q.tried.has(plain(text))) { q.tip = '改一改再发射！' + q.why; SFX.no(); ui(); return; } // 错的句子没改就再点:不提交,免得连点记成好多道错题
  q.busy = true; let r;
  try { r = await window.Api.submitTaFangAnswer({ item_id: q.it.id, user_answer: text, helped: q.helped, typed, elapsed_ms: Math.round(performance.now() - q.since) }); } catch (e) { console.error('判题失败', e); q.busy = false; if (!off.signal.aborted) { q.tip = '连不上服务器，再点一次试试'; ui(); } return; }
  q.busy = false; if (off.signal.aborted || q.solved || m.gone) return;
  if (r.correct) {
    m.text = text; if (typed) { $.type.blur(); game.boost = TYPE_BOOST; }
    cheer(q, m, r, q.helped ? WIN_HELPED : typed ? WIN_TYPE : WIN_BUILD); return;
  }
  game.combo = 0; q.helped = true; m.hit = .16; window.Audio?.wrong?.(); q.tried.add(plain(text));
  if (typed) { comeBack(q, 1).times++; q.tip = r.right_words ? `前面 ${r.right_words} 个词对了，后面再看看` : '从第一个词开始，再看看'; } // 自己打的难,不扣宝石
  else { // 前面对的留着,从第一块不对的开始收回来
    fine(q, m); let n = 0, w = 0; while (n < q.put.length && (w += wordsIn(q.put[n])) <= r.right_words) n++;
    q.tray.push(...q.put.splice(n)); q.tip = n ? '前面对了，后面再想想' : q.clue; if (n) q.tried.add(plain(q.put.join(' '))); // 剩下的半句也不用再交
  }
  q.why = q.tip; ui();
}
function drawBuild() {
  const q = game.q, open = !!q?.tray && board === q && !q.solved && !pick && !game.demo; $.build.hidden = !open; if (!open) return;
  $.slots.hidden = $.tray.hidden = q.typing; $.type.hidden = !q.typing;
  const chip = (t, from, to) => { const b = el('button', 'tf-chip', t); b.type = 'button'; b.onclick = () => { if (q.busy || q.solved || game.paused) return; from.splice(from.indexOf(t), 1); to.push(t); q.tip = ''; SFX.move(q.put.length); ui(); }; return b; };
  $.slots.replaceChildren(...q.put.map(t => chip(t, q.put, q.tray))); $.tray.replaceChildren(...q.tray.map(t => chip(t, q.tray, q.put)));
  $.btip.textContent = q.tip || (q.typing ? '怪物停下来等你，慢慢打！打对了小动物会变强' : '按顺序点词块，有一块用不上');
}
on($.build, 'submit', e => { e.preventDefault(); send(); });
function learned(q, text) {
  const w = game.wrongs.get(idOf(q)); if (!w) return;
  w.answer = text; w.due = game.asked + AGAIN; if (!q.helped && w.need > 0) w.need--;
}
function fine(q, m) { // 点错扣宝石；存档点也一起扣，重来时不会退回来
  const w = comeBack(q, NEED); if (!q.misses) q.price = WRONG * WRONG_GROW ** Math.min(WRONG_STEPS, w.times++);
  const n = Math.min(Math.round(q.price * WRONG_GROW ** q.misses++), game.gems); if (!n) return;
  game.gems -= n; if (saved) saved.gems = Math.max(0, saved.gems - n); pop(m.g.position.clone().setY(.9), `-${n}`, 'tf-lose');
}
function hitWord(m) { // 打中了：词飞进句子里，护盾破
  const q = m.q, p = m.g.position.clone().setY(.6); burst(p, 40, PARTY, 3.6, .15); window.Audio?.correct?.();
  if (m.found) { leave(m); game.gems += m.found; if (saved) saved.gems += m.found; pop(p, `+${m.found}`); ui(); return; } // 还有一个解没点到,护盾不破
  const s = m.sign; leave(m); release(q); q.filled = true;
  game.gems += q.got; if (saved) { saved.gems += q.got; saved.right = game.right; } game.wait = Math.max(game.wait, 3); pop(p, `+${q.got}`); ui();
  const to = $.line.querySelector('.tf-gap,.tf-key'); if (s && to && !calm) { const R = root.getBoundingClientRect(), T = to.getBoundingClientRect(), f = el('div', 'tf-sign tf-yes tf-fly', m.text), [x, y] = toScreen(p); root.append(f); f.animate([{ transform: `translate(${x}px,${y}px) translate(-50%,-50%) scale(1.3)` }, { transform: `translate(${T.left - R.left + T.width / 2}px,${T.top - R.top + T.height / 2}px) translate(-50%,-50%)` }], { duration: 480, easing: 'ease-in' }).onfinish = () => f.remove(); }
  if (isEn(game.mode)) say(q.it.id, whole(q, m.text));
}
function drawBoard() {
  drawBuild();
  const q = board, abs = isAbs(q); $.board.classList.toggle('tf-ok', !!q?.filled); $.board.classList.toggle('tf-math', abs); $.board.classList.toggle('tf-ask-line', !!q?.it?.ask || (!!q?.it?.sets && q.line.length > 20)); $.line.classList.toggle('tf-stars-line', q?.it?.kind?.startsWith('STAR') || false);
  $.help.hidden = !q || q.solved || (q.helped && !!q.it && !q.typing && !q.it.pic && !hasLine(q)); $.line.classList.toggle('tf-num', !!q && !abs && (!q.it || (!!q.it.sets && /^[^一-鿿⭐]+$/.test(q.line)))); // 只有数字和符号的题用像素字
  if (!q) { $.line.textContent = hintText(); $.sub.textContent = ''; return; }
  if (q.tray) { // 仿写整句:上面是要写的中文,下面是照着写的佳句
    $.line.textContent = q.filled ? q.hit.text : q.it.ask;
    if (q.filled) $.sub.textContent = (game.boost > 1 && q.typing ? '小动物变强啦！' : '') + q.it.why;
    else if (q.missed) $.sub.textContent = '没关系，这道题等会儿再来';
    else $.sub.replaceChildren('照着写：', ...q.line.split(/\[\[|\]\]/).map((t, i) => i % 2 ? el('span', 'tf-key', t) : t));
    return;
  }
  if (abs) { // 去绝对值:算式只在等号、逗号后面折行
    const [l, r] = q.line.split('{}'), parts = t => t.split(/(?<==|，) ?/).filter(Boolean).map(p => el('span', 'tf-part', p));
    $.line.replaceChildren(...parts(l), el('span', 'tf-gap', q.filled ? q.answer : q.found.length ? q.found.join(' 或 ') + ' 或 ?' : '?'), ...parts(r));
    $.sub.textContent = q.filled ? q.it.why + (q.coins ? `。金币 +${q.coins}` : '') : q.missed ? '没关系，这道题等会儿再来' : pick ? '点亮亮的草地，放下小动物' : q.note ? q.note : q.helped ? q.clue : q.found.length ? '点对一个！还有别的解吗？' : (q.again ? '这道题又来啦！' : '') + q.it.ask; return;
  }
  if (q.it?.ask) { // 猜词义:词一直标黄;读关键句:要提示或答对了才标出线索
    const show = q.it.id.startsWith('U7W') || q.helped || q.filled;
    $.line.replaceChildren(...q.line.split(/\[\[|\]\]|(?=\{\})|(?<=\{\})/).map((t, i) => t === '{}' ? el('span', 'tf-gap', q.filled ? q.answer : '?') : i % 2 && show ? el('span', 'tf-key', t) : t));
    $.sub.textContent = q.filled ? (q.line.includes('{}') ? '' : `${q.hit.text}。`) + q.it.why : q.missed ? '没关系，这道题等会儿再来' : pick ? '点亮亮的草地，放下小动物' : q.note || q.it.ask + (q.helped ? ' ' + q.clue : ''); return;
  }
  const [l, r] = q.line.split('{}'); $.line.replaceChildren(l, el('span', 'tf-gap', q.filled ? q.answer : '?'), r);
  $.sub.textContent = q.filled ? (q.it?.why || '答对啦！') + (q.coins ? `${q.it ? '。' : ''}金币 +${q.coins}` : '') : q.missed ? '没关系，这道题等会儿再来' : pick ? '点亮亮的草地，放下小动物' : q.note ? q.note : q.helped ? q.clue : q.again ? '这道题又来啦，这次点对它！' : '哪只怪物背着对的？点它！';
}
function placeSigns() { // 词牌跟着怪物走，挤在一起时互相让开
  if (!game.q) return; const [w] = size(), P = [];
  for (const m of game.q.words) { if (!m.sign) continue; const on = m.g.visible && !m.gone; m.sign.style.visibility = on ? '' : 'hidden'; if (!on) continue; const [x, y] = toScreen(V1.copy(m.g.position).setY(m.M.top + .25)); P.push({ m, x, y: y - m.sign.offsetHeight / 2, w: m.sign.offsetWidth + 8, h: m.sign.offsetHeight + 8 }); }
  for (let k = 0; k < 6; k++) for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) { const a = P[i], b = P[j], ox = (a.w + b.w) / 2 - Math.abs(a.x - b.x), oy = (a.h + b.h) / 2 - Math.abs(a.y - b.y); if (ox <= 0 || oy <= 0) continue; if (ox < oy) { const d = (a.x < b.x ? -ox : ox) / 2; a.x += d; b.x -= d; } else { const d = (a.y < b.y ? -oy : oy) / 2; a.y += d; b.y -= d; } }
  for (const { m, x, y, w: sw } of P) m.sign.style.transform = `translate(${Math.max(sw / 2, Math.min(w - sw / 2, x)).toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%)`;
}
// 乘除法的“帮帮我”：一份一份地摆方块,边摆边数。最后一步留给孩子
function helpGroups({ per, count, ask }) {
  card = true; const total = ask === 'total';
  $.ask.textContent = total ? `${count} 个 ${per}` : `${per * count} 里面有几个 ${per}？`; $.blocks.innerHTML = '<div class="tf-heaps"></div>'; const box = $.blocks.firstChild;
  $.quiz.hidden = false; $.done.focus(); $.tip.textContent = `每份 ${per} 个`;
  for (let i = 0; i < count; i++) setTimeout(() => {
    if (!box.isConnected || off.signal.aborted) return; const last = i === count - 1, heap = el('div', 'tf-heap'); for (let k = 0; k < per; k++) heap.append(el('span', i % 2 ? 'tf-b tf-in' : 'tf-a tf-in')); box.append(heap); SFX.move(i);
    $.tip.textContent = total ? (last ? `${per * i} 再加 ${per}，一共是多少？` : `${i + 1} 个 ${per} 是 ${per * (i + 1)}`) : (last ? `到 ${per * count} 啦！数一数，摆了几份？` : `摆到 ${per * (i + 1)} 了，还没到 ${per * count}`);
  }, 500 + i * 650);
}
// 去绝对值的“帮帮我”:画一条数轴。解方程从中间往两边一格一格跳;比大小就把字母按顺序排好
const hasLine = q => isAbs(q) && (q.it.center != null || (q.it.marks.length > 0 && q.it.step < 2));
function helpLine(q) {
  card = true; const it = q.it, eq = it.center != null, n = eq ? 13 : it.marks.length, u = eq ? 38 : 80, at = i => 270 + (i - (n - 1) / 2) * u, hop = (a, b) => `M${a} 62Q${(a + b) / 2} 22 ${b} 62`;
  $.ask.textContent = q.line.replace('{}', '?'); $.tip.textContent = q.clue; $.quiz.hidden = false; $.done.focus();
  $.blocks.innerHTML = `<svg class="tf-axis" viewBox="0 0 540 110" role="img" aria-label="数轴"><path d="M${at(0) - 24} 68H${at(n - 1) + 24}m-10-8l12 8-12 8"/>${Array.from({ length: n }, (_, i) => `<path d="M${at(i)} 60v16"/><text x="${at(i)}" y="100" class="${!eq || i === 6 ? 'tf-here' : ''}">${eq ? it.center - 6 + i : it.marks[i]}</text>`).join('')}</svg>`;
  const svg = $.blocks.firstChild;
  if (eq) for (let i = 0; i < it.dist; i++) setTimeout(() => { if (!svg.isConnected || off.signal.aborted) return; svg.insertAdjacentHTML('beforeend', `<path class="tf-hop" d="${hop(at(6 - i), at(5 - i))}${hop(at(6 + i), at(7 + i))}"/>`); SFX.move(i); }, 500 + i * 450);
}
// 加法的“帮帮我”：从红色那边搬几块过来，把绿色凑成 10
function help() {
  const q = game.q; if (!q || q.solved) return; q.helped = true; q.note = ''; $.ask.classList.toggle('tf-num', !isAbs(q)); $.ask.classList.toggle('tf-math', isAbs(q)); if (q.tray) { q.tip = q.typing ? '' : q.clue; q.typing = false; } ui(); if (q.it?.pic) helpGroups(q.it.pic); else if (hasLine(q)) helpLine(q); if (q.it) return; // 不会打就改成拼词块
  card = true; const a1 = q.a % 10, b1 = q.b % 10, need = 10 - a1, T = n => Math.floor(n / 10), cells = (n, cls) => Array.from({ length: 10 }, (_, i) => `<span class="${i < n ? cls : ''}"></span>`).join(''), bars = (n, cls) => `<div class="tf-tens">${`<div class="tf-ten ${cls}"></div>`.repeat(n)}</div>`;
  $.ask.innerHTML = `<i>${q.a}</i> + <u>${q.b}</u> = ?`; $.blocks.innerHTML = `<div class="tf-side">${bars(T(q.a), '')}<div class="tf-frame">${cells(a1, 'tf-a')}</div></div><div class="tf-side">${bars(T(q.b), 'tf-r')}<div class="tf-frame">${cells(b1, 'tf-b')}</div></div>`;
  $.quiz.hidden = false; $.done.focus(); $.tip.textContent = `${a1} 再要 ${need} 个，凑成 10`; const [A, B] = $.blocks.querySelectorAll('.tf-frame'), from = B.querySelectorAll('.tf-b');
  for (let i = 0; i < need; i++) setTimeout(() => {
    if (!A.isConnected || off.signal.aborted) return; from[from.length - 1 - i].className = ''; A.children[a1 + i].className = 'tf-b tf-in'; SFX.move(i); if (i < need - 1) return;
    A.classList.add('tf-full'); const left = b1 - need, tens = T(q.a) + T(q.b); $.tip.textContent = tens ? `又多 1 个十！一共 ${tens + 1} 个十，还有 ${left} 个` : `10 加 ${left}，是多少？`;
  }, 700 + i * 350);
}
function closeCard() { card = false; $.quiz.hidden = true; $.blocks.innerHTML = ''; }
on($.help, 'click', help); on($.done, 'click', closeCard);

/* ---------- 按钮和提示 ---------- */
$.dock.innerHTML = Object.entries(TOWERS).map(([k, T]) => `<button class="tf-btn" data-t="${k}" aria-label="${T.name}，${T.cost} 颗绿宝石，${T.tip}"><img src="${FACE[k]}" alt=""><span>${T.name}</span><span class="tf-price tf-num">${gemImg}${T.cost}</span></button>`).join('');
let note = '', noteTimer = 0;
function hint(t) { note = t; clearTimeout(noteTimer); noteTimer = setTimeout(() => { note = ''; if (!off.signal.aborted) drawBoard(); }, 2200); if (!game.q) board = null; drawBoard(); if (board) $.sub.textContent = t; }
function hintText() { return note || (game.paused ? '休息一下' : pick ? `${TOWERS[pick].tip}。点亮亮的草地` : !game.built ? '点一只小动物，再点草地' : game.running ? '小怪物来啦' : game.wave === 0 ? '准备好了，点“开始！”' : '点一点小动物，可以变强'); }
function ui() {
  $.lives.textContent = game.lives; $.gems.textContent = game.gems; $.wave.textContent = `${Math.min(game.wave + 1, WAVES.length)}/${WAVES.length}波`; berries.forEach((b, i) => b.visible = i < game.lives);
  $.pause.innerHTML = game.paused ? ICON.play : ICON.pause; $.pause.setAttribute('aria-label', game.paused ? '继续' : '暂停'); $.mute.innerHTML = muted() ? ICON.off : ICON.on; $.speed.textContent = 'x' + game.speed;
  for (const b of $.dock.children) { b.classList.toggle('tf-on', b.dataset.t === pick); b.classList.toggle('tf-poor', TOWERS[b.dataset.t].cost > game.gems); b.setAttribute('aria-pressed', b.dataset.t === pick); }
  $.go.disabled = game.running; $.go.textContent = game.running ? '怪物来啦' : '开始！'; $.go.classList.toggle('tf-glow', !game.running && game.built > 0 && !pick); $.signs.classList.toggle('tf-pass', !!pick);
  $.panel.hidden = !chosen; $.dock.hidden = !!chosen;
  if (chosen) { const T = TOWERS[chosen.type], u = upCost(chosen), max = chosen.lvl > 2; $.pimg.src = FACE[chosen.type]; $.pname.textContent = T.name; $.pinfo.textContent = `${chosen.lvl} 级。${T.tip}`; $.up.disabled = max || u > game.gems; $.up.innerHTML = max ? '满级啦' : `变强<br><span class="tf-price tf-num">${gemImg}${u}</span>`; $.sell.innerHTML = `回家<br><span class="tf-price tf-num">${gemImg}+${Math.floor(chosen.spent * .7)}</span>`; }
  drawBoard(); marks();
}
const tileGeo = new THREE.PlaneGeometry(.88, .88).rotateX(-Math.PI / 2), tiles = new THREE.InstancedMesh(tileGeo, new THREE.MeshBasicMaterial({ color: '#fff7b0', transparent: true, opacity: .6, depthWrite: false }), COLS * ROWS); tiles.frustumCulled = false; scene.add(tiles);
const ring = new THREE.Mesh(new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#fff', transparent: true, opacity: .34, depthWrite: false })); ring.add(new THREE.Mesh(new THREE.RingGeometry(.97, 1, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#fff' }))); scene.add(ring);
const spot = new THREE.Mesh(tileGeo, new THREE.MeshBasicMaterial({ color: '#ffd600', transparent: true, opacity: .9, depthWrite: false })); spot.position.y = .022; scene.add(spot);
let shade = null, hoverKey = false; const M4 = new THREE.Matrix4();
function marks() { // 能放的草地会亮起来
  let n = 0; if (pick) for (let c = 0; c < COLS; c++) for (let r = 0; r < ROWS; r++) if (cellFree(c, r)) tiles.setMatrixAt(n++, M4.makeTranslation(wx(c), .015, wz(r))); tiles.count = n; tiles.instanceMatrix.needsUpdate = true;
  if (shade && shade.type !== pick) { scene.remove(shade.g); shade = null; } if (pick && !shade) { shade = { type: pick, g: makeAnimal(pick, 1, ghostly) }; shade.g.rotation.y = yaw; scene.add(shade.g); }
  const ok = !!(pick && hover && cellFree(...hover)); if (shade) { shade.g.visible = ok; if (ok) shade.g.position.set(wx(hover[0]), 0, wz(hover[1])); }
  spot.visible = !!hover && !game.demo && (ok || (hoverKey && !chosen)); if (hover) { spot.position.x = wx(hover[0]); spot.position.z = wz(hover[1]); }
  const at = chosen || (ok && { c: hover[0], r: hover[1], type: pick, lvl: 1 }); ring.visible = !!at; if (at) { ring.position.set(wx(at.c), .03, wz(at.r)); ring.scale.setScalar(stat(at.type, at.lvl).range); }
}
const ray = new THREE.Raycaster(), hitP = new THREE.Vector3(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0));
function cellAt(x, y, h = 0) { const R = root.getBoundingClientRect(); ray.setFromCamera({ x: (x - R.left) / R.width * 2 - 1, y: 1 - (y - R.top) / R.height * 2 }, cam); plane.constant = -h; if (!ray.ray.intersectPlane(plane, hitP)) return null; const c = Math.round(hitP.x + 5.5), r = Math.round(hitP.z + 3.5); return c < 0 || r < 0 || c >= COLS || r >= ROWS ? null : [c, r]; }
const findTower = (x, y) => { for (const h of [.8, .4, 0]) { const c = cellAt(x, y, h), t = c && towerAt(...c); if (t) return t; } };
function act(cell, tower) {
  if (game.demo || game.over || card) return;
  if (!pick) { chosen = tower && tower !== chosen ? tower : null; ui(); return; }
  if (!cell || !cellFree(...cell)) { if (cell && !tower) SFX.no(); else { pick = null; chosen = tower || null; } ui(); return; }
  const T = TOWERS[pick]; if (T.cost > game.gems) { SFX.no(); pick = null; ui(); return; }
  game.gems -= T.cost; const t = addTower(pick, ...cell); t.land = 0; game.built++; burst(t.g.position.clone().setY(.2), 10, ['#fff', '#a6ec6b'], 1.8, .09); SFX.place(); pick = null; if (!game.running) keep(); ui();
}
on($.view, 'pointermove', e => { hoverKey = false; const n = cellAt(e.clientX, e.clientY); if (String(n) !== String(hover)) { hover = n; marks(); } $.view.style.cursor = !game.demo && !pick && findTower(e.clientX, e.clientY) ? 'pointer' : ''; });
const findWord = (x, y) => { if (!game.q || pick) return; const R = root.getBoundingClientRect(); return game.q.words.find(m => { if (m.gone || !m.g.visible) return false; const [a, b] = toScreen(m.g.position.clone().setY(.35)); return Math.hypot(a - x + R.left, b - y + R.top) < 34; }); };
on($.view, 'pointerup', e => { const w = findWord(e.clientX, e.clientY); if (w) { shoot(w); return; } const c = cellAt(e.clientX, e.clientY); hover = c; act(c, pick && c && cellFree(...c) ? null : findTower(e.clientX, e.clientY)); if (e.pointerType !== 'mouse') { hover = null; marks(); } });
function choose(t) { if (TOWERS[t].cost > game.gems) { SFX.no(); hint('宝石不够，答对题就有啦'); return; } pick = pick === t ? null : t; chosen = null; ui(); }
// 点一下选中，也可以按住拖到草地上
let drag = null, noClick = -1e9;
on($.dock, 'pointerdown', e => { const b = e.target.closest('button'); if (!b) return; drag = { t: b.dataset.t, x: e.clientX, y: e.clientY, far: false }; if (e.target.hasPointerCapture?.(e.pointerId)) e.target.releasePointerCapture(e.pointerId); });
on(window, 'pointermove', e => { if (!drag) return; if (!drag.far && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 14) { if (TOWERS[drag.t].cost > game.gems) { choose(drag.t); drag = null; return; } drag.far = true; pick = drag.t; chosen = null; ui(); } if (drag.far) { hover = cellAt(e.clientX, e.clientY - (e.pointerType === 'mouse' ? 0 : 36)); marks(); } });
on(window, 'pointerup', e => { if (!drag) return; const d = drag; drag = null; if (!d.far) return; noClick = performance.now(); if (document.elementFromPoint(e.clientX, e.clientY) === $.view && hover) act(hover, null); pick = null; hover = null; ui(); });
on(window, 'pointercancel', () => { if (drag?.far) { pick = null; ui(); } drag = null; });
on($.dock, 'click', e => { const b = e.target.closest('button'); if (b && performance.now() - noClick > 80) choose(b.dataset.t); });
on($.go, 'click', sendWave); on($.close, 'click', () => { chosen = null; ui(); });
on($.up, 'click', () => { const t = chosen, u = t && upCost(t); if (!t || t.lvl > 2 || u > game.gems) return; game.gems -= u; t.spent += u; t.lvl++; dress(t); t.land = 0; burst(t.g.position.clone().setY(1), 18); SFX.up(); if (!game.running) keep(); ui(); });
on($.sell, 'click', () => { const t = chosen; if (!t) return; game.gems += Math.floor(t.spent * .7); scene.remove(t.g); game.towers = game.towers.filter(o => o !== t); chosen = null; SFX.pop(); if (!game.running) keep(); ui(); });
on($.speed, 'click', () => { game.speed = 3 - game.speed; ui(); }); on($.pause, 'click', () => { if (!game.over) { game.paused = !game.paused; ui(); } });
on($.mute, 'click', () => { window.Audio?.toggle?.(); if (muted()) hush(); ui(); });
const SAY = $.say.textContent, stages = open => { $.stages.hidden = !open; $.modes.hidden = open; $.say.textContent = open ? '去掉绝对值，先看里面：是正数就照抄，是负数就在整体前面加负号。' : SAY; }; // 绝对值有四关,点进去再选
root.querySelectorAll('[data-abs]').forEach(b => on(b, 'click', () => { wakeAudio(); SFX.move(0); stages($.stages.hidden); }));
for (const box of [$.modes, $.stages]) on(box, 'click', async e => {
  const m = e.target.closest('[data-mode]')?.dataset.mode; if (!m) return; wakeAudio();
  if (isEn(m) && !bank) { try { bank = (await window.Api.getTaFangBank()).items; } catch (err) { console.error('getTaFangBank', err); $.say.textContent = '连不上服务器，请再点一次。'; return; } if (off.signal.aborted || !game.demo) return; }
  if (MODES[m].abs && !absBank) { try { absBank = (await window.Api.getAbsBank()).items.map(it => ({ ...it, chunks: [] })); } catch (err) { console.error('getAbsBank', err); $.say.textContent = '连不上服务器，请再点一次。'; return; } if (off.signal.aborted || !game.demo) return; }
  if (MODES[m].set && !MODES[m].abs && !sums) { try { sums = (await window.Api.getChengChuBank()).items.map(it => ({ ...it, chunks: [] })); } catch (err) { console.error('getChengChuBank', err); $.say.textContent = '连不上服务器，请再点一次。'; return; } if (off.signal.aborted || !game.demo) return; }
  startGame(m); SFX.go();
});
on($.again, 'click', () => { wakeAudio(); if (saved) restore(saved); else startGame(game.mode); }); on($.back, 'click', startDemo); on($.home, 'click', startDemo);
if (window.Platform?.exit) { $.quit.hidden = false; on($.quit, 'click', () => window.Platform.exit()); }
on(window, 'keydown', e => {
  if (e.target.tagName === 'INPUT') return; // 正在打字
  if (game.demo || game.over || e.ctrlKey || e.metaKey || e.altKey) return; const k = e.key, onBtn = document.activeElement?.tagName === 'BUTTON', dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[k];
  if (card) { if (k === 'Escape') closeCard(); return; }
  if (k >= '1' && k <= '4') choose(Object.keys(TOWERS)[k - 1]); else if (k === 'Escape') { pick = chosen = null; ui(); }
  else if (dir) { e.preventDefault(); document.activeElement?.blur(); const [a, b] = yaw ? [dir[1], -dir[0]] : dir, h = hover || [5, 3]; hover = [Math.max(0, Math.min(COLS - 1, h[0] + a)), Math.max(0, Math.min(ROWS - 1, h[1] + b))]; hoverKey = true; marks(); }
  else if (k === 'Enter' && !onBtn && hover) act(hover, towerAt(...hover)); else if (k === ' ' && !onBtn) { e.preventDefault(); sendWave(); }
});
const ro = new ResizeObserver(() => { fit(); renderer.render(scene, cam); }); ro.observe(root);

/* ---------- 每一帧 ---------- */
let last = 0, time = 0, cakeHit = 0, raf = 0; const quat = new THREE.Quaternion(), V1 = new THREE.Vector3(), V2 = new THREE.Vector3(), E = new THREE.Euler();
function look(dt) { // 只管好看，不影响输赢
  time += dt;
  for (const t of game.towers) {
    t.kick = Math.max(0, t.kick - dt * 5); t.land = Math.min(1, t.land + dt * 3); t.idle = (t.idle || 0) + dt; if (t.idle > 2.5) t.face = yaw; const d = Math.atan2(Math.sin(t.face - t.g.rotation.y), Math.cos(t.face - t.g.rotation.y)); t.g.rotation.y += d * Math.min(1, dt * 12);
    const b = t.g.userData.body, br = Math.sin(time * 3 + t.c) * .02, k = Math.sin(t.kick * Math.PI) * .2; b.scale.set(1 - br + k * .6, 1 + br - k, 1 - br + k * .6); b.rotation.x = k * .9; const l = t.land, s = l >= 1 ? 1 : 1 - Math.cos(l * 9) * (1 - l); t.g.scale.set(t.size * (2 - s), t.size * s, t.size * (2 - s));
  }
  bit.forEach((p, i) => { if (p.t > 0) { p.t -= dt / p.life; p.vy -= dt * 6; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.r += dt * 5; } const s = p.t > 0 ? p.s * Math.min(1, p.t * 2.5) : 0; bits.setMatrixAt(i, M4.compose(V1.set(p.x || 0, p.y || 0, p.z || 0), quat.setFromEuler(E.set(p.r || 0, p.r || 0, 0)), V2.set(s, s, s))); }); bits.instanceMatrix.needsUpdate = true;
  cakeHit = Math.max(0, cakeHit - dt * 2); cake.rotation.y = yaw; cake.rotation.z = Math.sin(cakeHit * 18) * cakeHit * .08; gateGlow.material.color.setScalar(.92 + Math.sin(time * 3) * .08);
  if (!calm) clouds.forEach((m, i) => m.position.x = m.userData.x + Math.sin(time * .15 + i * 2) * .7); tiles.material.opacity = calm ? .55 : .5 + Math.sin(time * 5) * .16;
}
function advance(dt) { if (!game.paused && !game.over && !card) { let left = dt * (!writing() ? game.speed * (thinking() ? MODES[game.mode].slow : 1) : game.q.typing ? 0 : WRITE_SLOW); while (left > 1e-6 && !game.over) { const s = Math.min(.034, left); step(s); left -= s; } } look(dt); }
const inst = { game, step, advance, startGame, sendWave, addTower, act, ui, squad, shoot, cellFree, toScreen, fit, upCost, wx, wz, LANE0: LANE[0], $, hold: false, draw: () => { placeSigns(); renderer.render(scene, cam); }, set pick(v) { pick = v; }, set chosen(v) { chosen = v; }, get bank() { return bank; },
  stop() { cancelAnimationFrame(raf); off.abort(); ro.disconnect(); hush(); ac?.close(); clearTimeout(noteTimer); scene.traverse(o => { o.geometry?.dispose(); }); renderer.dispose(); renderer.forceContextLoss(); root.remove(); } };
function frame(now) { raf = requestAnimationFrame(frame); const dt = Math.min(.06, (now - last) / 1000 || 0); last = now; if (inst.hold) return; advance(dt); placeSigns(); music(); renderer.render(scene, cam); }
startDemo(); for (let i = 0; i < 260; i++) step(.034); ui(); $.modes.hidden = false; raf = requestAnimationFrame(frame);
return inst;
}

window.TaFang = {
  async start(host) {
    const mine = ++token; host.innerHTML = '<div class="tf-root" style="display:grid;place-items:center;font-size:24px">方块正在搭好……</div>';
    try { await load(); if (mine !== token) return; host.innerHTML = ''; live = create(host); }
    catch (e) { console.error(e); if (mine === token) host.innerHTML = '<div class="tf-root" style="display:grid;place-items:center;font-size:20px;padding:20px;text-align:center">游戏没有打开，请再试一次。<button class="tf-btn" onclick="Platform.exit()">退出</button></div>'; }
  },
  exit() { token++; live?.stop(); live = null; },
  get debug() { return live; },
};
})();
