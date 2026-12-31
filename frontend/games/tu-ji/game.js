// === 方块突击队 (tu-ji) ===
// 第一人称 3D 射击 + 学习:在红石峡谷里自己走、自己瞄。每个战场几个机器人各举一个答案,打爆对的那个;打完一波小怪,能量门打开,去下一个战场,最后打岩浆魔王。
// 电脑:WASD 走路,鼠标瞄准。平板:左边圆盘走路,右边圆盘瞄准。
// 判题都在后端:加法走 Api.submitAnswer,去绝对值走 Api.submitAbsAnswer (题目和塔防、钓鱼共用)。
// 没有失败:打错了给提示接着打,怪冲到面前只是糊一屏泥。Three.js 用塔防 vendor/ 里的,模型和峡谷在 models.js。

(function () {
const VENDOR = '/games/ta-fang/vendor/three.module.min.js';

/* ---------- 数值:想调难度就改这里 ---------- */
// ask(p) 出一道加法题,p 从 0 (第一题) 到 1 (最后一题);per 每一站几道题;boss 魔王身上几道题
const MODES = {
  easy: { ask: p => { const top = 13 + Math.round(5 * p); for (;;) { const a = 2 + rand(8), b = 2 + rand(8); if (a + b > 10 && a + b <= top) return [a, b]; } } },
  hard: { ask: p => { const n = 25 + Math.round(44 * p); for (;;) { const a = 11 + rand(n), b = 11 + rand(n); if (a % 10 + b % 10 >= 10 && a + b < 100) return [a, b]; } } },
  abs1: { set: 'abs1' }, abs2: { set: 'abs2', chains: true }, // chains:同一道题的三步连着出
  abs3: { set: 'abs3', per: 1, boss: 3 }, abs4: { set: 'abs4' }, // abs3 有两个解,都打掉才算完,所以题少一点
};
const PER = 2, BOSS = 4;                       // 四站,每站 2 道,魔王 4 道,一局 12 道
const AGAIN = 3;                               // 打错的题隔几道再出现一次
const REST = 1.9, REST_ABS = 3.4, REST_WRONG = 5; // 打对以后停几秒看解析:加法、绝对值、打错过的题。点“继续”可以提前跳过
const POWER = [0, 3, 6];                       // 连对几道,光束枪升到 1、2、3 级 (这一局里不会掉级)
const ROCKET_EVERY = 3, ROCKET_MAX = 5, ROCKET_R = 7; // 连对几道送一发火箭、最多存几发、炸多大
const HOLD = .13;                              // 按住连发隔几秒
const FIGHT = [[7, 1.5], [9, 1.3], [11, 1.15], [13, 1]], FIGHT_MAX = 34; // 每个战场冲过来几只小怪、隔几秒来一只;最多打几秒
const WALK = 8.5, JUMP = 10.5, GRAVITY = 24, EYE = 2.1, BODY = .6; // 走路速度、跳多高、重力、眼睛高度、身体半径
const MOUSE = .0023, SWIPE = .0052, STICK = [2.7, 1.5]; // 鼠标、手指划屏、瞄准圆盘的快慢 (圆盘是每秒转多少:左右、上下)
const SENSE = { mouse: 1.3, touch: 1.2 }, SENSE_KEY = 'tu-ji-sense'; // 设置里的灵敏度 1–10 档,5 档是上面的原速,每差一档快慢差这么多倍;只记在这台设备的浏览器里
const ASSIST = { mouse: 8, touch: 26 }, STICKY = .42;  // 帮忙瞄准:准星离怪多少像素以内就算瞄到;圆盘瞄到怪时转得慢一点
const WALK_MAX = 30, WALK_FIRST = 45, RING = 6, NAG = 40; // 不能闲逛:赶路最多几秒 (第一段刚学操作,久一点),到时间直接传送;做题时只能在多大的光圈里走;多久没打对就提醒点“帮帮我”
const AUTO = .2;                               // 平板上瞄到小怪自动开枪,隔几秒一发;举答案的机器人不会自动打
const rand = n => Math.floor(Math.random() * n), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = rand(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const ease = k => k < .5 ? 2 * k * k : 1 - (2 - 2 * k) ** 2 / 2;
const node = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

let THREE, KIT, live = null, token = 0;
async function load() { if (KIT) return; THREE = await import(VENDOR); KIT = window.TuJiModels(THREE); }

const PIX = d => `<svg viewBox="0 0 12 12" fill="#2c2433"><path d="${d}"/></svg>`;
const ICON = { pause: PIX('M2 1h3v10H2zM7 1h3v10H7z'), play: PIX('M3 1h2v10H3zM5 2h2v8H5zM7 4h2v4H7zM9 5h1v2H9z'), on: PIX('M1 4h2v4H1zM3 3h2v6H3zM5 1h1v10H5zM8 4h1v4H8zM10 2h1v8h-1z'), off: PIX('M1 4h2v4H1zM3 3h2v6H3zM5 1h1v10H5zM8 4h1v1H8zM11 4h1v1h-1zM9 5h2v2H9zM8 7h1v1H8zM11 7h1v1h-1z'), home: PIX('M5 1h2v1H5zM4 2h4v1H4zM3 3h6v1H3zM2 4h8v1H2zM1 5h10v1H1zM2 6h3v5H2zM7 6h3v5H7zM5 6h2v2H5z') };
const HTML = `
<canvas class="tf-view" data-e="view" aria-label="游戏画面"></canvas>
<div class="tj-mud" data-e="mud"></div><div class="tj-aim" data-e="aim" aria-hidden="true"><i></i></div><div class="tj-way" data-e="way" aria-hidden="true" hidden></div>
<div class="tf-signs" data-e="signs"></div>
<div class="tf-top" data-e="top" hidden><div>
  <div class="tf-stat tj-stat">第 <span class="tf-num" data-e="count"></span> 题</div><div class="tf-stat tj-stat">打飞 <span class="tf-num" data-e="kills"></span></div></div><div>
  <button class="tf-btn" data-e="pause" aria-label="暂停"></button><button class="tf-btn" data-e="mute" aria-label="开关声音"></button><button class="tf-btn" data-e="home" aria-label="回到开头">${ICON.home}</button></div></div>
<div class="tf-board tj-board" data-e="board" role="status" hidden><div class="tf-line" data-e="line"></div><div class="tf-sub" data-e="sub"></div><button class="tf-btn tf-gold" data-e="help">帮帮我</button></div>
<div class="tj-boss" data-e="boss" hidden><b>岩浆魔王</b><span data-e="hp"></span></div>
<div class="tj-shout" data-e="shout" aria-live="polite"></div>
<div class="tj-keys" data-e="keys" hidden></div>
<div class="tj-guns" data-e="guns" hidden><span>光束枪 <b data-e="lvl"></b></span><span>火箭 <b data-e="ammo"></b></span></div>
<div class="tj-pad" data-e="pad" hidden>
  <div class="tj-stick tj-left" data-e="move" aria-label="走路"><i></i><span>走</span></div><div class="tj-stick tj-right" data-e="look" aria-label="瞄准"><i></i><span>瞄</span></div>
  <button class="tj-act tj-fire tj-f1" data-act="fire">开火</button><button class="tj-act tj-fire tj-f2" data-act="fire">开火</button><button class="tj-act tj-boom" data-act="rocket">火箭<small data-e="ammo2"></small></button><button class="tj-act tj-jump" data-act="jump">跳</button></div>
<div class="tj-rest" data-e="rest" hidden><button data-e="on"><b>休息一下</b><span>点一下，继续玩</span></button><button class="tf-btn" data-set>设置</button></div>
<div class="tf-cover" data-e="menu"><h1 class="tf-title">方块突击队</h1><div><div class="tf-say" data-e="say">机器人举着答案来了！打爆对的那个，一路冲到岩浆魔王面前。</div>
  <div class="tf-choices" data-e="modes"><button class="tf-btn tf-green" data-mode="easy">加法<small class="tf-num">8+5</small></button><button class="tf-btn tf-gold" data-mode="hard">加法<small class="tf-num">28+15</small></button><button class="tf-btn tf-red" data-stages="1">绝对值<small class="tf-math">|a - b|</small></button><button class="tf-btn" data-set>设置</button><button class="tf-btn" data-e="quit">退出</button></div>
  <div class="tf-choices" data-e="stages" hidden><button class="tf-btn tf-green" data-mode="abs1">第 1 关<small>正还是负</small></button><button class="tf-btn tf-gold" data-mode="abs2">第 2 关<small>去掉绝对值</small></button><button class="tf-btn tf-blue" data-mode="abs3">第 3 关<small>解方程</small></button><button class="tf-btn tf-red" data-mode="abs4">第 4 关<small>有几个解</small></button><button class="tf-btn" data-stages="0">返回</button></div></div></div>
<div class="tf-cover tf-end" data-e="end" hidden><h1 class="tf-title">魔王打败啦！</h1><div><div class="tj-stars" data-e="stars"></div><div class="tf-say" data-e="etext"></div><div class="tf-choices"><button class="tf-btn tf-green" data-e="again">再打一次</button><button class="tf-btn" data-e="back">回到开头</button></div></div></div>
<div class="tf-quiz" data-e="quiz" role="dialog" aria-modal="true" aria-label="帮帮我" hidden><div class="tf-card"><div class="tf-ask" data-e="ask"></div><div class="tf-blocks" data-e="blocks"></div><div class="tf-tip" data-e="tip" role="status"></div><button class="tf-btn tf-green" data-e="done">我知道了</button></div></div>
<div class="tf-quiz tj-set" data-e="set" role="dialog" aria-modal="true" aria-label="设置" hidden><div class="tf-card"><div class="tj-name"><span data-e="sname"></span> <b class="tf-num" data-e="snum"></b></div>
  <div class="tj-slide"><button class="tf-btn" data-by="-1" aria-label="慢一点">－</button><input type="range" min="1" max="10" step="1" data-e="sense"><button class="tf-btn" data-by="1" aria-label="快一点">＋</button></div><div class="tj-ends"><span>慢</span><span>快</span></div><button class="tf-btn tf-green" data-e="sdone">好了</button></div></div>`;

function create(host) {
const { BOTS, MOBS, GUNS, ROCKET, ARENAS, GATES, at, height } = KIT;
const root = node('div', 'tf-root tj-root'); root.innerHTML = HTML; host.append(root);
const $ = {}; root.querySelectorAll('[data-e]').forEach(e => { $[e.dataset.e] = e; });
const off = new AbortController(), on = (t, ev, f, o) => t.addEventListener(ev, f, { signal: off.signal, ...o });
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches, muted = () => !!window.Audio?.isMuted?.();
let W = 1, HH = 1, tall = false, touch = matchMedia('(pointer:coarse)').matches;

/* ---------- 场景 ---------- */
const renderer = new THREE.WebGLRenderer({ canvas: $.view, antialias: true, powerPreference: 'high-performance' });
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(66, 1, .08, 520); cam.rotation.order = 'YXZ'; scene.fog = new THREE.Fog('#e08a55', 34, 210); scene.add(cam);
scene.add(new THREE.HemisphereLight('#ffe3c4', '#7d4450', 1.9)); const sun = new THREE.DirectionalLight('#ffdca0', 2.3); sun.position.set(-6, 9, 5); scene.add(sun);
const lamps = KIT.canyon(scene), add = o => { scene.add(o); return o; };
const sky = add(new THREE.Mesh(new THREE.SphereGeometry(400, 24, 16), new THREE.MeshBasicMaterial({ map: KIT.SKY, side: THREE.BackSide, fog: false, depthWrite: false }))); sky.renderOrder = -2;
const ball = add(new THREE.Mesh(new THREE.PlaneGeometry(66, 66), new THREE.MeshBasicMaterial({ color: '#fff0b8', fog: false, depthWrite: false }))); ball.renderOrder = -1;
const spriteMat = (color, o = 1) => new THREE.SpriteMaterial({ map: KIT.dot, color, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
for (const [x, y, z, c, s] of lamps) { const m = add(new THREE.Sprite(spriteMat(c, .5))); m.position.set(x, y, z); m.scale.setScalar(s); }
const halo = add(new THREE.Sprite(spriteMat('#ffc66b', .8))); halo.scale.setScalar(210);
const EMB = 70, ember = new Float32Array(EMB * 3).map(() => Math.random()), embers = add(new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(EMB * 3), 3)), new THREE.PointsMaterial({ size: .16, map: KIT.dot, color: '#ffc27a', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }))); embers.frustumCulled = false;
const light = (color, o) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: o, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
const gates = GATES.map(d => { const m = add(new THREE.Mesh(new THREE.PlaneGeometry(10.4, 7.4), new THREE.MeshBasicMaterial({ map: KIT.GATE, transparent: true, side: THREE.DoubleSide, depthWrite: false }))); m.position.set(d.x, 3.7, d.z); m.rotation.y = d.r; return { ...d, m, open: 0 }; }); // 能量门:打完这个战场才开
const beacon = add(new THREE.Mesh(new THREE.CylinderGeometry(.9, .9, 60, 8, 1, true), light('#5cf0ff', .4))); beacon.visible = false; // 下一个战场的光柱
const mark = add(new THREE.Mesh(new THREE.RingGeometry(1.7, 2.1, 20).rotateX(-Math.PI / 2), light('#ff5d2e', .9))); mark.visible = false; // 魔王的石头要落在哪
const zone = add(new THREE.Mesh(new THREE.CylinderGeometry(RING + BODY, RING + BODY, 1.6, 40, 1, true), light('#5cf0ff', .2))); zone.visible = false; // 做题时走不出去的光圈

/* ---------- 枪 ---------- */
const GLOWS = ['#4de8ff', '#c07bff', '#ffd24a'], gunLit = new THREE.MeshBasicMaterial({ color: GLOWS[0] }), guns = {};
for (const k in GUNS) { const G = GUNS[k], g = new THREE.Group(), body = new THREE.Mesh(G.body, KIT.mat); g.add(body, new THREE.Mesh(G.lit, k === 'beam' ? gunLit : KIT.glow)); if (G.extra) { g.extra = new THREE.Mesh(G.extra, KIT.mat); g.add(g.extra); } g.visible = false; cam.add(g); guns[k] = g; }
const muzzle = new THREE.Sprite(spriteMat('#fff', 0)); muzzle.material.depthTest = false; cam.add(muzzle);
const hand = { kick: 0, swap: 1, flash: 0, x: 0, y: 0, rocket: 0 }; // 后坐力、换枪、枪口闪光、转头时枪慢半拍、火箭筒还要亮几秒

/* ---------- 特效:碎方块、光圈、光束 ---------- */
const BITS = 340, bits = add(new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial(), BITS)), bit = Array.from({ length: BITS }, () => ({ t: 0 })), tint = new THREE.Color(); let bitI = 0; bits.frustumCulled = false;
for (let i = 0; i < BITS; i++) bits.setColorAt(i, tint.set('#fff'));
function burst(p, n, cols, v = 6, s = .24) {
  for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, k = bitI++ % BITS, q = Math.random(); Object.assign(bit[k], { t: 1, life: .6 + Math.random() * .6, x: p.x, y: p.y, z: p.z, vx: Math.cos(a) * v * q, vy: 1.5 + Math.random() * v, vz: Math.sin(a) * v * q, s: s * (.5 + Math.random()), r: a }); bits.setColorAt(k, tint.set(cols[rand(cols.length)])); }
  bits.instanceColor.needsUpdate = true;
}
const fx = []; // 会自己消失的光:{ o, t, life, from, to }
function flash(p, color, size, life = .3, from = .3) { const o = add(new THREE.Sprite(spriteMat(color))); o.position.copy(p); o.scale.setScalar(size * from); fx.push({ o, t: 0, life, size, from }); }
const ringGeo = new THREE.RingGeometry(.86, 1, 24);
function ring(p, color, size) { const o = add(new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color, transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }))); o.position.copy(p); o.lookAt(cam.position); fx.push({ o, t: 0, life: .45, size, from: .1 }); }
let shake = 0; const jolt = v => { if (!calm) shake = Math.max(shake, v); };
function boom(p, big = 1, cols = ['#ffd84a', '#ff7a1a', '#fff2b0', '#5b5260']) { burst(p, Math.round(26 * big), cols, 6 + 2 * big, .26); flash(p, '#ffb45c', 5 * big); ring(p, '#ffe2a0', 3.4 * big); jolt(.12 * big); SFX.boom(big); }
const boltGeo = new THREE.BoxGeometry(.13, .13, 1.5), shots = [];

