// === 方块突击队 (tu-ji) 的模型和峡谷 ===
// 全是代码拼的方块,没有素材文件。window.TuJiModels(THREE) → { 模型, 峡谷, 地面高度 }。玩法在 game.js

window.TuJiModels = function (THREE) {
let seed = 11; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, pickOf = a => a[Math.floor(rnd() * a.length)];
const pixels = (w, h, f) => { // 像素贴图
  const cv = document.createElement('canvas'), g = cv.getContext('2d'); cv.width = w; cv.height = h; f(g);
  const t = new THREE.CanvasTexture(cv); t.magFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace; return t;
};
const grain = pixels(16, 16, g => { for (let x = 0; x < 16; x++) for (let y = 0; y < 16; y++) { const v = 255 - Math.floor(rnd() * 5) * 11; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, y, 1, 1); } });
grain.wrapS = grain.wrapT = THREE.RepeatWrapping;
const mat = new THREE.MeshLambertMaterial({ vertexColors: true, map: grain }), glow = new THREE.MeshBasicMaterial({ vertexColors: true }); // glow 不吃光照,用来画发光的地方
// box(宽, 高, 深, 颜色, [中心位置], [旋转])
const box = (w, h, d, col, p = [0, 0, 0], r) => {
  const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv, dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]], o = p[0] * .37 + p[1] * .53;
  for (let i = 0; i < 24; i++) { const [u, v] = dims[i >> 2]; uv.setXY(i, uv.getX(i) * u + o, uv.getY(i) * v + o); }
  if (r) g.rotateX(r[0]).rotateY(r[1]).rotateZ(r[2]); g.translate(...p); return { g, col: new THREE.Color(col) };
};
function kit(parts) { // 很多盒子合成一个网格,一次画完
  const n = parts.length, out = new THREE.BufferGeometry(), A = { position: 3, normal: 3, uv: 2 }, idx = [], col = new Float32Array(n * 72);
  for (const k in A) { const a = new Float32Array(n * 24 * A[k]); parts.forEach(({ g }, i) => a.set(g.attributes[k].array, i * 24 * A[k])); out.setAttribute(k, new THREE.BufferAttribute(a, A[k])); }
  parts.forEach(({ g, col: c }, i) => { for (let k = 0; k < 24; k++) c.toArray(col, (i * 24 + k) * 3); for (const v of g.index.array) idx.push(v + i * 24); g.dispose(); });
  out.setAttribute('color', new THREE.BufferAttribute(col, 3)); out.setIndex(idx); return out;
}
const both = (x, f) => [f(-x), f(x)].flat();
// 一个模型 = 普通部分 + 发光部分
const model = (body, lit) => { const a = kit(body), b = lit && kit(lit); return () => { const g = new THREE.Group(); g.add(new THREE.Mesh(a, mat)); if (b) g.add(new THREE.Mesh(b, glow)); return g; }; };

/* ---------- 机器人:举着答案,正面朝 +z ---------- */
const bot = (c, d, eye) => model([
  box(1.1, .95, .8, c, [0, 1.15, 0]), box(.86, .5, .06, '#2b3040', [0, 1.12, .41]), box(1.18, .16, .88, d, [0, .74, 0]), box(.6, .2, .5, '#4a5166', [0, .56, 0]),
  box(.92, .66, .74, c, [0, 2.02, 0]), box(.98, .12, .8, d, [0, 2.36, 0]), box(.78, .3, .06, '#171a26', [0, 2.04, .38]), ...both(.53, x => box(.14, .34, .34, d, [x, 2.02, 0])),
  box(.08, .3, .08, '#4a5166', [0, 2.56, 0]), ...both(.74, x => [box(.34, .4, .46, d, [x, 1.42, 0]), box(.26, .5, .3, '#4a5166', [x, 1.02, .04]), box(.34, .26, .4, c, [x, .68, .08])]),
  ...both(.3, x => box(.3, .62, .3, '#4a5166', [x, 1.2, -.52])),
], [...both(.19, x => box(.18, .13, .05, eye, [x, 2.05, .42])), box(.16, .16, .16, eye, [0, 2.76, 0]), box(.26, .26, .05, eye, [0, 1.12, .45]), ...both(.3, x => box(.22, .3, .22, '#ffb03b', [x, .78, -.52])), ...both(.3, x => box(.12, .26, .12, '#fff2b0', [x, .6, -.52]))]);
const BOTS = [bot('#e5484d', '#8f1f2c', '#ffe45c'), bot('#3f7de0', '#1f3f8f', '#7df3ff'), bot('#9a5cf0', '#4d2594', '#ffb8f2'), bot('#3fae5a', '#1c6433', '#e8ff7a')];

