// === 游戏注册清单 ===
// 加新游戏:在这里加一行,然后在 index.html 里 <script> 引入对应 game.js,
// 该游戏代码自己挂 window.<module> = { start(host), exit() }。

window.Games = [
  {
    id: 'cou-shi',
    name: '凑十大冒险',
    icon: '⛏',
    color: 'green',
    module: 'CouShi',
    enabled: true,
  },
  {
    id: 'chai-kuang',
    name: '矿石分解大师',
    icon: '🔨',
    color: 'orange',
    module: 'ChaiKuang',
    enabled: true,
  },
  {
    id: 'san-bu',
    name: '英语三步闯关',
    icon: '📝',
    color: 'diamond',
    module: 'SanBu',
    enabled: true,
  },
  {
    id: 'yue-du',
    name: '英语阅读闯关',
    icon: '🔎',
    color: 'emerald',
    module: 'YueDu',
    enabled: true,
  },
  {
    id: 'ta-fang',
    name: '蛋糕保卫战',
    icon: '🍰',
    color: 'green',
    module: 'TaFang',
    enabled: true,
  },
  {
    id: 'diao-yu',
    name: '海底钓鱼',
    icon: '🎣',
    color: 'diamond',
    module: 'DiaoYu',
    enabled: true,
  },
  {
    id: 'tu-ji',
    name: '方块突击队',
    icon: '🚀',
    color: 'red',
    module: 'TuJi',
    enabled: true,
  },
];