/* ---------- 声音:全部现场合成 ---------- */
let ac, master, noise, nextNote = 0, noteI = 0;
function wakeAudio() { window.Audio?.unlock?.(); try { if (!ac) { ac = new (window.AudioContext || window.webkitAudioContext)(); master = ac.createGain(); master.gain.value = .5; const c = ac.createDynamicsCompressor(); master.connect(c).connect(ac.destination); noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; } ac.resume(); } catch {} }
const quiet = () => !ac || muted() || g.phase === 'demo';
function tone(f, len, type, vol, to = f, at0 = 0) { if (quiet()) return; const t = ac.currentTime + at0, o = ac.createOscillator(), v = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(to, t + len); v.gain.setValueAtTime(vol, t); v.gain.exponentialRampToValueAtTime(.001, t + len); o.connect(v).connect(master); o.start(t); o.stop(t + len); }
function hiss(len, vol, f0, f1, at0 = 0, type = 'lowpass') { if (quiet()) return; const t = ac.currentTime + at0, s = ac.createBufferSource(), f = ac.createBiquadFilter(), v = ac.createGain(); s.buffer = noise; f.type = type; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + len); v.gain.setValueAtTime(vol, t); v.gain.exponentialRampToValueAtTime(.001, t + len); s.connect(f).connect(v).connect(master); s.start(t, Math.random() * .5, len); }
const SFX = {
  beam: () => { tone(1500 - g.power * 160, .11, 'sawtooth', .07, 240); tone(420, .07, 'square', .05, 90); }, rocket: () => { hiss(.5, .3, 400, 2600); tone(160, .3, 'sawtooth', .1, 60); },
  boom: b => { hiss(.35 + .25 * b, Math.min(.5, .26 * b), 2400, 90); tone(150, .3, 'sine', .3, 38); }, shield: () => { tone(260, .16, 'square', .07, 180); tone(1900, .1, 'triangle', .06, 900); },
  yes: () => [523, 659, 784, 1047].forEach((n, i) => tone(n, .16, 'square', .08, n, i * .07)), up: () => [392, 523, 659, 784, 1047, 1319].forEach((n, i) => tone(n, .15, 'sawtooth', .06, n, i * .06)), land: () => { tone(120, .16, 'sine', .22, 50); hiss(.12, .1, 900, 200); },
  mud: () => { hiss(.25, .3, 700, 160); tone(180, .2, 'triangle', .14, 70); }, tick: () => tone(700, .05, 'square', .05, 900), roar: () => { tone(90, 1.1, 'sawtooth', .22, 42); hiss(1.1, .3, 500, 90); tone(61, 1.2, 'square', .1, 38); }, step: () => hiss(.06, .035, 700, 260), jump: () => tone(240, .14, 'square', .05, 520), gate: () => { [262, 392, 523, 784].forEach((n, i) => tone(n, .2, 'sawtooth', .05, n * 1.5, i * .08)); hiss(.6, .16, 300, 3000); }, dud: () => tone(300, .08, 'square', .05, 200),
};
const BASS = [41, 41, 82, 41, 49, 41, 82, 55, 41, 41, 82, 41, 37, 37, 73, 62], LEAD = [330, 0, 0, 392, 0, 0, 440, 0, 494, 0, 440, 392, 0, 330, 294, 0];
function music() { // 打怪时有鼓有旋律;做题时只剩轻轻的低音,好专心想
  if (quiet() || g.paused || g.card) return; if (nextNote < ac.currentTime) nextNote = ac.currentTime + .05; const hot = !['ask', 'end'].includes(g.phase);
  while (nextNote < ac.currentTime + .15) { const t = nextNote - ac.currentTime, i = noteI % 16; tone(BASS[i], .13, 'sawtooth', hot ? .09 : .035, BASS[i], t); if (hot) { if (i % 4 === 0) tone(140, .14, 'sine', .3, 40, t); if (i % 8 === 4) hiss(.12, .14, 3000, 900, t); if (i % 2) hiss(.03, .05, 9000, 7000, t, 'highpass'); if ((noteI >> 5) % 2 && LEAD[i]) tone(LEAD[i], .16, 'square', .035, LEAD[i], t); } noteI++; nextNote += .115; }
}

