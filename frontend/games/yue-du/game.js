// === 英语阅读闯关 (yue-du) 主控制器 ===
// 初一英语阅读理解 + 七选五:每道题走两步 —— 先找线索,再选答案。
//   阅读理解: 第一步在短文里点出"证据句",第二步四选一
//   七选五:   第一步在空格前后点出"关联词",第二步七选一
// 题库和判分都在后端 (backend/reading.py)。第一步是教学脚手架,在这里即时检查;
// 第二步选的答案交给后端判。
// 挂 window.YueDu = { start, exit }
//
// 屏幕: home (关卡页) / play (做题) / result (结算)
//
//   home ──► play ──► result ──► home / 下一关 / 重做错题
//
// 样式: 顶栏、纸张、关卡按钮、反馈条、结算卡这些直接用 san-bu.css 的 sb- 类
// (两个英语游戏长得一样),本游戏新增的东西在 yue-du.css,用 yd- 前缀。

(function () {
  const R = window.Render;
  if (!R) throw new Error('yue-du/game.js: render.js 必须先加载');
  if (!window.Explain) throw new Error('yue-du/game.js: explain.js 必须先加载');
  const { el } = R;

  const LETTERS = 'ABCDEFG';

  // ---- 题库 (GET /api/reading/bank,内容固定,拉一次就缓存) ----
  let SKILL = {};     // 考点 key → 名字
  let GROUPS = [];    // [{name, desc}]
  let STAGES = [];    // 有序关卡,每关带 questions
  let SM = {};        // stage id → stage
  let QM = {};        // question id → question (q.st 指回关卡,q.n 是第几题,从 0 数)
  let CARDS = {};     // 讲解卡片: clue:read / clue:gap / skill:<考点>

  // ---- 后端进度 ----
  let progress = null;  // GET /api/reading/progress

  // ---- 运行态 ----
  let headEl = null;
  let bodyEl = null;
  let session = 0;      // start/exit 时 +1,用来丢掉退出后才回来的请求
  let run = null;       // 正在做的这一轮
  let ui = {};          // 当前屏幕上要局部重画的节点
  let cleanups = [];

  const GLOSS = /^（.*）[.,!?]*$/;        // 中文注释,如 （昆虫）. —— 不能点
  const BLANK = /^\{(\d+)\}$/;            // 七选五的空,如 {3}
  const PUNCT = /[.,!?;:"“”()（）]/g;     // 和 backend/reading.py 的 words() 一致

  // ============== 小工具 ==============

  function stageTitle(st) {
    return st.group + ' · ' + st.name;
  }

  function btn(label, onclick, variant) {
    return el('button', { type: 'button', class: 'menu-btn ' + (variant || ''), onclick }, label);
  }

  function backBtn() {
    return el('button', { type: 'button', class: 'back-btn', onclick: goHome }, '← 关卡');
  }

  function append(parent, kids) {
    kids.forEach(k => { if (k) parent.append(k); });
  }

  // 点错时闪一下红色 (句子是会换行的行内元素,抖动动画对它不起作用)
  function flash(node) {
    node.classList.remove('yd-no');
    void node.offsetWidth;  // 重新触发动画
    node.classList.add('yd-no');
  }

  // 让短文自己滚到线索 / 当前空 (只滚短文那个框,不带着整页跑)
  function reveal(node) {
    const box = ui.psg;
    const top = node.offsetTop;
    if (top < box.scrollTop || top > box.scrollTop + box.clientHeight - 90) {
      box.scrollTop = Math.max(0, top - box.clientHeight / 3);
    }
  }

  // 把句子里的 [[word]] 变成划线词
  function rich(text) {
    return text.split(/\[\[(.+?)\]\]/).map((part, k) =>
      k % 2 ? el('u', { class: 'yd-u' }, part) : part);
  }

  function plain(text) {
    return text.replace(/\[\[(.+?)\]\]/g, '$1');
  }

  // 讲解弹窗:点带 "?" 的词 (线索、考点标签) 弹出来
  function explain(key) {
    Explain.open({ entries: [CARDS[key]] });
  }

  // 首页:两种线索 (证据句、关联词) 放在一页里讲
  function explainClues() {
    Explain.open({ title: '线索', entries: [CARDS['clue:read'], CARDS['clue:gap']] });
  }

  function skillChip(q) {
    return Explain.chip(SKILL[q.skill], () => explain('skill:' + q.skill));
  }

  function optionsOf(q) {
    return q.st.kind === 'gap' ? q.st.options : q.options;
  }

  // ============== 加载 ==============

  function adoptBank(b) {
    SKILL = b.skills;
    GROUPS = b.groups;
    STAGES = b.stages;
    CARDS = b.glossary || {};
    SM = {};
    QM = {};
    STAGES.forEach(st => {
      SM[st.id] = st;
      st.questions.forEach((q, n) => { q.st = st; q.n = n; QM[q.id] = q; });
    });
  }

  async function load() {
    const my = session;
    bodyEl.innerHTML = '';
    bodyEl.appendChild(el('div', { class: 'loading' }, '🔎 加载中...'));
    try {
      const [b, p] = await Promise.all([
        STAGES.length ? null : Api.getReadingBank(),
        Api.getReadingProgress(),
      ]);
      if (my !== session) return;
      if (b) adoptBank(b);
      progress = p;
      show('home');
    } catch (e) {
      console.error('yue-du load failed', e);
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
      const p = await Api.getReadingProgress();
      if (my !== session) return false;
      progress = p;
    } catch (e) {
      console.error('yue-du progress failed', e);
      if (my !== session) return false;
    }
    return true;
  }

  // ============== 屏幕切换 ==============

  const SCREENS = { home: renderHome, play: renderPlay, result: renderResult };

  function show(name, arg) {
    renderHead();
    ui = {};
    bodyEl.innerHTML = '';
    const wrap = el('div', { class: 'sb-wrap' + (name === 'play' ? ' yd-wide' : '') });
    bodyEl.appendChild(wrap);
    SCREENS[name](wrap, arg);
    bodyEl.scrollTop = 0;
  }

  async function goHome() {
    run = null;
    if (await refreshProgress()) show('home');
  }

  function openStage(id) {
    const st = SM[id];
    if (!st) return;
    Audio.key();
    startRun(st.questions.map(q => q.id), { mode: 'stage', label: stageTitle(st), sid: id });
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
        '🔎 英语阅读闯关'),
      el('button', {
        type: 'button', class: 'sb-chip', 'aria-label': '声音开关',
        onclick: () => { Audio.toggle(); renderHead(); },
      }, Audio.isMuted() ? '🔇' : '🔊'),
      el('span', { class: 'sb-chip' },
        ['⭐', el('span', { class: 'sb-chip-label' }, '过关'), el('b', null, passed + '/' + (STAGES.length || 4))]),
    ]);
  }

  // ============== 关卡页 ==============

  function renderHome(wrap) {
    wrap.appendChild(el('div', { class: 'sb-paper sb-hero' }, [
      el('div', { class: 'sb-eyebrow' }, '七年级英语 · 阅读理解和七选五'),
      el('h1', { class: 'sb-h1' }, '先找线索，再选答案'),
      el('ol', { class: 'sb-steps3' }, [
        demoStep(1, ['找', Explain.term('线索', explainClues)], '读完题目先别选。回到短文里，把能回答它的那句话（七选五是那个词）点出来。'),
        demoStep(2, '选答案', '拿着线索去看选项，和线索对得上的才是答案。'),
      ]),
    ]));

    GROUPS.forEach(g => {
      wrap.appendChild(el('h2', { class: 'sb-gh' }, [g.name, el('small', null, g.desc)]));
      wrap.appendChild(el('div', { class: 'sb-stages' },
        STAGES.filter(st => st.group === g.name).map(stageButton)));
    });

    wrap.appendChild(el('p', { class: 'sb-fine' },
      '每关 5 道题，最多错 1 道就过关。所有关卡都不用解锁，想练哪关就点哪关。做错了没关系，做完可以把错题再做一遍。'));
  }

  function demoStep(n, title, text) {
    return el('li', null, [el('i', null, String(n)), el('b', null, title), el('span', null, text)]);
  }

  function stageButton(st) {
    const p = progress.stages[st.id];
    const n = st.questions.length;
    const status = p.passed ? '⭐ 过关' : p.attempted ? '最好 ' + p.best + '/' + n : '▶ 开始';
    return el('button', {
      type: 'button',
      class: 'sb-stage' + (p.passed ? ' passed' : ''),
      onclick: () => openStage(st.id),
    }, [
      el('span', { class: 'sb-stage-name' }, st.name),
      el('span', { class: 'sb-stage-desc' }, n + (st.kind === 'gap' ? ' 个空' : ' 道题')),
      el('span', { class: 'sb-stage-status' }, status),
    ]);
  }

  // ============== 做题 ==============
  // mode: 'stage' 正常闯关 / 'redo' 结算页的错题重做 (不改关卡成绩)

  function startRun(ids, o) {
    run = {
      ids: ids.slice(), i: 0, mode: o.mode, label: o.label, sid: o.sid,
      res: [], streak: 0,
    };
    resetQuestion();
    show('play');
  }

  function resetQuestion() {
    Object.assign(run, {
      step: 1,          // 1 找线索 / 2 选答案 / 3 看解析
      miss: 0,          // 第一步点错几次 (点"告诉我"也算一次)
      found: false,     // 线索标出来了没有
      clue: null,       // 七选五:自己点中的那个关联词 (只把它标黄;点"告诉我"才全标)
      pick: null,       // 第二步选的字母
      expected: null,   // 后端返回的正确字母
      fb: null,
      busy: false, t0: Date.now(),
    });
  }

  function cur() {
    return QM[run.ids[run.i]];
  }

  // 七选五:第 n 个空 (从 0 数) 是否已经揭晓。揭晓的空显示正确句子,它用掉的选项不能再选。
  function solved(n) {
    const q = cur();
    if (n === q.n) return run.step === 3;
    const id = q.st.questions[n].id;
    return run.ids.indexOf(id, run.i) < 0;   // 这一轮里不用再做的空
  }

  function renderPlay(wrap) {
    ui.count = el('span', { class: 'sb-count' });
    ui.dots = el('div', { class: 'sb-dots' });
    ui.psg = el('div', { class: 'sb-paper yd-psg' });
    ui.trail = ['1 找线索', '2 选答案'].map(t => el('li', null, t));
    ui.panel = el('div', { class: 'sb-paper sb-panel' });
    wrap.append(
      el('div', { class: 'sb-bar' }, [backBtn(), el('span', { class: 'sb-bar-title' }, run.label), ui.count]),
      ui.dots,
      el('div', { class: 'yd-play' }, [
        ui.psg,
        el('div', { class: 'yd-side' }, [el('ol', { class: 'sb-trail yd-trail' }, ui.trail), ui.panel]),
      ]),
    );
    draw();
  }

  function draw() {
    const q = cur();
    ui.count.textContent = '第 ' + (run.i + 1) + ' / ' + run.ids.length + ' 题' +
      (run.streak > 1 ? ' · 连对 ' + run.streak : '');
    ui.dots.innerHTML = '';
    run.ids.forEach((_, k) => {
      const r = run.res[k];
      const cls = k === run.i && run.step < 3 ? ' cur' : r ? (r.ok ? ' ok' : ' bad') : '';
      ui.dots.appendChild(el('span', { class: 'sb-dot' + cls }));
    });
    ui.trail.forEach((li, k) => {
      const n = k + 1;
      li.className = run.step > n ? 'done' : run.step === n ? 'on' : '';
    });
    if (q.st.kind === 'gap') drawGapPassage(q); else drawReadPassage(q);
    drawPanel(q);
  }

  // ---- 短文:阅读理解 (句子可点) ----

  function drawReadPassage(q) {
    const box = ui.psg;
    box.innerHTML = '';
    box.classList.toggle('yd-pick', run.step === 1);
    if (q.st.title) box.appendChild(el('h3', null, q.st.title));
    let g = 0;
    let first = null;
    q.st.paragraphs.forEach(para => {
      const p = el('p');
      para.forEach(text => {
        const idx = g++;
        const ev = run.found && q.evidence.indexOf(idx) >= 0;
        const s = el('span', { class: 'yd-s' + (ev ? ' yd-ev' : '') }, rich(text));
        if (ev && !first) first = s;
        if (run.step === 1) {
          s.setAttribute('role', 'button');
          s.setAttribute('tabindex', '0');
          s.onclick = () => onSentence(s, idx);
          s.onkeydown = (e) => {
            if (e.key !== 'Enter' && e.key !== ' ') return;
            e.preventDefault();
            onSentence(s, idx);
          };
        }
        p.append(s, ' ');
      });
      box.appendChild(p);
    });
    if (first) reveal(first);
  }

  // ---- 短文:七选五 (当前空所在的那一段,词可点) ----

  function drawGapPassage(q) {
    const box = ui.psg;
    const st = q.st;
    box.innerHTML = '';
    box.classList.remove('yd-pick');
    if (st.title) box.appendChild(el('h3', null, st.title));
    let curSlot = null;
    st.paragraphs.forEach(para => {
      const here = para.indexOf('{' + (q.n + 1) + '}') >= 0;   // 当前空在这一段
      const p = el('p', { class: here ? 'yd-here' + (run.step === 1 ? ' sb-pick' : '') : null });
      para.forEach(text => {
        const m = BLANK.exec(text);
        if (m) {
          const n = +m[1] - 1;
          const isCur = n === q.n;
          const done = solved(n);
          const slot = el('span', {
            class: 'yd-slot' + (isCur ? ' cur' : '') + (done ? ' done' : ''),
          }, [
            el('span', { class: 'sb-num' }, String(n + 1)),
            done ? st.options[LETTERS.indexOf(st.questions[n].answer)] : null,
          ]);
          if (isCur) curSlot = slot;
          p.append(slot, ' ');
        } else if (here) {
          text.split(' ').forEach(tok => {
            if (GLOSS.test(tok)) { p.append(tok, ' '); return; }
            const word = tok.replace(PUNCT, '').toLowerCase();
            const hit = run.found && (run.clue ? word === run.clue : q.links.indexOf(word) >= 0);
            const w = el('button', {
              type: 'button',
              class: 'sb-w' + (hit ? ' yd-ev' : ''),
              disabled: run.step === 1 ? null : 'disabled',
            }, tok);
            if (run.step === 1) w.onclick = () => onWord(w, word);
            p.append(w, ' ');
          });
        } else {
          p.append(text, ' ');
        }
      });
      box.appendChild(p);
    });
    if (curSlot) reveal(curSlot);
  }

  // ---- 右边的面板 ----

  // 反馈条固定待在一个盒子里 (在选项上面:七选五有七个选项,放下面会被挤出屏幕)
  function fbBox() {
    ui.fb = el('div', { class: 'yd-fb', role: 'status' });
    if (run.fb) ui.fb.appendChild(el('p', { class: 'sb-fb ' + run.fb[0] }, run.fb[1]));
    return ui.fb;
  }

  // 只换掉反馈那一行,不重画整个面板
  function setFb(kind, text) {
    run.fb = [kind, text];
    ui.fb.innerHTML = '';
    ui.fb.appendChild(el('p', { class: 'sb-fb ' + kind }, text));
  }

  // view: 第一步只让看 / pick: 第二步可以选 / done: 第三步标出对错
  function optionList(q, mode) {
    const opts = optionsOf(q);
    const used = {};
    if (q.st.kind === 'gap') {
      q.st.questions.forEach((x, n) => { if (n !== q.n && solved(n)) used[x.answer] = true; });
    }
    const list = el('div', { class: 'yd-opts' + (q.st.kind === 'gap' ? ' yd-opts-gap' : '') });
    opts.forEach((text, k) => {
      const L = LETTERS[k];
      // 七选五揭晓后只留正确的那句和选错的那句,给解析腾地方
      if (mode === 'done' && q.st.kind === 'gap' && L !== run.expected && L !== run.pick) return;
      let cls = 'yd-opt';
      let disabled = true;
      if (used[L]) cls += ' used';
      else if (mode === 'view') cls += ' view';
      else if (mode === 'pick') disabled = false;
      else if (L === run.expected) cls += ' right';
      else if (L === run.pick) cls += ' wrong';
      else cls += ' view';
      const b = el('button', {
        type: 'button', class: cls, disabled: disabled ? 'disabled' : null,
      }, [el('b', null, L), el('span', null, text)]);
      if (!disabled) b.onclick = () => onPick(L);
      list.appendChild(b);
    });
    return list;
  }

  function drawPanel(q) {
    const p = ui.panel;
    const gap = q.st.kind === 'gap';
    p.innerHTML = '';
    const stem = gap
      ? el('p', { class: 'yd-stem yd-stem-gap' }, '第 ' + (q.n + 1) + ' 空该填哪一句？')
      : el('p', { class: 'yd-stem' }, q.stem);

    if (run.step === 1) {
      append(p, [
        el('p', { class: 'sb-ask' }, ['第一步　找',
          Explain.term('线索', () => explain('clue:' + q.st.kind))]),
        stem,
        el('p', { class: 'sb-tip' }, gap
          ? '先别选。看短文里第 ' + (q.n + 1) + ' 空的前面和后面，点一下最要紧的那个词。'
          : '先别选。回到短文里，点一下能回答这道题的那句话。'),
        fbBox(),
        run.miss >= 2 ? el('div', { class: 'sb-row' }, el('button', {
          type: 'button', class: 'sb-link yd-tell', onclick: onTell,
        }, '找不到？告诉我在哪')) : null,
        optionList(q, 'view'),
      ]);
    } else if (run.step === 2) {
      append(p, [
        el('p', { class: 'sb-ask' }, '第二步　选答案'),
        stem,
        fbBox(),
        optionList(q, 'pick'),
      ]);
    } else {
      const last = run.i === run.ids.length - 1;
      const next = btn(last ? '看结果' : '下一题 ▶', nextQuestion, 'gold');
      append(p, [
        fbBox(),
        stem,
        optionList(q, 'done'),
        el('p', { class: 'sb-tip' }, [skillChip(q), q.why]),
        el('div', { class: 'sb-row' }, next),
      ]);
      next.focus();
    }
  }

  // ---- 第一步:找线索 ----

  function clueFound(text) {
    run.found = true;
    run.step = 2;
    run.fb = ['good', text];
    Audio.combo(3);
    draw();
  }

  function clueMiss(node, text) {
    run.miss++;
    flash(node);
    Audio.wrong();
    if (run.miss === 2) drawPanel(cur());   // 第二次点错,把"告诉我在哪"放出来
    setFb('bad', text);
  }

  function onSentence(node, idx) {
    if (!run || run.step !== 1) return;
    const q = cur();
    if (q.evidence.indexOf(idx) >= 0) {
      clueFound('找到了！答案就藏在黄色的句子里。' +
        (q.evidence.length > 1 ? '线索不止一句，都标出来了。' : ''));
    } else {
      clueMiss(node, '不在这一句。' + q.hint);
    }
  }

  function onWord(node, word) {
    if (!run || run.step !== 1) return;
    const q = cur();
    if (q.links.indexOf(word) >= 0) {
      run.clue = word;
      clueFound('找到了！线索是 ' + node.textContent.replace(PUNCT, '') +
        '。去选项里找和它呼应的句子。');
    } else {
      clueMiss(node, '不是这个词。' + q.hint);
    }
  }

  function onTell() {
    if (!run || run.step !== 1) return;
    run.miss++;
    run.found = true;
    run.step = 2;
    run.fb = ['good', '线索用黄色标出来了。看着它去选答案，下一题自己找。'];
    Audio.key();
    draw();
  }

  // ---- 第二步:选答案 (后端判) ----

  async function onPick(letter) {
    if (!run || run.step !== 2 || run.busy) return;
    const q = cur();
    const my = session;
    const r = run;
    r.busy = true;
    ui.panel.querySelectorAll('.yd-opt').forEach(b => { b.disabled = true; });
    let res;
    try {
      res = await Api.submitReadingAnswer({
        question_id: q.id, choice: letter, mode: r.mode,
        clue_misses: r.miss, elapsed_ms: Date.now() - r.t0,
      });
    } catch (e) {
      if (my !== session || r !== run) return;
      r.busy = false;
      drawPanel(q);
      setFb('bad', '存档没成功，再点一次。');
      return;
    }
    if (my !== session || r !== run) return;

    r.busy = false;
    r.step = 3;
    r.pick = letter;
    r.expected = res.expected;
    if (res.correct) {
      r.streak++;
      r.fb = ['good', res.perfect ? '两步全对！' : '答对了！'];
      Audio.correct();
    } else {
      r.streak = 0;
      r.fb = ['bad', '差一点！正确答案是 ' + res.expected + '。看看下面的解析。'];
      Audio.wrong();
    }
    r.res[r.i] = { ok: res.correct, perfect: res.perfect };
    draw();
  }

  function nextQuestion() {
    if (!run || run.busy) return;
    if (run.i < run.ids.length - 1) {
      run.i++;
      resetQuestion();
      draw();
      bodyEl.scrollTop = 0;
    } else {
      finishRun();
    }
  }

  // ============== 结算 ==============

  async function finishRun() {
    const r = run;
    const my = session;
    const n = r.ids.length;
    const ok = r.res.filter(x => x && x.ok).length;
    const pf = r.res.filter(x => x && x.perfect).length;
    const wrong = r.ids.filter((_, k) => !(r.res[k] && r.res[k].ok));
    let stage = null;
    if (r.mode === 'stage') {
      r.busy = true;
      try {
        stage = await Api.finishReadingStage({ stage_id: r.sid, correct_count: ok });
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
    show('result', { title: r.label, ok, n, pf, wrong, mode: r.mode, stage, st: SM[r.sid] });
  }

  function renderResult(wrap, o) {
    const pass = o.stage ? o.stage.passed : null;
    const line = o.mode === 'stage'
      ? (pass ? '过关了！' : '还差一点，最多只能错 ' + o.stage.max_wrong + ' 道。') +
        '两步全对 ' + o.pf + ' 道。'
      : (o.wrong.length ? '还有 ' + o.wrong.length + ' 道没做对，看看解析再来一次。' : '错题都做对了！');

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
      row.appendChild(btn('下一关：' + nx.name, () => openStage(nx.id), 'gold'));
    }
    if (o.wrong.length) {
      row.appendChild(btn('重做这 ' + o.wrong.length + ' 道错题',
        () => startRun(o.wrong, { mode: 'redo', label: '错题重做', sid: o.st.id }), pass ? '' : 'gold'));
    }
    row.appendChild(btn('整关再来一遍', () => openStage(o.st.id)));
    row.appendChild(btn('回关卡', goHome, 'stone'));
    wrap.appendChild(row);

    if (o.wrong.length) {
      wrap.append(el('h3', { class: 'sb-gh' }, '错题'), wrongList(o.wrong));
    }
  }

  function wrongList(ids) {
    return el('ul', { class: 'sb-wl' }, ids.map(id => {
      const q = QM[id];
      const answer = optionsOf(q)[LETTERS.indexOf(q.answer)];
      const stem = q.st.kind === 'gap' ? '第 ' + (q.n + 1) + ' 空' : plain(q.stem).split('\n')[0];
      return el('li', { class: 'sb-paper' }, [
        el('div', { class: 'yd-wl-q' }, stem),
        el('div', { class: 'sb-wl-s' }, [q.answer + '. ', el('span', { class: 'sb-wl-a' }, answer)]),
        el('div', { class: 'sb-wl-y' }, [skillChip(q), q.why]),
      ]);
    }));
  }

  // ============== 平台接口 ==============

  window.YueDu = {
    start(host) {
      session++;
      run = null;
      ui = {};
      progress = null;
      headEl = el('div', { class: 'sb-head' });
      bodyEl = el('div', { class: 'sb-body' });
      host.innerHTML = '';
      host.appendChild(el('div', { class: 'sb-root yd-root' }, [headEl, bodyEl]));

      const unlock = () => Audio.unlock();
      document.addEventListener('click', unlock, { once: true });
      cleanups.push(() => document.removeEventListener('click', unlock));

      renderHead();
      load();
    },

    exit() {
      session++;
      Explain.close();
      cleanups.forEach(fn => fn());
      cleanups = [];
      run = null;
      ui = {};
      headEl = null;
      bodyEl = null;
    },
  };
})();