/* ---------- 小怪和靶子 ---------- */
const eyes = (dx, y, z, s) => both(dx, x => [box(s, s, .04, '#fff', [x, y, z]), box(s * .5, s * .6, .04, '#1b1626', [x * .9, y - s * .1, z + .02])]);
const MOBS = {
  slime: { hp: 1, r: .75, speed: 6.4, hop: 1.3, make: model([box(1.2, 1, 1.1, '#7ad03f', [0, .5, 0]), box(1.3, .2, 1.2, '#4f9a24', [0, .1, 0]), ...eyes(.28, .66, .56, .28), box(.34, .1, .04, '#234d10', [0, .3, .56]), box(.3, .14, .04, '#d9ff9e', [-.36, .88, .56])]) },
  drone: { hp: 1, r: .8, speed: 7.2, fly: 2.6, make: model([box(1, .6, .8, '#454c63', [0, 0, 0]), box(.6, .3, .6, '#5f6884', [0, .4, 0]), ...both(.95, x => [box(1, .08, .5, '#2f3447', [x, .22, 0]), box(.2, .3, .2, '#5f6884', [x * .75, .1, 0])]), box(.2, .24, .3, '#2f3447', [0, -.38, .2])], [box(.5, .22, .05, '#ff4d5e', [0, .04, .42]), ...both(1.3, x => box(.18, .06, .4, '#5cf0ff', [x, .16, 0]))]) },
  brute: { hp: 5, r: 1.35, speed: 3.6, make: model([box(1.9, 1.7, 1.3, '#5c5568', [0, 1.5, 0]), box(1.2, .9, 1, '#6d667b', [0, 2.7, .1]), ...both(1.25, x => [box(.6, 1.7, .7, '#4a4456', [x, 1.4, .1]), box(.72, .5, .82, '#7d758c', [x, .5, .1])]), ...both(.5, x => box(.7, .7, .8, '#4a4456', [x, .35, 0]))], [...both(.27, x => box(.26, .18, .05, '#ff9a2e', [x, 2.78, .62])), box(.12, 1, .05, '#ff7a1a', [-.3, 1.6, .66]), box(.5, .12, .05, '#ff7a1a', [.1, 1.3, .66]), box(.12, .5, .05, '#ff7a1a', [.4, 1.9, .66])]) },
  crate: { hp: 1, r: .85, still: true, bits: ['#c98d4b', '#8f5d2c', '#e0b377'], make: model([box(1.3, 1.3, 1.3, '#c98d4b', [0, .65, 0]), ...both(.58, x => box(.16, 1.36, 1.36, '#8f5d2c', [x, .65, 0])), ...[.1, 1.2].map(y => box(1.36, .16, 1.36, '#8f5d2c', [0, y, 0]))], [box(.34, .34, .05, '#ffd84a', [0, .65, .68])]) },
  tnt: { hp: 1, r: .85, still: true, boom: 5, make: model([box(1.2, 1.3, 1.2, '#e23b35', [0, .65, 0]), box(1.24, .44, 1.24, '#fff', [0, .65, 0]), box(.1, .3, .1, '#3a3a3a', [0, 1.45, 0]), ...both(.36, x => [box(.24, .07, .03, '#22202b', [x, .78, .63]), box(.07, .28, .03, '#22202b', [x, .66, .63])]), ...both(.09, x => box(.06, .3, .03, '#22202b', [x, .67, .63])), box(.06, .3, .03, '#22202b', [0, .67, .63], [0, 0, .5])], [box(.18, .18, .18, '#ffe45c', [0, 1.66, 0])]) },
  gem: { hp: 1, r: .8, still: true, fly: 3.2, bits: ['#5cf0ff', '#b7fbff', '#fff'], make: model([box(.06, .06, .06, '#fff')], [box(.7, .7, .7, '#38d5f0', [0, 0, 0], [.6, .78, 0]), box(.5, 1.15, .5, '#8ff5ff', [0, 0, 0], [0, .78, 0])]) },
  rock: { hp: 1, r: .9, bits: ['#3b3340', '#ff7a1a', '#ffd84a'], make: model([box(1.1, 1.1, 1.1, '#3b3340'), box(.8, .8, 1.3, '#4c4252'), box(1.3, .7, .7, '#4c4252')], [box(.3, .3, 1.36, '#ff7a1a', [.15, .1, 0]), box(1.36, .2, .3, '#ffb03b', [0, -.15, .1]), box(.3, 1.2, .3, '#ff7a1a', [-.1, 0, .1])]) },
};