/* ---------- 游戏状态 ---------- */
// phase:demo 菜单 → walk 走到下一个战场 → ask 做题 → fight 打小怪 → … → rise 魔王出来 → ask / rocks 轮流 → die 魔王倒下 → end
const g = { phase: 'demo', mode: 'easy', t: 0, stop: 0, q: null, mobs: [], paused: false, card: false, power: 1, rockets: 1, kills: 0 };
const pl = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, floor: true, pace: 0 }; // 玩家
const keys = new Set(), sticks = { move: { x: 0, y: 0, id: null }, look: { x: 0, y: 0, id: null } }, turn = [0, 0]; // 按着的键、两个圆盘、这一帧鼠标和手指转了多少
let bank = null, boss = null, down = null, cool = 0, auto = 0, time = 0, aimed = null;
const V = () => new THREE.Vector3(), A = V(), B = V(), M4 = new THREE.Matrix4(), quat = new THREE.Quaternion(), E = new THREE.Euler();
const M = () => MODES[g.mode], isAbs = () => !!M().set, per = () => M().per || PER, bossN = () => M().boss || BOSS, total = () => per() * 4 + bossN();
const arena = () => ARENAS[g.stop], busy = () => !['demo', 'end'].includes(g.phase) && !g.paused && !g.card, flat = (x, z) => Math.hypot(x - pl.x, z - pl.z);

function clear() { for (const m of g.mobs) scene.remove(m.o); g.mobs = []; for (const s of shots.splice(0)) scene.remove(s.o); $.signs.innerHTML = ''; mark.visible = beacon.visible = zone.visible = false; if (boss) { scene.remove(boss.g); boss = null; } }
function show(what) { $.menu.hidden = what !== 'menu'; $.end.hidden = what !== 'end'; $.top.hidden = $.guns.hidden = what !== 'play'; $.pad.hidden = what !== 'play' || !touch; $.keys.hidden = what !== 'play'; $.quiz.hidden = true; g.card = false; $.shout.classList.remove('tj-go'); $.mud.innerHTML = ''; root.classList.toggle('tj-play', what === 'play'); root.classList.toggle('tj-touch', touch); }
function place(s) { const p = at(s), q = at(s + 6); Object.assign(pl, { x: p.x, y: 0, z: p.z, vx: 0, vy: 0, vz: 0, pitch: 0, yaw: Math.atan2(p.x - q.x, p.z - q.z) }); }
function start(mode) {
  clear(); g.mode = mode; Object.assign(g, { stop: 0, q: null, paused: false, power: 1, rockets: 1, kills: 0, asked: 0, done: 0, streak: 0, right: 0, first: 0, combo: 0, best: 0, coins: 0, lost: [0, 0], pool: [], seen: new Set(), wrongs: new Map(), lastAgain: false, last: null, bossLeft: bossN(), left: 0, moved: 0, turned: 0 });
  for (const d of gates) { d.open = 0; d.m.visible = true; } place(5); show('play'); tips(); shout('出发！'); go('walk'); grab(); ui();
}
function menu() { clear(); letGo(); Object.assign(g, { phase: 'demo', t: 0, stop: 0, q: null, paused: false, mode: 'easy' }); place(12); show('menu'); stages(false); for (const i of [0, 1, 2]) spawnBot('', i, V().set(pl.x - Math.sin(pl.yaw) * 11 + (i - 1) * 4, .3, pl.z - Math.cos(pl.yaw) * 11)); ui(); }
function tips() { $.keys.innerHTML = touch ? '' : '<b>W A S D</b> 走路　<b>鼠标</b> 瞄准　<b>左键</b> 开火，按住连发<br><b>右键</b> 放火箭　<b>空格</b> 跳　<b>E</b> 帮帮我　<b>Esc</b> 休息'; $.keys.hidden = touch; }
function go(phase) {
  g.phase = phase; g.t = 0; const a = arena();
  g.said = 0; zone.visible = phase === 'ask'; if (phase === 'walk') { loot(); beacon.position.set(a.x, 28, a.z); }
  if (phase === 'ask') { g.left--; for (const m of g.mobs) if (m.K?.still) { burst(mid(m), 5, ['#5cf0ff', '#fff'], 3, .14); m.dead = true; scene.remove(m.o); } zone.position.set(pl.x, pl.y + .8, pl.z); ask(); } // 做题的时候身边没有别的东西可打
  if (phase === 'fight') { props(); [g.wave, g.gap] = FIGHT[g.stop]; g.next = .4; shout(touch ? '小怪来了，瞄准它们！' : '小怪来了，按住连发！'); }
  if (phase === 'rise') { boss = KIT.makeBoss(); const [x, z] = a.boss; boss.x = x; boss.z = z; boss.r = 5.4; boss.g.position.set(x, -18, z); boss.g.scale.setScalar(1.4); boss.g.rotation.y = Math.atan2(pl.x - x, pl.z - z); scene.add(boss.g); boss.hurt = 0; shout('岩浆魔王来了！'); SFX.roar(); }
  if (phase === 'rocks') { g.wave = 5; g.gap = 1; g.next = .5; shout('打碎石头，或者躲开！'); }
  if (phase === 'die') { shout('打倒它！'); SFX.roar(); }
  beacon.visible = phase === 'walk'; ui();
}
function arrive() { // 这一段做完了,下一段是什么
  if (g.phase === 'walk') { if (g.stop < 4) { g.left = per(); go('ask'); } else go('rise'); }
  else if (g.phase === 'ask') { if (boss) { g.bossLeft--; go(g.bossLeft > 0 ? 'rocks' : 'die'); } else go(g.left > 0 ? 'ask' : 'fight'); }
  else if (g.phase === 'fight') { gates[g.stop].open = .001; g.stop++; SFX.gate(); shout('门开了，往前冲！'); go('walk'); }
  else if (g.phase === 'rise' || g.phase === 'rocks') go('ask'); else if (g.phase === 'die') finish();
}

/* ---------- 出题 ---------- */
function newItem() { // 绝对值:越往后越难,没做过的先出,题型尽量换着来
  const lvl = Math.min(3, 1 + Math.floor(g.done / total() * 3)), all = bank.filter(it => it.sets.includes(M().set));
  if (M().chains) { if (!g.pool.length) { const c = shuffle(all.filter(it => it.step === 1 && it.level === lvl)).sort((a, b) => g.seen.has(a.id) - g.seen.has(b.id))[0].chain; g.pool = all.filter(it => it.chain === c).sort((a, b) => a.step - b.step); } return g.pool.shift(); }
  const rank = it => (g.seen.has(it.id) ? 20 : 0) + Math.abs(it.level - lvl) * 5 + (it.kind === g.last?.kind ? 1 : 0); return shuffle(all).sort((a, b) => rank(a) - rank(b))[0];
}
function newQuestion() {
  g.asked++; const due = g.pool.length || g.lastAgain ? null : [...g.wrongs.values()].find(w => w.due <= g.asked && !w.ok); g.lastAgain = !!due;
  if (due) return { ...due.base, choices: shuffle([...due.base.choices]), again: true };
  if (isAbs()) { const it = g.last = newItem(); g.seen.add(it.id); return { id: it.id, it, line: it.sentence, need: it.need || 1, choices: shuffle([...it.choices]), clue: it.clue, why: it.why }; }
  let a, b, n = 0; do { [a, b] = M().ask(g.done / (total() - 1)); } while (g.seen.has(`${a}+${b}`) && n++ < 30); g.seen.add(`${a}+${b}`);
  const sum = a + b, side = Math.random() < .5 ? 1 : -1; // 忘了进位 (差 10) 是最常见的错
  return { id: `${a}+${b}`, a, b, line: `${a} + ${b} = {}`, need: 1, choices: shuffle([sum, sum + side, sum > 20 ? sum - 10 : sum - side].map(String)), clue: `先算 ${a % 10} + ${b % 10}，凑成 10 试试`, why: `${a} + ${b} = ${sum}` };
}
function ask() { const base = newQuestion(), q = g.q = { ...base, base, found: [], misses: 0, helped: false, busy: false, solved: false, note: '', since: performance.now(), bots: [] }; const spots = botSpots(q.choices.length); q.bots = q.choices.map((t, i) => spawnBot(t, i, spots[i])); SFX.land(); ui(); }
function judge(q, text) {
  const more = { elapsed_ms: Math.round(performance.now() - q.since), used_hint: q.helped, current_combo: g.combo };
  return q.it ? window.Api.submitAbsAnswer({ item_id: q.it.id, user_answer: text, ...more }) : window.Api.submitAnswer({ a: q.a, b: q.b, user_answer: +text, ...more });
}
async function answer(m) { // 打中了举答案的机器人
  const q = g.q; if (!q || q.busy || q.solved || m.no || m.dead || g.card || g.paused) return; q.busy = true; m.sign.classList.add('tf-aim'); let r;
  try { [r] = await Promise.all([judge(q, m.text), new Promise(f => setTimeout(f, 90))]); } catch (e) { console.error('判题失败', e); q.busy = false; if (!off.signal.aborted && g.q === q) { m.sign.classList.remove('tf-aim'); q.note = '连不上服务器，再打一次试试'; ui(); } return; }
  q.busy = false; if (off.signal.aborted || g.q !== q) return; q.note = ''; m.sign.classList.remove('tf-aim');
  if (!r.correct) {
    g.lost[0] += r.coins_lost || 0; g.lost[1] += r.gems_lost || 0; g.combo = 0; m.no = true; m.shake = .5; q.misses++; q.helped = true; m.sign.classList.add('tf-no'); ring(mid(m), '#8fe6ff', 2.6); flash(mid(m), '#6fd8ff', 3.4); SFX.shield(); window.Audio?.wrong?.();
    const w = g.wrongs.get(q.id) || { base: q.base, times: 0 }; w.times++; w.ok = false; w.due = g.asked + AGAIN; g.wrongs.set(q.id, w); ui(); return;
  }
  g.combo = r.new_combo ?? g.combo + 1; g.coins += r.coins_earned || 0; q.coins = (q.coins || 0) + (r.coins_earned || 0); q.found.push(m.text); kill(m, 1.5);
  if (q.found.length < q.need) { SFX.yes(); ui(); return; } solved(q);
}
function solved(q) {
  q.solved = true; g.t = 0; g.done++; g.right++; q.answer = [...q.found].sort((a, b) => a - b).join(' 或 '); q.rest = q.misses ? REST_WRONG : q.it ? REST_ABS : REST; SFX.yes();
  const w = g.wrongs.get(q.id); if (w) { w.answer = q.answer; if (!q.misses) w.ok = true; } for (const m of q.bots) if (!m.dead) m.flee = .25 + Math.random() * .3;
  if (!q.misses) { g.first++; g.streak++; g.best = Math.max(g.best, g.streak); const p = POWER.filter(n => g.best >= n).length; let t = g.streak > 1 ? `连对 ${g.streak} 题！` : '';
    if (g.streak % ROCKET_EVERY === 0 && g.rockets < ROCKET_MAX) { g.rockets++; t += ' 火箭 +1'; } if (p > g.power) { g.power = p; t = `光束枪升到 ${p} 级！`; hand.swap = 1; SFX.up(); } if (t) shout(t); } else g.streak = 0;
  if (boss) { boss.hurt = 1; const p = boss.plates.pop(); boom(boss.head.getWorldPosition(V()), 1.4); if (p) { const a = p.getWorldPosition(V()); boss.g.remove(p); scene.add(p); p.position.copy(a); g.mobs.push({ o: p, scrap: true, dead: true, v: V().set(Math.cos(pl.yaw), 0, -Math.sin(pl.yaw)).multiplyScalar(rand(2) ? 9 : -9).setY(9), life: 1.6 }); } SFX.roar(); }
  ui();
}

