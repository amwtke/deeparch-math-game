// === 海底钓鱼 (diao-yu) ===
// 每条鱼背一个答案。鱼钩左右摆,瞄准的鱼会亮;下钩后钩线伸长钩住它,再摇手柄把它拉上船。
// 判题都在后端:加法走 Api.submitAnswer,英语走 Api.submitGrammarAnswer / submitTaFangAnswer
// (题库和录音都借用蛋糕保卫战的)。画在 art.js 里。按钮、菜单的样式直接用 ta-fang.css 的 tf- 类。

(function () {
const { el } = window.Render, { FISH, sprite, boat, ROD, scenery, PEARL, INK } = window.DiaoYuArt;
const VOICE = '/games/ta-fang/voice/';

/* ---------- 数值:想调手感就改这里 ---------- */
const COUNT = 12;            // 一局钓几条鱼
const PEARLS = 4;            // 集齐几颗珍珠来一次鱼群
const AGAIN = 3, MAX_AGAIN = 4;  // 答错的题隔几道再出现、一局最多补几道
const SWING = 1.05, SWING_SPEED = 1; // 鱼钩左右摆多宽 (弧度)、多快
const AIM_MAX = 1.35;        // 用手指瞄准时最多能歪到多斜
const CAST_SPEED = 620;      // 钩线伸长的速度
const SLIP = .035;           // 停手时鱼每秒往回游多少 (占整条线的比例)。鱼永远不会跑掉
const BONUS_SECONDS = 10, BONUS_FISH = 16;
// ask(p) 出一道加法题,p 从 0 (第一题) 到 1 (最后一题),越往后数越大
const MODES = {
  easy: { ask: p => { const top = 13 + Math.round(5 * p); for (;;) { const a = 2 + rand(8), b = 2 + rand(8); if (a + b > 10 && a + b <= top) return [a, b]; } } },
  hard: { ask: p => { const n = 25 + Math.round(44 * p); for (;;) { const a = 11 + rand(n), b = 11 + rand(n); if (a % 10 + b % 10 >= 10 && a + b < 100) return [a, b]; } } },
  en: { pick: it => !it.ask },
  u7: { pick: it => it.id.startsWith('U7') },
};

const rand = n => Math.floor(Math.random() * n);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const shuffle = a => { for (let i = a.length; i-- > 1;) { const j = rand(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };

let bank = null, live = null; // 题库拉一次就缓存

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
        <circle cx="100" cy="100" r="93" class="dy-ring"/><circle cx="100" cy="100" r="93" class="dy-got" data-e="got" pathLength="100" transform="rotate(-90 100 100)"/>
        <g data-e="wheel"><circle cx="100" cy="100" r="80" fill="#29a3dc" stroke="#1d2b45" stroke-width="6"/><circle cx="100" cy="100" r="66" fill="#81d4fa"/>
          <g stroke="#04588f" stroke-width="12" stroke-linecap="round"><path d="M100 42V158M50 71L150 129M50 129L150 71"/></g>
          <circle cx="100" cy="36" r="20" fill="#ffd600" stroke="#1d2b45" stroke-width="6"/><circle cx="94" cy="30" r="5" fill="#fff"/></g>
        <circle cx="100" cy="100" r="46" class="dy-hub" stroke="#1d2b45" stroke-width="6"/></svg>
      <span data-e="act"></span></button>
    <div class="dy-turn" data-e="turn" hidden aria-hidden="true">👆</div>
    <div class="tf-cover" data-e="menu"><h1 class="tf-title">海底钓鱼</h1><div>
      <div class="tf-say" data-e="say">每条鱼都背着一个答案。瞄准对的那条，放下鱼钩，再摇手柄把它拉上船！</div>
      <div class="tf-choices" data-e="modes"><button class="tf-btn tf-green" data-mode="easy">加法<small class="tf-num">8+5</small></button><button class="tf-btn tf-gold" data-mode="hard">加法<small class="tf-num">28+15</small></button><button class="tf-btn tf-blue" data-mode="en">英语<small>句子填空</small></button><button class="tf-btn tf-red" data-mode="u7">英语<small>Unit 7 生日</small></button><button class="tf-btn" data-e="quit">退出</button></div></div></div>
    <div class="tf-cover tf-end" data-e="end" hidden><h1 class="tf-title">满载而归！</h1><div><div class="dy-album" data-e="album"></div><div class="tf-say" data-e="etext"></div>
      <div class="tf-choices"><button class="tf-btn tf-green" data-e="again">再钓一次</button><button class="tf-btn" data-e="back">回到开头</button></div></div></div>`;
  root.querySelectorAll('[data-e]').forEach(e => { $[e.dataset.e] = e; });
  host.append(root);
  const g2 = $.view.getContext('2d');

  /* ---------- 声音 (静音开关和其他游戏共用) ---------- */
  const muted = () => window.Audio.isMuted();
  const SFX = {
    cast: () => { beep(700, .12, 'triangle', .1); setTimeout(() => beep(420, .16, 'triangle', .1), 90); }, splash: () => { beep(260, .1, 'triangle', .12); setTimeout(() => beep(180, .14, 'triangle', .1), 60); },
    bite: () => beep(330, .1, 'square', .06), click: () => beep(1250, .025, 'square', .035), pull: () => beep(150, .14, 'triangle', .12), pop: () => beep(620 + rand(300), .08, 'square', .05),
  };
  const clips = {}; let voice = null;
  const loadClip = id => clips[id] ||= fetch(`${VOICE}${id}.mp3`).then(r => { if (!r.ok) throw new Error('没有录音 ' + id); return r.arrayBuffer(); }).then(b => getCtx().decodeAudioData(b)).catch(e => { console.warn(e); delete clips[id]; return null; });
  function hush() { try { voice?.stop(); } catch {} voice = null; window.speechSynthesis?.cancel(); }
  async function say(id, text) {
    if (muted() || !getCtx()) return; hush(); const clip = await loadClip(id); if (off.signal.aborted || muted()) return;
    if (!clip) { try { const u = new SpeechSynthesisUtterance(text); u.lang = 'en-US'; u.rate = .85; speechSynthesis.speak(u); } catch {} return; }
    voice = getCtx().createBufferSource(); voice.buffer = clip; voice.connect(getCtx().destination); voice.start(getCtx().currentTime + .5); // 等"答对"的音效响完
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
    bg = scenery(W, H, L.sea); for (const f of g.fish) if (f.lane != null) f.y = laneY(f);
  }
  const laneY = f => { const h = (L.floor - L.top) / 3; return L.top + h * f.lane + h * .5 + 10 * S; };
  const pxOf = () => 3.1 * S;
  const lenOf = f => FISH[f.kind].w * pxOf();

  /* ---------- 状态 ---------- */
  // state: menu 菜单 → aim 瞄准 → cast 下钩 → bite 咬钩 (等后端判题) → reel 收线 → land 上船 → done 看解析 → (bonus 鱼群) → aim …… → end
  //        钩错了或钩空了 → back 空钩收回来 → aim
  const g = { state: 'menu', mode: 'easy', queue: [], at: 0, extra: 0, q: null, fish: [], bits: [], caught: [], pearls: 0, combo: 0, wrongs: new Map(), a: 0, len: 0, target: null, hooked: null, swing: 0, manual: false, time: 0, t: 0, got: 0, spin: 0 };

  /* ---------- 题目 ---------- */
  function deal(mode) {
    const M = MODES[mode]; if (M.ask) return Array.from({ length: COUNT }, (_, i) => mathQuestion(M.ask(i / (COUNT - 1))));
    const all = shuffle(bank.filter(it => !it.chunks.length && M.pick(it))), focus = all.filter(it => mode === 'u7' && it.focus).slice(0, COUNT / 2); // Unit 7:一半是练习卷上错过的考点
    return shuffle([...focus, ...all.filter(it => !focus.includes(it)).slice(0, COUNT - focus.length)]).map(it => ({ it, id: it.id, line: it.sentence, choices: it.choices, clue: it.clue, why: it.why }));
  }
  function mathQuestion([a, b]) {
    const sum = a + b, side = Math.random() < .5 ? 1 : -1, a1 = a % 10, b1 = b % 10; // 忘了进位 (差 10) 是最常见的错
    const small = a < 10 && b < 10, big = Math.max(a, b), few = Math.min(a, b), lack = 10 - big; // 凑十:从小的数里拿几个给大的数
    return { a, b, id: `${a}+${b}`, line: `${a} + ${b} = {}`, choices: [sum, sum + side, sum > 20 ? sum - 10 : sum - side].map(String),
      clue: small ? `先从 ${few} 里拿 ${lack} 个，和 ${big} 凑成 10` : `先算个位 ${a1} + ${b1}，满 10 就进 1`,
      why: small ? `${big} 加 ${lack} 凑成 10，再加 ${few - lack}，是 ${sum}` : `个位 ${a1} + ${b1} = ${a1 + b1}，进 1；十位再加上这个 1，是 ${sum}` };
  }
  const whole = (q, text) => (q.it ? q.line.replace(/ *\([^)]*\)|\[\[|\]\]/g, '') : q.line).replace('{}', text); // 填好答案的整句
  async function judge(q, text) {
    const ms = Math.round(performance.now() - q.since);
    if (q.it?.ask) return Api.submitTaFangAnswer({ item_id: q.it.id, user_answer: text, helped: q.helped, elapsed_ms: ms, mode: 'diaoyu' });
    if (q.it) return Api.submitGrammarAnswer({ item_id: q.it.id, user_answer: text, mode: 'diaoyu', pred_misses: 0, cat_misses: q.helped ? 1 : 0, elapsed_ms: ms });
    return Api.submitAnswer({ a: q.a, b: q.b, user_answer: +text, elapsed_ms: ms, used_hint: q.helped, current_combo: g.combo });
  }

  function start(mode) {
    Object.assign(g, { mode, queue: deal(mode), at: -1, extra: 0, fish: [], bits: [], caught: [], pearls: 0, combo: 0, wrongs: new Map(), swing: 0 });
    $.menu.hidden = $.end.hidden = true; $.top.hidden = $.board.hidden = $.crank.hidden = false; next();
  }
  function next() {
    if (++g.at >= g.queue.length) { finish(); return; }
    const q = g.q = { ...g.queue[g.at], misses: 0, helped: false, note: '', since: performance.now() };
    if (q.it && !muted()) loadClip(q.id);
    const kinds = [0, 1, 2].map(d => shuffle(Object.keys(FISH).filter(k => FISH[k].turns && FISH[k].depth === d))[0]);
    shuffle([...q.choices]).forEach((text, lane) => { // 三条鱼住三层,从两边游进来
      const dir = Math.random() < .5 ? 1 : -1, f = { kind: kinds[lane], text, lane, dir, v: (26 + rand(16)) * (1 - lane * .12), ph: Math.random() * 6, rot: 0 };
      const w = lenOf(f); f.x = dir > 0 ? L.x0 - w * .6 : L.x1 + w * .6; f.y = laneY(f); f.enter = L.x0 + (L.x1 - L.x0) * (.25 + Math.random() * .5); g.fish.push(f);
    });
    g.hooked = g.target = null; g.len = L.rest; set('aim');
  }
  function set(state) { g.state = state; g.t = 0; ui(); }

  /* ---------- 瞄准和下钩 ---------- */
  const tip = (len = g.len) => [L.rx + Math.sin(g.a) * len, L.ry + Math.cos(g.a) * len];
  const angleTo = (x, y) => Math.atan2(x - L.rx, y - L.ry);
  const inside = f => f.x > L.x0 && f.x < L.x1;
  function aimed() { // 钩线扫到的鱼 (有好几条时取最正的那条)
    let best = null, least = 9; for (const f of g.fish) { if (f.flee || f.lane == null || !inside(f)) continue; const d = Math.hypot(f.x - L.rx, f.y - L.ry), miss = Math.abs(g.a - angleTo(f.x, f.y)), half = Math.atan(lenOf(f) * .5 / d) + .03; if (miss < half && miss < least) { least = miss; best = f; } } return best;
  }
  function cast() { if (g.state !== 'aim') return; g.manual = false; g.target = aimed(); SFX.cast(); set('cast'); }
  async function bite(f) {
    const q = g.q; g.hooked = f; f.lane = null; SFX.bite(); splash(...tip(), 6); set('bite'); let r;
    try { r = await judge(q, f.text); } catch (e) { console.error('判题失败', e); if (off.signal.aborted || g.q !== q) return; q.note = '连不上服务器，再钓一次试试'; letGo(f, false); return; }
    if (off.signal.aborted || g.q !== q) return;
    if (r.correct) {
      g.combo = r.new_combo ?? g.combo + 1; q.coins = r.coins_earned || 0; q.done = f.text; const w = g.wrongs.get(q.id); if (w) w.answer = f.text;
      g.full = g.len; g.got = 0; g.spin = 0; g.pull = 1.6; window.Audio.combo(Math.min(8, g.combo)); pop(f.x, f.y, '钩到啦！'); set('reel'); return;
    }
    g.combo = 0; q.misses++; q.helped = true; q.note = `不是 ${f.text}。${q.clue}`; g.wrongs.set(q.id, { q, times: (g.wrongs.get(q.id)?.times || 0) + 1 }); window.Audio.wrong(); letGo(f, true);
  }
  function letGo(f, wrong) { // 钩错的鱼甩掉钩子游走;连不上服务器时鱼留下来
    g.hooked = null; f.rot = 0; if (wrong) { f.flee = true; f.no = true; f.dir = f.x < (L.x0 + L.x1) / 2 ? -1 : 1; } else f.lane = nearestLane(f.y); set('back');
  }
  const nearestLane = y => clamp(Math.floor((y - L.top) / ((L.floor - L.top) / 3)), 0, 2);

  /* ---------- 摇手柄收线 ---------- */
  function crank(turn) { // turn:转了几圈 (哪个方向都算)
    if (g.state !== 'reel') return; const f = g.hooked, before = Math.floor(g.spin * 12); g.spin += turn; g.idle = 0;
    g.got = Math.min(1, g.got + turn / FISH[f.kind].turns); if (Math.floor(g.spin * 12) !== before) { SFX.click(); try { navigator.vibrate?.(6); } catch {} }
    if (g.got >= 1) { splash(L.rx, L.sea, 26); SFX.splash(); f.from = [f.x, f.y]; set('land'); }
  }
  function landed() {
    const f = g.hooked, q = g.q; g.fish = g.fish.filter(o => o !== f); for (const o of g.fish) { o.flee = true; o.dir = o.x < L.rx ? -1 : 1; } g.hooked = null; g.len = L.rest;
    g.caught.push(f.kind); g.pearls++; window.Audio.correct(); pop(L.rx, L.ry - 6 * S, FISH[f.kind].name + '！'); if (q.it) say(q.id, whole(q, q.done));
    if (q.misses && g.extra < MAX_AGAIN) { g.extra++; g.queue.splice(Math.min(g.at + 1 + AGAIN, g.queue.length), 0, { ...g.queue[g.at], again: true }); } // 错过的题过一会儿再来
    set('done');
  }

  /* ---------- 四颗珍珠:鱼群来了,点到就捞上来 ---------- */
  function bonus() {
    g.pearls = 0; g.netted = 0; g.fish = Array.from({ length: BONUS_FISH }, (_, i) => { const dir = i % 2 ? 1 : -1; return { kind: 'silver', school: true, dir, v: 90 + rand(80), ph: Math.random() * 6, rot: 0, x: dir > 0 ? L.x0 - rand(W * .6) : L.x1 + rand(W * .6), y: L.top + 14 * S + Math.random() * (L.floor - L.top - 30 * S) }; }); window.Audio.levelUp(); set('bonus');
  }
  function net(x, y) {
    let best = null, least = 46; for (const f of g.fish) if (f.school) { const d = Math.hypot(f.x - x, f.y - y); if (d < least) { least = d; best = f; } } if (!best) return;
    g.fish = g.fish.filter(f => f !== best); g.netted++; g.caught.push('silver'); splash(best.x, best.y, 10); pop(best.x, best.y, '+1'); SFX.pop(); ui(); if (!g.fish.some(f => f.school)) g.t = Math.max(g.t, BONUS_SECONDS - .8);
  }
  function go() { // 手柄中间的大按钮
    if (g.state === 'aim') cast(); else if (g.state === 'done') { hush(); g.pearls >= PEARLS ? bonus() : next(); }
  }

  function finish() {
    g.q = null; g.fish = []; hush(); window.Audio.levelUp(); $.end.hidden = false; $.top.hidden = $.board.hidden = $.crank.hidden = true; set('end');
    const n = {}; g.caught.forEach(k => { n[k] = (n[k] || 0) + 1; });
    $.album.replaceChildren(...Object.keys(FISH).filter(k => n[k]).map(k => { const c = document.createElement('canvas'), s = sprite(k)[0]; c.width = s.width; c.height = s.height; c.getContext('2d').drawImage(s, 0, 0); c.style.width = s.width * 1.5 + 'px'; return el('div', null, [c, el('span', null, `${FISH[k].name} ×${n[k]}`)]); }));
    const again = [...g.wrongs.values()].filter(w => w.answer).sort((x, y) => y.times - x.times).slice(0, 3);
    $.etext.textContent = `你钓到了 ${g.caught.length} 条鱼！` + (again.length ? '\n再看看：' + again.map(w => whole(w.q, w.answer) + (w.q.line.includes('[[') ? `（${w.answer}）` : '')).join('\n') : ''); $.again.focus();
  }
  function menu() { hush(); g.q = null; g.fish = []; g.hooked = null; $.end.hidden = true; $.menu.hidden = false; $.top.hidden = $.board.hidden = $.crank.hidden = true; for (let i = 0; i < 5; i++) { const kind = ['clown', 'turtle', 'shark', 'tang', 'ray'][i]; g.fish.push({ kind, dir: i % 2 ? 1 : -1, v: 30 + i * 5, ph: i, rot: 0, demo: true, x: W * (.15 + i * .18), y: L.top + (L.floor - L.top) * (.12 + i * .2) }); } set('menu'); }

  /* ---------- 文字和按钮 ---------- */
  function ui() {
    $.mute.textContent = muted() ? '🔇' : '🔊'; $.mute.setAttribute('aria-label', muted() ? '打开声音' : '静音'); if (g.state === 'menu' || g.state === 'end') { $.turn.hidden = true; return; }
    $.count.textContent = `${Math.min(g.at + 1, g.queue.length)}/${g.queue.length}`; $.pearls.setAttribute('aria-label', `珍珠 ${g.pearls} 颗`);
    $.pearls.replaceChildren(...Array.from({ length: PEARLS }, (_, i) => el('i', { class: 'dy-pearl' + (i < g.pearls ? ' dy-on' : '') })));
    const label = { aim: '下钩！', cast: '……', bite: '……', back: '……', reel: '摇！', land: '上来啦', done: g.pearls >= PEARLS ? '鱼群！' : g.at + 1 >= g.queue.length ? '看看收获' : '下一条', bonus: '点鱼！' }[g.state];
    if ($.act.textContent !== label) $.act.textContent = label; $.crank.dataset.state = g.state; $.crank.setAttribute('aria-label', g.state === 'reel' ? '摇手柄收线' : label);
    $.turn.hidden = !(g.state === 'reel' && g.spin < 1); board();
  }
  function board() {
    const q = g.q; $.help.hidden = !q || q.helped || g.state !== 'aim'; $.board.classList.toggle('dy-ok', !!q?.done);
    if (g.state === 'bonus') { $.line.textContent = '四颗珍珠！鱼群来啦'; $.sub.textContent = `快点小银鱼！捞到 ${g.netted} 条`; return; }
    if (!q) return; const key = q.line.includes('[['), mark = !key || q.id.startsWith('U7W') || q.helped || q.done; // 读关键句:要提示或答对了才标出线索
    $.line.classList.toggle('tf-num', !q.it); $.board.classList.toggle('dy-long', q.line.length > 44);
    $.line.replaceChildren(...q.line.split(/(\{\}|\[\[.+?\]\])/).filter(Boolean).map(t => t === '{}' ? el('span', { class: 'tf-gap' }, q.done || '?') : t.startsWith('[[') ? (mark ? el('span', { class: 'tf-key' }, t.slice(2, -2)) : t.slice(2, -2)) : t));
    const idle = q.it?.ask || (q.again ? '这道题又来啦，这次钓对它！' : '哪条鱼背着对的答案？瞄准它！');
    $.sub.textContent = g.state === 'reel' ? '转动手柄，把鱼拉上来！' : g.state === 'done' ? (key || (q.it?.ask && !q.line.includes('{}')) ? q.done + '。' : '') + q.why + (q.coins ? `。金币 +${q.coins}` : '') : q.note ? q.note : q.helped ? (q.it?.ask ? q.it.ask + ' ' : '') + q.clue : idle;
  }
  function pop(x, y, text) { const e = el('div', { class: 'tf-pop' }, text); e.style.left = clamp(x, 50, W - 50) + 'px'; e.style.top = y + 'px'; e.style.transform = 'translate(-50%,-50%)'; root.append(e); setTimeout(() => e.remove(), 900); }
  function splash(x, y, n) { if (calm) n = Math.ceil(n / 3); for (let i = 0; i < n; i++) g.bits.push({ x, y, vx: (Math.random() - .5) * 220 * S, vy: -Math.random() * 240 * S, t: .5 + Math.random() * .4 }); }

  /* ---------- 每一帧 ---------- */
  function step(dt) {
    g.time += dt; g.t += dt; const st = g.state, aiming = st === 'aim';
    if (aiming) {
      const t = aimed(); if (t !== g.target) { g.target = t; }
      if (!g.manual) { g.swing += dt * SWING_SPEED * (t ? .4 : 1); g.a = Math.sin(g.swing) * SWING; } // 扫到鱼时摆得慢一点,好按
    } else if (st === 'cast') {
      const t = g.target; if (t) { const w = angleTo(t.x, t.y); g.a += (w - g.a) * Math.min(1, dt * 14); }
      g.len += CAST_SPEED * S * dt; const [x, y] = tip(), end = t ? Math.hypot(t.x - L.rx, t.y - L.ry) - 6 * S : 1e9;
      if (g.len >= end) { g.len = end; g.a = angleTo(t.x, t.y); bite(t); } else if (y > L.floor + 16 * S || x < L.x0 || x > L.x1) { g.q.note = g.q.note || '钩空啦！等鱼亮起来再下钩'; set('back'); }
    } else if (st === 'back') { g.len -= CAST_SPEED * 1.5 * S * dt; if (g.len <= L.rest) { g.len = L.rest; g.target = null; g.swing = Math.asin(clamp(g.a / SWING, -1, 1)); set('aim'); } }
    else if (st === 'reel') {
      g.idle = (g.idle || 0) + dt; g.pull -= dt; if (g.pull < 0) { g.pull = 1.4 + Math.random(); g.tug = .35; SFX.pull(); } g.tug = Math.max(0, (g.tug || 0) - dt); // 鱼隔一会儿挣扎一下
      if (g.idle > .35) g.got = Math.max(0, g.got - SLIP * dt * (g.tug ? 4 : 1)); const want = g.full + (L.rest - g.full) * g.got; g.len += (want - g.len) * Math.min(1, dt * 12); $.got.style.strokeDashoffset = 100 - g.got * 100; if (!$.turn.hidden && g.spin >= 1) $.turn.hidden = true;
      if (Math.random() < dt * 8) g.bits.push({ x: g.hooked.x, y: g.hooked.y, vx: 0, vy: -50 * S, t: 1.2, bubble: true });
    } else if (st === 'land' && g.t > .7) landed(); else if (st === 'done' && !g.q.it && g.t > 3.2) go(); // 加法自动出下一题;英语留时间看解析
    else if (st === 'bonus' && g.t > BONUS_SECONDS) { g.fish.forEach(f => { f.flee = true; f.school = false; }); g.at + 1 >= g.queue.length ? finish() : next(); }
    for (const f of g.fish) {
      f.ph += dt * 5; if (f === g.hooked) { hang(f); continue; }
      if (f.flee) { f.v = Math.min(420, f.v + dt * 700); f.x += f.dir * f.v * S * dt; f.gone = f.x < -lenOf(f) || f.x > W + lenOf(f); continue; }
      const slow = st === 'cast' ? (f === g.target ? 0 : .3) : 1, w = lenOf(f) * .5; f.x += f.dir * f.v * S * dt * slow * (f.enter != null ? 5 : 1);
      if (f.enter != null) { if ((f.x - f.enter) * f.dir > 0) delete f.enter; continue; }
      if (f.school || f.demo) { const edge = f.demo ? W : L.x1; if (f.dir > 0 ? f.x > edge + w : f.x < L.x0 - w) f.x = f.dir > 0 ? L.x0 - w : edge + w; continue; }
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
  function drawFish(f) {
    const s = sprite(f.kind)[Math.floor(f.ph) % 2], k = pxOf() * (f.small || 1), w = s.width * k, h = s.height * k, bob = f === g.hooked ? 0 : Math.sin(f.ph * .4) * 4 * S;
    g2.save(); g2.translate(f.x, f.y + bob);
    if (f === g.target && (g.state === 'aim' || g.state === 'cast')) { g2.strokeStyle = '#ffe14d'; g2.lineWidth = 5; g2.setLineDash([12, 8]); g2.lineDashOffset = -g.time * 30; g2.beginPath(); g2.ellipse(0, 0, w * .62, h * .72, 0, 0, 7); g2.stroke(); g2.setLineDash([]); }
    if (f.hung || g.state === 'land' && f === g.hooked) { g2.rotate(f.rot); if (Math.cos(f.rot) < 0) g2.scale(1, -1); } else { g2.scale(f.dir, 1); g2.rotate(f.rot || 0); }
    g2.drawImage(s, -w / 2, -h / 2, w, h); g2.restore(); if (f.text && !f.hung && f !== (g.state === 'land' && g.hooked)) sign(f, f.y + bob - h / 2 - 4 * S);
  }
  function sign(f, y) { // 鱼背的答案牌
    const size = Math.round(clamp(25 * S, 18, 32)), lit = f === g.target; g2.font = `${size}px "ZCOOL KuaiLe","PingFang SC",sans-serif`; const w = g2.measureText(f.text).width + 22, h = size + 10, x = clamp(f.x, w / 2 + 6, W - w / 2 - 6);
    g2.fillStyle = INK; g2.fillRect(x - w / 2 - 3, y - h - 3, w + 6, h + 6); g2.fillStyle = f.no ? '#ff8a80' : lit ? '#ffd600' : '#fff8e1'; g2.fillRect(x - w / 2, y - h, w, h); g2.fillStyle = INK; g2.textAlign = 'center'; g2.textBaseline = 'middle'; g2.fillText(f.text, x, y - h / 2 + 1);
    if (f.no) { g2.strokeStyle = '#c62828'; g2.lineWidth = 4; g2.beginPath(); g2.moveTo(x - w / 2 + 6, y - h / 2); g2.lineTo(x + w / 2 - 6, y - h / 2); g2.stroke(); }
  }
  function draw() {
    g2.drawImage(bg, 0, 0, bg.width * 4, bg.height * 4); const playing = g.state !== 'menu' && g.state !== 'end', rock = calm ? 0 : Math.sin(g.time * 1.4) * 2 * S;
    g2.fillStyle = '#ffffff66'; for (const b of g.bits) if (b.bubble) { const s = (4 + (b.t * 7 % 3)) * S; g2.fillRect(b.x + Math.sin(b.t * 4) * 5, b.y, s, s); }
    if (playing && g.state === 'aim') { // 虚线:下钩会去哪里
      const [x0, y0] = tip(), t = g.target, n = t ? Math.hypot(t.x - L.rx, t.y - L.ry) : (L.floor - L.ry) / Math.max(.25, Math.cos(g.a)), [x1, y1] = tip(n); g2.strokeStyle = t ? '#ffe14d' : '#ffffffb0'; g2.lineWidth = t ? 5 : 4; g2.setLineDash([10, 12]); g2.lineDashOffset = -g.time * 40; g2.beginPath(); g2.moveTo(x0, y0); g2.lineTo(x1, y1); g2.stroke(); g2.setLineDash([]);
    }
    for (const f of g.fish) if (f !== g.hooked) drawFish(f);
    const b = boat(); g2.drawImage(b, L.bx, L.by + rock, b.width * L.b, b.height * L.b);
    if (playing && g.state !== 'bonus') { const [x, y] = tip(); if (g.state !== 'land') { const tense = g.state === 'reel' ? Math.sin(g.time * 40) * (g.tug ? 3 : 1) : 0; g2.strokeStyle = '#fff'; g2.lineWidth = 2.5; g2.beginPath(); g2.moveTo(L.rx, L.ry + rock); g2.quadraticCurveTo((L.rx + x) / 2 + tense, (L.ry + y) / 2, x, y); g2.stroke(); hook(x, y); } if (g.hooked) drawFish(g.hooked); }
    g2.fillStyle = '#ffffffcc'; for (let x = -20; x < W; x += 26) g2.fillRect(x + (calm ? 0 : Math.sin(g.time + x) * 6), L.sea + Math.sin(g.time * 2 + x * .05) * 2, 14, 3);
    g2.fillStyle = '#e3f6ff'; for (const p of g.bits) if (!p.bubble) g2.fillRect(p.x, p.y, 6 * S, 6 * S);
    if (g.state === 'bonus') { const k = 1 - g.t / BONUS_SECONDS, w = L.x1 - L.x0 - 40; g2.fillStyle = INK; g2.fillRect(L.x0 + 17, L.floor + 9, w + 6, 18); g2.fillStyle = '#ffd600'; g2.fillRect(L.x0 + 20, L.floor + 12, w * Math.max(0, k), 12); }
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
  on(window, 'keydown', e => { if (g.state === 'reel' && e.key.startsWith('Arrow')) { e.preventDefault(); nudge(); } else if (e.key === ' ' && document.activeElement?.tagName !== 'BUTTON' && !e.repeat) { e.preventDefault(); go(); } });
  const at = e => { const r = root.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const point = e => { const [x, y] = at(e); g.a = clamp(angleTo(x, Math.max(y, L.ry + 20)), -AIM_MAX, AIM_MAX); };
  on($.view, 'pointerdown', e => { const [x, y] = at(e); if (g.state === 'bonus') { net(x, y); return; } if (g.state !== 'aim' || y < L.sea) return; g.manual = true; try { $.view.setPointerCapture(e.pointerId); } catch {} point(e); }); // 也可以用手指在水里瞄准,松手就下钩
  on($.view, 'pointermove', e => { if (g.manual && g.state === 'aim') point(e); });
  on($.view, 'pointerup', e => { if (g.manual && g.state === 'aim') { point(e); cast(); } }); on($.view, 'pointercancel', () => { g.manual = false; });
  on($.help, 'click', () => { if (!g.q) return; g.q.helped = true; ui(); });
  on($.mute, 'click', () => { window.Audio.toggle(); if (muted()) hush(); ui(); }); on($.home, 'click', menu); on($.back, 'click', menu); on($.again, 'click', () => start(g.mode)); on($.quit, 'click', () => window.Platform.exit());
  on($.modes, 'click', async e => {
    const mode = e.target.closest('[data-mode]')?.dataset.mode; if (!mode) return; window.Audio.unlock(); try { getCtx()?.resume(); } catch {}
    if (!MODES[mode].ask && !bank) { try { bank = (await Api.getTaFangBank()).items; } catch (err) { console.error('getTaFangBank', err); $.say.textContent = '连不上服务器，请再点一次。'; return; } if (off.signal.aborted || g.state !== 'menu') return; } start(mode);
  });

  root.style.setProperty('--pearl', `url(${PEARL().toDataURL()})`);
  const ro = new ResizeObserver(() => { fit(); if (g.state === 'aim' || g.state === 'done') g.len = L.rest; draw(); }); fit(); menu(); ro.observe(root);
  let raf = 0, last = 0; const inst = { g, L, $, step, draw, start, next, cast, crank, go, net, bonus, tip, angleTo, aimed, set, hold: false, get bank() { return bank; },
    stop() { cancelAnimationFrame(raf); off.abort(); ro.disconnect(); hush(); root.remove(); } };
  function frame(now) { raf = requestAnimationFrame(frame); const dt = Math.min(.05, (now - last) / 1000 || 0); last = now; if (inst.hold) return; step(dt); draw(); }
  raf = requestAnimationFrame(frame); return inst;
}

window.DiaoYu = {
  start(host) { live = create(host); },
  exit() { live?.stop(); live = null; },
  get debug() { return live; },
};
})();