/* ---------- 岩浆魔王:四块护甲,打对一题掉一块 ---------- */
function makeBoss() {
  const g = new THREE.Group(), R = '#3a3040', H = '#51465a', L = '#ff7a1a', Y = '#ffd84a', part = (a, b, p) => { const m = model(a, b)(); m.position.set(...p); g.add(m); return m; };
  const body = part([box(4.4, 4, 3, R, [0, 0, 0]), box(3.4, 1.4, 2.6, H, [0, -2.5, 0]), ...both(1.1, x => box(1.4, 2.2, 1.6, R, [x, -4, 0]))], [box(1.3, 1.3, .1, Y, [0, .2, 1.53]), box(1.9, .4, .08, L, [0, .2, 1.52]), box(.4, 2.2, .08, L, [0, .2, 1.52]), ...both(1.5, x => box(.22, 1.6, .06, L, [x, -.6, 1.52])), box(2.4, .22, .06, L, [0, -2.4, 1.32])], [0, 5.2, 0]);
  const head = part([box(2.5, 2, 2.2, H, [0, 0, 0]), box(2.7, .5, 2.4, R, [0, .9, 0]), ...both(1.45, x => [box(.6, .6, .6, '#e9dcc0', [x, .7, 0]), box(.5, 1.1, .5, '#e9dcc0', [x * 1.2, 1.4, 0])]), box(1.9, .5, .3, R, [0, -.8, 1.1])], [...both(.6, x => box(.66, .36, .06, Y, [x, .2, 1.13], [0, 0, x > 0 ? .25 : -.25])), box(1.4, .26, .06, L, [0, -.5, 1.13]), ...[-.45, 0, .45].map(x => box(.14, .26, .1, '#fff2b0', [x, -.5, 1.14]))], [0, 8.4, .3]);
  const arm = x => part([box(1.3, 2.6, 1.4, R, [0, -.6, 0]), box(1.9, 1.7, 1.9, H, [0, -2.6, .3])], [box(.2, 1.6, .06, L, [0, -.6, .72]), box(1.2, .24, .06, L, [0, -2.6, 1.27])], [x, 6.4, .2]);
  const plate = (p, w, h) => part([box(w, h, .5, '#8b93a8'), box(w + .1, .2, .56, '#5d657a', [0, h / 2, 0]), box(w + .1, .2, .56, '#5d657a', [0, -h / 2, 0]), ...both(w / 2 - .22, x => box(.2, .2, .1, '#ffd84a', [x, 0, .28]))], null, p);
  const arms = [arm(-3.3), arm(3.3)], plates = [plate([-1.15, 6.2, 1.8], 2, 1.7), plate([1.15, 6.2, 1.8], 2, 1.7), plate([-3.3, 7.4, 1.1], 1.7, 1.2), plate([3.3, 7.4, 1.1], 1.7, 1.2)];
  return { g, body, head, arms, plates };
}

