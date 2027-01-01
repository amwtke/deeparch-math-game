// === 后端 API 封装 ===
// 所有对后端的请求都走这里,方便日后改 base URL 或加错误处理

const API_BASE = '';  // 同源,不需要前缀

// 没登录 (或者登录过期了) 就去登录页
function checkLogin(res) {
  if (res.status === 401) {
    location.replace('/login');  // replace:登录后按"后退"不会回到上一个人的页面
    throw Object.assign(new Error('没有登录'), { login: true });  // 马上就跳走了,游戏看到 login 不用再提示
  }
  return res;
}

async function apiGet(path) {
  const res = checkLogin(await fetch(API_BASE + path));
  if (!res.ok) throw new Error(`GET ${path} 失败: ${res.status}`);
  return res.json();
}

async function apiPost(path, body) {
  const res = checkLogin(await fetch(API_BASE + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {}),
  }));
  if (!res.ok) throw new Error(`POST ${path} 失败: ${res.status}`);
  const data = await res.json();
  if ('coins_lost' in data) window.Platform?.showLoss?.(data);  // 判题结果:答错扣了东西就提示,每个游戏都一样
  return data;
}

const Api = {
  getState: () => apiGet('/api/state'),
  submitAnswer: (payload) => apiPost('/api/answer', payload),
  submitDecomposeAnswer: (payload) => apiPost('/api/decompose/answer', payload),

  // 英语三步闯关 (san-bu)
  getGrammarBank: () => apiGet('/api/grammar/bank'),
  getGrammarProgress: () => apiGet('/api/grammar/progress'),
  submitGrammarAnswer: (payload) => apiPost('/api/grammar/answer', payload),
  finishGrammarStage: (payload) => apiPost('/api/grammar/stage', payload),
  submitGrammarPassage: (payload) => apiPost('/api/grammar/passage', payload),
  setGrammarUnlockAll: (enabled) => apiPost('/api/grammar/unlock-all', { enabled }),

  // 蛋糕保卫战 (ta-fang) 的英语题,海底钓鱼 (diao-yu) 也用;填空题判分用 submitGrammarAnswer,有 ask 的题用 submitTaFangAnswer
  getTaFangBank: () => apiGet('/api/ta-fang/bank'),
  submitTaFangAnswer: (payload) => apiPost('/api/ta-fang/answer', payload),
  // 乘除法题,蛋糕保卫战和海底钓鱼共用
  getChengChuBank: () => apiGet('/api/ta-fang/cheng-chu'),
  submitChengChuAnswer: (payload) => apiPost('/api/ta-fang/cheng-chu', payload),

  // 海底钓鱼 (diao-yu) 的去绝对值题
  getAbsBank: () => apiGet('/api/diao-yu/abs'),
  submitAbsAnswer: (payload) => apiPost('/api/diao-yu/abs', payload),
  // 海底钓鱼 (diao-yu) 的图鉴
  getFishAlbum: () => apiGet('/api/diao-yu/album'),
  catchFish: (kind, count = 1) => apiPost('/api/diao-yu/catch', { kind, count }),
  // 鱼竿商城:四个都返回最新的金币、宝石和鱼竿
  getRodShop: () => apiGet('/api/diao-yu/rods'),
  buyRod: (kind) => apiPost('/api/diao-yu/rods/buy', { kind }),
  upgradeRod: (kind, level) => apiPost('/api/diao-yu/rods/upgrade', { kind, level }),
  equipRod: (kind) => apiPost('/api/diao-yu/rods/equip', { kind }),

  // 英语阅读闯关 (yue-du)
  getReadingBank: () => apiGet('/api/reading/bank'),
  getReadingProgress: () => apiGet('/api/reading/progress'),
  submitReadingAnswer: (payload) => apiPost('/api/reading/answer', payload),
  finishReadingStage: (payload) => apiPost('/api/reading/stage', payload),

  getStats: (days = 30) => apiGet(`/api/stats?days=${days}`),
  reset: () => apiPost('/api/reset'),

  // 账号
  me: () => apiGet('/api/auth/me'),
  logout: () => apiPost('/api/auth/logout'),
  changePassword: async (oldPassword, newPassword) => {
    const r = checkLogin(await fetch('/api/auth/password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ old_password: oldPassword, new_password: newPassword }),
    }));
    if (!r.ok) {
      const detail = (await r.json().catch(() => ({}))).detail || 'failed';
      throw new Error(detail);
    }
    return r.json();
  },

  equipCosmetic: async (slot, cosmeticId) => {
    const r = checkLogin(await fetch('/api/cosmetics/equip', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slot, cosmetic_id: cosmeticId }),
    }));
    if (!r.ok) {
      const detail = (await r.json().catch(() => ({}))).detail || 'equip failed';
      throw new Error(detail);
    }
    return r.json();
  },

  buyCosmetic: async (cosmeticId) => {
    const r = checkLogin(await fetch('/api/cosmetics/buy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cosmetic_id: cosmeticId }),
    }));
    if (!r.ok) {
      const detail = (await r.json().catch(() => ({}))).detail || 'buy failed';
      throw new Error(detail);
    }
    return r.json();
  },
};

window.Api = Api;
