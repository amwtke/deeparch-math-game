// === 登录 / 注册页 ===
// 不用 api.js:那边一看到 401 就跳回登录页,这里的 401 是"名字或密码不对"。

(function () {
  const $ = id => document.getElementById(id);
  const form = $('login-form');
  const error = $('error');
  const submit = $('submit');
  let mode = 'login';
  let inviteRequired = false;

  // 后端 detail 里的原因 → 给孩子看的话
  const MESSAGES = {
    wrong_login: '名字或密码不对',
    bad_username: '名字要 2–12 个字，只能用汉字、字母、数字',
    bad_password: '密码要 6–64 位',
    name_taken: '这个名字有人用了，换一个吧',
    bad_invite: '邀请码不对',
    full: '账号满了，现在不能注册',
    too_many_tries: '试太多次了，过一会儿再来',
  };

  function setMode(next) {
    mode = next;
    const register = mode === 'register';
    document.querySelectorAll('.login-tab').forEach(tab =>
      tab.classList.toggle('active', tab.dataset.mode === mode));
    $('password2-row').hidden = !register;
    $('password2').disabled = !register;   // 登录时不让密码管理器看到这个框,免得当成"改密码"
    showInvite();
    $('hint').hidden = !register;
    $('password').autocomplete = register ? 'new-password' : 'current-password';
    submit.textContent = register ? '注册并开始' : '进入游戏';
    error.textContent = '';
  }

  function showInvite() {
    const show = mode === 'register' && inviteRequired;
    $('invite-row').hidden = !show;
    $('invite').disabled = !show;
  }

  document.querySelectorAll('.login-tab').forEach(tab =>
    tab.addEventListener('click', () => setMode(tab.dataset.mode)));

  $('show-pw').addEventListener('click', () => {
    const show = $('password').type === 'password';
    $('password').type = $('password2').type = show ? 'text' : 'password';
    $('show-pw').setAttribute('aria-pressed', String(show));
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const username = $('username').value.trim();
    const password = $('password').value;
    // 在键盘上按"下一项/回车"也会提交:前面写了、后面还空着,就跳到下一个框,不算错
    const active = document.activeElement;
    if (username && !password && active === $('username')) { $('password').focus(); return; }
    if (mode === 'register' && password && !$('password2').value && active === $('password')) {
      $('password2').focus();
      return;
    }
    if (!username || !password) { error.textContent = '名字和密码都要写'; return; }
    if (mode === 'register' && password !== $('password2').value) {
      error.textContent = '两次密码不一样';
      return;
    }
    error.textContent = '';
    submit.disabled = true;
    // 密码正显示着就先藏回去:浏览器看到密码框才会问要不要记住密码
    $('password').type = $('password2').type = 'password';
    $('show-pw').setAttribute('aria-pressed', 'false');
    try {
      const res = await fetch('/api/auth/' + mode, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(mode === 'register'
          ? { username, password, invite_code: $('invite').value }
          : { username, password }),
      });
      if (res.ok) { location.replace('/'); return; }
      const detail = (await res.json().catch(() => ({}))).detail;
      error.textContent = MESSAGES[detail]
        || (res.status === 429 ? MESSAGES.too_many_tries : '没成功，再试一次');
      if (detail === 'bad_invite') { inviteRequired = true; showInvite(); }  // 开头没问到要不要邀请码时补上
    } catch (err) {
      error.textContent = '连不上服务器，看看网络';
    }
    submit.disabled = false;
  });

  setMode(mode);  // 一打开就是登录:把注册才用的框关掉

  // 注册要不要邀请码、页脚的备案号
  fetch('/api/auth/config').then(r => r.json()).then(config => {
    inviteRequired = config.invite_required;
    showInvite();   // 只管邀请码那一行:回得慢的时候不把已经显示的提示清掉
    if (config.icp) {
      const link = document.createElement('a');
      link.href = 'https://beian.miit.gov.cn/';
      link.target = '_blank';
      link.rel = 'noopener';
      link.textContent = config.icp;
      $('foot').appendChild(link);
    }
  }).catch(() => {});
})();