/* ---------- 枪:枪口朝 -z,挂在镜头上 ---------- */
const barrels = z => both(.13, x => [box(.07, .07, .5, '#2b3040', [x, .02, z]), box(.09, .09, .08, '#8b93a8', [x, .02, z - .24])]);
const GUNS = {
  beam: { body: kit([box(.2, .22, .62, '#4b5470', [0, 0, 0]), box(.14, .1, .5, '#2b3040', [0, .15, -.02]), box(.13, .13, .5, '#2b3040', [0, .02, -.5]), box(.18, .18, .1, '#8b93a8', [0, .02, -.76]), box(.12, .3, .16, '#2b3040', [0, -.22, .16], [.25, 0, 0]), box(.06, .1, .06, '#8b93a8', [0, .24, -.2]), box(.24, .24, .5, '#2aa5c8', [.02, -.16, .52], [-.2, 0, 0]), box(.22, .2, .18, '#e9b184', [.01, -.2, .24])]),
    lit: kit([box(.21, .05, .5, '#fff', [0, .03, .02]), box(.08, .08, .02, '#fff', [0, .02, -.82]), box(.15, .03, .3, '#fff', [0, .2, -.02])]), extra: kit(barrels(-.48)), tip: .86 },
  rocket: { body: kit([box(.3, .3, 1.1, '#55703a', [0, .06, -.1]), box(.36, .36, .14, '#33451f', [0, .06, -.66]), box(.36, .36, .14, '#33451f', [0, .06, .3]), box(.12, .28, .14, '#2b3040', [0, -.2, .02]), box(.08, .16, .2, '#2b3040', [-.18, .22, -.1]), box(.24, .24, .5, '#2aa5c8', [.02, -.2, .5], [-.2, 0, 0]), box(.22, .2, .18, '#e9b184', [.01, -.22, .16])]),
    lit: kit([box(.2, .2, .1, '#ff5d4a', [0, .06, -.72]), box(.32, .06, .3, '#ffd84a', [0, .06, -.2])]), extra: null, tip: .8 },
};
const ROCKET = model([box(.22, .22, .7, '#e6e2d8'), box(.24, .24, .16, '#e23b35', [0, 0, -.38]), ...both(.18, x => box(.16, .04, .2, '#e23b35', [x, 0, .28]))], [box(.16, .16, .2, '#ffb03b', [0, 0, .44])]);