/* ---------- 走路 ---------- */
const reach = a => a.r - (a.boss ? 9 : 4); // 离战场中心多近算走到了
function fenced(x, z) { // 做题时走不出光圈,做题、打怪时走不出战场。已经在外面的话,往回走不拦
  const a = arena(), out = (cx, cz, r) => { const d = Math.hypot(x - cx, z - cz); return d > r && d > flat(cx, cz); };
  if (g.phase === 'ask' && out(zone.position.x, zone.position.z, RING)) { if (!g.q?.solved && time - (g.bump ?? -9) > 4) { g.bump = time; shout('打对答案，才能往前走！'); } return true; }
  return ['ask', 'fight', 'rocks'].includes(g.phase) && out(a.x, a.z, a.r);
}
const wall = (x, z, y) => { if (fenced(x, z)) return true;  for (const i of [-BODY, BODY]) for (const j of [-BODY, BODY]) if (height(x + i, z + j) > y + .35) return true; if (boss && Math.hypot(x - boss.x, z - boss.z) < boss.r) return true;
  return gates.some(d => { if (d.open >= 1) return false; const a = x - d.x, b = z - d.z, k = a * d.tx + b * d.tz; return k > -.9 && k < 4 && Math.hypot(a, b) < 9; }); };
function walk(dt) {
  const K = (...c) => c.some(k => keys.has(k)) ? 1 : 0; let f = K('KeyW', 'ArrowUp') - K('KeyS', 'ArrowDown') - sticks.move.y, r = K('KeyD') - K('KeyA') + sticks.move.x; const n = Math.hypot(f, r); if (n > 1) { f /= n; r /= n; }
  const slow = aimed ? STICKY : 1, curve = v => Math.sign(v) * Math.abs(v) ** 1.6; pl.yaw -= turn[0] + (curve(sticks.look.x) * STICK[0] * slow * speed() + (K('ArrowRight') - K('ArrowLeft')) * 1.9) * dt; pl.pitch = clamp(pl.pitch - turn[1] - curve(sticks.look.y) * STICK[1] * slow * speed() * dt, -1.1, 1.2);
  g.turned += Math.abs(turn[0]) + Math.abs(sticks.look.x) * dt; hand.x += (clamp(turn[0] * 9 + sticks.look.x * .35, -.5, .5) - hand.x) * Math.min(1, dt * 9); hand.y += (clamp(turn[1] * 9, -.4, .4) - hand.y) * Math.min(1, dt * 9); turn[0] = turn[1] = 0;
  const c = Math.cos(pl.yaw), s = Math.sin(pl.yaw), k = Math.min(1, dt * (pl.floor ? 13 : 5)); pl.vx += ((-s * f + c * r) * WALK - pl.vx) * k; pl.vz += ((-c * f - s * r) * WALK - pl.vz) * k;
  if (!wall(pl.x + pl.vx * dt, pl.z, pl.y)) pl.x += pl.vx * dt; else pl.vx = 0; if (!wall(pl.x, pl.z + pl.vz * dt, pl.y)) pl.z += pl.vz * dt; else pl.vz = 0; // 撞墙时贴着墙滑
  let low = 0; for (const i of [-BODY, BODY]) for (const j of [-BODY, BODY]) low = Math.max(low, height(pl.x + i, pl.z + j)); pl.vy -= GRAVITY * dt; pl.y += pl.vy * dt; const was = pl.floor; pl.floor = pl.y <= low; if (pl.floor) { pl.y = low; if (!was && pl.vy < -7) SFX.land(); pl.vy = 0; }
  const v = Math.hypot(pl.vx, pl.vz); g.moved += v * dt; if (pl.floor) { const o = pl.pace; pl.pace += v * dt; if (Math.floor(o / 3.4) !== Math.floor(pl.pace / 3.4)) SFX.step(); }
}
function jump() { if (busy() && pl.floor) { pl.vy = JUMP; pl.floor = false; SFX.jump(); } }

