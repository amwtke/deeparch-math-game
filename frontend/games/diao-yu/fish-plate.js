// === 海底钓鱼 (diao-yu) 图鉴里的一页:一种鱼的资料 ===
// 左边是它在自己那层水里游,下面按真实大小和“你”(或者你的手) 比一比;右边是资料 (facts.js)。没钓到的只有黑影和线索。
// window.DiaoYuPlate.create(root, { on, calm, page, stars }) → { open(kind, { order, caught, from }), close(), isOpen, stop() }

(function () {
const { el } = window.Render, { FISH, sprite, INK } = window.DiaoYuArt, FACTS = window.DiaoYuFacts;
const ZONES = [['浅海', '#7fd4f2', '#2a97cf'], ['中层', '#3f9fd6', '#14588f'], ['深海', '#1b4f86', '#071b38']], OLD = ['远古的海', '#8f86c4', '#33275e'];
const KID = 1.2, HAND = .14, SMALL = .5; // 孩子多高、手多长 (米);比 SMALL 短的鱼和手比

// 剪影:一行一个字符串,x 是有颜色的格子
const shape = rows => { const e = document.createElement('canvas'), c = (e.width = rows[0].length, e.height = rows.length, e.getContext('2d')); c.fillStyle = INK; rows.forEach((r, y) => [...r].forEach((v, x) => { if (v === 'x') c.fillRect(x, y, 1, 1); })); return e; };
const kid = shape(['...xxxx...', '..xxxxxx..', '..xxxxxx..', '..xxxxxx..', '...xxxx...', '....xx....', '..xxxxxx..', '.xxxxxxxx.', 'xx.xxxx.xx', 'xx.xxxx.xx', 'xx.xxxx.xx', 'x..xxxx..x', '...xxxx...', '...xxxx...', '...x..x...', '...x..x...', '...x..x...', '...x..x...', '..xx..xx..']);
const hand = shape(['....x.x...', '..x.x.x...', '..x.x.x.x.', '..x.x.x.x.', '..x.x.x.x.', '..xxxxxxx.', 'x.xxxxxxx.', 'xxxxxxxxx.', '.xxxxxxxx.', '..xxxxxxx.', '...xxxxx..', '...xxxxx..', '...xxxxx..']);
function dark(kind) { const s = sprite(kind)[0], e = document.createElement('canvas'), c = (e.width = s.width, e.height = s.height, e.getContext('2d')); c.drawImage(s, 0, 0); c.globalCompositeOperation = 'source-in'; c.fillStyle = INK; c.fillRect(0, 0, e.width, e.height); return e; }

function create(root, { on, calm, page, stars, rodName }) {
  const $ = {}, box = el('div', { class: 'dy-plate', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'dy-plate-name' }); box.hidden = true;
  box.innerHTML = `<div class="dy-page"><div class="dy-look"><div class="dy-water"><canvas data-p="view"></canvas><span class="dy-zone" data-p="zone"></span></div><canvas class="dy-scale" data-p="scale" role="img"></canvas></div>
    <div class="dy-text"><div class="dy-head"><h2 id="dy-plate-name" data-p="name"></h2><span class="dy-kin" data-p="kin"></span><p data-p="latin"></p></div><dl class="dy-nums" data-p="nums"></dl><dl class="dy-rows" data-p="rows"></dl><p class="dy-fun" data-p="fun"></p></div>
    <div class="dy-foot"><button class="tf-btn" data-p="prev" aria-label="上一种">◀</button><span data-p="count"></span><button class="tf-btn" data-p="next" aria-label="下一种">▶</button><button class="tf-btn tf-red" data-p="shut">关上</button></div></div>`;
  box.querySelectorAll('[data-p]').forEach(e => { $[e.dataset.p] = e; }); root.append(box);
  let kind = null, order = [], caught = {}, from = null, raf = 0, last = 0, t = 0; const dots = Array.from({ length: 14 }, () => [Math.random(), Math.random(), .5 + Math.random()]);

  function sized(cv) { const w = cv.clientWidth, h = cv.clientHeight, d = Math.min(2, devicePixelRatio || 1), c = cv.getContext('2d'); if (cv.width !== Math.round(w * d) || cv.height !== Math.round(h * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d); } c.setTransform(d, 0, 0, d, 0, 0); c.imageSmoothingEnabled = false; return [c, w, h]; }
  function swim() { // 鱼在水里:越深越暗,浅海有光柱,深海飘着小亮点
    const [c, w, h] = sized($.view), F = FISH[kind], [, top, low] = F.ancient ? OLD : ZONES[F.depth], n = 9; if (!w) return;
    const mix = k => { const a = parseInt(top.slice(1), 16), b = parseInt(low.slice(1), 16), m = s => Math.round((a >> s & 255) * (1 - k) + (b >> s & 255) * k); return `rgb(${m(16)},${m(8)},${m(0)})`; };
    for (let i = 0; i < n; i++) { c.fillStyle = mix(i / (n - 1)); c.fillRect(0, Math.floor(h * i / n), w, Math.ceil(h / n) + 1); }
    if (F.depth < 2) { c.fillStyle = '#ffffff1c'; for (const [x, s] of [[.1, .1], [.38, .06], [.66, .13]]) { const a = (x + Math.sin(t * .3 + x * 9) * .015) * w; c.beginPath(); c.moveTo(a, 0); c.lineTo(a + s * w, 0); c.lineTo(a + s * w - h * .4, h); c.lineTo(a - h * .4, h); c.fill(); } }
    c.fillStyle = F.depth < 2 ? '#ffffff70' : '#bfe9ff80'; for (const [x, y, v] of dots) { const s = Math.round(2 + v * 2); c.fillRect(Math.round(x * w), Math.round(((y - t * .04 * v) % 1 + 1) % 1 * h), s, s); }
    const s = caught[kind] ? sprite(kind)[Math.floor(t * 2.5) % 2] : dark(kind), k = Math.max(1, Math.min(w * .7 / s.width, h * .66 / s.height, 7)), x = w / 2 + Math.sin(t * .5) * w * .03, y = h / 2 + Math.sin(t * 1.2) * h * .025;
    c.globalAlpha = caught[kind] ? 1 : .5; c.drawImage(s, Math.round(x - s.width * k / 2), Math.round(y - s.height * k / 2), Math.round(s.width * k), Math.round(s.height * k)); c.globalAlpha = 1;
  }
  function scale() { // 真实大小比一比:两个剪影站在同一条线上,下面一把尺
    const [c, w, h] = sized($.scale), D = FACTS[kind], s = dark(kind), small = D.len < SMALL, me = small ? hand : kid, mh = small ? HAND : KID, mw = mh * me.width / me.height; if (!w) return; c.clearRect(0, 0, w, h);
    const fw = D.tall ? D.len * s.width / s.height : D.len, fh = fw * s.height / s.width, base = h - 24, gap = 26, k = Math.min((w - 24 - gap) / (fw + mw), (base - 6) / Math.max(fh, mh)), x0 = (w - (fw + mw) * k - gap) / 2, cx = x0 + fw * k + gap;
    c.drawImage(s, x0, base - fh * k, fw * k, fh * k); c.globalAlpha = .55; c.drawImage(me, cx, base - mh * k, mw * k, mh * k); c.globalAlpha = 1; c.fillStyle = INK; c.fillRect(8, base + 1, w - 16, 2);
    const unit = [10, 5, 1, .5, .1, .05, .01].find(u => u * k <= w * .4) || .01, name = unit >= 1 ? `${unit} 米` : `${Math.round(unit * 100)} 厘米`; c.font = '14px "ZCOOL KuaiLe","PingFang SC",sans-serif'; c.textBaseline = 'top'; c.textAlign = 'left';
    c.fillRect(8, base + 9, unit * k, 3); c.fillRect(8, base + 6, 2, 9); c.fillRect(6 + unit * k, base + 6, 2, 9); c.fillText(name, 14 + unit * k, base + 5); c.textAlign = 'right'; c.fillText(small ? '你的手' : '你', Math.min(w - 8, cx + mw * k / 2 + (small ? 21 : 7)), base + 5);
    $.scale.setAttribute('aria-label', `和${small ? '你的手' : '你'}比一比大小`);
  }
  function paint() {
    const F = FISH[kind], D = FACTS[kind], n = caught[kind] || 0, pair = (name, value, more) => el('div', null, [el('dt', null, name), el('dd', null, value), ...(more ? [el('small', null, more)] : [])]);
    box.classList.toggle('dy-secret', !n); const zone = D.when ? OLD[0] : ZONES[F.depth][0]; $.zone.textContent = n && !D.when ? `在${zone}钓到` : zone; $.name.textContent = n ? F.name : '？？？';
    $.kin.textContent = !n || !D.kin ? '' : D.kin === '想象的鱼' ? D.kin : `不是鱼，是${D.kin}`; $.kin.hidden = !$.kin.textContent;
    $.latin.replaceChildren(...(n ? [D.real !== F.name && el('span', null, D.real), D.latin && el('i', { lang: 'la' }, D.latin)].filter(Boolean) : ['还没见过它']));
    $.nums.replaceChildren(...(n ? [pair(D.sizeName || '身长', D.size), pair('体重', D.weight, D.like && `像${D.like}`), D.when ? pair('活在', D.when) : pair('住在', D.home)] : [pair('身长', '？'), pair('体重', '？'), pair('住在', zone)]));
    $.rows.replaceChildren(...(n ? [pair('爱吃', D.eat), pair('习性', D.habit)] : [pair('线索', F.rod ? `用${rodName(F.rod)}，升到 ${F.lv} 级，答对题就有机会引来它。` : F.rare ? '稀有的鱼。答对题钩住鱼的时候，它有时会突然现身。' : kind === 'silver' ? '集齐四颗珍珠，它会成群游过来。' : `它住在${ZONES[F.depth][0]}，多钓几次就能遇见。`)]));
    $.fun.hidden = !n; $.fun.textContent = n ? D.fun : ''; $.count.textContent = n ? `${'⭐'.repeat(stars(kind, n))}${'☆'.repeat(3 - stars(kind, n))} 钓到 ${n} 条` : '还没钓到'; $.scale.hidden = !n;
    if (n) scale(); t = 0; swim();
  }
  function frame(now) { raf = requestAnimationFrame(frame); const dt = Math.max(0, Math.min(.05, (now - last) / 1000 || 0)); /* 第一帧的 now 可能比打开时早 */ last = now; t += dt; swim(); }
  const go = d => { page(); kind = order[(order.indexOf(kind) + d + order.length) % order.length]; box.scrollTop = 0; paint(); };
  function close() { if (box.hidden) return; box.hidden = true; cancelAnimationFrame(raf); from?.(kind); }
  on($.prev, 'click', () => go(-1)); on($.next, 'click', () => go(1)); on($.shut, 'click', close); on(box, 'click', e => { if (e.target === box) close(); });
  on(window, 'keydown', e => { if (box.hidden || !/^Arrow(Left|Right)$/.test(e.key)) return; e.preventDefault(); go(e.key === 'ArrowLeft' ? -1 : 1); });
  const ro = new ResizeObserver(() => { if (!box.hidden) { swim(); if (!$.scale.hidden) scale(); } }); ro.observe(box);
  return {
    open(k, o) { kind = k; ({ order, caught, from } = o); page(); box.hidden = false; box.scrollTop = 0; paint(); $.shut.focus(); cancelAnimationFrame(raf); if (!calm) { last = performance.now(); raf = requestAnimationFrame(frame); } },
    close, get isOpen() { return !box.hidden; }, stop() { cancelAnimationFrame(raf); ro.disconnect(); },
  };
}
window.DiaoYuPlate = { create };
})();
