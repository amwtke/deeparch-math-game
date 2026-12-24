// === 讲解弹窗 ===
// 点一下页面上带 "?" 的词 (谓语、词性、形式、线索、考点……),弹出一页讲解:
// 它是什么、怎么认、例句。两个英语游戏共用;卡片内容在后端 backend/glossary.py,
// 随各自的题库 (bank.glossary) 发过来。样式在 css/explain.css。
//
// window.Explain = { open(page), close(), term(label, onclick), chip(label, onclick) }
//   page: { title, entries: [卡片...], intro, focus }   一张卡片 = { title, lead, sections }
//   多张卡片时顶上有一排目录,点一下跳到那张。intro: 第一张是总览,不进目录。
//   focus 是一打开就滚到的那张 (下标)。

(function () {
  const R = window.Render;
  if (!R) throw new Error('explain.js: render.js 必须先加载');
  const { el } = R;

  let backEl = null;      // 当前打开的弹窗 (遮罩层)
  let lastFocus = null;   // 打开前的焦点,关掉后还回去

  // 例句里的 [[word]] 标成黄色
  function marked(text) {
    return text.split(/\[\[(.+?)\]\]/).map((part, k) => (k % 2 ? el('b', null, part) : part));
  }

  function sectionNode(s) {
    return el('div', { class: 'exp-sec' }, [
      el('h4', null, s.h),
      s.points.length ? el('ul', null, s.points.map(p => el('li', null, p))) : null,
      s.examples.length ? el('div', { class: 'exp-exs' }, s.examples.map(e =>
        el('div', { class: 'exp-ex' }, [
          el('div', { class: 'exp-en' }, marked(e.en)),
          e.zh ? el('div', { class: 'exp-zh' }, e.zh) : null,
        ]))) : null,
    ]);
  }

  function entryNode(entry, withTitle) {
    return el('section', { class: 'exp-entry' }, [
      withTitle ? el('h3', null, entry.title) : null,
      el('p', { class: 'exp-lead' }, entry.lead),
    ].concat(entry.sections.map(sectionNode)));
  }

  function onKey(e) {
    if (e.key === 'Escape') close();
  }

  function close() {
    if (!backEl) return;
    backEl.remove();
    backEl = null;
    document.removeEventListener('keydown', onKey);
    if (lastFocus && document.contains(lastFocus)) lastFocus.focus();
    lastFocus = null;
  }

  function open(page) {
    const entries = (page.entries || []).filter(Boolean);
    if (!entries.length) return;
    close();
    lastFocus = document.activeElement;
    if (window.Audio && Audio.key) Audio.key();

    const many = entries.length > 1;
    const title = page.title || entries[0].title;
    const body = el('div', { class: 'exp-body', tabindex: '0' });
    const nodes = entries.map(e => entryNode(e, many));
    const jump = (node) => { body.scrollTop = node.offsetTop - 8; };

    if (many) {
      body.appendChild(el('nav', { class: 'exp-nav', 'aria-label': '目录' },
        entries.map((e, k) => (k === 0 && page.intro ? null : el('button', {
          type: 'button', onclick: () => jump(nodes[k]),
        }, e.title)))));
    }
    nodes.forEach(n => body.appendChild(n));

    const ok = el('button', { type: 'button', class: 'menu-btn gold exp-ok', onclick: close }, '知道了');
    const box = el('div', {
      class: 'exp-box', role: 'dialog', 'aria-modal': 'true', 'aria-label': title + '是什么',
    }, [
      el('header', { class: 'exp-head' }, [
        el('h2', null, ['📖 ', title]),
        el('button', { type: 'button', class: 'exp-x', 'aria-label': '关闭', onclick: close }, '✕'),
      ]),
      body,
      el('footer', { class: 'exp-foot' }, ok),
    ]);
    backEl = el('div', { class: 'exp-back' }, box);
    backEl.addEventListener('click', (e) => { if (e.target === backEl) close(); });
    document.body.appendChild(backEl);
    document.addEventListener('keydown', onKey);

    if (page.focus > 0 && nodes[page.focus]) {
      nodes[page.focus].classList.add('exp-now');
      jump(nodes[page.focus]);
    }
    ok.focus();
  }

  // 题目文字里可以点的词:虚线 + 小问号。如 "第一步 找[谓语 ?]"
  function term(label, onclick) {
    return el('button', { type: 'button', class: 'exp-term', onclick }, [label, el('i', null, '?')]);
  }

  // 考点小标签 (解析前面的蓝色标签),做成可以点的
  function chip(label, onclick) {
    return el('button', { type: 'button', class: 'sb-k exp-chip', onclick }, [label, el('i', null, '?')]);
  }

  window.Explain = { open, close, term, chip };
})();
