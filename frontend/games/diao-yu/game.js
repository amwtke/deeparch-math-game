// === 海底钓鱼 (diao-yu) ===
// 每条鱼背一个答案。鱼钩左右摆,瞄准的鱼会亮;下钩后钩线伸长钩住它,再摇手柄把它拉上船。
// 判题都在后端:加法走 Api.submitAnswer,去绝对值走 Api.submitAbsAnswer,乘除法走 Api.submitChengChuAnswer,英语走 Api.submitGrammarAnswer / submitTaFangAnswer
// (题库和录音都借用蛋糕保卫战的)。画在 art.js 里。按钮、菜单的样式直接用 ta-fang.css 的 tf- 类。

(function () {
const { el } = window.Render, { FISH, sprite, ROD, scenery, PEARL, INK } = window.DiaoYuArt, Rods = window.DiaoYuRods;
const VOICE = '/games/ta-fang/voice/';

/* ---------- 数值:想调手感就改这里 ---------- */
const COUNT = 12;            // 一局钓几条鱼
const PEARLS = 4;            // 集齐几颗珍珠来一次鱼群
const AGAIN = 3, MAX_AGAIN = 4;  // 答错的题隔几道再出现、一局最多补几道
const SWING = 1.05, SWING_SPEED = 1; // 鱼钩左右摆多宽 (弧度)、多快
const AIM_MAX = 1.35;        // 用手指瞄准时最多能歪到多斜
const CAST_SPEED = 620;      // 钩线伸长的速度
const SLIP = .035;           // 停手时鱼每秒往回游多少 (占整条线的比例)。鱼永远不会跑掉
// 收线时鱼会挣扎:这时松手等一等就没事,硬摇线会越绷越紧,绷满就挣脱。住得越深的鱼挣扎越久
const TUG = [.7, .9, 1.1];   // 三层鱼每次挣扎几秒
const TUG_GRACE = .4;        // 刚开始挣扎的这几秒还不算硬摇,给孩子反应的时间
const TENSE = 1.1, RELAX = .35; // 挣扎时每摇一圈线绷紧多少 (满 1 就断)、平时每秒松开多少
const IDLE_ESCAPE = 5;       // 一直不摇,鱼游回原处后也会挣脱 (秒)
const MAX_ESCAPE = 2;        // 同一条鱼最多挣脱几次,之后它就累了,一定拉得上来
const RARE = .08;            // 答对以后,钩住的鱼变成稀有鱼的机会。钩住才现身,免得孩子为了它乱选答案
const ROD_FISH = [.15, .2, .25]; // 装着 1、2、3 级鱼竿时,答对后引来这根鱼竿专门的鱼的机会 (哪些鱼写在 art.js 的 rod / lv)
const STARS = [1, 5, 15], SILVER_STARS = [10, 50, 150]; // 图鉴里一种鱼钓到几条得一、二、三颗星
const REST_MATH = 1.8, REST_EN = 3, REST_ABS = 4, REST_MORE = 1.2, REST_MISSED = 5, REST_MAX = 15; // 鱼上船后停几秒自动出下一题:算式、要读的题 (英语、应用题)、去绝对值、解方程还有解没钓完、钓错过的题;英语还要等整句读完,最多等 REST_MAX
const BONUS_SECONDS = 10, BONUS_FISH = 16;
// ask(p) 出一道加法题,p 从 0 (第一题) 到 1 (最后一题),越往后数越大
const MODES = {
  easy: { ask: p => { const top = 13 + Math.round(5 * p); for (;;) { const a = 2 + rand(8), b = 2 + rand(8); if (a + b > 10 && a + b <= top) return [a, b]; } } },
  hard: { ask: p => { const n = 25 + Math.round(44 * p); for (;;) { const a = 11 + rand(n), b = 11 + rand(n); if (a % 10 + b % 10 >= 10 && a + b < 100) return [a, b]; } } },
  mul: { set: 'mul' }, div: { set: 'div' }, think: { set: 'think' }, // 乘法、除法、动脑筋:题库和塔防共用 (backend/cheng_chu.py)
  // 去绝对值四关 (backend/jue_dui_zhi.py)。abs2 同一道题连着钓三步;abs3 鱼停在数轴上,一道题要钓两条,所以只出 6 道
  abs1: { set: 'abs1', abs: true }, abs2: { set: 'abs2', abs: true, chains: [1, 2, 2, 3] }, abs3: { set: 'abs3', abs: true, count: 6 }, abs4: { set: 'abs4', abs: true },
  en: { pick: it => !it.ask },
  u7: { pick: it => it.id.startsWith('U7') },
};

const KIND_SHARE = { MUL: 5, DIV: 5 }; // 乘除法:直接背口诀的题多出几道;别的题型一份,试卷上错过的 (focus) 两份
const MATH_FONT = 'Verdana,Roboto,"DejaVu Sans","ZCOOL KuaiLe","PingFang SC",sans-serif'; // 绝对值的竖线和 0 在像素字体里看不清,换普通字体 (diao-yu.css 的 .dy-math 也是)
const rand = n => Math.floor(Math.random() * n);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const shuffle = a => { for (let i = a.length; i-- > 1;) { const j = rand(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };

let bank = null, sums = null, absBank = null, live = null; // 英语、乘除法、去绝对值的题库,拉一次就缓存

function create(host) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = {}, off = new AbortController();
  const on = (t, type, fn, opt) => t.addEventListener(type, fn, { signal: off.signal, ...opt });
  const root = el('div', { class: 'tf-root dy-root' });
  root.innerHTML = `
    <canvas class="tf-view" data-e="view"></canvas>
    <div class="tf-top" data-e="top" hidden><div>
      <div class="tf-stat dy-stat">🐟<span class="tf-num" data-e="count"></span></div>
      <div class="tf-stat dy-stat" data-e="pearls" role="img"></div></div><div>
      <button class="tf-btn" data-e="mute"></button><button class="tf-btn" data-e="home" aria-label="回到开头">🏠</button></div></div>
    <div class="dy-board" data-e="board" role="status" hidden><div class="tf-line" data-e="line"></div><div class="tf-sub" data-e="sub"></div><button class="tf-btn tf-gold" data-e="help">帮帮我</button></div>
    <button class="dy-crank" data-e="crank" hidden>
      <svg viewBox="0 0 200 200" aria-hidden="true">
        <circle cx="100" cy="100" r="93" class="dy-ring" data-e="ring"/><circle cx="100" cy="100" r="93" class="dy-got" data-e="got" pathLength="100" transform="rotate(-90 100 100)"/>
        <g data-e="wheel"><circle cx="100" cy="100" r="80" class="dy-wheel-rim" stroke="#1d2b45" stroke-width="6"/><circle cx="100" cy="100" r="66" class="dy-wheel-face"/>
          <g class="dy-wheel-spokes" stroke-width="12" stroke-linecap="round"><path d="M100 42V158M50 71L150 129M50 129L150 71"/></g>
          <circle cx="100" cy="36" r="20" fill="#ffd600" stroke="#1d2b45" stroke-width="6"/><circle cx="94" cy="30" r="5" fill="#fff"/></g>
        <circle cx="100" cy="100" r="46" class="dy-hub" stroke="#1d2b45" stroke-width="6"/></svg>
      <span data-e="act"></span></button>
    <div class="dy-turn" data-e="turn" hidden aria-hidden="true">👆</div>
    <div class="tf-cover" data-e="menu"><h1 class="tf-title">海底钓鱼</h1><div>
      <div class="tf-say" data-e="say">每条鱼都背着一个答案。瞄准对的那条，放下鱼钩，再摇手柄把它拉上船！</div>
      <div class="tf-choices" data-e="modes"><button class="tf-btn tf-green" data-mode="easy">加法<small class="tf-num">8+5</small></button><button class="tf-btn tf-gold" data-mode="hard">加法<small class="tf-num">28+15</small></button><button class="tf-btn tf-green" data-mode="mul">乘法<small class="tf-num">3×7</small></button><button class="tf-btn tf-gold" data-mode="div">除法<small class="tf-num">24÷8</small></button><button class="tf-btn tf-red" data-mode="think">乘除<small>动脑筋</small></button><button class="tf-btn tf-blue" data-abs>绝对值<small class="tf-num">|a-b|</small></button><button class="tf-btn tf-blue" data-mode="en">英语<small>句子填空</small></button><button class="tf-btn tf-red" data-mode="u7">英语<small>Unit 7 生日</small></button><button class="tf-btn dy-shop-btn" data-shop>🎣 鱼竿商城<small data-e="purse"></small></button><button class="tf-btn dy-book-btn" data-book>📖 图鉴</button><button class="tf-btn" data-e="quit">退出</button></div>
      <div class="tf-choices" data-e="stages" hidden><button class="tf-btn tf-green" data-mode="abs1">第 1 关<small>正还是负</small></button><button class="tf-btn tf-gold" data-mode="abs2">第 2 关<small>去掉绝对值</small></button><button class="tf-btn tf-blue" data-mode="abs3">第 3 关<small>解方程</small></button><button class="tf-btn tf-red" data-mode="abs4">第 4 关<small>有几个解</small></button><button class="tf-btn" data-abs>返回</button></div></div></div>
    <div class="tf-cover tf-end" data-e="end" hidden><h1 class="tf-title">满载而归！</h1><div><div class="dy-album" data-e="album"></div><div class="tf-say" data-e="etext"></div>
      <div class="tf-choices"><button class="tf-btn tf-green" data-e="again">再钓一次</button><button class="tf-btn dy-shop-btn" data-shop>🎣 鱼竿商城</button><button class="tf-btn dy-book-btn" data-book>📖 图鉴</button><button class="tf-btn" data-e="back">回到开头</button></div></div></div>
    <div class="dy-book" data-e="book" role="dialog" aria-label="图鉴" hidden><div class="dy-book-top"><b data-e="found"></b><button class="tf-btn tf-red" data-e="shut">关上</button></div><div class="dy-cards" data-e="cards"></div></div>`;
  root.querySelectorAll('[data-e]').forEach(e => { $[e.dataset.e] = e; });
  host.append(root);
  const g2 = $.view.getContext('2d');

  /* ---------- 声音 (静音开关和其他游戏共用) ---------- */
  const muted = () => window.Audio.isMuted();
  const SFX = {
    cast: () => { beep(700, .12, 'triangle', .1); setTimeout(() => beep(420, .16, 'triangle', .1), 90); }, splash: () => { beep(260, .1, 'triangle', .12); setTimeout(() => beep(180, .14, 'triangle', .1), 60); },
    bite: () => beep(330, .1, 'square', .06),
    click: () => beep(900 + 700 * g.got, .025, 'square', .035), // 收线的咔嗒声:鱼越近声音越高
    pull: () => [0, 130, 260].forEach((ms, i) => setTimeout(() => beep(i % 2 ? 330 : 440, .1, 'square', .06), ms)), // 鱼挣扎了,快松手
    strain: () => beep(240 + 520 * g.tense, .06, 'sawtooth', .04), // 硬摇时线绷紧的吱吱声,越紧越高
    calm: () => { beep(520, .08, 'triangle', .1); setTimeout(() => beep(780, .12, 'triangle', .1), 80); }, // 挣扎完了,可以摇了
    snap: () => { beep(1400, .04, 'square', .09); [620, 460, 320, 210].forEach((f, i) => setTimeout(() => beep(f, .1, 'triangle', .12), 60 + i * 80)); setTimeout(() => SFX.splash(), 420); }, // 挣脱
    hooked: () => { beep(330, .1, 'square', .06); setTimeout(() => beep(660, .14, 'triangle', .11), 90); }, // 跑掉的鱼又钩住了
    fresh: () => [784, 988, 1175, 1568].forEach((f, i) => setTimeout(() => beep(f, .14, 'triangle', .11), i * 90)), // 图鉴里多了一种鱼、多了一颗星
    rare: () => [660, 880, 1320, 990, 1320, 1760].forEach((f, i) => setTimeout(() => beep(f, .12, 'square', .05), i * 70)), // 稀有鱼现身
    rod: notes => notes.forEach((f, i) => setTimeout(() => beep(f, .16, f < 200 ? 'sawtooth' : 'triangle', .09), 250 + i * 80)), // 鱼竿的大招
    page: () => beep(500, .07, 'triangle', .1),
    pop: () => beep(620 + rand(300), .08, 'square', .05),
  };
  const clips = {}; let voice = null, sayNo = 0, saying = 0; // saying:正在读第几句 (0 是没在读),读完才出下一题
  const loadClip = id => clips[id] ||= fetch(`${VOICE}${id}.mp3`).then(r => { if (!r.ok) throw new Error('没有录音 ' + id); return r.arrayBuffer(); }).then(b => getCtx().decodeAudioData(b)).catch(e => { console.warn(e); delete clips[id]; return null; });
  function hush() { saying = 0; try { voice?.stop(); } catch {} voice = null; window.speechSynthesis?.cancel(); }
  async function say(id, text) {
    if (muted() || !getCtx()) return; hush(); const no = saying = ++sayNo, over = () => { if (saying === no) saying = 0; };
    const clip = await loadClip(id); if (off.signal.aborted || muted() || saying !== no) return; // 等录音时已经换题了,就不读了
    if (!clip) { try { const u = new SpeechSynthesisUtterance(text); u.lang = 'en-US'; u.rate = .85; u.onend = u.onerror = over; speechSynthesis.speak(u); } catch { over(); } return; }
    voice = getCtx().createBufferSource(); voice.buffer = clip; voice.connect(getCtx().destination); voice.onended = over; voice.start(getCtx().currentTime + .5); // 等"答对"的音效响完
  }

  /* ---------- 画面大小 ---------- */
  let W = 0, H = 0, S = 1, bg = null; const L = {}; // L:水面、鱼活动的范围、鱼竿尖
  function fit() {
    W = root.clientWidth || 1; H = root.clientHeight || 1; const dpr = Math.min(2, devicePixelRatio || 1);
    $.view.width = W * dpr; $.view.height = H * dpr; g2.setTransform(dpr, 0, 0, dpr, 0, 0); g2.imageSmoothingEnabled = false;
    const tall = H > W, low = H < 480; S = clamp(Math.min(W / 1000, H / 760), tall ? .62 : .52, 1.35);
    const crank = low ? 130 : clamp(Math.min(W, H) * .27, 150, 220), boardH = low ? 80 : tall ? 118 : 100, top = low ? 8 : 68;
    root.style.setProperty('--crank', crank + 'px'); root.style.setProperty('--board', boardH + 'px'); root.classList.toggle('dy-low', low); root.classList.toggle('dy-tall', tall);
    L.b = 2 * S; L.x0 = 8; L.x1 = tall ? W - 8 : W - crank - 28; // 横屏时手柄在右边,鱼不游到手柄底下
    L.sea = top + boardH + 46 * L.b * .92; L.rx = (L.x0 + L.x1) / 2; L.bx = L.rx - ROD.x * L.b; L.by = L.sea - 44 * L.b; L.ry = L.by + ROD.y * L.b;
    L.top = L.sea + 14 * S; L.floor = tall ? H - crank - 26 : H - 40; L.rest = L.sea - L.ry + 10 * S;
    bg = scenery(W, H, L.sea); L.ax = tall ? L.floor - 24 : L.floor + 6; /* 竖屏时数轴下面就是手柄,数字要露全 */ for (const f of g.fish) if (f.lane != null) { f.y = laneY(f); if (f.spot != null) f.x = spotX(f.spot); }
  }
  // 去绝对值:海底有一条数轴 (L.ax 是它的高度),鱼活动的地方要让出一点。解方程时船停在 q.it.center,一格宽 unit()
  const hasAxis = q => !!q?.it && (q.it.center != null || !!q.it.marks?.length);
  const unit = () => Math.min((L.x1 - L.x0) / 2 - 22, 1.5 * (laneY({ lane: 2 }) - L.ry)) / 6;
  const spotX = v => L.rx + (v - g.q.it.center) * unit();
  const laneY = f => { const h = ((hasAxis(g.q) ? L.ax - 12 : L.floor) - L.top) / 3; return L.top + h * f.lane + h * .5 + 10 * S; };
  const pxOf = () => 3.1 * S;
  const lenOf = f => FISH[f.kind].w * pxOf();

  /* ---------- 状态 ---------- */
  // state: menu 菜单 → aim 瞄准 → cast 下钩 → bite 咬钩 (等后端判题) → reel 收线 → land 上船 → done 看解析,歇几秒自动往下 → (bonus 鱼群) → aim …… → end
  //        收线时鱼挣脱了 → back → aim,再钩一次 (不重新判题)
  //        钩错了或钩空了 → back 空钩收回来 → aim
  const g = { state: 'menu', mode: 'easy', queue: [], at: 0, extra: 0, q: null, fish: [], bits: [], caught: [], pearls: 0, combo: 0, wrongs: new Map(), a: 0, len: 0, target: null, hooked: null, swing: 0, manual: false, pick: null, time: 0, t: 0, got: 0, spin: 0, idle: 0, fresh: new Set(), unsaved: 0, pull: 0, tug: 0, tugT: 0, tense: 0 };

  /* ---------- 鱼竿 ---------- */
  const rod = { kind: 'wood', level: 1, speed: 1 }, fx = Rods.fx(calm); // 正在用的鱼竿。连不上服务器就先用木头竿
  function useRod(shop) {
    const kind = Rods.RODS[shop.equipped] ? shop.equipped : 'wood', level = shop.levels[kind] || 1, look = Rods.RODS[kind]; Object.assign(rod, { kind, level, speed: shop.rods[kind].speed + (level - 1) * shop.level_speed }); $.purse.textContent = `💰${shop.coins} 💎${shop.gems}`;
    for (const [name, c] of [['--rod', look.c], ['--rod-hi', look.hi], ['--rod-lo', look.lo]]) root.style.setProperty(name, c);
  }
  const loadRod = () => Api.getRodShop().then(r => { if (!off.signal.aborted) useRod(r); }).catch(e => console.error('getRodShop', e));
  const scene = (rock = 0) => { const f = g.hooked; return { rod: rod.kind, lv: rod.level, S, t: g.time, state: g.state, top: [L.rx, L.ry + rock], hook: tip(), fish: f && (g.state === 'reel' || g.state === 'bite') ? { x: f.x, y: f.y, r: lenOf(f) * .55 } : null, W, H, sea: L.sea, red: g.state === 'reel' ? g.tense : 0, shake: g.state === 'reel' ? Math.sin(g.time * 40) * (g.tug ? 3 : 1) : 0 }; };
  const shop = window.DiaoYuRodShop.create(root, { on, calm, sfx: { page: () => SFX.page(), levelUp: () => window.Audio.levelUp() }, onChange: useRod, onClose: () => root.querySelector('.tf-cover:not([hidden]) [data-shop]')?.focus() });
  const plate = window.DiaoYuPlate.create(root, { on, calm, page: () => SFX.page(), stars: (k, n) => stars(k, n), rodName: k => Rods.RODS[k].name }); // 图鉴里点一种鱼,看它的资料
  async function openShop() { window.Audio.unlock(); if (!await shop.open() && !off.signal.aborted) pop(W / 2, H * .5, '连不上服务器，等一下再试'); }

  /* ---------- 题目 ---------- */
  function deal(mode) {
    const M = MODES[mode]; if (M.ask) return Array.from({ length: COUNT }, (_, i) => mathQuestion(M.ask(i / (COUNT - 1))));
    if (M.chains) return M.chains.reduce((out, level) => { const ids = [...new Set(absBank.filter(it => it.sets.includes(M.set) && it.level === level).map(it => it.chain))].filter(c => !out.includes(c)); return [...out, ids[rand(ids.length)]]; }, []).flatMap(c => absBank.filter(it => it.chain === c)).map(itemQuestion);
    if (M.set) return dealSums(M.set, M.abs ? absBank : sums, M.count || COUNT);
    const all = shuffle(bank.filter(it => !it.chunks.length && M.pick(it))), focus = all.filter(it => mode === 'u7' && it.focus).slice(0, COUNT / 2); // Unit 7:一半是练习卷上错过的考点
    return shuffle([...focus, ...all.filter(it => !focus.includes(it)).slice(0, COUNT - focus.length)]).map(itemQuestion);
  }
  const itemQuestion = it => ({ it, id: it.id, line: it.sentence, choices: it.choices, clue: it.clue, why: it.why });
  function dealSums(set, pool, count) { // 乘除法、去绝对值:从 1 级到 3 级,每级一样多;每次挑出得最少的题型
    const used = {}, share = it => KIND_SHARE[it.kind] || (it.focus ? 2 : 1), out = [];
    for (let i = 0; i < count; i++) {
      const level = 1 + Math.floor(i * 3 / count), all = shuffle(pool.filter(it => it.sets.includes(set) && it.level === level && !out.includes(it))), rank = {};
      for (const it of all) rank[it.kind] ??= ((used[it.kind] || 0) + Math.random()) / share(it);
      const it = all.reduce((x, y) => rank[y.kind] < rank[x.kind] ? y : x); used[it.kind] = (used[it.kind] || 0) + 1; out.push(it);
    }
    return out.map(itemQuestion);
  }
  const isSum = q => !!q.it?.sets, isAbs = q => !!q.it?.sets?.[0].startsWith('abs'), many = q => q.it?.need > 1, left = q => many(q) && q.got.length < q.it.need, // left:解方程还有解没钓上来
     isEn = q => !!q.it && !isSum(q), onlyNumbers = q => !q.it || (isSum(q) && /^[^一-鿿⭐]+$/.test(q.line)); // 乘除法题、英语题、只有数字和符号的题
  function mathQuestion([a, b]) {
    const sum = a + b, side = Math.random() < .5 ? 1 : -1, a1 = a % 10, b1 = b % 10; // 忘了进位 (差 10) 是最常见的错
    const small = a < 10 && b < 10, big = Math.max(a, b), few = Math.min(a, b), lack = 10 - big; // 凑十:从小的数里拿几个给大的数
    return { a, b, id: `${a}+${b}`, line: `${a} + ${b} = {}`, choices: [sum, sum + side, sum > 20 ? sum - 10 : sum - side].map(String),
      clue: small ? `先从 ${few} 里拿 ${lack} 个，和 ${big} 凑成 10` : `先算个位 ${a1} + ${b1}，满 10 就进 1`,
      why: small ? `${big} 加 ${lack} 凑成 10，再加 ${few - lack}，是 ${sum}` : `个位 ${a1} + ${b1} = ${a1 + b1}，进 1；十位再加上这个 1，是 ${sum}` };
  }
  const whole = (q, text) => (isEn(q) ? q.line.replace(/ *\([^)]*\)|\[\[|\]\]/g, '') : q.line).replace('{}', text); // 填好答案的整句
  async function judge(q, text) {
    const ms = Math.round(performance.now() - q.since);
    if (isAbs(q)) return Api.submitAbsAnswer({ item_id: q.it.id, user_answer: text, elapsed_ms: ms, used_hint: q.helped, current_combo: g.combo });
    if (isSum(q)) return Api.submitChengChuAnswer({ item_id: q.it.id, user_answer: text, elapsed_ms: ms, used_hint: q.helped, current_combo: g.combo });
    if (q.it?.ask) return Api.submitTaFangAnswer({ item_id: q.it.id, user_answer: text, helped: q.helped, elapsed_ms: ms, mode: 'diaoyu' });
    if (q.it) return Api.submitGrammarAnswer({ item_id: q.it.id, user_answer: text, mode: 'diaoyu', pred_misses: 0, cat_misses: q.helped ? 1 : 0, elapsed_ms: ms });
    return Api.submitAnswer({ a: q.a, b: q.b, user_answer: +text, elapsed_ms: ms, used_hint: q.helped, current_combo: g.combo });
  }

  function start(mode) {
    Object.assign(g, { mode, queue: deal(mode), at: -1, extra: 0, fish: [], bits: [], caught: [], pearls: 0, gems: 0, lost: [0, 0], combo: 0, wrongs: new Map(), swing: 0, fresh: new Set() }); fx.clear();
    $.menu.hidden = $.end.hidden = true; $.top.hidden = $.board.hidden = $.crank.hidden = false; next();
  }
  function next() {
    if (++g.at >= g.queue.length) { finish(); return; }
    const q = g.q = { ...g.queue[g.at], misses: 0, helped: false, note: '', got: [], since: performance.now() };
    if (isEn(q) && !muted()) loadClip(q.id);
    const kinds = [0, 1, 2].map(d => shuffle(Object.keys(FISH).filter(k => FISH[k].turns && !FISH[k].rare && !FISH[k].rod && FISH[k].depth === d))[0]);
    if (q.it?.center != null) onAxis(q, kinds); else shuffle([...q.choices]).forEach((text, lane) => { // 三条鱼住三层,从两边游进来
      const dir = Math.random() < .5 ? 1 : -1, f = { kind: kinds[lane], text, lane, dir, v: (26 + rand(16)) * (1 - lane * .12), ph: Math.random() * 6, rot: 0 };
      const w = lenOf(f); f.x = dir > 0 ? L.x0 - w * .6 : L.x1 + w * .6; f.y = laneY(f); f.enter = L.x0 + (L.x1 - L.x0) * (.25 + Math.random() * .5); g.fish.push(f);
    });
    g.hooked = g.target = g.pick = null; g.len = L.rest; set('aim');
  }
  function onAxis(q, kinds) { // 解方程:每条鱼停在数轴上自己的那一格。挑一种住法,让同一层的鱼不挤在一起、从船上看过去也不重叠
    const at = shuffle([...q.choices]).map(Number), w = kinds.map(kind => lenOf({ kind })), y = [0, 1, 2].map(lane => laneY({ lane })); let best = null, most = -1e9;
    for (let n = 0; n < 3 ** at.length; n++) {
      const lanes = at.map((_, i) => Math.floor(n / 3 ** i) % 3), a = at.map((v, i) => angleTo(spotX(v), y[lanes[i]])); let score = 9;
      for (let i = 0; i < at.length; i++) { score = Math.min(score, (SWING - .06 - Math.abs(a[i])) * 4); for (let j = 0; j < i; j++) { score = Math.min(score, Math.abs(a[i] - a[j])); if (lanes[i] === lanes[j]) score = Math.min(score, (Math.abs(at[i] - at[j]) * unit() - w[lanes[i]] - 12) / 200); } }
      if (score > most) { most = score; best = lanes; }
    }
    at.forEach((spot, i) => { const f = { kind: kinds[best[i]], text: String(spot), spot, lane: best[i], dir: spot < q.it.center ? 1 : -1, v: 30, ph: Math.random() * 6, rot: 0 }, half = lenOf(f) * .6; f.x = f.dir > 0 ? L.x0 - half : L.x1 + half; f.y = laneY(f); f.enter = spotX(spot); g.fish.push(f); });
  }
  function set(state) { g.state = state; g.t = 0; if (state !== 'reel') { g.tug = g.tense = 0; $.ring.style.stroke = ''; } ui(); }

  /* ---------- 瞄准和下钩 ---------- */
  const tip = (len = g.len) => [L.rx + Math.sin(g.a) * len, L.ry + Math.cos(g.a) * len];
  const angleTo = (x, y) => Math.atan2(x - L.rx, y - L.ry);
  const inside = f => f.x > L.x0 && f.x < L.x1;
  function aimed() { // 手指点着的鱼;没点着鱼就是钩线扫到的鱼 (有好几条时取最正的那条)
    if (g.manual && g.pick) return inside(g.pick) ? g.pick : null;
    let best = null, least = 9; for (const f of g.fish) { if (f.flee || f.lane == null || !inside(f)) continue; const d = Math.hypot(f.x - L.rx, f.y - L.ry), miss = Math.abs(g.a - angleTo(f.x, f.y)), half = Math.atan(lenOf(f) * .5 / d) + .03; if (miss < half && miss < least) { least = miss; best = f; } } return best;
  }
  function touched(x, y) { // 手指点在哪条鱼上:先看答案牌,再看鱼身 (大一圈,好点)。鱼排在一条线上时也不会钩错
    const near = (hit, cy) => g.fish.filter(f => f.lane != null && !f.flee && f.text && hit(f)).sort((a, b) => Math.hypot(a.x - x, cy(a) - y) - Math.hypot(b.x - x, cy(b) - y))[0] || null, pad = 10;
    return near(f => { const b = signBox(f); return Math.abs(x - b.x) <= b.w / 2 + 3 && y >= b.y - b.h - 3 && y <= b.y + 3; }, f => signBox(f).y) || near(f => Math.abs(x - f.x) <= lenOf(f) / 2 + pad && Math.abs(y - f.y - bobOf(f)) <= FISH[f.kind].h * pxOf() / 2 + pad, f => f.y);
  }
  function cast() { if (g.state !== 'aim') return; g.target = aimed(); g.manual = false; g.pick = null; SFX.cast(); set('cast'); }
  async function bite(f) {
    const q = g.q; g.hooked = f; f.home = f.lane; f.lane = null; splash(...tip(), 6); fx.burst(scene(), ...tip(), 14); if (f.loose) { SFX.hooked(); reelIn(f); return; } // 挣脱过的鱼早就答对了,不再判题
    SFX.bite(); set('bite'); let r;
    try { r = await judge(q, f.text); } catch (e) { console.error('判题失败', e); if (off.signal.aborted || g.q !== q) return; q.note = '连不上服务器，再钓一次试试'; letGo(f, false); return; }
    if (off.signal.aborted || g.q !== q) return;
    if (r.correct) {
      g.combo = r.new_combo ?? g.combo + 1; q.coins = (many(q) && q.coins || 0) + (r.coins_earned || 0); if (!many(q)) finished(q, f.text);
      const rare = Math.random() < RARE && shuffle(Object.keys(FISH).filter(k => FISH[k].rare && FISH[k].depth === FISH[f.kind].depth))[0], lured = Math.random() < ROD_FISH[rod.level - 1] && shuffle(Object.keys(FISH).filter(k => FISH[k].rod === rod.kind && FISH[k].lv <= rod.level))[0];
      if (rare || lured) { f.kind = rare || lured; SFX.rare(); splash(f.x, f.y, 24); }
      window.Audio.combo(Math.min(8, g.combo)); reelIn(f); return;
    }
    g.lost[0] += r.coins_lost || 0; g.lost[1] += r.gems_lost || 0; g.combo = 0; q.misses++; q.helped = true; q.note = `不是 ${f.text}。${q.clue}`; g.wrongs.set(q.id, { q, times: (g.wrongs.get(q.id)?.times || 0) + 1 }); window.Audio.wrong(); letGo(f, true);
  }
  function finished(q, text) { q.done = text; const w = g.wrongs.get(q.id); if (w) w.answer = text; } // 这道题答完了
  const wow = k => FISH[k].rare ? `哇！稀有的${FISH[k].name}！` : FISH[k].ancient ? `哇！远古的${FISH[k].name}！` : FISH[k].rod ? `${Rods.RODS[FISH[k].rod].name}引来了${FISH[k].name}！` : '钩到啦！';
  function reelIn(f) { Object.assign(g, { full: g.len, got: 0, spin: 0, idle: 0, pull: 1, tug: 0, tense: 0 }); pop(f.x, f.y, f.loose ? '又钩住啦！' : wow(f.kind)); set('reel'); }
  function escape(f) { // 挣脱:鱼游回自己那一层,再钩一次就行。不扣东西,也不用再答题
    f.loose = (f.loose || 0) + 1; g.q.note = '它挣脱了！再钩住它，它挣扎的时候要松手'; SFX.snap(); splash(f.x, f.y, 18); pop(f.x, f.y, '挣脱了！'); try { navigator.vibrate?.(80); } catch {}
    if (!many(g.q)) for (const o of g.fish) if (o !== f) { o.flee = true; o.dir = o.x < L.rx ? -1 : 1; } // 别的鱼吓跑了,只剩它
    g.hooked = g.target = null; f.hung = false; f.rot = 0; f.lane = f.home; f.dir = f.x < (L.x0 + L.x1) / 2 ? 1 : -1; f.enter = f.spot != null ? undefined : L.x0 + (L.x1 - L.x0) * (f.dir > 0 ? .75 : .25); set('back');
  }
  function letGo(f, wrong) { // 钩错的鱼甩掉钩子游走;连不上服务器时鱼留下来
    g.hooked = null; f.rot = 0; if (wrong) { f.flee = true; f.no = true; f.dir = f.x < (L.x0 + L.x1) / 2 ? -1 : 1; } else f.lane = nearestLane(f.y); set('back');
  }
  const nearestLane = y => clamp(Math.floor((y - L.top) / ((L.floor - L.top) / 3)), 0, 2);

  /* ---------- 摇手柄收线 ---------- */
  function crank(turn) { // turn:转了几圈 (哪个方向都算)
    if (g.state !== 'reel') return; const f = g.hooked, before = Math.floor(g.spin * 12); g.spin += turn; g.idle = 0; const tick = Math.floor(g.spin * 12) !== before;
    if (g.tug > 0 && g.tugT > TUG_GRACE) { // 鱼在挣扎还硬摇:收不了线,只会越绷越紧
      const tired = (f.loose || 0) >= MAX_ESCAPE; g.tense = Math.min(tired ? .9 : 1, g.tense + turn * TENSE / (1 + (f.loose || 0))); if (tick) SFX.strain(); if (g.tense >= 1) escape(f); return;
    }
    g.got = Math.min(1, g.got + turn * rod.speed / FISH[f.kind].turns); if (tick) { SFX.click(); try { navigator.vibrate?.(6); } catch {} }
    if (g.got >= 1) { splash(L.rx, L.sea, 26); SFX.splash(); fx.burst(scene(), L.rx, L.sea, 40); f.from = [f.x, f.y]; set('land'); }
  }
  function landed() {
    const f = g.hooked, q = g.q; g.fish = g.fish.filter(o => o !== f); if (many(q)) { q.got.push(f.text); if (!left(q)) finished(q, [...q.got].sort((x, y) => x - y).join(' 或 ')); }
    if (!left(q)) for (const o of g.fish) { o.flee = true; o.dir = o.x < L.rx ? -1 : 1; } g.hooked = null; g.len = L.rest;
    g.caught.push(f.kind); keep(f.kind); g.pearls++; window.Audio.correct(); pop(L.rx, L.ry - 6 * S, FISH[f.kind].name + '！'); if (isEn(q)) say(q.id, whole(q, q.done));
    fx.burst(scene(), L.bx + 34 * L.b, L.by + 20 * L.b, 30); if (fx.big(scene())) SFX.rod(Rods.RODS[rod.kind].sound);
    if (!left(q) && q.misses && g.extra < MAX_AGAIN) { let to = Math.min(g.at + 1 + AGAIN, g.queue.length); while (g.queue[to]?.it?.step > 1 && !g.queue[to].again) to++; // 别插到连着的三步中间
      g.extra++; g.queue.splice(to, 0, { ...g.queue[g.at], again: true }); } // 错过的题过一会儿再来
    set('done');
  }

  /* ---------- 图鉴:钓到过的鱼都记在后端 ---------- */
  const stars = (kind, n) => (kind === 'silver' ? SILVER_STARS : STARS).filter(s => n >= s).length;
  async function keep(kind, count = 1) { // 记进图鉴。没连上就算了,不打断钓鱼
    let r; try { r = await Api.catchFish(kind, count); } catch (e) { console.error('图鉴没记上', e); return; }
    if (off.signal.aborted) return; if (r.gems_earned) { g.gems += r.gems_earned; if (g.state !== 'menu') pop(L.rx, L.sea + 34 * S, `+${r.gems_earned} 💎`); } const up = stars(kind, r.count) > stars(kind, r.count - count);
    if (r.is_new) g.fresh.add(kind); if (!r.is_new && !up) return;
    setTimeout(() => { if (off.signal.aborted || g.state === 'menu') return; SFX.fresh(); pop(W / 2, H * .45, r.is_new ? `📖 新的鱼：${FISH[kind].name}！` : `${FISH[kind].name} ${'⭐'.repeat(stars(kind, r.count))}`); }, 500); // 等"答对"的音效先响
  }
  function keepSilver() { if (g.unsaved) keep('silver', g.unsaved); g.unsaved = 0; } // 鱼群捞完一起记
  async function openBook() {
    let caught; SFX.page(); try { ({ caught } = await Api.getFishAlbum()); } catch (e) { console.error('getFishAlbum', e); }
    if (off.signal.aborted || (g.state !== 'menu' && g.state !== 'end')) return; const kinds = Object.keys(FISH), n = kinds.filter(k => caught?.[k]).length;
    $.found.textContent = !caught ? '连不上服务器，等一下再看' : n === kinds.length ? '🎉 全部集齐！' : `图鉴 ${n}/${kinds.length}`;
    const group = k => FISH[k].ancient ? 3 : FISH[k].rod ? 2 : FISH[k].rare ? 1 : 0;
    const order = [0, 1, 2, 3].flatMap(i => kinds.filter(k => group(k) === i)), show = k => plate.open(k, { order, caught, from: now => $.cards.querySelector(`[data-kind=${now}]`)?.focus() });
    $.cards.replaceChildren(...(caught ? ['海里的鱼', '稀有的鱼', '鱼竿引来的鱼', '远古的鱼'] : []).flatMap((title, i) => { const of = kinds.filter(k => group(k) === i); return [el('h2', { class: 'dy-shelf' }, `${title} ${of.filter(k => caught[k]).length}/${of.length}`), ...of.map(k => card(k, caught[k] || 0, show))]; }));
    $.book.hidden = false; $.book.scrollTop = 0; $.shut.focus();
  }
  function card(k, c, show) { // 图鉴里的一格,点了看资料。没钓到的是黑影,要用鱼竿的写明哪根、几级
    const F = FISH[k], s = stars(k, c), hint = F.rod ? [Rods.RODS[F.rod].name, el('i', null, '⭐'.repeat(F.lv))] : F.rare ? '稀有' : '还没钓到';
    return el('button', { type: 'button', 'data-kind': k, onclick: () => show(k), class: 'dy-card' + (c ? '' : ' dy-unseen') + (F.rare ? ' dy-rare' : F.ancient ? ' dy-ancient' : '') }, [picture(k, 1.7), el('span', null, c ? F.name : '？？？'), el('small', null, c ? `${'⭐'.repeat(s)}${'☆'.repeat(3 - s)} ×${c}` : hint)]);
  }
  function shutBook() { plate.close(); $.book.hidden = true; root.querySelector('.tf-cover:not([hidden]) [data-book]')?.focus(); }
  function picture(kind, k) { const c = document.createElement('canvas'), s = sprite(kind)[0]; c.width = s.width; c.height = s.height; c.getContext('2d').drawImage(s, 0, 0); c.style.width = s.width * k + 'px'; return c; }

  /* ---------- 四颗珍珠:鱼群来了,点到就捞上来 ---------- */
  function bonus() {
    g.pearls = 0; g.netted = g.unsaved = 0; g.fish = Array.from({ length: BONUS_FISH }, (_, i) => { const dir = i % 2 ? 1 : -1; return { kind: 'silver', school: true, dir, v: 90 + rand(80), ph: Math.random() * 6, rot: 0, x: dir > 0 ? L.x0 - rand(W * .6) : L.x1 + rand(W * .6), y: L.top + 14 * S + Math.random() * (L.floor - L.top - 30 * S) }; }); window.Audio.levelUp(); set('bonus');
  }
  function net(x, y) {
    let best = null, least = 46; for (const f of g.fish) if (f.school) { const d = Math.hypot(f.x - x, f.y - y); if (d < least) { least = d; best = f; } } if (!best) return;
    g.fish = g.fish.filter(f => f !== best); g.netted++; g.unsaved++; g.caught.push('silver'); splash(best.x, best.y, 10); pop(best.x, best.y, '+1'); SFX.pop(); ui(); if (!g.fish.some(f => f.school)) g.t = Math.max(g.t, BONUS_SECONDS - .8);
  }
  function go() { // 手柄中间的大按钮
    if (g.state === 'aim') { if (g.t > .4) cast(); } // 刚换题时的那一下多半是想点"真棒",不算下钩
    else if (g.state === 'done') { hush(); if (left(g.q)) { g.q.since = performance.now(); g.q.note = '还有解没钓上来，再找找！'; set('aim'); } else g.pearls >= PEARLS ? bonus() : next(); }
  }

  function rested() { // 鱼上船后歇够了没有
    const q = g.q, least = left(q) ? REST_MORE : q.misses ? REST_MISSED : isAbs(q) ? REST_ABS : onlyNumbers(q) ? REST_MATH : REST_EN; return g.t > least && (!saying || g.t > REST_MAX);
  }

  function finish() {
    g.q = null; g.fish = []; hush(); window.Audio.levelUp(); $.end.hidden = false; $.top.hidden = $.board.hidden = $.crank.hidden = true; set('end');
    const n = {}; g.caught.forEach(k => { n[k] = (n[k] || 0) + 1; });
    $.album.replaceChildren(...Object.keys(FISH).filter(k => n[k]).map(k => el('div', { class: g.fresh.has(k) ? 'dy-new' : '' }, [picture(k, 1.5), el('span', null, `${FISH[k].name} ×${n[k]}`)])));
    const again = [...g.wrongs.values()].filter(w => w.answer).sort((x, y) => y.times - x.times).slice(0, 3);
    $.etext.classList.toggle('dy-formula', !!MODES[g.mode].abs); $.etext.textContent = `你钓到了 ${g.caught.length} 条鱼！` + (g.gems ? `得到 ${g.gems} 颗宝石 💎` : '') + (g.lost.some(Boolean) ? `\n选错扣了 ${g.lost[0]} 金币、${g.lost[1]} 宝石` : '') + (again.length ? '\n再看看：' + again.map(w => whole(w.q, w.answer) + (w.q.line.includes('[[') ? `（${w.answer}）` : '')).join('\n') : ''); $.again.focus();
  }
  function menu() { hush(); fx.clear(); loadRod(); keepSilver(); g.q = null; g.fish = []; g.hooked = null; $.end.hidden = true; $.menu.hidden = false; $.top.hidden = $.board.hidden = $.crank.hidden = true; for (let i = 0; i < 5; i++) { const kind = ['clown', 'turtle', 'shark', 'tang', 'ray'][i]; g.fish.push({ kind, dir: i % 2 ? 1 : -1, v: 30 + i * 5, ph: i, rot: 0, demo: true, x: W * (.15 + i * .18), y: L.top + (L.floor - L.top) * (.12 + i * .2) }); } set('menu'); }

  /* ---------- 文字和按钮 ---------- */
  function ui() {
    $.mute.textContent = muted() ? '🔇' : '🔊'; $.mute.setAttribute('aria-label', muted() ? '打开声音' : '静音'); if (g.state === 'menu' || g.state === 'end') { $.turn.hidden = true; return; }
    $.count.textContent = `${Math.min(g.at + 1, g.queue.length)}/${g.queue.length}`; $.pearls.setAttribute('aria-label', `珍珠 ${g.pearls} 颗`);
    $.pearls.replaceChildren(...Array.from({ length: PEARLS }, (_, i) => el('i', { class: 'dy-pearl' + (i < g.pearls ? ' dy-on' : '') })));
    const label = { aim: '下钩！', cast: '……', bite: '……', back: '……', reel: g.tug > 0 ? '松手！' : '摇！', land: '上来啦', done: g.q && left(g.q) ? '还有！' : g.pearls >= PEARLS ? '鱼群！' : '真棒！', bonus: '点鱼！' }[g.state];
    if ($.act.textContent !== label) $.act.textContent = label; $.crank.dataset.state = g.state === 'reel' && g.tug > 0 ? 'tug' : g.state; $.crank.setAttribute('aria-label', g.state === 'reel' && !(g.tug > 0) ? '摇手柄收线' : label);
    $.turn.hidden = !(g.state === 'reel' && g.spin < 1); board();
  }
  function board() {
    const q = g.q; $.board.classList.toggle('dy-math', !!q && isAbs(q)); $.help.hidden = !q || q.helped || q.done || g.state !== 'aim'; $.board.classList.toggle('dy-ok', !!q?.done);
    if (g.state === 'bonus') { $.line.textContent = '四颗珍珠！鱼群来啦'; $.sub.textContent = `快点小银鱼！捞到 ${g.netted} 条`; return; }
    if (!q) return; const key = q.line.includes('[['), mark = !key || q.id.startsWith('U7W') || q.helped || q.done; // 读关键句:要提示或答对了才标出线索
    $.line.classList.toggle('tf-num', onlyNumbers(q) && !isAbs(q)); $.line.classList.toggle('tf-stars-line', isSum(q) && q.it.kind.startsWith('STAR')); $.board.classList.toggle('dy-long', q.line.length > (isSum(q) ? 24 : 44));
    $.line.replaceChildren(...q.line.split(/(\{\}|\[\[.+?\]\])/).filter(Boolean).map(t => t === '{}' ? el('span', { class: 'tf-gap' }, q.done || (q.got.length ? q.got.join(' 或 ') + ' 或 ?' : '?')) : t.startsWith('[[') ? (mark ? el('span', { class: 'tf-key' }, t.slice(2, -2)) : t.slice(2, -2)) : isAbs(q) ? el('span', null, t.split(/(?<==|，) ?/).map(part => el('span', { class: 'dy-part' }, part))) : t)); // 算式只在等号、逗号后面折行
    const idle = q.it?.ask || (q.again ? '这道题又来啦，这次钓对它！' : '哪条鱼背着对的答案？瞄准它！');
    $.sub.textContent = g.state === 'reel' ? (g.tug > 0 ? '它在挣扎！快松手，等一等' : '转动手柄，把鱼拉上来！') : g.state === 'done' ? left(q) ? '钓到一个解！还有别的解吗？' : (key || (q.it?.ask && !q.line.includes('{}')) ? q.done + '。' : '') + q.why + (q.coins ? `。金币 +${q.coins}` : '') : q.note ? q.note : q.helped ? (q.it?.ask ? q.it.ask + ' ' : '') + q.clue : idle;
  }
  function pop(x, y, text) { const e = el('div', { class: 'tf-pop' }, text); const half = Math.min(W / 2, 20 + text.length * 10); e.style.left = clamp(x, half, W - half) + 'px'; // 靠边时字也要露全
     e.style.top = y + 'px'; e.style.transform = 'translate(-50%,-50%)'; root.append(e); setTimeout(() => e.remove(), 900); }
  function splash(x, y, n) { if (calm) n = Math.ceil(n / 3); for (let i = 0; i < n; i++) g.bits.push({ x, y, vx: (Math.random() - .5) * 220 * S, vy: -Math.random() * 240 * S, t: .5 + Math.random() * .4 }); }

  /* ---------- 每一帧 ---------- */
  function step(dt) {
    g.time += dt; g.t += dt; if (g.state !== 'menu' && g.state !== 'end') fx.step(dt, scene()); const st = g.state, aiming = st === 'aim';
    if (aiming) {
      const t = aimed(); if (t !== g.target) { g.target = t; }
      if (g.manual && g.pick) g.a = clamp(angleTo(g.pick.x, g.pick.y), -AIM_MAX, AIM_MAX); // 按着不放时,钩线跟着那条鱼
      if (!g.manual) { g.swing += dt * SWING_SPEED * (t ? .4 : 1); g.a = Math.sin(g.swing) * SWING; } // 扫到鱼时摆得慢一点,好按
    } else if (st === 'cast') {
      const t = g.target; if (t) { const w = angleTo(t.x, t.y); g.a += (w - g.a) * Math.min(1, dt * 14); }
      g.len += CAST_SPEED * S * dt; const [x, y] = tip(), end = t ? Math.hypot(t.x - L.rx, t.y - L.ry) - 6 * S : 1e9;
      if (g.len >= end) { g.len = end; g.a = angleTo(t.x, t.y); bite(t); } else if (y > L.floor + 16 * S || x < L.x0 || x > L.x1) { g.q.note = g.q.note || '钩空啦！等鱼亮起来再下钩'; set('back'); }
    } else if (st === 'back') { g.len -= CAST_SPEED * 1.5 * S * dt; if (g.len <= L.rest) { g.len = L.rest; g.target = null; g.swing = Math.asin(clamp(g.a / SWING, -1, 1)); set('aim'); } }
    else if (st === 'reel') {
      g.idle += dt; const f = g.hooked;
      if (g.tug > 0) { g.tugT += dt; if ((g.tug -= dt) <= 0) { g.tug = 0; g.pull = 1.5 + Math.random() * 1.2 + (f.loose || 0); SFX.calm(); ui(); } } // 挣扎时松着手,鱼不会往回游
      else {
        g.tense = Math.max(0, g.tense - RELAX * dt); if (g.idle > .35) g.got = Math.max(0, g.got - SLIP * dt * (g.idle > 1.5 ? 4 : 1));
        if (g.spin >= 1 && (g.pull -= dt) < 0) { g.tug = TUG[FISH[f.kind].depth]; g.tugT = 0; SFX.pull(); try { navigator.vibrate?.(60); } catch {} ui(); } // 摇满一圈以后,鱼隔一会儿挣扎一次
        else if (g.spin >= 1 && !g.got && g.idle > IDLE_ESCAPE && (f.loose || 0) < MAX_ESCAPE) { escape(f); return; }
      }
      $.ring.style.stroke = g.tense > .02 ? `rgb(${29 + 200 * g.tense},${43 + 10 * g.tense},${69 - 16 * g.tense})` : ''; const want = g.full + (L.rest - g.full) * g.got; g.len += (want - g.len) * Math.min(1, dt * 12); $.got.style.strokeDashoffset = 100 - g.got * 100; if (!$.turn.hidden && g.spin >= 1) $.turn.hidden = true;
      if (Math.random() < dt * 8) g.bits.push({ x: g.hooked.x, y: g.hooked.y, vx: 0, vy: -50 * S, t: 1.2, bubble: true });
    } else if (st === 'land' && g.t > .7) landed(); else if (st === 'done' && rested()) go(); // 不用点,自动接着钓;想快一点也可以点手柄
    else if (st === 'bonus' && g.t > BONUS_SECONDS) { keepSilver(); g.fish.forEach(f => { f.flee = true; f.school = false; }); g.at + 1 >= g.queue.length ? finish() : next(); }
    for (const f of g.fish) {
      f.ph += dt * 5; if (f === g.hooked) { hang(f); continue; }
      if (f.flee) { f.v = Math.min(420, f.v + dt * 700); f.x += f.dir * f.v * S * dt; f.gone = f.x < -lenOf(f) || f.x > W + lenOf(f); continue; }
      const slow = st === 'cast' ? (f === g.target ? 0 : .3) : 1, w = lenOf(f) * .5; if (f.spot == null || f.enter != null) f.x += f.dir * f.v * S * dt * slow * (f.enter != null ? f.spot != null ? 11 : 5 : 1);
      if (f.enter != null) { if (f.loose) f.y += (laneY(f) - f.y) * Math.min(1, dt * 3); if ((f.x - f.enter) * f.dir > 0) delete f.enter; continue; }
      if (f.lane != null) f.y += (laneY(f) - f.y) * Math.min(1, dt * 3); // 挣脱的鱼游回自己那一层
      if (f.school || f.demo) { const edge = f.demo ? W : L.x1; if (f.dir > 0 ? f.x > edge + w : f.x < L.x0 - w) f.x = f.dir > 0 ? L.x0 - w : edge + w; continue; }
      if (f.spot != null) { f.x += (spotX(f.spot) - f.x) * Math.min(1, dt * 4); continue; } // 停在数轴上自己的那一格
      if (f.x > L.x1 - w) f.dir = -1; if (f.x < L.x0 + w) f.dir = 1;
    }
    g.fish = g.fish.filter(f => !f.gone); for (const b of g.bits) { b.t -= dt; b.x += b.vx * dt; b.y += b.vy * dt; if (!b.bubble) b.vy += 620 * S * dt; else if (b.y < L.sea) b.t = 0; } g.bits = g.bits.filter(b => b.t > 0);
    if (Math.random() < dt * .8) g.bits.push({ x: L.x0 + Math.random() * (W - 16), y: H - 40, vx: 0, vy: -45 * S, t: 9, bubble: true });
  }
  function hang(f) { // 挂在钩子上的鱼:嘴朝着船,身子一扭一扭
    if (g.state === 'land') { const k = Math.min(1, g.t / .6), [x, y] = f.from; f.x = x + (L.bx + 30 * L.b - x) * k; f.y = y + (L.by + 30 * L.b - y) * k - Math.sin(k * Math.PI) * 60 * S; f.rot = -Math.PI / 2 + k * 5; f.small = 1 - k * .5; return; }
    const [x, y] = tip(), up = Math.atan2(L.ry - y, L.rx - x), wag = Math.sin(g.time * (g.tug ? 26 : 12)) * (calm ? .06 : g.tug ? .34 : .16), k = Math.min(1, g.t * 4), base = g.state === 'bite' ? (f.dir > 0 ? 0 : Math.PI) : up; f.hung = g.state === 'reel';
    f.rot = f.hung ? (f.rot0 ?? base) + (up - (f.rot0 ?? base)) * k + wag : wag; const half = f.hung ? lenOf(f) * .42 * k : 0; f.x = x - Math.cos(up) * half; f.y = y - Math.sin(up) * half;
  }
  const bobOf = f => f === g.hooked ? 0 : Math.sin(f.ph * .4) * 4 * S; // 鱼一上一下地浮
  function drawFish(f) {
    const s = sprite(f.kind)[Math.floor(f.ph) % 2], k = pxOf() * (f.small || 1), w = s.width * k, h = s.height * k, bob = bobOf(f);
    g2.save(); g2.translate(f.x, f.y + bob);
    if (f === g.target && (g.state === 'aim' || g.state === 'cast')) { g2.strokeStyle = '#ffe14d'; g2.lineWidth = 5; g2.setLineDash([12, 8]); g2.lineDashOffset = -g.time * 30; g2.beginPath(); g2.ellipse(0, 0, w * .62, h * .72, 0, 0, 7); g2.stroke(); g2.setLineDash([]); }
    if (f.hung || g.state === 'land' && f === g.hooked) { g2.rotate(f.rot); if (Math.cos(f.rot) < 0) g2.scale(1, -1); } else { g2.scale(f.dir, 1); g2.rotate(f.rot || 0); }
    g2.drawImage(s, -w / 2, -h / 2, w, h); g2.restore();
  }
  function signBox(f) { // 答案牌在哪:x 是中间,y 是底边
    const size = Math.round(clamp(25 * S, 18, 32)); g2.font = `${size}px ${g.q && isAbs(g.q) ? MATH_FONT : '"ZCOOL KuaiLe","PingFang SC",sans-serif'}`; const w = g2.measureText(f.text).width + 22;
    return { w, h: size + 10, x: clamp(f.x, w / 2 + 6, W - w / 2 - 6), y: f.y + bobOf(f) - FISH[f.kind].h * pxOf() / 2 - 4 * S };
  }
  function signs() { for (const f of g.fish) { const half = lenOf(f) / 2; if (f.text && !f.hung && f.x > -half && f.x < W + half && !(g.state === 'land' && f === g.hooked)) sign(f); } }
  function sign(f) { // 鱼背的答案牌
    const { x, y, w, h } = signBox(f), lit = f === g.target;
    g2.fillStyle = INK; g2.fillRect(x - w / 2 - 3, y - h - 3, w + 6, h + 6); g2.fillStyle = f.no ? '#ff8a80' : lit ? '#ffd600' : '#fff8e1'; g2.fillRect(x - w / 2, y - h, w, h); g2.fillStyle = INK; g2.textAlign = 'center'; g2.textBaseline = 'middle'; g2.fillText(f.text, x, y - h / 2 + 1);
    if (f.no) { g2.strokeStyle = '#c62828'; g2.lineWidth = 4; g2.beginPath(); g2.moveTo(x - w / 2 + 6, y - h / 2); g2.lineTo(x + w / 2 - 6, y - h / 2); g2.stroke(); }
  }
  function draw() {
    g2.drawImage(bg, 0, 0, bg.width * 4, bg.height * 4); const playing = g.state !== 'menu' && g.state !== 'end', rock = calm ? 0 : Math.sin(g.time * 1.4) * 2 * S;
    g2.fillStyle = '#ffffff66'; for (const b of g.bits) if (b.bubble) { const s = (4 + (b.t * 7 % 3)) * S; g2.fillRect(b.x + Math.sin(b.t * 4) * 5, b.y, s, s); }
    if (playing && g.state === 'aim') { // 虚线:下钩会去哪里
      const [x0, y0] = tip(), t = g.target, n = t ? Math.hypot(t.x - L.rx, t.y - L.ry) : (L.floor - L.ry) / Math.max(.25, Math.cos(g.a)), [x1, y1] = tip(n); g2.strokeStyle = t ? '#ffe14d' : '#ffffffb0'; g2.lineWidth = t ? 5 : 4; g2.setLineDash([10, 12]); g2.lineDashOffset = -g.time * 40; g2.beginPath(); g2.moveTo(x0, y0); g2.lineTo(x1, y1); g2.stroke(); g2.setLineDash([]);
    }
    if (playing && hasAxis(g.q) && g.state !== 'bonus') axis(g.q);
    for (const f of g.fish) if (f !== g.hooked) drawFish(f);
    const b = Rods.boat(rod.kind); g2.drawImage(b, L.bx, L.by + rock, b.width * L.b, b.height * L.b); const pulling = g.state === 'reel' || g.state === 'land'; if (pulling) signs(); // 答案牌不能被船和鱼钩挡住;收线时钩着的鱼在最前面
    if (playing && g.state !== 'bonus') { const [x, y] = tip(); if (g.state !== 'land' && rod.kind !== 'wood') { fx.line(g2, scene(rock)); hook(x, y); } else if (g.state !== 'land') { const tense = g.state === 'reel' ? Math.sin(g.time * 40) * (g.tug ? 3 : 1) : 0; const red = g.state === 'reel' ? g.tense : 0; g2.strokeStyle = `rgb(255,${255 - 190 * red},${255 - 200 * red})`; g2.lineWidth = 2.5 + red * 3; g2.beginPath(); g2.moveTo(L.rx, L.ry + rock); g2.quadraticCurveTo((L.rx + x) / 2 + tense, (L.ry + y) / 2, x, y); g2.stroke(); hook(x, y); } fx.aura(g2, scene(rock)); if (g.hooked) drawFish(g.hooked); fx.front(g2, scene(rock)); }
    g2.fillStyle = '#ffffffcc'; for (let x = -20; x < W; x += 26) g2.fillRect(x + (calm ? 0 : Math.sin(g.time + x) * 6), L.sea + Math.sin(g.time * 2 + x * .05) * 2, 14, 3);
    if (!pulling) signs();
    g2.fillStyle = '#e3f6ff'; for (const p of g.bits) if (!p.bubble) g2.fillRect(p.x, p.y, 6 * S, 6 * S);
    if (g.state === 'bonus') { const k = 1 - g.t / BONUS_SECONDS, w = L.x1 - L.x0 - 40; g2.fillStyle = INK; g2.fillRect(L.x0 + 17, L.floor + 9, w + 6, 18); g2.fillStyle = '#ffd600'; g2.fillRect(L.x0 + 20, L.floor + 12, w * Math.max(0, k), 12); }
  }
  function axis(q) { // 海底的数轴。解方程:船在正中间,每条鱼对着自己的那一格;别的题:点了"帮帮我"、答错或答对后,按大小把字母排好
    const it = q.it, told = q.helped || q.done, y = L.ax, eq = it.center != null; if (!(told || (eq && it.axis))) return;
    const u = eq ? unit() : Math.min(110 * S, (L.x1 - L.x0 - 60) / it.marks.length), x0 = L.rx - (eq ? 6.4 * u : (it.marks.length + .4) / 2 * u), x1 = 2 * L.rx - x0, size = Math.round(clamp(eq ? u * .45 : 22, 11, 21)), px = (x, y, w, h, c) => { g2.fillStyle = c; g2.fillRect(x, y, w, h); };
    const label = (text, x, c = '#fff') => { g2.font = `bold ${size}px ${MATH_FONT}`; g2.textAlign = 'center'; g2.textBaseline = 'top'; g2.lineWidth = 5; g2.lineJoin = 'round'; g2.strokeStyle = INK; g2.strokeText(text, x, y + 8); g2.fillStyle = c; g2.fillText(text, x, y + 8); };
    px(x0 - 2, y - 4, x1 - x0 + 4, 8, INK); px(x0, y - 2, x1 - x0, 4, '#fff'); for (const [c, d] of [[INK, 11], ['#fff', 7]]) { g2.fillStyle = c; g2.beginPath(); g2.moveTo(x1 + d + 1, y); g2.lineTo(x1 - 4, y - d); g2.lineTo(x1 - 4, y + d); g2.fill(); }
    if (!eq) { it.marks.forEach((m, i) => { const x = L.rx + (i - (it.marks.length - 1) / 2) * u; px(x - 2, y - 9, 4, 14, '#ffe14d'); label(m, x, '#ffe14d'); }); return; }
    const down = (x, from, c) => { g2.strokeStyle = c; g2.lineWidth = 3; g2.setLineDash([5, 8]); g2.beginPath(); g2.moveTo(x, from); g2.lineTo(x, y - 8); g2.stroke(); g2.setLineDash([]); };
    down(L.rx, L.sea + 6, '#ffe14daa'); for (const f of g.fish) if (f.spot != null && f.lane != null && f.enter == null && !f.flee) down(f.x, f.y + FISH[f.kind].h * pxOf() * .5, '#ffffff99');
    for (let v = it.center - 6; v <= it.center + 6; v++) { const x = spotX(v), hit = v === it.center; px(x - 2, y - (hit ? 12 : 8), 4, hit ? 18 : 12, hit ? '#ffe14d' : '#fff'); label(v, x, hit ? '#ffe14d' : '#fff'); }
    if (told) for (const side of [-1, 1]) for (let i = 0; i < it.dist; i++) { const a = L.rx + side * i * u, b = a + side * u; for (const [c, w] of [[INK, 7], ['#ffb300', 4]]) { g2.strokeStyle = c; g2.lineWidth = w; g2.beginPath(); g2.moveTo(a, y - 8); g2.quadraticCurveTo((a + b) / 2, y - 8 - u * .7, b, y - 8); g2.stroke(); } } // 从船往两边一格一格跳
  }
  function hook(x, y) { const s = 7 * S; for (const [c, w] of [[INK, 8 * S], ['#dfe7ee', 4 * S]]) { g2.strokeStyle = c; g2.lineWidth = w; g2.lineCap = 'round'; g2.beginPath(); g2.moveTo(x, y - s); g2.lineTo(x, y + s); g2.arc(x - s, y + s, s, 0, Math.PI * .95); g2.stroke(); } g2.lineCap = 'butt'; }

  /* ---------- 手指、鼠标、键盘 ---------- */
  let hold = null; // 正按着手柄:{ id, a } a 是上一次的角度
  const wheelAngle = e => { const r = $.crank.getBoundingClientRect(); return Math.atan2(e.clientY - r.top - r.height / 2, e.clientX - r.left - r.width / 2); };
  let wheel = 0; const turnWheel = d => { wheel += d; $.wheel.setAttribute('transform', `rotate(${wheel * 57.2958} 100 100)`); };
  on($.crank, 'pointerdown', e => { e.preventDefault(); try { $.crank.setPointerCapture(e.pointerId); } catch {} hold = { id: e.pointerId, a: wheelAngle(e) }; if (g.state !== 'reel') go(); });
  on($.crank, 'pointermove', e => { // 按着画圈就是摇手柄。下钩时一直没松手,鱼上钩后也能接着摇
    if (!hold || hold.id !== e.pointerId) return; const a = wheelAngle(e), d = Math.atan2(Math.sin(a - hold.a), Math.cos(a - hold.a)); hold.a = a; if (g.state !== 'reel' || Math.abs(d) > 1.6) return; turnWheel(d); crank(Math.abs(d) / 6.2832);
  });
  for (const t of ['pointerup', 'pointercancel']) on($.crank, t, e => { if (hold?.id === e.pointerId) hold = null; });
  const nudge = () => { turnWheel(.8); crank(.8 / 6.2832); };
  on($.crank, 'click', e => { if (e.detail === 0) g.state === 'reel' ? nudge() : go(); }); // 键盘按空格、回车
  on($.crank, 'wheel', e => { e.preventDefault(); if (g.state === 'reel') { const d = clamp(e.deltaY / 200, -.6, .6); turnWheel(d); crank(Math.abs(d) / 6.2832); } }, { passive: false });
  on(window, 'keydown', e => { if (e.key === 'Escape' && shop.isOpen) shop.close(); else if (e.key === 'Escape' && plate.isOpen) plate.close(); else if (e.key === 'Escape' && !$.book.hidden) shutBook(); else if (g.state === 'reel' && e.key.startsWith('Arrow')) { e.preventDefault(); nudge(); } else if (e.key === ' ' && document.activeElement?.tagName !== 'BUTTON' && !e.repeat) { e.preventDefault(); go(); } });
  const at = e => { const r = root.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  let px = 0, py = 0; // 上次认鱼时手指在哪。手指只抖了一点就不重新认,免得鱼游开了换成别的鱼
  const point = (e, first) => { const [x, y] = at(e); if (!first && g.pick && Math.hypot(x - px, y - py) < 12) return; px = x; py = y; g.pick = touched(x, y); const f = g.pick; g.a = clamp(f ? angleTo(f.x, f.y) : angleTo(x, Math.max(y, L.ry + 20)), -AIM_MAX, AIM_MAX); };
  on($.view, 'pointerdown', e => { const [x, y] = at(e); if (g.state === 'bonus') { net(x, y); return; } if (g.state !== 'aim' || y < L.sea && !touched(x, y)) return; g.manual = true; try { $.view.setPointerCapture(e.pointerId); } catch {} point(e, true); }); // 也可以用手指在水里瞄准,松手就下钩
  on($.view, 'pointermove', e => { if (g.manual && g.state === 'aim') point(e); });
  on($.view, 'pointerup', e => { if (g.manual && g.state === 'aim') { point(e); cast(); } }); on($.view, 'pointercancel', () => { g.manual = false; g.pick = null; });
  on($.help, 'click', () => { if (!g.q) return; g.q.helped = true; ui(); });
  on($.mute, 'click', () => { window.Audio.toggle(); if (muted()) hush(); ui(); }); on($.home, 'click', menu); on($.back, 'click', menu); on($.again, 'click', () => start(g.mode)); root.querySelectorAll('[data-book]').forEach(b => on(b, 'click', openBook)); root.querySelectorAll('[data-shop]').forEach(b => on(b, 'click', openShop)); on($.shut, 'click', shutBook); on($.quit, 'click', () => window.Platform.exit());
  const stages = show => { $.stages.hidden = !show; $.modes.hidden = show; $.say.textContent = show ? '去掉绝对值，先看里面：是正数就照抄，是负数就在整体前面加负号。' : SAY; }, SAY = $.say.textContent; // 绝对值有四关,点进去再选
  root.querySelectorAll('[data-abs]').forEach(b => on(b, 'click', () => { SFX.page(); stages($.stages.hidden); }));
  for (const box of [$.modes, $.stages]) on(box, 'click', async e => {
    const mode = e.target.closest('[data-mode]')?.dataset.mode; if (!mode) return; window.Audio.unlock(); try { getCtx()?.resume(); } catch {}
    if (MODES[mode].abs && !absBank) { try { absBank = (await Api.getAbsBank()).items; } catch (err) { console.error('getAbsBank', err); $.say.textContent = '连不上服务器，请再点一次。'; return; } if (off.signal.aborted || g.state !== 'menu') return; }
    if (MODES[mode].set && !MODES[mode].abs && !sums) { try { sums = (await Api.getChengChuBank()).items; } catch (err) { console.error('getChengChuBank', err); $.say.textContent = '连不上服务器，请再点一次。'; return; } if (off.signal.aborted || g.state !== 'menu') return; }
    if (MODES[mode].pick && !bank) { try { bank = (await Api.getTaFangBank()).items; } catch (err) { console.error('getTaFangBank', err); $.say.textContent = '连不上服务器，请再点一次。'; return; } if (off.signal.aborted || g.state !== 'menu') return; } start(mode);
  });

  root.style.setProperty('--pearl', `url(${PEARL().toDataURL()})`);
  const ro = new ResizeObserver(() => { fit(); if (g.state === 'aim' || g.state === 'done') g.len = L.rest; draw(); }); fit(); menu(); ro.observe(root);
  let raf = 0, last = 0; const inst = { g, L, rod, shop, plate, fx, useRod, scene, $, step, draw, start, next, cast, crank, go, net, bonus, tip, angleTo, aimed, set, pop, hold: false, get bank() { return bank; },
    stop() { cancelAnimationFrame(raf); shop.stop(); plate.stop(); keepSilver(); off.abort(); ro.disconnect(); hush(); root.remove(); } };
  function frame(now) { raf = requestAnimationFrame(frame); const dt = Math.min(.05, (now - last) / 1000 || 0); last = now; if (inst.hold) return; step(dt); draw(); }
  raf = requestAnimationFrame(frame); return inst;
}

window.DiaoYu = {
  start(host) { live = create(host); },
  exit() { live?.stop(); live = null; },
  get debug() { return live; },
};
})();