/* ---------- 峡谷:五个战场,中间用通道连着 ---------- */
const ARENAS = [[0, -16, 14], [20, -66, 14], [-12, -114, 15], [10, -166, 15], [0, -228, 22]].map(([x, z, r]) => ({ x, z, r })); // 中心和半径,最后一个是魔王的
const P = [[0, 14], ...ARENAS.map(a => [a.x, a.z]), [0, -252]].map(([x, z]) => new THREE.Vector3(x, 0, z));
const curve = new THREE.CatmullRomCurve3(P, false, 'centripetal'); curve.arcLengthDivisions = 600; const LEN = curve.getLength(), at = s => curve.getPointAt(Math.max(0, Math.min(1, s / LEN)));
const TRAIL = Array.from({ length: Math.ceil(LEN / 2) + 1 }, (_, i) => at(i * 2)), dist = (x, z, p) => Math.hypot(p.x - x, p.z - z);
const near = (x, z) => { let d = 1e9, k = 0; TRAIL.forEach((p, i) => { const e = (p.x - x) ** 2 + (p.z - z) ** 2; if (e < d) { d = e; k = i; } }); return [Math.sqrt(d), k * 2]; }; // 离路多远、在路的第几格
ARENAS.forEach((a, i) => { a.s = near(a.x, a.z)[1]; const p = at(a.s), q = at(a.s + 2), l = dist(q.x, q.z, p); a.f = [(q.x - p.x) / l, (q.z - p.z) / l]; if (i === 4) a.boss = [a.x + a.f[0] * 9, a.z + a.f[1] * 9]; });
const GATES = ARENAS.slice(0, 4).map(a => { let s = a.s; while (dist(at(s).x, at(s).z, a) < a.r + 3) s += .5; const p = at(s), q = at(s + 1), l = dist(q.x, q.z, p); return { x: p.x, z: p.z, tx: (q.x - p.x) / l, tz: (q.z - p.z) / l, r: Math.atan2(q.x - p.x, q.z - p.z) }; }); // 每个战场的出口有一道能量门
const hash = (x, z) => { const v = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return v - Math.floor(v); };
const noise = (x, z) => { const X = Math.floor(x), Z = Math.floor(z), f = x - X, g = z - Z, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return (hash(X, Z) * (1 - u) + hash(X + 1, Z) * u) * (1 - v) + (hash(X, Z + 1) * (1 - u) + hash(X + 1, Z + 1) * u) * v; };
const C = 2, X0 = -68, X1 = 72, Z0 = -292, Z1 = 50, nx = (X1 - X0) / C, nz = (Z1 - Z0) / C, H = new Int8Array(nx * nz).fill(-1), D = new Float32Array(nx * nz);
for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { // 每一格有多高:战场和通道是平地,边上是爬不上去的悬崖
  const x = X0 + (i + .5) * C, z = Z0 + (j + .5) * C, [d] = near(x, z), t = Math.min(d - 5, ...ARENAS.map(a => dist(x, z, a) - a.r)) - noise(x * .16 + 9, z * .16) * 2; D[i * nz + j] = d;
  if (t < 34) H[i * nz + j] = t <= 0 ? 0 : Math.min(13, Math.floor(3 + t * .4 + noise(x * .11, z * .11) * 5 * Math.min(1, t / 5) + (hash(i, j) > .86 ? 1 : 0)));
}
for (const a of ARENAS) for (let k = 0, n = 0; n < (a.boss ? 9 : 7) && k < 200; k++) { // 战场里的石块:能跳上去,也能挡一挡
  const w = rnd() * 6.28, r = 5 + rnd() * (a.r - 8.5), x = a.x + Math.cos(w) * r, z = a.z + Math.sin(w) * r, i = Math.floor((x - X0) / C), j = Math.floor((z - Z0) / C); if (D[i * nz + j] < 3.4 || (a.boss && Math.hypot(x - a.boss[0], z - a.boss[1]) < 9.5)) continue;
  H[i * nz + j] = rnd() < .3 ? 2 : 1; if (rnd() < .5) H[(i + 1) * nz + j] = 1; n++;
}
const cell = (i, j) => i < 0 || j < 0 || i >= nx || j >= nz ? -1 : H[i * nz + j];
const height = (x, z) => { const h = cell(Math.floor((x - X0) / C), Math.floor((z - Z0) / C)); return h < 0 ? 99 : h * C; }; // 这个地方地面有多高
const ROCKS = ['#a8452a', '#c65f33', '#d9803f', '#b5532c', '#e8b27a', '#c96535', '#9c3f2b', '#e09a5a', '#f0cf9a', '#b85a30', '#8f3a2a'], SAND = ['#d98a4a', '#d28243', '#e09452', '#cb7b3f'];
function canyon(scene) {
  const h = (i, j) => i < 0 || j < 0 || i >= nx || j >= nz ? 99 : H[i * nz + j], tint = new THREE.Color(), ROW = 20;
  for (let z0 = 0; z0 < nz; z0 += ROW) { // 一段一段做,看不见的不画
    const pos = [], nor = [], uv = [], col = [], idx = [];
    const quad = (a, b, c, d, n, color, shade) => { const k = pos.length / 3; pos.push(...a, ...b, ...c, ...d); tint.set(color).multiplyScalar(shade); for (let q = 0; q < 4; q++) { nor.push(...n); col.push(tint.r, tint.g, tint.b); } uv.push(0, 0, 1, 0, 1, 1, 0, 1); idx.push(k, k + 1, k + 2, k, k + 2, k + 3); };
    for (let i = 0; i < nx; i++) for (let j = z0; j < Math.min(nz, z0 + ROW); j++) {
      const y = h(i, j); if (y < 0) continue; const x = X0 + i * C, z = Z0 + j * C, a = [x, y * C, z + C], b = [x + C, y * C, z + C], c = [x + C, y * C, z], d = [x, y * C, z], v = .93 + hash(i * 3, j * 5) * .1;
      quad(a, b, c, d, [0, 1, 0], y ? ROCKS[(y + 1) % ROCKS.length] : D[i * nz + j] < 2.4 ? pickOf(['#a9683a', '#b0703f', '#a26236']) : pickOf(SAND), v);
      for (const [di, dj, n, p, q] of [[0, 1, [0, 0, 1], a, b], [0, -1, [0, 0, -1], c, d], [1, 0, [1, 0, 0], b, c], [-1, 0, [-1, 0, 0], d, a]]) {
        const o = h(i + di, j + dj); for (let k = Math.max(0, o); o !== 99 && o >= 0 && k < y; k++) quad([p[0], k * C, p[2]], [q[0], k * C, q[2]], [q[0], k * C + C, q[2]], [p[0], k * C + C, p[2]], n, ROCKS[k % ROCKS.length], v * (k === 0 ? .74 : k === o ? .86 : 1));
      }
    }
    if (!pos.length) continue; const g = new THREE.BufferGeometry(); for (const [k, a, n] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['color', col, 3]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n)); g.setIndex(idx); scene.add(new THREE.Mesh(g, mat));
  }
  // 木头门架、水晶、仙人掌、灯
  const wood = [], lit = [], lamps = [], GEMS = [['#3fe0ff', '#a8f6ff'], ['#ff5cc8', '#ffb8ea'], ['#8d6bff', '#cbbcff']];
  for (const { x, z, tx, tz, r } of GATES) { const o = (k, u = 0) => [x - tz * k + tx * u, z + tx * k + tz * u]; for (const k of [-5.6, 5.6]) { const [u, v] = o(k); wood.push(box(1, 8, 1, '#7a4f28', [u, 4, v], [0, r, 0]), box(1.5, .7, 1.5, '#5d3a1a', [u, .35, v], [0, r, 0])); } wood.push(box(13.4, 1.1, 1.1, '#7a4f28', [x, 8, z], [0, r, 0]), box(5, 1.6, .3, '#c98d4b', [x, 6.7, z], [0, r, 0])); for (const k of [-3.6, 3.6]) { const [u, v] = o(k, -.9); wood.push(box(.1, .9, .1, '#2b3040', [u, 7.1, v])); lit.push(box(.5, .56, .5, '#ffd27a', [u, 6.4, v])); lamps.push([u, 6.4, v, '#ffb45c', 5]); } }
  const plant = (x, z) => {
    if (height(x, z) > 0) return; const v = rnd();
    if (v < .55) { const [c, d] = pickOf(GEMS), n = 3 + Math.floor(rnd() * 3); for (let i = 0; i < n; i++) { const t = .8 + rnd() * 2.2, w = .3 + rnd() * .35; lit.push(box(w, t, w, i % 2 ? d : c, [x + (rnd() - .5) * 1.5, t / 2 - .1, z + (rnd() - .5) * 1.5], [(rnd() - .5) * .5, rnd() * 1.5, (rnd() - .5) * .5])); } lamps.push([x, 1, z, c, 7]); }
    else if (v < .8) { const t = 1.8 + rnd() * 1.6, y = t * .55, k = rnd() < .5 ? 1 : -1; wood.push(box(.6, t, .6, '#3f8a3a', [x, t / 2, z]), box(.9, .4, .4, '#3f8a3a', [x + .6 * k, y, z]), box(.4, .9, .4, '#4a9d44', [x + .9 * k, y + .5, z])); }
    else for (let i = 0; i < 3; i++) { const w = .7 + rnd() * .9; wood.push(box(w, w * .8, w, pickOf(['#8f3a2a', '#a8452a', '#7a5a50']), [x + (rnd() - .5) * 2, w * .35, z + (rnd() - .5) * 2], [0, rnd() * 1.5, 0])); }
  };
  for (const a of ARENAS) for (let i = 0; i < a.r; i++) { const w = i / a.r * 6.28, x = a.x + Math.cos(w) * (a.r - .6), z = a.z + Math.sin(w) * (a.r - .6); if (near(x, z)[0] > 5) plant(x, z); }
  for (let s = 2; s < LEN - 24; s += 6) { const p = at(s), q = at(s + 1), l = dist(q.x, q.z, p), k = (rnd() < .5 ? -1 : 1) * 4.6; if (ARENAS.every(a => dist(p.x, p.z, a) > a.r)) plant(p.x - (q.z - p.z) / l * k, p.z + (q.x - p.x) / l * k); }
  scene.add(new THREE.Mesh(kit(wood), mat), new THREE.Mesh(kit(lit), glow));
  const far = []; for (let i = 0; i < 36; i++) { const a = (i / 36) * Math.PI * 2, r = 205 + rnd() * 30, t = 40 + rnd() * 36; far.push(box(22 + rnd() * 26, t, 20, i % 2 ? '#9a4a4a' : '#8a4050', [Math.sin(a) * r, t / 2 - 6, -118 + Math.cos(a) * r], [0, a, 0])); }
  scene.add(new THREE.Mesh(kit(far), mat)); return lamps;
}
const GATE = pixels(26, 16, g => { for (let y = 0; y < 16; y++) for (let x = 0; x < 26; x++) { g.fillStyle = `rgba(${y % 4 ? '64,190,240' : '170,245,255'},${(y % 4 ? .34 + (rnd() < .12 ? .3 : 0) : .72).toFixed(2)})`; g.fillRect(x, y, 1, 1); } }); // 一格一格往上走的能量条
GATE.wrapT = THREE.RepeatWrapping;
const SKY = pixels(256, 128, g => { // 黄昏的天:上面紫,下面橙,还有方块星星
  const S = ['#2a1b52', '#3a2364', '#532b74', '#74357c', '#9a427a', '#c25470', '#e36f5e', '#f48f52', '#ffb157', '#ffcf70']; S.forEach((c, i) => { g.fillStyle = c; g.fillRect(0, i * 7.2, 256, 8); if (i) for (let x = 0; x < 256; x += 2) if (rnd() < .5) g.fillRect(x, i * 7.2 - 1, 2, 1); }); g.fillStyle = '#e88a4f'; g.fillRect(0, 71, 256, 57);
  for (let i = 0; i < 90; i++) { g.fillStyle = pickOf(['#fff', '#ffe9c4', '#cdbcff']); g.fillRect(Math.floor(rnd() * 256), Math.floor(rnd() * 26), 1, 1); }
});
const dot = pixels(16, 16, g => { const r = g.createRadialGradient(8, 8, 0, 8, 8, 8); r.addColorStop(0, '#fff'); r.addColorStop(.35, '#ffffff90'); r.addColorStop(1, '#fff0'); g.fillStyle = r; g.fillRect(0, 0, 16, 16); }); dot.magFilter = THREE.LinearFilter;
return { mat, glow, box, kit, model, BOTS, MOBS, makeBoss, GUNS, ROCKET, canyon, at, LEN, ARENAS, GATES, GATE, height, SKY, dot };
};