/* ---------- 怪物 ---------- */
const put = (o, more) => { const m = { o, t: 0, ph: Math.random() * 6, hp: 1, r: 1, h: 0, ...more }; scene.add(o); g.mobs.push(m); return m; };
const mid = m => V().copy(m.o.position).setY(m.o.position.y + (m.bot ? 1.5 : m.K?.fly || m.kind === 'rock' ? 0 : m.r * .8));
const DIR = V(); // 从 from 看向 to,中间有没有石头挡着;返回能看到多远
function sight(from, to) { DIR.copy(to).sub(from); const n = DIR.length(); DIR.divideScalar(n || 1); for (let k = .5; k < n; k += .5) if (from.y + DIR.y * k < height(from.x + DIR.x * k, from.z + DIR.z * k)) return k; return n; }
function spawnBot(text, i, p) {
  const m = put(BOTS[i % 4](), { bot: true, text, i, home: p, r: 1.3, ph: i * 1.7 }); m.o.position.copy(p); if (g.phase === 'demo') return m;
  m.sign = node('div', 'tf-sign ' + (isAbs() ? 'tf-math' : 'tf-num'), text); $.signs.append(m.sign); return m;
}
function botSpots(n) { // 机器人站在哪:在玩家前面排成扇形,不能在石头里,也不能被石头挡住
  const a = arena(), to = Math.atan2(pl.x - a.x, pl.z - a.z), far = flat(a.x, a.z) > 5, base = far ? to : pl.yaw, step = Math.min(.52, (tall ? .62 : .95) * Math.atan(Math.tan(cam.fov * Math.PI / 360) * cam.aspect) * 1.75 / n), eye = V().set(pl.x, pl.y + EYE, pl.z); const clear = (p, w = Math.atan2(pl.x - p.x, pl.z - p.z), n = flat(p.x, p.z)) => [-.9, 0, .9].every(k => sight(eye, B.set(p.x + Math.cos(w) * k, p.y + 1.3, p.z - Math.sin(w) * k)) > n - .8); let best = null, most = -1; // 左右晃的时候也不能被挡住
  for (const d of [11, 9, 13, 7]) for (const t of [0, .35, -.35, .7, -.7, 1.1, -1.1, 1.6, -1.6, 2.2, -2.2, 3.1]) {
    const L = Array.from({ length: n }, (_, i) => { const w = base + t - (i - (n - 1) / 2) * step, x = pl.x - Math.sin(w) * d, z = pl.z - Math.cos(w) * d; return V().set(x, height(x, z) + .3 + (tall ? i % 2 * 1.7 : i % 2 * .5), z); });
    const good = L.filter(p => p.y < 5 && Math.hypot(p.x - a.x, p.z - a.z) < a.r && (!boss || Math.hypot(p.x - boss.x, p.z - boss.z) > 6.5) && clear(p)).length; if (good === n) return L; if (good > most) { most = good; best = L; }
  } for (const p of best) for (let k = 0; k < 4 && !clear(p); k++) p.y += 1; return best; // 实在没有好位置,就飞高一点
}
const one = (x, z) => { if (height(x, z) || flat(x, z) < 5) return; const kind = ['crate', 'crate', 'tnt', 'gem', 'gem'][rand(5)], K = MOBS[kind], m = put(K.make(), { K, kind, r: K.r, hp: K.hp }); m.o.position.set(x, K.fly ? 1.8 + Math.random() * 2 : 0, z); m.o.rotation.y = Math.random() * .8 - .4; };
function props() { const a = arena(); for (let i = 0; i < 5; i++) { const w = Math.random() * 6.28, r = 4 + Math.random() * (a.r - 6); one(a.x + Math.cos(w) * r, a.z + Math.sin(w) * r); } } // 打小怪的时候,战场里也放几个
function loot() { // 路上随便打的箱子、炸药桶、水晶。走过去碰到也算
  const a = arena(), prev = ARENAS[g.stop - 1], from = prev ? prev.s + prev.r : 12;
  for (let s = from; s < a.s - a.r; s += 4) { const p = at(s), q = at(s + 1), l = Math.hypot(q.x - p.x, q.z - p.z) || 1, x = (rand(2) ? 1 : -1) * (1.6 + Math.random() * 2.2); one(p.x - (q.z - p.z) / l * x, p.z + (q.x - p.x) / l * x); }
}
function rush() { // 小怪从地里、天上冒出来,大多在玩家前面
  const w = g.wave, a = arena(), kind = g.stop > 0 && w % 6 === 3 ? 'brute' : Math.random() < .42 ? 'drone' : 'slime', K = MOBS[kind]; let x = 0, z = 0, n = 0;
  do { const v = pl.yaw + (Math.random() < .75 ? (Math.random() - .5) * 1.5 : Math.random() * 6.28), d = 12 + Math.random() * 6; x = pl.x - Math.sin(v) * d; z = pl.z - Math.cos(v) * d; if (++n > 40) { const q = Math.random() * 6.28; x = a.x + Math.cos(q) * a.r * .7; z = a.z + Math.sin(q) * a.r * .7; } } while (n < 80 && (Math.hypot(x - a.x, z - a.z) > a.r - 1 || height(x, z) > 2.5 || flat(x, z) < 8));
  const m = put(K.make(), { K, kind, r: K.r, hp: K.hp, x, z, gy: height(x, z) }); m.o.position.set(x, m.gy + (K.fly || 0), z); m.o.scale.setScalar(.01); flash(A.copy(m.o.position).setY(m.o.position.y + .6), '#c07bff', 5, .5); SFX.tick();
}
function throwRock() { const K = MOBS.rock, m = put(K.make(), { K, kind: 'rock', r: K.r, fall: 2.5 }), i = g.wave % 2; boss.arms[i].getWorldPosition(A); m.a = A.clone().setY(8); m.b = V().set(pl.x + pl.vx * .5, pl.y + 1, pl.z + pl.vz * .5); m.o.position.copy(m.a); boss.swing = [i, 1]; }
function kill(m, big = .9) {
  if (m.dead) return; m.dead = true; scene.remove(m.o); m.sign?.remove(); const p = mid(m);
  boom(p, m.K?.boom ? 2 : m.kind === 'brute' ? 1.7 : big, m.K?.bits || (m.bot ? ['#ffe45c', '#fff', '#8b93a8', '#5cf0ff', '#ff7a1a'] : m.kind === 'slime' ? ['#7ad03f', '#d9ff9e', '#4f9a24'] : undefined));
  if (!m.bot) { g.kills++; $.kills.textContent = g.kills; } if (m.K?.boom) blast(p, m.K.boom);
}
function blast(p, r) { for (const m of g.mobs) if (!m.dead && !m.bot && !m.scrap && mid(m).distanceTo(p) < r) { m.hp -= 9; kill(m, .7); } }
function hurt(m, n) { if (m.dead) return; m.hp -= n; if (m.hp <= 0) { kill(m); return; } m.shake = .18; flash(mid(m), GLOWS[g.power - 1], 1.6, .15); burst(mid(m), 5, ['#8b93a8', '#ffb03b'], 4, .16); }
function splat(m) { m.dead = true; scene.remove(m.o); SFX.mud(); jolt(.2); const e = node('i'); e.style.cssText = `left:${15 + Math.random() * 70}%;top:${25 + Math.random() * 45}%;--k:${.8 + Math.random() * .5}`; $.mud.append(e); setTimeout(() => e.remove(), 1500); } // 撞到面前:糊一团泥,没别的
function stepMob(m, dt) {
  m.t += dt; const p = m.o.position; m.shake = Math.max(0, (m.shake || 0) - dt);
  if (m.scrap) { m.v.y -= 22 * dt; p.addScaledVector(m.v, dt); m.o.rotation.x += dt * 7; m.o.rotation.z += dt * 5; if ((m.life -= dt) <= 0) { scene.remove(m.o); m.gone = true; } return; }
  const face = Math.atan2(pl.x - p.x, pl.z - p.z);
  if (m.bot) { // 慢慢左右晃,一直看着玩家
    const k = Math.min(1, m.t / .55), side = Math.sin(time * .9 + m.ph) * .7 + (m.shake ? Math.sin(m.t * 60) * m.shake * .5 : 0); p.copy(m.home); p.x += Math.cos(face) * side; p.z -= Math.sin(face) * side; p.y += Math.sin(time * 2 + m.ph) * .12 + (1 - ease(k)) * 12;
    if (m.flee != null && (m.flee -= dt) < 0) { m.up = (m.up || 0) + dt * (12 + (m.up || 0) * 3); p.y += m.up; if (m.up > 24) { m.dead = true; scene.remove(m.o); m.sign?.remove(); } } m.o.rotation.set(0, face, Math.sin(time * 1.6 + m.ph) * .05); return;
  }
  if (m.K.still) { if (m.K.fly) { m.o.rotation.y += dt * 1.6; p.y += Math.sin(time * 2 + m.ph) * dt * .4; } if (flat(p.x, p.z) < 1.5 && Math.abs(p.y - pl.y) < 3) kill(m, .7); return; }
  if (m.kind === 'rock') { const k = m.t / m.fall; if (k >= 1) { if (flat(m.b.x, m.b.z) < 2.2) splat(m); else kill(m, 1.2); return; } p.lerpVectors(m.a, m.b, k); p.y += Math.sin(k * Math.PI) * 6; m.o.rotation.x += dt * 4; m.o.rotation.y += dt * 3; return; }
  const d = Math.max(.01, flat(m.x, m.z)), v = m.K.speed * .72 * Math.min(1, m.t * 1.6) * (g.over ? -2 : 1) * dt; let nx = m.x + (pl.x - m.x) / d * v, nz = m.z + (pl.z - m.z) / d * v; if (m.K.fly) { const w = Math.sin(m.t * 2.1 + m.ph) * 2.4 * dt; nx += (pl.z - m.z) / d * w; nz -= (pl.x - m.x) / d * w; }
  if (height(nx, m.z) < 5) m.x = nx; if (height(m.x, nz) < 5) m.z = nz; m.gy += (height(m.x, m.z) - m.gy) * Math.min(1, dt * 9); // 矮石头跳过去,悬崖过不去
  const hop = m.K.hop ? Math.abs(Math.sin(m.t * 6 + m.ph)) * m.K.hop : 0, grow = Math.min(1, m.t / .35); p.set(m.x, m.gy + (m.K.fly ? 2.1 + Math.sin(m.t * 3 + m.ph) * .5 : hop) + (g.over ? (g.t - FIGHT_MAX) * 9 : 0), m.z); m.o.rotation.set(0, face, m.kind === 'brute' ? Math.sin(m.t * 5) * .1 : m.shake ? Math.sin(m.t * 70) * .1 : 0);
  m.o.scale.set((m.K.hop ? 1.08 - hop * .1 : 1) * grow, (m.K.hop ? .88 + hop * .14 : 1) * grow, (m.K.hop ? 1.08 - hop * .1 : 1) * grow); if (d < 1.7 && m.gy < pl.y + 3.5 && !g.over) splat(m); else if (g.over && g.t > FIGHT_MAX + 2.5) { m.dead = true; scene.remove(m.o); }
}

