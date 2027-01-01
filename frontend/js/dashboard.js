// === 家长仪表盘 ===

async function loadDashboard() {
  let stats;
  try {
    stats = await Api.getStats(30);
    const state = await Api.getState();
    renderKPIs(stats, state);
    renderDailyChart(stats.daily);
    renderWrongTable(stats.wrong_top);
  } catch (e) {
    if (e.login) return;  // 登录过期,api.js 已经在跳登录页了
    document.body.innerHTML = '<div style="padding:40px;text-align:center;">'
      + '后端连接失败: ' + e.message + '</div>';
  }
}

function renderKPIs(stats, state) {
  const grid = document.getElementById('kpi-grid');
  grid.innerHTML = '';

  const kpis = [
    { label: '总答题数', value: stats.total_questions },
    { label: '总正确率', value: stats.overall_accuracy + '%' },
    { label: '平均用时', value: stats.avg_seconds + 's' },
    { label: '总金币', value: state.total_coins },
    { label: '最高连击', value: state.best_combo },
    { label: '玩了天数', value: state.days_played + ' 天' },
  ];

  kpis.forEach(k => {
    const card = document.createElement('div');
    card.className = 'kpi-card';
    card.innerHTML = `
      <div class="kpi-label">${k.label}</div>
      <div class="kpi-value">${k.value}</div>
    `;
    grid.appendChild(card);
  });
}

function renderDailyChart(daily) {
  const ctx = document.getElementById('daily-chart').getContext('2d');

  if (daily.length === 0) {
    document.getElementById('daily-chart').replaceWith(
      Object.assign(document.createElement('div'), {
        className: 'empty', textContent: '还没有数据,让孩子做几道题吧',
      })
    );
    return;
  }

  new Chart(ctx, {
    type: 'bar',
    data: {
      labels: daily.map(d => d.date.slice(5)),  // MM-DD
      datasets: [
        {
          label: '答对',
          data: daily.map(d => d.correct),
          backgroundColor: 'rgba(46, 125, 50, 0.7)',
          borderColor: 'rgba(46, 125, 50, 1)',
          borderWidth: 1,
        },
        {
          label: '答错',
          data: daily.map(d => d.done - d.correct),
          backgroundColor: 'rgba(198, 40, 40, 0.6)',
          borderColor: 'rgba(198, 40, 40, 1)',
          borderWidth: 1,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        x: { stacked: true, grid: { display: false } },
        y: { stacked: true, beginAtZero: true, ticks: { stepSize: 1 } },
      },
      plugins: {
        legend: { position: 'top' },
        tooltip: {
          callbacks: {
            afterLabel(ctx) {
              const i = ctx.dataIndex;
              return '正确率 ' + daily[i].accuracy + '%';
            },
          },
        },
      },
    },
  });
}

function renderWrongTable(wrong) {
  const container = document.getElementById('wrong-table-container');
  container.innerHTML = '';

  if (wrong.length === 0) {
    container.innerHTML = '<div class="empty">没有错题,真棒!</div>';
    return;
  }

  const table = document.createElement('table');
  table.className = 'wrong-table';
  table.innerHTML = `
    <thead>
      <tr>
        <th>题目</th>
        <th>正确答案</th>
        <th style="text-align:right;">错误次数</th>
      </tr>
    </thead>
    <tbody>
      ${wrong.map(w => `
        <tr>
          <td class="question">${w.a} + ${w.b}</td>
          <td>${w.answer}</td>
          <td class="count">${w.wrong_count}</td>
        </tr>
      `).join('')}
    </tbody>
  `;
  container.appendChild(table);
}

// ---- 账号: 是谁的数据、改密码、退出 ----

Api.me().then(account => {
  document.getElementById('who').textContent = account.username + ' · ';
}).catch(() => {});

document.getElementById('password-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const oldInput = document.getElementById('old-password');
  const newInput = document.getElementById('new-password');
  const againInput = document.getElementById('new-password2');
  const button = document.getElementById('password-btn');
  const note = document.getElementById('password-note');
  const MESSAGES = {
    wrong_password: '现在的密码不对',
    bad_password: '新密码要 6–64 位',
    too_many_tries: '试太多次了，过一会儿再来',
  };
  // 没有找回密码,新密码打错一个字就进不来了,所以要输两遍
  if (newInput.value !== againInput.value) {
    note.className = 'account-note bad';
    note.textContent = '两次新密码不一样';
    return;
  }
  button.disabled = true;  // 连点两下的话第二次会报"现在的密码不对",其实已经改好了
  try {
    await Api.changePassword(oldInput.value, newInput.value);
    oldInput.value = newInput.value = againInput.value = '';
    note.className = 'account-note ok';
    note.textContent = '改好了。别的设备要用新密码重新登录。';
  } catch (err) {
    note.className = 'account-note bad';
    note.textContent = MESSAGES[err.message] || '没改成，再试一次';
  }
  button.disabled = false;
});

document.getElementById('logout-btn').addEventListener('click', async () => {
  try { await Api.logout(); } catch (e) { /* 退不掉也回登录页 */ }
  location.replace('/login');
});

// 整页重新加载:图表不能在同一块画布上画第二次,没数据时画布也已经换成了提示
document.getElementById('refresh-btn').addEventListener('click', () => location.reload());

loadDashboard();
