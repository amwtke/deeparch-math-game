// === 海底钓鱼 (diao-yu) 的鱼竿商城 ===
// 左边是会动的预览 (点几级就看几级的特效),右边是全部鱼竿。点一根先看,再按大按钮买、升级或装上。
// 钱和等级都以后端返回的为准。window.DiaoYuRodShop.create(root, { on, calm, sfx, onChange, onClose })

(function () {
const { el } = window.Render, { FISH, sprite, ROD, scenery } = window.DiaoYuArt, { RODS, icon, boat, fx } = window.DiaoYuRods;
const MONEY = { coins: '💰', gems: '💎' }, MONEY_NAME = { coins: '金币', gems: '宝石' };
const LOOP = 5.2; // 预览几秒放一遍

function create(root, { on, calm, sfx, onChange, onClose }) {
  const $ = {}, box = el('div', { class: 'dy-shop', role: 'dialog', 'aria-label': '鱼竿商城' }); box.hidden = true;
  box.innerHTML = `<div class="dy-book-top"><b>鱼竿商城</b><span class="dy-money" data-s="money"></span><button class="tf-btn tf-red" data-s="shut">关上</button></div>
    <div class="dy-shop-body"><div class="dy-show"><canvas data-s="view"></canvas><div class="dy-show-text"><b data-s="name"></b><span data-s="speed"></span></div>
      <div class="dy-levels" data-s="levels"></div><button class="tf-btn dy-deal" data-s="deal"></button><div class="dy-hint" data-s="hint" role="status"></div></div><div class="dy-rods" data-s="rods"></div></div>`;
  box.querySelectorAll('[data-s]').forEach(e => { $[e.dataset.s] = e; }); root.append(box);
  const c = $.view.getContext('2d'), show = fx(calm); let shop = null, caught = {}, kind = 'wood', level = 1, busy = false, raf = 0, last = 0, t = 0, W = 0, H = 0, bg = null, did = 0;

  const owned = k => shop.levels[k] || 0, top = k => (k === 'wood' ? 1 : Object.keys(shop.upgrade_gems).length + 1);
  function look(k, lv) { kind = k; level = lv; t = 0; did = 0; show.clear(); $.hint.textContent = ''; paint(); }
  function paint() {
    $.money.replaceChildren(el('span', { 'aria-label': `金币 ${shop.coins}` }, `💰${shop.coins}`), el('span', { 'aria-label': `宝石 ${shop.gems}` }, `💎${shop.gems}`));
    const R = RODS[kind], have = owned(kind), n = top(kind), fast = Math.round((shop.rods[kind].speed + (level - 1) * shop.level_speed - 1) * 100);
    $.name.textContent = R.name; $.speed.textContent = fast ? `收线快 ${fast}%` : '';
    $.levels.replaceChildren(...(n === 1 ? [el('div', { class: 'dy-say' }, R.say[0])] : R.say.map((text, i) => { const b = el('button', { class: 'dy-level' + (i + 1 === level ? ' dy-now' : '') + (i < have ? ' dy-have' : ''), 'aria-pressed': String(i + 1 === level) }, [el('i', null, '⭐'.repeat(i + 1)), el('span', null, text), ...luring(i + 1)]); b.addEventListener('click', () => { sfx.page(); look(kind, i + 1); }); return b; })));
    const next = have + 1, d = !have ? { act: 'buy', word: '买下来', pay: shop.rods[kind].pay, price: shop.rods[kind].price } : have < n && level > have ? { act: 'upgrade', word: `升到 ${next} 级`, pay: 'gems', price: shop.upgrade_gems[next] } : shop.equipped !== kind ? { act: 'equip', word: '用这根' } : have < n ? { act: 'upgrade', word: `升到 ${next} 级`, pay: 'gems', price: shop.upgrade_gems[next] } : null;
    const lack = d?.pay ? d.price - shop[d.pay] : 0; $.deal.disabled = !d || lack > 0 || busy; $.deal.dataset.act = d?.act || ''; $.deal.className = 'tf-btn dy-deal ' + (d?.act === 'equip' ? 'tf-green' : 'tf-gold');
    $.deal.textContent = !d ? '正在用' : lack > 0 ? `${d.word} ${MONEY[d.pay]}${d.price}，还差 ${lack}` : d.word + (d.pay ? ` ${MONEY[d.pay]}${d.price}` : '');
    if (!$.hint.textContent && lack > 0) $.hint.textContent = d.pay === 'gems' ? '钓上一条鱼就有 1 颗宝石，稀有鱼有 5 颗' : '做对加法、乘法、除法题就有金币';
    else if (!$.hint.textContent && !have && level > 1) $.hint.textContent = '刚买来是 1 级，再用宝石升级';
    $.rods.replaceChildren(...Object.keys(shop.rods).filter(k => RODS[k]).map(k => { const h = owned(k), p = shop.rods[k], b = el('button', { class: 'dy-rod' + (k === kind ? ' dy-now' : '') + (h ? ' dy-have' : ''), 'aria-pressed': String(k === kind) }, [pic(k), el('b', null, RODS[k].name), el('small', null, h ? (top(k) === 1 ? '送给你的' : '⭐'.repeat(h) + '☆'.repeat(top(k) - h)) : `${MONEY[p.pay]}${p.price}`)]);
      b.style.setProperty('--rod', RODS[k].c); b.style.setProperty('--rod-hi', RODS[k].hi); if (k === shop.equipped) b.append(el('em', null, '在用')); b.addEventListener('click', () => { sfx.page(); look(k, h || 1); }); return b; }));
  }
  // 这一级才钓得到的鱼,没钓到过的是黑影
  const luring = lv => Object.keys(FISH).filter(k => FISH[k].rod === kind && FISH[k].lv === lv).map(k => { const s = sprite(k)[0], e = document.createElement('canvas'), z = Math.min(1, 34 / s.height, 60 / s.width); e.width = s.width; e.height = s.height; e.style.width = s.width * z + 'px'; e.className = 'dy-lure' + (caught[k] ? '' : ' dy-dark'); e.setAttribute('role', 'img'); e.setAttribute('aria-label', caught[k] ? FISH[k].name : '还没钓到的鱼'); e.getContext('2d').drawImage(s, 0, 0); return e; });
  function pic(k) { const s = icon(k), e = document.createElement('canvas'); e.width = s.width; e.height = s.height; e.getContext('2d').drawImage(s, 0, 0); return e; }

  on($.deal, 'click', async () => {
    const act = $.deal.dataset.act; if (!act || busy) return; busy = true; $.deal.disabled = true; let r;
    try { r = await (act === 'buy' ? Api.buyRod(kind) : act === 'upgrade' ? Api.upgradeRod(kind, owned(kind) + 1) : Api.equipRod(kind)); } catch (e) { console.error('鱼竿商城', act, e); }
    busy = false; if (!r) { $.hint.textContent = '没成功，再点一次试试'; try { shop = await Api.getRodShop(); } catch {} if (!box.hidden) paint(); return; }
    shop = r; onChange(shop); if (box.hidden) return; look(kind, owned(kind)); if (act === 'equip') { sfx.page(); return; }
    sfx.levelUp(); $.hint.textContent = act === 'buy' ? `${RODS[kind].name}是你的啦！` : `${RODS[kind].name}升到 ${owned(kind)} 级啦！` + (luring(owned(kind)).length ? '能钓到新的鱼了！' : ''); box.classList.remove('dy-yay'); void box.offsetWidth; box.classList.add('dy-yay'); paint();
  });
  on($.shut, 'click', close);

  /* ---------- 预览:自己下钩、收线、上船,一遍一遍放 ---------- */
  function fit() { const r = $.view.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1); if (!r.width || (W === r.width && H === r.height)) return; W = r.width; H = r.height; $.view.width = W * dpr; $.view.height = H * dpr; c.setTransform(dpr, 0, 0, dpr, 0, 0); c.imageSmoothingEnabled = false; bg = scenery(W, H, H * .36); }
  function frame(now) {
    raf = requestAnimationFrame(frame); const dt = Math.min(.05, (now - last) / 1000 || 0); last = now; fit(); if (!W) return; t += dt; if (t > LOOP) { t = 0; did = 0; }
    const S = Math.min(W / 420, H / 330), sea = H * .36, b = 1.7 * S, bx = W / 2 - ROD.x * b * .8, by = sea - 44 * b, tipAt = [bx + ROD.x * b, by + ROD.y * b], deep = [W * .7, H * .8], ease = k => k * k * (3 - 2 * k), rest = [tipAt[0], sea + 8 * S];
    const state = t < .5 ? 'cast' : t < .8 ? 'bite' : t < 2.5 ? 'reel' : t < 3 ? 'land' : 'done', k = state === 'cast' ? ease(t / .5) : state === 'bite' ? 1 : state === 'reel' ? 1 - ease((t - .8) / 1.7) : 0, hook = [rest[0] + (deep[0] - rest[0]) * k, rest[1] + (deep[1] - rest[1]) * k];
    const s = sprite('clown')[Math.floor(t * 6) % 2], q = 2.4 * S, r = s.width * q * .55, fish = state === 'done' ? null : state === 'cast' ? { x: deep[0], y: deep[1] } : { x: hook[0], y: hook[1] + (state === 'bite' ? 0 : r * .8) };
    if (state === 'land') { const z = (t - 2.5) / .5; fish.x += (bx + 28 * b - fish.x) * z; fish.y += (by + 28 * b - fish.y) * z - Math.sin(z * Math.PI) * 30 * S; }
    const sc = { rod: kind, lv: level, S, t, state, top: tipAt, hook, fish: state === 'bite' || state === 'reel' ? { ...fish, r } : null, W, H, sea, red: 0, shake: state === 'reel' ? Math.sin(t * 40) : 0 };
    if (state === 'land' && did < 1) { did = 1; show.burst(sc, tipAt[0], sea, 34); } if (state === 'done' && did < 2) { did = 2; show.burst(sc, bx + 34 * b, by + 20 * b, 26); show.big(sc); }
    show.step(dt, sc); c.drawImage(bg, 0, 0, bg.width * 4, bg.height * 4); const B = boat(kind); c.drawImage(B, bx, by, B.width * b, B.height * b);
    if (state !== 'land') { if (kind === 'wood') { c.strokeStyle = '#fff'; c.lineWidth = 2.5; c.beginPath(); c.moveTo(...tipAt); c.lineTo(...hook); c.stroke(); } else show.line(c, sc); }
    show.aura(c, sc); if (fish) { c.save(); c.translate(fish.x, fish.y); c.rotate(state === 'reel' ? -Math.PI / 2 + Math.sin(t * 12) * .15 : state === 'land' ? (t - 2.5) * 9 : 0); c.drawImage(s, -s.width * q / 2, -s.height * q / 2, s.width * q, s.height * q); c.restore(); } show.front(c, sc);
  }

  async function open() {
    sfx.page(); let r; try { [r, { caught }] = await Promise.all([Api.getRodShop(), Api.getFishAlbum()]); } catch (e) { console.error('getRodShop', e); return false; }
    shop = r; onChange(shop); box.hidden = false; box.scrollTop = 0; look(shop.equipped, owned(shop.equipped)); cancelAnimationFrame(raf); raf = requestAnimationFrame(frame); $.shut.focus(); return true;
  }
  function close() { if (box.hidden) return; box.hidden = true; cancelAnimationFrame(raf); show.clear(); onClose(); }
  return { open, close, stop() { cancelAnimationFrame(raf); }, get isOpen() { return !box.hidden; }, look };
}

window.DiaoYuRodShop = { create };
})();