/* ---------- 瞄准和开枪 ---------- */
const toScreen = (p, o = B) => { o.copy(p).project(cam); return [(o.x + 1) / 2 * W, (1 - o.y) / 2 * HH, o.z]; };
function pick(bots) { // 准星瞄着谁。bots:算不算举答案的机器人 (瞄身体、瞄牌子都行)
  let best = null, bd = 1; const k = HH / 2 / Math.tan(cam.fov * Math.PI / 360), help = touch ? ASSIST.touch : ASSIST.mouse;
  for (const m of g.mobs) {
    if (m.dead || m.scrap || m.flee != null || (m.bot && (!bots || m.no))) continue; const c = mid(m), n = cam.position.distanceTo(c), P = m.bot ? [c, V().copy(c).setY(c.y + 1.9)] : [c];
    for (const q of P) { const [x, y, z] = toScreen(q); if (z > 1) continue; const d = Math.hypot(x - W / 2, y - HH / 2) / (m.r * k / n + help); if (d < bd && (d < .01 || sight(cam.position, c) > n - 1.6)) { bd = d; best = m; } }
  } return best;
}
function shoot(kind, m) {
  cam.updateMatrixWorld(); const to = V(); if (m) to.copy(mid(m)); else { cam.getWorldDirection(A); to.copy(cam.position).addScaledVector(A, 60); if (boss && boss.g.visible) { const n = Math.hypot(boss.x - cam.position.x, boss.z - cam.position.z); B.copy(cam.position).addScaledVector(A, n); if (Math.hypot(B.x - boss.x, B.z - boss.z) < 4 && B.y < 14) to.copy(cam.position).addScaledVector(A, n - 3.5); } const n = sight(cam.position, to); to.copy(cam.position).addScaledVector(DIR, n); }
  const from = guns[kind].localToWorld(V().set(0, 0, -GUNS[kind].tip)), o = kind === 'rocket' ? ROCKET() : new THREE.Mesh(boltGeo, new THREE.MeshBasicMaterial({ color: GLOWS[g.power - 1], transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  if (kind === 'beam') { o.scale.set(1 + .35 * g.power, 1 + .35 * g.power, 1); const s = new THREE.Sprite(spriteMat(GLOWS[g.power - 1], .8)); s.scale.setScalar(.7 + .25 * g.power); o.add(s); } o.position.copy(from); o.lookAt(to); if (kind === 'rocket') o.rotateY(Math.PI); scene.add(o);
  shots.push({ o, kind, m, from, to, t: 0, len: Math.max(.05, from.distanceTo(to) / (kind === 'rocket' ? 40 : 130)) }); hand.kick = kind === 'rocket' ? 1.6 : 1; hand.flash = 1; SFX[kind](); $.aim.classList.remove('tj-hit'); void $.aim.offsetWidth; $.aim.classList.add('tj-hit');
}
// tap:真的按了一下 (不是连发、不是自动)。只有按一下才会打举答案的机器人,免得扫射时乱答
function fire(tap = true) { if (!busy() || hand.rocket > .25) return; const m = pick(tap); shoot('beam', m?.bot && (g.q?.busy || g.q?.solved) ? null : m); }
function rocket() { if (!busy() || cool > 0) return; if (!g.rockets) { SFX.dud(); shout('连对 3 题，送一发火箭'); return; } g.rockets--; cool = .7; hand.rocket = .75; hand.swap = .5; pose(0); shoot('rocket', pick(false)); jolt(.1); ui(); }
function land(s) {
  scene.remove(s.o); if (s.kind === 'rocket') { boom(s.to, 2.4); blast(s.to, ROCKET_R); return; }
  if (s.m && !s.m.dead) { if (s.m.bot) { if (s.m.flee == null) { burst(s.to, 6, [GLOWS[g.power - 1], '#fff'], 4, .13); answer(s.m); } } else hurt(s.m, g.power); }
  else if (!s.m) { flash(s.to, GLOWS[g.power - 1], 1.4, .16); burst(s.to, 4, ['#d98a4a', '#8f3a2a'], 3, .14); }
}

/* ---------- 每一步 ---------- */
function step(dt) {
  g.t += dt; cool -= dt; walk(dt); aimCam(); aimed = pick(true);
  if (down && (down.t += dt) > HOLD) { down.t = 0; fire(false); } if (touch && !down && aimed && !aimed.bot && !aimed.K.still && (auto -= dt) <= 0) { auto = AUTO; fire(false); }
  for (const m of g.mobs) if (!m.dead || m.scrap) stepMob(m, dt); g.mobs = g.mobs.filter(m => m.scrap ? !m.gone : !m.dead);
  for (const s of shots) { s.t += dt / s.len; if (s.m && !s.m.dead) s.to.copy(mid(s.m)); s.o.position.lerpVectors(s.from, s.to, Math.min(1, s.t)); if (s.t >= 1) { s.gone = true; land(s); } } for (let i = shots.length; i--;) if (shots[i].gone) shots.splice(i, 1);
  for (const d of gates) if (d.open > 0 && d.open < 1) { d.open = Math.min(1, d.open + dt * 1.4); d.m.position.y = 3.7 - d.open * 7.6; if (d.open >= 1) d.m.visible = false; }
  const live = () => g.mobs.some(m => !m.dead && !m.bot && !m.scrap && !m.K.still);
  if (g.phase === 'walk') {
    const a = arena(), left = (g.stop ? WALK_MAX : WALK_FIRST) - g.t;
    if (left <= 0) { place(a.s - reach(a) + 1.5); pl.y = height(pl.x, pl.z); aimCam(); SFX.gate(); shout('传送！'); arrive(); }
    else if (flat(a.x, a.z) < reach(a)) arrive(); else if (left < 5 && g.said < 2) { g.said = 2; shout('5 秒后传送！'); } else if (left < 15 && g.said < 1) { g.said = 1; shout('跟着光柱，快走！'); }
  }
  else if (g.phase === 'ask') { if (g.q.solved) { if (g.t > g.q.rest) { g.q = null; ui(); arrive(); } } else if (g.t > NAG * (g.said + 1)) { g.said++; shout('想不出来？点“帮帮我”'); } }
  else if (g.phase === 'fight' || g.phase === 'rocks') { if (g.wave > 0 && (g.next -= dt) <= 0) { if (boss) throwRock(); else rush(); g.wave--; g.next = g.gap; } g.over = g.phase === 'fight' && g.t > FIGHT_MAX; if (g.over) g.wave = 0; if (g.wave <= 0 && !live()) { g.over = false; arrive(); } }
  else if (g.phase === 'rise') { boss.g.position.y = -18 * (1 - ease(Math.min(1, g.t / 2))); if (g.t < 2) { jolt(.12); if (Math.random() < dt * 14) burst(A.set(boss.x + (Math.random() - .5) * 9, .3, boss.z + (Math.random() - .5) * 9), 6, ['#d98a4a', '#8f3a2a', '#ff7a1a'], 7, .4); } if (g.t > 2.8) arrive(); }
  else if (g.phase === 'die') { const n = Math.floor(g.t / .32); if (n !== g.pops && g.t < 2.4) { g.pops = n; boom(A.set(boss.x + (Math.random() - .5) * 7, 2 + Math.random() * 9, boss.z + (Math.random() - .5) * 5), 1.6); } boss.g.rotation.z = Math.sin(g.t * 30) * .03; boss.g.position.y = -Math.max(0, g.t - 1.2) * 3; if (g.t > 2.6 && boss.g.visible) { boss.g.visible = false; boom(A.set(boss.x, 5, boss.z), 4, ['#ffd84a', '#ff7a1a', '#fff', '#5cf0ff', '#ff5cc8']); } if (g.t > 4) arrive(); }
}
function aimCam() { cam.position.set(pl.x, pl.y + EYE, pl.z); cam.rotation.set(pl.pitch, pl.yaw, 0); cam.updateMatrixWorld(); }
function pose() { // 枪拿在手里的样子
  const name = hand.rocket > 0 ? 'rocket' : 'beam', G = guns[name], play = root.classList.contains('tj-play'), px = Math.tan(cam.fov * Math.PI / 360), side = tall ? .24 : Math.min(.5, .34 * cam.aspect), run = clamp(Math.hypot(pl.vx, pl.vz) / WALK, 0, 1), bob = calm ? 0 : 1;
  for (const n in guns) guns[n].visible = play && n === name; G.position.set(side - hand.x * .16 + Math.cos(pl.pace * .92) * .02 * run * bob, -.5 * px - .1 - hand.swap * .6 - hand.y * .1 + Math.abs(Math.sin(pl.pace * .92)) * .025 * run * bob + Math.sin(time * 1.7) * .004 * bob, -.98 + hand.kick * .13);
  G.rotation.set(.035 + hand.kick * .13 - hand.swap * .8 + hand.y * .3, Math.atan2(side, 14) + hand.x * .35, 0, 'YXZ'); G.scale.setScalar(tall ? .6 : .66); G.updateMatrixWorld(); return G;
}
function look(dt) { // 镜头、枪、光效,不影响玩法
  time += dt; if (g.phase === 'demo') pl.yaw += Math.sin(time * .25) * dt * .03; aimCam(); shake = Math.max(0, shake - dt * .9); if (shake) { cam.rotation.z = Math.sin(time * 61) * shake * .12; cam.rotation.x += Math.sin(time * 73) * shake * .1; } if (!calm && pl.floor) cam.position.y += Math.abs(Math.sin(pl.pace * .92)) * .07 * clamp(Math.hypot(pl.vx, pl.vz) / WALK, 0, 1);
  sky.position.copy(cam.position); ball.position.set(cam.position.x + 30, 36, cam.position.z - 350); ball.lookAt(cam.position); halo.position.copy(ball.position).setZ(ball.position.z + 2); if (zone.visible) zone.material.opacity = .12 + .5 * clamp((flat(zone.position.x, zone.position.z) - RING + 2.5) / 2.5, 0, 1); beacon.material.opacity = .32 + Math.sin(time * 3) * .1; KIT.GATE.offset.y = -time * .12;
  hand.kick = Math.max(0, hand.kick - dt * 8); hand.swap = Math.max(0, hand.swap - dt * 4); hand.flash = Math.max(0, hand.flash - dt * 13); const had = hand.rocket > 0; hand.rocket = Math.max(0, hand.rocket - dt); if (had && !hand.rocket) hand.swap = .7; const G = pose(), name = hand.rocket > 0 ? 'rocket' : 'beam';
  if (guns.beam.extra) guns.beam.extra.visible = g.power > 1; gunLit.color.set(GLOWS[g.power - 1]); muzzle.visible = G.visible && hand.flash > 0; if (muzzle.visible) { muzzle.position.set(0, 0, -GUNS[name].tip).applyEuler(G.rotation).multiplyScalar(G.scale.x).add(G.position); muzzle.material.color.set(name === 'rocket' ? '#ffb45c' : GLOWS[g.power - 1]); muzzle.material.opacity = hand.flash; muzzle.scale.setScalar(.35 + .35 * hand.flash); }
  bit.forEach((p, i) => { if (p.t > 0) { p.t -= dt / p.life; p.vy -= dt * 17; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.r += dt * 8; if (p.y < .08) { p.y = .08; p.vy *= -.4; p.vx *= .7; p.vz *= .7; } } const s = p.t > 0 ? p.s * Math.min(1, p.t * 2.5) : 0; bits.setMatrixAt(i, M4.compose(A.set(p.x || 0, p.y || 0, p.z || 0), quat.setFromEuler(E.set(p.r || 0, p.r || 0, 0)), B.set(s, s, s))); }); bits.instanceMatrix.needsUpdate = true;
  for (const f of fx) { f.t += dt / f.life; const e = 1 - (1 - Math.min(1, f.t)) ** 3; f.o.scale.setScalar(f.size * (f.from + (1 - f.from) * e)); f.o.material.opacity = Math.max(0, 1 - f.t); if (f.t >= 1) { scene.remove(f.o); f.o.material.dispose(); f.gone = true; } } for (let i = fx.length; i--;) if (fx[i].gone) fx.splice(i, 1);
  const e = embers.geometry.attributes.position; for (let i = 0; i < EMB; i++) { const j = i * 3, w = (v, n) => ((v % n) + n) % n; e.setXYZ(i, cam.position.x - 14 + w(ember[j] * 28 + Math.sin(time * .5 + i) - cam.position.x, 28), w(ember[j + 1] * 9 + time * .35, 9), cam.position.z - 26 + w(ember[j + 2] * 28 - cam.position.z, 28)); } e.needsUpdate = true;
  if (boss) { const r = Math.atan2(pl.x - boss.x, pl.z - boss.z) - boss.g.rotation.y; boss.g.rotation.y += Math.atan2(Math.sin(r), Math.cos(r)) * Math.min(1, dt * 2.5); boss.hurt = Math.max(0, boss.hurt - dt * 1.4); const b = Math.sin(time * 1.8), h = Math.sin(boss.hurt * 24) * boss.hurt; boss.body.position.y = 5.2 + b * .08; boss.head.position.y = 8.4 + b * .14; boss.head.rotation.set(-boss.hurt * .35, Math.sin(time * .7) * .15, h * .12); boss.arms.forEach((a, i) => { const s = boss.swing?.[0] === i ? boss.swing[1] : 0; a.rotation.x = -Math.sin(s * Math.PI) * 2.2 + b * .06; a.rotation.z = (i ? 1 : -1) * (.12 + boss.hurt * .5); }); if (boss.swing) boss.swing[1] = Math.max(0, boss.swing[1] - dt * 2.4); }
  const rock = g.mobs.find(m => m.kind === 'rock' && !m.dead); mark.visible = !!rock; if (rock) { mark.position.set(rock.b.x, height(rock.b.x, rock.b.z) + .08, rock.b.z); mark.scale.setScalar(1.6 - .6 * rock.t / rock.fall); }
  if (g.phase !== 'demo' && !$.keys.hidden && g.moved > 9 && g.turned > .8 && g.t > 3) $.keys.hidden = true;
}
function placeSigns() { // 答案牌跟着机器人走,挤在一起时互相让开;瞄着谁,谁的牌子就变黄。要找的东西不在画面里,就在边上画个箭头
  const lo = $.board.hidden ? 0 : $.board.offsetTop + $.board.offsetHeight + 6, P = []; let seen = false; $.aim.classList.toggle('tj-on', !!aimed && busy());
  for (const m of g.q?.bots || []) { if (!m.sign || m.dead) continue; const [x, y, z] = toScreen(A.copy(m.o.position).setY(m.o.position.y + 3.2)), on = z < 1 && x > -40 && x < W + 40; m.sign.style.display = on ? '' : 'none'; m.sign.classList.toggle('tj-lock', m === aimed && !g.q.solved); if (on) P.push({ m, x, y, w: m.sign.offsetWidth + 10, h: m.sign.offsetHeight + 8 }); if (on && x > 20 && x < W - 20 && !m.no) seen = true; }
  for (let k = 0; k < 6; k++) { for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) { const a = P[i], b = P[j], ox = (a.w + b.w) / 2 - Math.abs(a.x - b.x), oy = (a.h + b.h) / 2 - Math.abs(a.y - b.y); if (ox <= 0 || oy <= 0) continue; const [n, o] = ox < oy ? ['x', ox] : ['y', oy], d = (a[n] < b[n] ? -o : o) / 2; a[n] += d; b[n] -= d; } for (const p of P) if (p.m.flee == null && p.m.t > .5) p.y = Math.max(p.y, lo + p.h / 2); }
  for (const { m, x, y } of P) m.sign.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%)`;
  let to = null; if (g.phase === 'walk') to = arena(); else if (g.phase === 'ask' && !g.q?.solved && !seen) to = g.q?.bots.find(m => !m.dead && !m.no)?.o.position; else if (g.phase === 'fight') { const L = g.mobs.filter(m => !m.dead && !m.bot && !m.scrap && !m.K.still); if (!L.some(m => { const [x, , z] = toScreen(mid(m)); return z < 1 && x > 0 && x < W; })) to = L.sort((a, b) => flat(a.x, a.z) - flat(b.x, b.z))[0]; }
  const r = to ? Math.atan2(pl.x - to.x, pl.z - to.z) - pl.yaw : 0, a = Math.atan2(Math.sin(r), Math.cos(r)), lost = to && Math.abs(a) > Math.atan(Math.tan(cam.fov * Math.PI / 360) * cam.aspect) * .9; $.way.hidden = !lost || !busy(); if (lost) { $.way.textContent = a > 0 ? '◀' : '▶'; $.way.className = 'tj-way ' + (a > 0 ? 'tj-l' : 'tj-r'); }
}

/* ---------- 题目牌、按钮、提示 ---------- */
let shoutT = 0; function shout(t) { clearTimeout(shoutT); $.shout.textContent = t; $.shout.classList.remove('tj-go'); void $.shout.offsetWidth; $.shout.classList.add('tj-go'); shoutT = setTimeout(() => $.shout.classList.remove('tj-go'), 1700); }
function ui() {
  const q = g.q, playing = !['demo', 'end'].includes(g.phase); $.pause.innerHTML = g.paused ? ICON.play : ICON.pause; $.pause.setAttribute('aria-label', g.paused ? '继续' : '暂停'); $.mute.innerHTML = muted() ? ICON.off : ICON.on;
  if (playing) $.count.textContent = `${Math.min(total(), g.done + (q?.solved ? 0 : 1))}/${total()}`; $.kills.textContent = g.kills; $.lvl.textContent = `${g.power} 级`; $.ammo.textContent = $.ammo2.textContent = `×${g.rockets}`; root.classList.toggle('tj-empty', !g.rockets); $.rest.hidden = !g.paused;
  $.boss.hidden = !boss || !playing; if (boss) $.hp.innerHTML = '<i></i>'.repeat(Math.max(0, g.bossLeft - (q?.solved ? 1 : 0)));
  $.board.hidden = !playing || !q; if (!q) return; $.board.classList.toggle('tf-ok', q.solved); $.board.classList.toggle('tf-math', !!q.it); $.board.classList.toggle('tf-ask-line', !!q.it && q.line.length > 20); $.line.classList.toggle('tf-num', !q.it); $.help.textContent = (q.solved ? '继续' : '帮帮我') + (touch ? '' : ' (E)');
  const [l, r] = q.line.split('{}'), parts = t => t.split(/(?<==|，) ?/).filter(Boolean).map(p => node('span', 'tf-part', p)); $.line.replaceChildren(...(q.it ? parts(l) : [l]), node('span', 'tf-gap', q.solved ? q.answer : q.found.length ? q.found.join(' 或 ') + ' 或 ?' : '?'), ...(q.it ? parts(r) : [r]));
  $.sub.textContent = q.solved ? (q.it ? q.why : '答对啦！') + (q.coins ? `${q.it ? '。' : ''}金币 +${q.coins}` : '') : q.note || (q.helped ? q.clue : q.found.length ? '打对一个！还有别的解吗？' : (q.again ? '这道题又来啦！' : '') + (q.it ? q.it.ask : '哪个机器人举着对的？瞄准它，开火！'));
}
const cells = (n, cls) => Array.from({ length: 10 }, (_, i) => `<span class="${i < n ? cls : ''}"></span>`).join('');
function help() { // 加法:搬几块过去凑成 10;绝对值:画数轴。和塔防的“帮帮我”一样,最后一步留给孩子
  const q = g.q; if (!q) return; if (q.solved) { g.t = 99; return; } q.helped = true; q.note = ''; ui(); g.card = true; letGo(); $.quiz.hidden = false; $.done.focus(); $.ask.className = 'tf-ask ' + (q.it ? 'tf-math' : 'tf-num'); $.ask.textContent = q.line.replace('{}', '?'); $.tip.textContent = q.clue; $.blocks.innerHTML = '';
  const later = (f, ms, box) => setTimeout(() => { if (box.isConnected && !off.signal.aborted) f(); }, ms);
  if (q.it) {
    const it = q.it, eq = it.center != null, marks = it.step < 2 ? it.marks : []; if (!eq && !marks.length) return; const n = eq ? 13 : marks.length, u = eq ? 38 : 80, X = i => 270 + (i - (n - 1) / 2) * u, hop = (a, b) => `M${a} 62Q${(a + b) / 2} 22 ${b} 62`;
    $.blocks.innerHTML = `<svg class="tf-axis" viewBox="0 0 540 110" role="img" aria-label="数轴"><path d="M${X(0) - 24} 68H${X(n - 1) + 24}m-10-8l12 8-12 8"/>${Array.from({ length: n }, (_, i) => `<path d="M${X(i)} 60v16"/><text x="${X(i)}" y="100" class="${!eq || i === 6 ? 'tf-here' : ''}">${eq ? it.center - 6 + i : marks[i]}</text>`).join('')}</svg>`; const svg = $.blocks.firstChild;
    if (eq) for (let i = 0; i < it.dist; i++) later(() => { svg.insertAdjacentHTML('beforeend', `<path class="tf-hop" d="${hop(X(6 - i), X(5 - i))}${hop(X(6 + i), X(7 + i))}"/>`); SFX.tick(); }, 500 + i * 450, svg); return;
  }
  const a1 = q.a % 10, b1 = q.b % 10, need = 10 - a1, T = n => Math.floor(n / 10), side = (n, k, c1, c2) => `<div class="tf-side"><div class="tf-tens">${`<div class="tf-ten ${c1}"></div>`.repeat(T(n))}</div><div class="tf-frame">${cells(k, c2)}</div></div>`; $.ask.innerHTML = `<i>${q.a}</i> + <u>${q.b}</u> = ?`; $.blocks.innerHTML = side(q.a, a1, '', 'tf-a') + side(q.b, b1, 'tf-r', 'tf-b'); $.tip.textContent = `${a1} 再要 ${need} 个，凑成 10`; const [F, R] = $.blocks.querySelectorAll('.tf-frame'), from = R.querySelectorAll('.tf-b');
  for (let i = 0; i < need; i++) later(() => { from[from.length - 1 - i].className = ''; F.children[a1 + i].className = 'tf-b tf-in'; SFX.tick(); if (i < need - 1) return; F.classList.add('tf-full'); const tens = T(q.a) + T(q.b); $.tip.textContent = tens ? `又多 1 个十！一共 ${tens + 1} 个十，还有 ${b1 - need} 个` : `10 加 ${b1 - need}，是多少？`; }, 700 + i * 350, F);
}
function closeCard() { g.card = false; $.quiz.hidden = true; $.blocks.innerHTML = ''; grab(); }
function finish() {
  go('end'); clear(); g.q = null; show('end'); letGo(); SFX.up(); const n = g.first >= total() * .85 ? 3 : g.first >= total() * .5 ? 2 : 1, top = [...g.wrongs.values()].filter(w => w.answer).sort((a, b) => b.times - a.times).slice(0, 3);
  $.stars.textContent = '★'.repeat(n) + '☆'.repeat(3 - n); $.stars.setAttribute('aria-label', `${n} 颗星`); $.etext.classList.toggle('tf-math', isAbs()); $.etext.textContent = `答对 ${g.right} 道题，打飞 ${g.kills} 个目标，最多连对 ${g.best} 题！${g.coins ? `\n金币 +${g.coins}` : ''}${g.lost.some(Boolean) ? `\n选错扣了 ${g.lost[0]} 金币、${g.lost[1]} 宝石` : ''}${top.length ? '\n再看看：' + top.map(w => w.base.line.replace('{}', w.answer)).join('\n') : ''}`; ui(); $.again.focus();
}

/* ---------- 设置:瞄准的灵敏度 ---------- */
const sense = { mouse: 5, touch: 5 }, kind = () => touch ? 'touch' : 'mouse', speed = () => SENSE[kind()] ** (sense[kind()] - 5);
try { const o = JSON.parse(localStorage.getItem(SENSE_KEY)) || {}; for (const k in sense) if (o[k] >= 1 && o[k] <= 10) sense[k] = Math.round(o[k]); } catch {}
function drawSense() { const v = sense[kind()]; $.sname.textContent = touch ? '圆盘灵敏度' : '鼠标灵敏度'; $.snum.textContent = $.sense.value = v; $.sense.setAttribute('aria-label', $.sname.textContent); root.querySelectorAll('[data-by]').forEach(b => { b.disabled = v + +b.dataset.by < 1 || v + +b.dataset.by > 10; }); }
function setSense(v) { sense[kind()] = clamp(Math.round(v), 1, 10); drawSense(); try { localStorage.setItem(SENSE_KEY, JSON.stringify(sense)); } catch {} }
function closeSet() { $.set.hidden = true; rest(false); } // 玩到一半来改的,关掉就接着玩,马上能试
root.querySelectorAll('[data-set]').forEach(b => on(b, 'click', () => { drawSense(); $.set.hidden = false; $.sense.focus(); })); root.querySelectorAll('[data-by]').forEach(b => on(b, 'click', () => setSense(sense[kind()] + +b.dataset.by)));
on($.sense, 'input', () => setSense(+$.sense.value)); on($.sdone, 'click', closeSet);

/* ---------- 操作 ---------- */
// 电脑:点进画面后鼠标被“锁住”,动鼠标就是转头。浏览器不让锁的时候,直接动鼠标也能转
const locked = () => document.pointerLockElement === $.view; let noLock = false;
function grab() { if (touch || locked() || !$.view.requestPointerLock) return; try { Promise.resolve($.view.requestPointerLock()).catch(() => { noLock = true; }); } catch { noLock = true; } }
function letGo() { down = null; keys.clear(); for (const k in sticks) { Object.assign(sticks[k], { x: 0, y: 0, id: null }); $[k].firstElementChild.style.transform = ''; } swipes.clear(); if (locked()) document.exitPointerLock(); }
function rest(v) { if (['demo', 'end'].includes(g.phase) || g.card || g.paused === v) return; g.paused = v; if (v) letGo(); else grab(); ui(); }
const swipes = new Map(); // 手指在画面上划,也能转头:id → 上一次的位置
on(document, 'pointerlockchange', () => { if (locked()) noLock = false; else if (busy() && !touch) rest(true); }); on(document, 'pointerlockerror', () => { noLock = true; });
function device(e) { const t = e.pointerType !== 'mouse'; if (t === touch) return; touch = t; root.classList.toggle('tj-touch', touch); $.pad.hidden = !touch || !root.classList.contains('tj-play'); tips(); if (g.moved > 9 || !root.classList.contains('tj-play')) $.keys.hidden = true; drawSense(); ui(); }
on(root, 'pointerdown', device, { capture: true });
on($.view, 'pointerdown', e => {
  if (!busy()) return; if (e.pointerType !== 'mouse') { swipes.set(e.pointerId, [e.clientX, e.clientY]); try { $.view.setPointerCapture(e.pointerId); } catch {} return; }
  if (!locked()) grab(); if (e.button === 2) rocket(); else if (e.button === 0) { down = { id: 'mouse', t: -.12 }; fire(); }
});
on(window, 'mousemove', e => { if (touch || !busy() || !(locked() || noLock)) return; turn[0] += clamp(e.movementX, -120, 120) * MOUSE * speed(); turn[1] += clamp(e.movementY, -120, 120) * MOUSE * speed(); }); on(window, 'mousedown', e => { if (locked() && e.button === 2) e.preventDefault(); });
const swipe = e => { const p = swipes.get(e.pointerId); if (!p || !busy()) return; turn[0] += (e.clientX - p[0]) * SWIPE * speed(); turn[1] += (e.clientY - p[1]) * SWIPE * speed(); p[0] = e.clientX; p[1] = e.clientY; }; on($.view, 'pointermove', swipe);
const lift = e => { swipes.delete(e.pointerId); if (down && (down.id === e.pointerId || (down.id === 'mouse' && e.pointerType === 'mouse'))) down = null; for (const k in sticks) if (sticks[k].id === e.pointerId) { Object.assign(sticks[k], { x: 0, y: 0, id: null }); $[k].firstElementChild.style.transform = ''; } };
for (const ev of ['pointerup', 'pointercancel']) on(window, ev, lift); on(root, 'contextmenu', e => e.preventDefault());
for (const k in sticks) { // 两个圆盘:手指离中心越远,走得、转得越快
  const pad = $[k], s = sticks[k], move = e => { if (s.id !== e.pointerId) return; const R = pad.getBoundingClientRect(), r = R.width / 2, x = (e.clientX - R.left - r) / (r * .8), y = (e.clientY - R.top - r) / (r * .8), n = Math.hypot(x, y), m = Math.min(1, n), q = n < .1 ? 0 : m / n; s.x = x * q; s.y = y * q; pad.firstElementChild.style.transform = `translate(${(x * (n ? m / n : 0) * r * .55).toFixed(1)}px,${(y * (n ? m / n : 0) * r * .55).toFixed(1)}px)`; };
  on(pad, 'pointerdown', e => { if (s.id != null || !busy()) return; e.preventDefault(); s.id = e.pointerId; try { pad.setPointerCapture(e.pointerId); } catch {} move(e); }); on(pad, 'pointermove', move);
}
root.querySelectorAll('[data-act]').forEach(b => { // 开火键按住连发;手指不松开往旁边划,还能接着瞄
  on(b, 'pointerdown', e => { e.preventDefault(); if (!busy()) return; const a = b.dataset.act; try { b.setPointerCapture(e.pointerId); } catch {} if (a === 'rocket') rocket(); else if (a === 'jump') jump(); else { down = { id: e.pointerId, t: -.12 }; swipes.set(e.pointerId, [e.clientX, e.clientY]); fire(); } }); on(b, 'pointermove', swipe);
});
on(root, 'touchmove', e => { if (root.classList.contains('tj-play') && !g.card && $.set.hidden) e.preventDefault(); }, { passive: false });
on($.help, 'click', () => { $.help.blur(); help(); }); on($.done, 'click', closeCard); on($.on, 'click', () => rest(false));
on($.pause, 'click', () => { $.pause.blur(); rest(!g.paused); }); on($.mute, 'click', () => { $.mute.blur(); window.Audio?.toggle?.(); ui(); }); on($.home, 'click', menu); on($.back, 'click', menu); on($.again, 'click', () => { wakeAudio(); start(g.mode); });
const SAY = $.say.textContent, stages = open => { $.stages.hidden = !open; $.modes.hidden = open; $.say.textContent = open ? '先看绝对值里面：是正数就照抄，是负数就在整体前面加负号。' : SAY; }; on($.quit, 'click', () => window.Platform.exit());
on($.menu, 'click', async e => {
  const s = e.target.closest('[data-stages]'), m = e.target.closest('[data-mode]')?.dataset.mode; if (s) { wakeAudio(); stages(s.dataset.stages === '1'); } if (!m) return; wakeAudio();
  if (MODES[m].set && !bank) { try { bank = (await window.Api.getAbsBank()).items; } catch (err) { console.error('getAbsBank', err); $.say.textContent = '连不上服务器，请再点一次。'; return; } if (off.signal.aborted || g.phase !== 'demo') return; } start(m);
});
on(window, 'keydown', e => {
  if (!$.set.hidden) { if (e.code === 'Escape') closeSet(); return; }
  if (['demo', 'end'].includes(g.phase) || e.ctrlKey || e.metaKey || e.altKey) return; const c = e.code; if (g.card) { if (['Escape', 'KeyE'].includes(c)) closeCard(); return; } if (g.paused) { if (['Escape', 'KeyP'].includes(c)) rest(false); return; }
  if (/^(Key[WASDEQRFP]|Arrow\w+|Space)$/.test(c)) e.preventDefault(); if (e.repeat) return; keys.add(c);
  if (c === 'Space') jump(); else if (c === 'KeyR' || c === 'KeyQ') rocket(); else if (c === 'KeyE') help(); else if (c === 'KeyF') { down = { id: 'key', t: -.12 }; fire(); } else if (c === 'Escape' || c === 'KeyP') rest(true);
});
on(window, 'keyup', e => { keys.delete(e.code); if (e.code === 'KeyF' && down?.id === 'key') down = null; });
on(window, 'blur', () => { if (busy()) rest(true); }); on(document, 'visibilitychange', () => { if (document.hidden) { rest(true); ac?.suspend(); } else ac?.resume(); });

/* ---------- 每一帧 ---------- */
let ratio = Math.min(devicePixelRatio || 1, 1.75), slow = 0;
function fit() { W = root.clientWidth || 1; HH = root.clientHeight || 1; tall = W / HH < .85; cam.aspect = W / HH; cam.fov = tall ? 78 : 64; cam.updateProjectionMatrix(); renderer.setPixelRatio(ratio); renderer.setSize(W, HH, false); }
const draw = () => { cam.updateMatrixWorld(); placeSigns(); renderer.render(scene, cam); };
function advance(dt) { if (g.paused || g.card) return; if (g.phase !== 'demo' && g.phase !== 'end') step(dt); else for (const m of g.mobs) stepMob(m, dt); look(dt); }
let raf = 0, last = 0;
function frame(now) { raf = requestAnimationFrame(frame); const real = (now - last) / 1000 || 0, dt = clamp(real, 0, .05); last = now; if (inst.hold) return; if (real < .5) { slow = slow * .97 + real * .03; if (slow > .03 && ratio > .8) { ratio = Math.max(.8, ratio * .82); slow = .016; renderer.setPixelRatio(ratio); renderer.setSize(W, HH, false); } } advance(dt); music(); draw(); } // 平板跑不动就画得粗一点
const ro = new ResizeObserver(() => { fit(); draw(); }); ro.observe(root);
const inst = { g, $, pl, keys, sticks, gates, start, menu, go, fire, rocket, answer, pick, advance, draw, toScreen, mid, sight, height, cam, renderer, arena, hold: false, get aimed() { return aimed; }, get touch() { return touch; }, get boss() { return boss; }, get ratio() { return ratio; }, get down() { return down; },
  stop() { letGo(); cancelAnimationFrame(raf); off.abort(); ro.disconnect(); clearTimeout(shoutT); ac?.close(); scene.traverse(o => { if (o.material && o.material !== KIT.mat && o.material !== KIT.glow) o.material.dispose(); }); renderer.dispose(); renderer.forceContextLoss(); root.remove(); } };
fit(); menu(); last = performance.now(); raf = requestAnimationFrame(frame);
return inst;
}

window.TuJi = {
  async start(host) {
    const mine = ++token; host.innerHTML = '<div class="tf-root" style="display:grid;place-items:center;font-size:24px">突击队正在集合……</div>';
    try { await load(); if (mine !== token) return; host.innerHTML = ''; live = create(host); }
    catch (e) { console.error(e); if (mine === token) host.innerHTML = '<div class="tf-root" style="display:grid;place-items:center;font-size:20px;padding:20px;text-align:center">游戏没有打开，请再试一次。<button class="tf-btn" onclick="Platform.exit()">退出</button></div>'; }
  },
  exit() { token++; live?.stop(); live = null; },
  get debug() { return live; },
};
})();
