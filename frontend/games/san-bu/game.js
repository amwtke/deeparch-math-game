// === 英语三步闯关 (san-bu) 主控制器 ===
// 初一英语综合填空:每个空走三步 —— 找谓语、定词性、定形式。
// 题库和判分都在后端 (backend/grammar.py),进度和错题本存在后端。
// 前两步是教学脚手架,在这里即时检查;第三步的答案交给后端判。
// 挂 window.SanBu = { start, exit }
//
// 屏幕: home (关卡页) / play (单句三步) / passage (短文) / result (结算) / book (错题本)
//
//   home ──┬─► play ──► result ──► home / 下一关 / 错题重练
//          ├─► passage (交卷后原地出结果) ──► play (三步复盘)
//          └─► book ──► play (错题重练)

(function () {
  const R = window.Render;
  if (!R) throw new Error('san-bu/game.js: render.js 必须先加载');
  if (!window.Explain) throw new Error('san-bu/game.js: explain.js 必须先加载');
  const { el } = R;

  // ---- 题库 (GET /api/grammar/bank,内容固定,拉一次就缓存) ----
  let CATS = [];      // 第二步的词性选项 [{key, name, short, desc}]
  let CAT = {};       // key → 选项
  let TAG = {};       // 考点 id → 名字
  let RULE = {};      // 考点 id → 第三步规则提示
  let GROUPS = [];    // [{name, desc}]
  let STAGES = [];    // 有序关卡,每关带 items
  let SM = {};        // stage id → stage
  let IT = {};        // item id → item (item.st 指回所属关卡)
  let GLOSS = {};     // 讲解卡片: pred / cat / cat:<词性> / form / tag:<考点>

  // ---- 后端进度 ----
  let progress = null;  // GET /api/grammar/progress
  let bookN = 0;        // 错题本里有几个空 (答题后后端直接返回最新值)

  // ---- 运行态 ----
  let headEl = null;
  let bodyEl = null;
  let session = 0;      // start/exit 时 +1,用来丢掉退出后才回来的请求
  let run = null;       // 单句三步的这一轮
  let runP = null;      // 短文这一篇
  let tick = null;      // 短文计时器
  let ui = {};          // 当前屏幕上要局部重画的节点
  let cleanups = [];

  const HINT = /^[(（].*[)）][.,!?]*$/;   // 句子里的提示词,如 (love) 或 (you)?

  // ============== 小工具 ==============

  function fmt(sec) {
    const s = Math.abs(Math.round(sec));
    return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2);
  }

  function stageTitle(st) {
    return st.group + ' · ' + st.name;
  }

  function btn(label, onclick, variant) {
    return el('button', { type: 'button', class: 'menu-btn ' + (variant || ''), onclick }, label);
  }

  function backBtn() {
    return el('button', { type: 'button', class: 'back-btn', onclick: goHome }, '← 关卡');
  }

  function shake(node) {
    node.classList.remove('shake');
    void node.offsetWidth;  // 重新触发动画
    node.classList.add('shake');
  }

  function append(parent, kids) {
    kids.forEach(k => { if (k) parent.append(k); });
  }

  function toast(text) {
    const t = el('div', { class: 'sb-toast', role: 'status' }, text);
    document.body.appendChild(t);
    const timer = setTimeout(() => t.remove(), 2200);
    cleanups.push(() => { clearTimeout(timer); t.remove(); });
  }

  // ============== 讲解弹窗 ==============
  // 页面上带 "?" 的词都能点:谓语、词性、形式,还有解析前面的词性/考点标签。

  // keys 是讲解卡片的 key,按顺序排成一页;focus 是一打开就滚到的那张
  function explain(keys, title, focus) {
    Explain.open({
      title, entries: keys.map(k => GLOSS[k]), intro: keys.length > 1,
      focus: focus ? keys.indexOf(focus) : 0,
    });
  }

  function explainPred() {
    explain(['pred']);
  }

  // 词性:总览 + 每一类词,一页讲全
  function explainCats() {
    explain(['cat'].concat(CATS.map(c => 'cat:' + c.key)), '词性');
  }

  // 形式:总览 + 每个考点。tag 给了就直接滚到那个考点
  // (没有规则提示的关卡不给 tag,免得把"这道题考什么"说出来)
  function explainForm(tag) {
    explain(['form'].concat(Object.keys(TAG).map(t => 'tag:' + t)), '形式', tag ? 'tag:' + tag : null);
  }

  // 解析前面的两个标签:这个空的词性、考点
  function itemChips(it) {
    return [
      Explain.chip(CAT[it.category].name, () => explain(['cat:' + it.category])),
      Explain.chip(TAG[it.tag], () => explain(['tag:' + it.tag])),
    ];
  }

  // ============== 加载 ==============

  function adoptBank(b) {
    CATS = b.categories;
    CAT = {};
    CATS.forEach(c => { CAT[c.key] = c; });
    TAG = b.tags;
    RULE = b.rules;
    GROUPS = b.groups;
    STAGES = b.stages;
    GLOSS = b.glossary || {};
    SM = {};
    IT = {};
    STAGES.forEach(st => {
      SM[st.id] = st;
      st.items.forEach(it => { it.st = st; IT[it.id] = it; });
    });
  }

  function adoptProgress(p) {
    progress = p;
    bookN = p.book.length;
  }

  async function load() {
    const my = session;
    bodyEl.innerHTML = '';
    bodyEl.appendChild(el('div', { class: 'loading' }, '📝 加载中...'));
    try {
      const [b, p] = await Promise.all([
        STAGES.length ? null : Api.getGrammarBank(),
        Api.getGrammarProgress(),
      ]);
      if (my !== session) return;
      if (b) adoptBank(b);
      adoptProgress(p);
      show('home');
    } catch (e) {
      console.error('san-bu load failed', e);
      if (my !== session) return;
      bodyEl.innerHTML = '';
      bodyEl.appendChild(el('div', { class: 'sb-wrap' }, el('div', { class: 'sb-paper sb-empty' }, [
        '题目没加载出来，看看电脑上的服务器开着没有。',
        el('div', { class: 'sb-row' }, btn('再试一次', load, 'gold')),
      ])));
    }
  }

  // 重新拉进度。返回 false 表示期间已经退出了游戏,调用方别再画。
  async function refreshProgress() {
    const my = session;
    try {
      const p = await Api.getGrammarProgress();
      if (my !== session) return false;
      adoptProgress(p);
    } catch (e) {
      console.error('san-bu progress failed', e);
      if (my !== session) return false;
    }
    return true;
  }

  // ============== 屏幕切换 ==============

  const SCREENS = {
    home: renderHome,
    play: renderPlay,
    passage: renderPassage,
    result: renderResult,
    book: renderBook,
  };

  function show(name, arg) {
    if (name !== 'passage' && tick) { clearInterval(tick); tick = null; }
    renderHead();
    ui = {};
    bodyEl.innerHTML = '';
    const wrap = el('div', { class: 'sb-wrap' });
    bodyEl.appendChild(wrap);
    SCREENS[name](wrap, arg);
    bodyEl.scrollTop = 0;
  }

  async function goHome() {
    run = null;
    runP = null;
    if (await refreshProgress()) show('home');
  }

  async function openBook() {
    if (!progress) return;
    run = null;
    runP = null;
    if (await refreshProgress()) show('book');
  }

  async function openStage(id) {
    // 先拉一次进度:刚过关时,下一关是后端解锁的
    if (!(await refreshProgress())) return;
    const st = SM[id];
    if (!st || !progress.stages[id].unlocked) return;
    Audio.key();
    if (st.kind === 'passage') startPassage(id);
    else startDrill(st.items.map(it => it.id), { mode: 'drill', label: stageTitle(st), sid: id });
  }

  function renderHead() {
    headEl.innerHTML = '';
    const passed = progress ? progress.passed_count : 0;
    append(headEl, [
      el('button', {
        type: 'button', class: 'sb-chip', 'aria-label': '回到游戏首页',
        onclick: () => Platform.exit(),
      }, '🏠'),
      el('button', { type: 'button', class: 'sb-title', onclick: () => { if (progress) goHome(); } },
        '📝 英语三步闯关'),
      el('button', {
        type: 'button', class: 'sb-chip', 'aria-label': '声音开关',
        onclick: () => { Audio.toggle(); renderHead(); },
      }, Audio.isMuted() ? '🔇' : '🔊'),
      el('button', { type: 'button', class: 'sb-chip', onclick: openBook },
        ['📕', el('span', { class: 'sb-chip-label' }, '错题本'), el('b', null, String(bookN))]),
      el('span', { class: 'sb-chip' },
        ['⭐', el('span', { class: 'sb-chip-label' }, '过关'), el('b', null, passed + '/' + (STAGES.length || 12))]),
    ]);
  }

  // ============== 关卡页 ==============

  function renderHome(wrap) {
    wrap.appendChild(el('div', { class: 'sb-paper sb-hero' }, [
      el('div', { class: 'sb-eyebrow' }, '七年级英语 · 综合填空'),
      el('h1', { class: 'sb-h1' }, '每个空，都走三步'),
      el('div', { class: 'sb-sent sb-demo', 'aria-label': '示范：原卷第 72 题' }, [
        'Every Saturday, book ',
        el('span', { class: 'sb-slot' }, [
          el('span', { class: 'sb-blank' }, [
            el('span', { class: 'sb-tag' }, 'n.'),
            el('span', { class: 'sb-fill' }, 'lovers'),
          ]),
          ' ',
          el('span', { class: 'sb-hint' }, '(love)'),
        ]),
        ' ',
        el('span', { class: 'sb-w sb-circ' }, 'go'),
        ' to read in Cubbon Park.',
      ]),
      el('ol', { class: 'sb-steps3' }, [
        demoStep(1, ['找', Explain.term('谓语', explainPred)], '用红框圈出已有的动词 go，所以 love 不能再当动词。'),
        demoStep(2, ['定', Explain.term('词性', explainCats)], '空格在 go 前面，句子缺主语，要名词，标上 n.。'),
        demoStep(3, ['定', Explain.term('形式', () => explainForm())], 'go 没加 s，主语是复数，写下 lovers。'),
      ]),
    ]));

    GROUPS.forEach(g => {
      wrap.appendChild(el('h2', { class: 'sb-gh' }, [g.name, el('small', null, g.desc)]));
      wrap.appendChild(el('div', { class: 'sb-stages' },
        STAGES.filter(st => st.group === g.name).map(stageButton)));
    });

    wrap.appendChild(el('p', { class: 'sb-fine' }, [
      '过关标准：5 到 7 个空的关卡最多错 1 个，10 个空的关卡最多错 2 个。过关后解锁下一关；第七单元和试卷专练不用解锁。',
      el('button', { type: 'button', class: 'sb-link', onclick: toggleUnlockAll },
        progress.unlock_all ? '恢复按顺序解锁' : '家长：全部解锁'),
    ]));
  }

  function demoStep(n, title, text) {
    return el('li', null, [el('i', null, String(n)), el('b', null, title), el('span', null, text)]);
  }

  function stageButton(st) {
    const p = progress.stages[st.id];
    const n = st.items.length;
    const desc = n + ' 个空' + (st.kind === 'passage' && !st.time_limit ? '，不限时' : '');
    const status = !p.unlocked ? '🔒 未解锁'
      : p.passed ? '⭐ 过关'
      : p.attempted ? '最好 ' + p.best + '/' + n
      : '▶ 开始';
    return el('button', {
      type: 'button',
      class: 'sb-stage' + (p.passed ? ' passed' : '') + (p.unlocked ? '' : ' locked'),
      disabled: p.unlocked ? null : 'disabled',
      onclick: p.unlocked ? () => openStage(st.id) : null,
    }, [
      el('span', { class: 'sb-stage-name' }, st.label),
      el('span', { class: 'sb-stage-desc' }, desc),
      el('span', { class: 'sb-stage-status' }, status),
    ]);
  }

  async function toggleUnlockAll() {
    const my = session;
    let p;
    try {
      p = await Api.setGrammarUnlockAll(!progress.unlock_all);
    } catch (e) {
      if (my === session) toast('没连上，再试一次');
      return;
    }
    if (my !== session) return;
    adoptProgress(p);
    const y = bodyEl.scrollTop;
    show('home');
    bodyEl.scrollTop = y;
  }

  // ============== 单句三步 ==============
  // mode: 'drill' 正常闯关 / 'book' 错题重练 / 'review' 短文交卷后的三步复盘

  function startDrill(ids, o) {
    runP = null;
    run = {
      ids: ids.slice(), i: 0, mode: o.mode, label: o.label, sid: o.sid || null,
      res: [], streak: 0,
    };
    resetItem();
    show('play');
  }

  function resetItem() {
    Object.assign(run, {
      step: 1,          // 1 找谓语 / 2 定词性 / 3 定形式 / 4 看解析
      m1: 0,            // 第一步点错几次
      m2: 0,            // 第二步选错几次
      circ: -1,         // 圈出的词的下标,或 'blank' (空格本身是谓语)
      cat: null, val: null, fix: null, fb: null,
      busy: false, t0: Date.now(),
    });
  }

  function cur() {
    return IT[run.ids[run.i]];
  }

  function renderPlay(wrap) {
    ui.count = el('span', { class: 'sb-count' });
    ui.dots = el('div', { class: 'sb-dots' });
    ui.sent = el('div', { class: 'sb-paper sb-sent' });
    ui.trail = ['1 找谓语', '2 定词性', '3 定形式'].map(t => el('li', null, t));
    ui.panel = el('div', { class: 'sb-paper sb-panel' });
    wrap.append(
      el('div', { class: 'sb-bar' }, [backBtn(), el('span', { class: 'sb-bar-title' }, run.label), ui.count]),
      ui.dots,
      ui.sent,
      el('ol', { class: 'sb-trail' }, ui.trail),
      ui.panel,
    );
    drawItem();
  }

  function drawItem() {
    const it = cur();
    const box = ui.sent;
    box.innerHTML = '';
    box.className = 'sb-paper sb-sent' + (run.step === 1 ? ' sb-pick' : '');
    const toks = it.sentence.split(' ');
    for (let i = 0; i < toks.length; i++) {
      const tok = toks[i];
      if (tok.indexOf('{}') === 0) {
        const blank = el('span', { class: 'sb-blank' + (run.circ === 'blank' ? ' sb-circ' : '') });
        if (run.fix) blank.appendChild(el('span', { class: 'sb-fix' }, run.fix));
        else if (run.cat) blank.appendChild(el('span', { class: 'sb-tag' }, CAT[run.cat].short));
        if (run.val != null) {
          blank.appendChild(el('span', { class: 'sb-fill' + (run.fix ? ' bad' : '') }, run.val));
        }
        const slot = el('span', { class: 'sb-slot' }, [blank, tok.slice(2)]);
        if (toks[i + 1] && HINT.test(toks[i + 1])) {
          slot.append(' ', el('span', { class: 'sb-hint' }, toks[i + 1]));
          i++;
        }
        box.append(slot, ' ');
      } else if (HINT.test(tok)) {
        box.append(el('span', { class: 'sb-hint' }, tok), ' ');
      } else {
        const w = el('button', {
          type: 'button',
          class: 'sb-w' + (run.circ === i ? ' sb-circ' : ''),
          disabled: run.step === 1 ? null : 'disabled',
        }, tok);
        const idx = i;
        if (run.step === 1) w.onclick = () => onWord(w, idx);
        box.append(w, ' ');
      }
    }

    ui.count.textContent = '第 ' + (run.i + 1) + ' / ' + run.ids.length + ' 题' +
      (run.streak > 1 ? ' · 连对 ' + run.streak : '');
    ui.dots.innerHTML = '';
    run.ids.forEach((_, k) => {
      const r = run.res[k];
      const cls = k === run.i && run.step < 4 ? ' cur' : r ? (r.ok ? ' ok' : ' bad') : '';
      ui.dots.appendChild(el('span', { class: 'sb-dot' + cls }));
    });
    ui.trail.forEach((li, k) => {
      const n = k + 1;
      li.className = run.step > n ? 'done' : run.step === n ? 'on' : '';
    });
    drawPanel();
  }

  function fbNode() {
    return run.fb ? el('p', { class: 'sb-fb ' + run.fb[0], role: 'status' }, run.fb[1]) : null;
  }

  // 只换掉反馈那一行,不重画整个面板 (保留输入框里的字、选错的按钮状态)
  function setFb(kind, text) {
    run.fb = [kind, text];
    const old = ui.panel.querySelector('.sb-fb');
    const node = fbNode();
    if (old) old.replaceWith(node);
    else ui.panel.appendChild(node);
  }

  function drawPanel() {
    const it = cur();
    const p = ui.panel;
    p.innerHTML = '';

    if (run.step === 1) {
      append(p, [
        el('p', { class: 'sb-ask' }, ['第一步　找', Explain.term('谓语', explainPred)]),
        el('p', { class: 'sb-tip' }, '点一下句子里已经有的谓语动词，用红框把它圈出来。'),
        el('div', { class: 'sb-row' }, el('button', {
          type: 'button', class: 'sb-opt sb-opt-wide', onclick: onNoPred,
        }, '没有别的谓语，空格就是谓语')),
        fbNode(),
      ]);
    } else if (run.step === 2) {
      const grid = el('div', { class: 'sb-opts' });
      CATS.forEach(c => {
        const b = el('button', { type: 'button', class: 'sb-opt' },
          [el('b', null, c.name), el('span', null, c.desc)]);
        b.onclick = () => onCat(b, c.key);
        grid.appendChild(b);
      });
      append(p, [
        el('p', { class: 'sb-ask' }, ['第二步　定', Explain.term('词性', explainCats)]),
        el('p', { class: 'sb-tip' }, '看空格的前面和后面，这个空要填哪一类词？'),
        grid,
        fbNode(),
      ]);
    } else if (run.step === 3) {
      const inp = el('input', {
        id: 'sb-ans', class: 'sb-input', type: 'text',
        autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false',
        enterkeyhint: 'done', 'aria-describedby': 'sb-tip3',
      });
      const sub = el('button', { type: 'submit', class: 'menu-btn' }, '提交');
      const form = el('form', { class: 'sb-af' }, [el('label', { for: 'sb-ans' }, '答案'), inp, sub]);
      form.onsubmit = (e) => { e.preventDefault(); onAnswer(inp.value, sub); };
      // 第一关和复盘/重练都给规则提示;第二关以后的正常闯关不给
      const hinted = it.st.hints || run.mode !== 'drill';
      const tip = hinted ? RULE[it.tag] : '把答案写出来。这一关没有规则提示。';
      append(p, [
        el('p', { class: 'sb-ask' }, ['第三步　定',
          Explain.term('形式', () => explainForm(hinted ? it.tag : null))]),
        el('p', { class: 'sb-tip', id: 'sb-tip3' }, tip),
        form,
        fbNode(),
      ]);
      inp.focus();
    } else {
      const last = run.i === run.ids.length - 1;
      const next = btn(last ? '看结果' : '下一题 ▶', nextItem, 'gold');
      append(p, [
        fbNode(),
        el('p', { class: 'sb-tip' }, itemChips(it).concat(it.why)),
        el('div', { class: 'sb-row' }, next),
      ]);
      next.focus();
    }
  }

  function onWord(btnEl, i) {
    if (!run || run.step !== 1) return;
    const it = cur();
    const word = btnEl.textContent.replace(/[.,!?;:"“”]/g, '').toLowerCase();
    if (it.predicates.indexOf(word) >= 0) {
      run.circ = i;
      run.step = 2;
      run.fb = ['good', '圈对了，谓语是 ' + btnEl.textContent.replace(/[.,!?]/g, '') +
        '。句子已经有谓语，空格不会再是谓语动词。'];
      Audio.combo(2);
      drawItem();
    } else {
      run.m1++;
      shake(btnEl);
      Audio.wrong();
      setFb('bad', it.predicates.length
        ? '不是它。找空格所在的那一小句里，表示“做什么”或“是什么”的动词。'
        : '不是它。再想一想：这句话里有别的动词吗？');
    }
  }

  function onNoPred() {
    if (!run || run.step !== 1) return;
    const it = cur();
    if (!it.predicates.length) {
      run.circ = 'blank';
      run.step = 2;
      run.fb = ['good', '对，这句没有别的动词，空格就是谓语。'];
      Audio.combo(2);
      drawItem();
    } else {
      run.m1++;
      Audio.wrong();
      setFb('bad', '句子里已经有谓语了，再找找。');
    }
  }

  function onCat(btnEl, key) {
    if (!run || run.step !== 2) return;
    const it = cur();
    if (key === it.category) {
      run.cat = key;
      run.step = 3;
      run.fb = ['good', '对。' + it.clue];
      Audio.combo(4);
      drawItem();
    } else {
      run.m2++;
      btnEl.classList.add('no');
      shake(btnEl);
      Audio.wrong();
      setFb('bad', '再想想。' + it.clue);
    }
  }

  async function onAnswer(val, sub) {
    if (!run || run.step !== 3 || run.busy) return;
    if (!val.trim()) { setFb('bad', '先把答案写上。'); return; }
    const it = cur();
    const my = session;
    const r = run;
    r.busy = true;
    sub.disabled = true;
    let res;
    try {
      res = await Api.submitGrammarAnswer({
        item_id: it.id, user_answer: val, mode: r.mode,
        pred_misses: r.m1, cat_misses: r.m2, elapsed_ms: Date.now() - r.t0,
      });
    } catch (e) {
      if (my !== session || r !== run) return;
      r.busy = false;
      sub.disabled = false;
      setFb('bad', '存档没成功，再点一次提交。');
      return;
    }
    if (my !== session || r !== run) return;

    const typed = val.trim();
    r.busy = false;
    r.step = 4;
    bookN = res.book_count;
    if (res.correct) {
      r.val = res.expected;
      r.streak++;
      let note = '';
      if (typed !== res.expected) {
        note = (typed.toLowerCase() === res.expected.toLowerCase() ? '注意大小写，' : '') +
          '应写成 ' + res.expected + '。';
      }
      r.fb = ['good', (res.perfect ? '三步全对！' : '答对了！') + note];
      Audio.correct();
    } else {
      r.val = typed;
      r.fix = res.expected;
      r.streak = 0;
      r.fb = ['bad', '差一点！正确答案是 ' + res.expected + '。' +
        (r.mode === 'review' ? '' : '已经记进错题本。')];
      Audio.wrong();
    }
    r.res[r.i] = { ok: res.correct, perfect: res.perfect };
    renderHead();
    drawItem();
  }

  function nextItem() {
    if (!run || run.busy) return;
    if (run.i < run.ids.length - 1) {
      run.i++;
      resetItem();
      drawItem();
      bodyEl.scrollTop = 0;
    } else {
      finishDrill();
    }
  }

  async function finishDrill() {
    const r = run;
    const my = session;
    const n = r.ids.length;
    const ok = r.res.filter(x => x && x.ok).length;
    const pf = r.res.filter(x => x && x.perfect).length;
    const wrong = r.ids.filter((_, k) => !(r.res[k] && r.res[k].ok));
    let stage = null;
    if (r.mode === 'drill') {
      r.busy = true;
      try {
        stage = await Api.finishGrammarStage({ stage_id: r.sid, correct_count: ok });
      } catch (e) {
        if (my !== session || r !== run) return;
        r.busy = false;
        setFb('bad', '存档没成功，再点一次「看结果」。');
        return;
      }
      if (my !== session || r !== run) return;
      if (stage.passed) Audio.levelUp();
    }
    run = null;
    if (!(await refreshProgress())) return;
    show('result', {
      title: r.label, ok, n, pf, wrong, mode: r.mode,
      stage, st: r.sid ? SM[r.sid] : null,
    });
  }

  function renderResult(wrap, o) {
    const pass = o.stage ? o.stage.passed : null;
    let line;
    if (o.mode === 'drill') {
      line = (pass ? '过关了！' : '还差一点，最多只能错 ' + o.stage.max_wrong + ' 个。') +
        '三步全对 ' + o.pf + ' 题。';
    } else if (o.mode === 'book') {
      line = '做对的题已经从错题本里划掉，错题本还剩 ' + progress.book.length + ' 题。';
    } else {
      line = '复盘完成。这些题还留在错题本里，隔一天再重练。';
    }

    wrap.appendChild(el('div', { class: 'sb-bar' }, backBtn()));
    wrap.appendChild(el('div', { class: 'sb-paper sb-res' }, [
      el('h2', null, o.title),
      el('div', { class: 'sb-score' }, [String(o.ok), el('small', null, ' / ' + o.n)]),
      el('p', null, line),
      pass === true ? el('div', { class: 'sb-seal' }, '过关')
        : pass === false ? el('div', { class: 'sb-seal soft' }, '再练') : null,
    ]));

    const row = el('div', { class: 'sb-row' });
    if (pass && o.stage.next_stage_id) {
      const nx = SM[o.stage.next_stage_id];
      row.appendChild(btn('下一关：' + stageTitle(nx), () => openStage(nx.id), 'gold'));
    }
    if (o.wrong.length) {
      row.appendChild(btn('三步重练这 ' + o.wrong.length + ' 道错题',
        () => startDrill(o.wrong, { mode: 'book', label: '错题重练' }), pass ? '' : 'gold'));
    }
    if (o.mode === 'drill') row.appendChild(btn('整关再来一遍', () => openStage(o.st.id)));
    row.appendChild(btn('回关卡', goHome, 'stone'));
    wrap.appendChild(row);

    if (o.wrong.length) {
      wrap.append(el('h3', { class: 'sb-gh' }, '错题'), wrongList(o.wrong));
    }
  }

  function wrongList(ids) {
    return el('ul', { class: 'sb-wl' }, ids.map(id => {
      const it = IT[id];
      const parts = it.sentence.split('{}');
      return el('li', { class: 'sb-paper' }, [
        el('div', { class: 'sb-wl-s' }, [parts[0], el('span', { class: 'sb-wl-a' }, it.answer), parts[1]]),
        el('div', { class: 'sb-wl-y' }, itemChips(it).concat(it.why)),
      ]);
    }));
  }

  // ============== 短文 ==============

  function startPassage(id) {
    run = null;
    runP = { id, graded: false, t0: Date.now(), warn: false, busy: false };
    show('passage');
    if (tick) clearInterval(tick);
    tick = setInterval(clock, 1000);
  }

  function renderPassage(wrap) {
    const st = SM[runP.id];
    ui.clock = el('span', { class: 'sb-clock' });
    wrap.append(
      el('div', { class: 'sb-bar' }, [backBtn(), el('span', { class: 'sb-bar-title' }, stageTitle(st)), ui.clock]),
      el('p', { class: 'sb-fine' }, '根据上下文或括号里的词填空。先圈谓语、想词性，再写答案。全部写完后交卷。'),
    );

    const box = el('div', { class: 'sb-paper sb-psg' });
    if (st.title) box.appendChild(el('h3', null, st.title));
    ui.inputs = [];
    st.paragraphs.forEach(text => {
      const para = el('p');
      const re = /\{(\d+)\}( \([^)]*\))?/g;
      let last = 0;
      let m;
      while ((m = re.exec(text))) {
        para.append(text.slice(last, m.index));
        const n = +m[1];
        const inp = el('input', {
          class: 'sb-pin', type: 'text',
          autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false',
          enterkeyhint: 'next', 'aria-label': '第 ' + n + ' 空',
        });
        // 回车跳到下一个空,最后一个空跳到交卷按钮
        inp.onkeydown = (e) => {
          if (e.key !== 'Enter') return;
          e.preventDefault();
          (ui.inputs[n] || ui.handIn).focus();
        };
        ui.inputs[n - 1] = inp;
        para.appendChild(el('span', { class: 'sb-slot' }, [
          el('span', { class: 'sb-num' }, String(n)),
          inp,
          m[2] ? el('span', { class: 'sb-hint' }, m[2]) : null,
        ]));
        last = re.lastIndex;
      }
      para.append(text.slice(last));
      box.appendChild(para);
    });
    wrap.appendChild(box);

    ui.handIn = btn('交卷', handIn, 'gold');
    ui.qMsg = el('p', { class: 'sb-fb bad', role: 'status' });
    ui.qMsg.hidden = true;
    ui.qPanel = el('div', { class: 'sb-qpanel' }, [el('div', { class: 'sb-row' }, ui.handIn), ui.qMsg]);
    wrap.appendChild(ui.qPanel);
    clock();
  }

  function clock() {
    if (!runP || runP.graded || !ui.clock) return;
    const st = SM[runP.id];
    const elapsed = (Date.now() - runP.t0) / 1000;
    if (st.time_limit) {
      const left = st.time_limit - elapsed;
      ui.clock.textContent = left >= 0 ? '⏳ 剩余 ' + fmt(left) : '⏰ 超时 ' + fmt(left);
      ui.clock.classList.toggle('over', left < 0);
    } else {
      ui.clock.textContent = '⏱ 用时 ' + fmt(elapsed);
    }
  }

  function passageMsg(text) {
    ui.qMsg.hidden = false;
    ui.qMsg.textContent = text;
  }

  async function handIn() {
    if (!runP || runP.graded || runP.busy) return;
    const st = SM[runP.id];
    const vals = ui.inputs.map(i => i.value);
    const empty = vals.filter(v => !v.trim()).length;
    if (empty && !runP.warn) {
      runP.warn = true;
      passageMsg('还有 ' + empty + ' 个空没填。要现在交卷，就再点一次。');
      ui.handIn.textContent = '仍然交卷';
      return;
    }

    const elapsed = Date.now() - runP.t0;
    const my = session;
    const rp = runP;
    rp.busy = true;
    ui.handIn.disabled = true;
    let res;
    try {
      res = await Api.submitGrammarPassage({ stage_id: st.id, answers: vals, elapsed_ms: elapsed });
    } catch (e) {
      if (my !== session || rp !== runP) return;
      rp.busy = false;
      ui.handIn.disabled = false;
      passageMsg('存档没成功，再点一次交卷。');
      return;
    }
    if (my !== session || rp !== runP) return;

    rp.graded = true;
    clearInterval(tick);
    tick = null;
    bookN = res.book_count;
    if (res.passed) Audio.levelUp(); else Audio.correct();

    const wrong = [];
    res.results.forEach((r, k) => {
      const inp = ui.inputs[k];
      inp.readOnly = true;
      if (r.correct) {
        inp.value = r.expected;
        inp.after(el('span', { class: 'sb-mark ok' }, '✓'));
      } else {
        wrong.push(r.item_id);
        inp.classList.add('bad');
        if (!inp.value.trim()) inp.value = '　';
        inp.after(el('span', { class: 'sb-mark' }, r.expected));
      }
    });

    const sec = Math.round(elapsed / 1000);
    const card = el('div', { class: 'sb-paper sb-res' }, [
      el('h2', null, '批改结果'),
      el('div', { class: 'sb-score' }, [String(res.correct_count), el('small', null, ' / ' + res.total)]),
      el('p', null, (res.passed ? '过关了！' : '还差一点，最多只能错 ' + res.max_wrong + ' 个。') +
        '用时 ' + fmt(sec) +
        (res.over_time ? '，超过了 ' + Math.round(res.time_limit / 60) + ' 分钟。' : '。')),
      el('div', { class: 'sb-seal' + (res.passed ? '' : ' soft') }, res.passed ? '过关' : '再练'),
    ]);
    const row = el('div', { class: 'sb-row' });
    if (wrong.length) {
      row.appendChild(btn('用三步法复盘这 ' + wrong.length + ' 个空',
        () => startDrill(wrong, { mode: 'review', label: '三步复盘' }), 'gold'));
    }
    if (res.next_stage_id) {
      const nx = SM[res.next_stage_id];
      row.appendChild(btn('下一关：' + stageTitle(nx), () => openStage(nx.id), wrong.length ? '' : 'gold'));
    }
    row.appendChild(btn('重做这篇', () => openStage(st.id)));
    row.appendChild(btn('回关卡', goHome, 'stone'));

    ui.qPanel.innerHTML = '';
    ui.qPanel.append(card, row);
    if (wrong.length) ui.qPanel.append(el('h3', { class: 'sb-gh' }, '错题'), wrongList(wrong));
    card.scrollIntoView({ block: 'nearest' });

    // 顶栏的"过关 x/12"要跟着变
    if (await refreshProgress()) renderHead();
  }

  // ============== 错题本 ==============

  function renderBook(wrap) {
    wrap.appendChild(el('div', { class: 'sb-bar' }, [backBtn(), el('span', { class: 'sb-bar-title' }, '📕 错题本')]));
    const book = progress.book;
    if (!book.length) {
      wrap.appendChild(el('p', { class: 'sb-paper sb-empty' },
        '错题本是空的。闯关时做错的空会自动记在这里，重练做对后划掉。'));
      return;
    }

    const cnt = {};
    let max = 0;
    book.forEach(id => {
      const t = IT[id].tag;
      cnt[t] = (cnt[t] || 0) + 1;
      max = Math.max(max, cnt[t]);
    });
    const tally = el('div', { class: 'sb-tally' });
    Object.keys(TAG).forEach(t => {
      if (!cnt[t]) return;
      const bar = el('i');
      bar.style.width = Math.round(cnt[t] / max * 100) + '%';
      tally.appendChild(el('div', null, [
        el('span', null, Explain.term(TAG[t], () => explain(['tag:' + t]))),
        el('span', { class: 'sb-tally-track' }, bar),
        el('b', null, String(cnt[t])),
      ]));
    });

    wrap.append(
      el('div', { class: 'sb-paper sb-book-sum' }, [
        el('p', null, '一共 ' + book.length + ' 个错空。条越长的考点，越需要回去看规则。'),
        tally,
      ]),
      el('div', { class: 'sb-row' }, btn('三步重练全部错题',
        () => startDrill(book, { mode: 'book', label: '错题重练' }), 'gold')),
      el('h3', { class: 'sb-gh' }, '错题'),
      wrongList(book),
    );
  }

  // ============== 平台接口 ==============

  window.SanBu = {
    start(host) {
      session++;
      run = null;
      runP = null;
      ui = {};
      progress = null;
      bookN = 0;
      headEl = el('div', { class: 'sb-head' });
      bodyEl = el('div', { class: 'sb-body' });
      host.innerHTML = '';
      host.appendChild(el('div', { class: 'sb-root' }, [headEl, bodyEl]));

      const unlock = () => Audio.unlock();
      document.addEventListener('click', unlock, { once: true });
      cleanups.push(() => document.removeEventListener('click', unlock));

      renderHead();
      load();
    },

    exit() {
      session++;
      Explain.close();
      if (tick) { clearInterval(tick); tick = null; }
      cleanups.forEach(fn => fn());
      cleanups = [];
      run = null;
      runP = null;
      ui = {};
      headEl = null;
      bodyEl = null;
    },
  };
})();
