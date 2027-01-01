# Claude Code 项目说明

这是一个给 7 岁孩子用的进位加法练习游戏。看 `README.md` 了解如何运行。

## 设计目标 (重要,改代码前先看)

- **目标用户**: 7 岁孩子,中国小学一年级,认字不多
- **核心教学**: 通过《我的世界》方块视觉化,让孩子理解"10 个一 = 1 个十",为竖式进位打基础
- **不能做**: 别加复杂菜单、别用难字、别加别的失败惩罚 (例如关卡失败、扣命)。只有选错扣金币和宝石、蛋糕保卫战点错扣绿宝石,是家长要求的
- **必须做**: 大按钮、饱和色、即时正反馈、音效、动画

## 架构总览

```
浏览器 (平板/手机)              服务器 (家用电脑)
┌─────────────────┐            ┌──────────────────┐
│ index.html      │  HTTP      │ FastAPI          │
│  └ js/game.js   │ ◄────────► │  ├ 静态文件服务  │
│  └ js/api.js    │            │  ├ /api/* 端点   │
└─────────────────┘            │  └ SQLite (data/)│
                               └──────────────────┘
```

服务器可以是家用电脑 (`./run.sh`),也可以是公网上的云服务器 (`deploy/`,见 README)。两种都要登录。

**前端是单页应用 (SPA),没有路由**。所有"屏幕切换"都是 `game.js` 内部的 `render()` 函数在切换 DOM,不是真的换 URL。

## 后端 (`backend/`)

技术栈: **Python 3.11+, FastAPI, SQLite (标准库 sqlite3), uv**

- `main.py` —— FastAPI 应用入口,挂载静态文件和路由
- `db.py` —— SQLite 连接管理 + schema + CRUD 函数。**所有数据库操作都在这里**,其他文件不直接 import sqlite3
- `auth.py` —— 账号、登录、"这次请求是谁" (见下面"账号和登录")
- `manage.py` —— 在服务器上管账号的命令行小工具 (`users` / `adopt` / `passwd`)
- `models.py` —— Pydantic 模型 (请求/响应)
- `api.py` —— REST 端点定义,从 `db.py` 调函数

### 账号和登录

每个玩家一个账号,**每个账号一个存档文件** `data/players/<账号 id>.db`。存档里的表和单玩家时一模一样,所以下面的 schema、`WHERE id = 1` 都没变;变的只是"打开哪个文件"。

- `api.py` 的 router 挂了 `Depends(require_user)`: 没登录回 401;登录了就调 `db.use_player(账号 id)`,之后这次请求里所有 `db.*` 函数读写的都是这个人的存档。**所以写新接口、新 `db` 函数都不用管是哪个玩家**,照单玩家写就行
- 新接口必须加在 `api.py` 的 router 上。没走 `require_user` 就调 `db.*` 会直接报错 (不知道读谁的存档时宁可报错,也不读到别人的)。`tests/test_auth.py` 会把整个 app 的每个接口都不登录地请求一遍,看是不是 401 (真的不用登录的接口要写进那里的 `OPEN_TO_ALL`)
- `require_user` 必须是 `async def`: `use_player` 用的是 contextvar,设在请求的任务里才会带进跑接口的线程
- 账号表、登录记录在 `data/accounts.db` (`users`、`sessions`),函数在 `db.py` 最后一节。密码用 scrypt 算过再存;cookie 叫 `sid`,HttpOnly,库里只存它的 SHA-256,管 180 天
- 接口 `/api/auth/*`: `register` (注册完就算登录)、`login`、`logout`、`me`、`password` (改密码,别的设备被踢下线)、`config` (登录页用: 要不要邀请码、备案号)。出错时 `detail` 是固定的原因 (`wrong_login`、`name_taken`、`bad_username`…),前端 `login.js` 翻成给孩子看的话
- 防猜密码、防刷账号: `auth.py` 的几个 `Limiter` (记在内存里,所以服务器**只能开一个进程**),只数失败的次数,正常登录不受影响;公网上 nginx 另外给登录/注册/改密码限了每秒次数 (`deploy/setup-server.sh`)。环境变量 `MATH_GAME_INVITE` (注册邀请码)、`MATH_GAME_MAX_USERS`。一个账号最多同时登录 20 台设备,再多挤掉最早的
- 页面 `/`、`/dashboard` 没登录会跳到 `/login` (`frontend/login.html` + `js/login.js` + `css/login.css`);`api.js` 收到 401 也跳过去。首页最下面显示是谁在玩、"换人";改密码在家长仪表盘
- 没有找回密码 (不收邮箱、手机号)。忘了只能在服务器上 `python -m backend.manage passwd <名字>`
- 老的单玩家存档 `data/game.db` 用 `python -m backend.manage adopt <名字>` 复制给一个账号 (要在这个账号登录游戏之前做;登录过就有存档了,不覆盖)
- 测试: `client` 这个 fixture 当作已经登录,所有存档操作走一个临时库 (`db.DB_PATH`,只有测试会设);要测登录本身用 `site`
- 数据目录可以用环境变量 `MATH_GAME_DATA` 指到别处 (公网部署时在代码目录外面,更新代码碰不到存档)

### 数据库 schema

每个账号的存档文件里都是这些表:

```sql
-- 玩家状态 (一个存档文件只有一个玩家,id 固定为 1)
CREATE TABLE player_state (
    id INTEGER PRIMARY KEY,
    total_coins INTEGER DEFAULT 0,
    total_correct INTEGER DEFAULT 0,
    total_answered INTEGER DEFAULT 0,
    best_combo INTEGER DEFAULT 0,
    badges TEXT DEFAULT '{}'  -- JSON: {"first_correct": true, ...}
);

-- 每道题的答题记录 (做错题分析、进度曲线用)
CREATE TABLE answers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    a INTEGER NOT NULL,           -- 加数1
    b INTEGER NOT NULL,           -- 加数2
    user_answer INTEGER,          -- 用户填的答案
    correct INTEGER NOT NULL,     -- 0/1
    elapsed_ms INTEGER,           -- 答题耗时
    used_hint INTEGER DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now', 'localtime'))
);

-- 每日打卡 (用 created_at 的 date 部分聚合也行,但单独存查询更快)
CREATE TABLE daily_log (
    date TEXT PRIMARY KEY,        -- yyyy-mm-dd
    questions_done INTEGER DEFAULT 0,
    correct_count INTEGER DEFAULT 0
);
```

### API 端点

- `GET  /api/state` —— 拿当前玩家状态 (金币、勋章、今日进度)
- `POST /api/answer` —— 提交一道题的答案,后端判对错 + 更新所有相关表 + 返回 `{correct, coins_earned, new_badges, today_progress}`
- `GET  /api/stats` —— 给家长仪表盘用,返回最近 30 天的答题汇总、错题 top 10、正确率曲线 (只有当前登录账号的)
- `GET/POST /api/ta-fang/cheng-chu` —— 塔防的乘除法题库和判题 (见下面"蛋糕保卫战")

**注意**: 答案判定在后端做,前端只发 `{a, b, user_answer, elapsed_ms, used_hint}`。这样以后改算法 (例如允许多种正确写法) 只改一处。

### 选错扣金币和宝石 (所有游戏一样,家长要求的)

- 判题接口答错时扣 5 金币 + 1 宝石 (`player_state.gems`);连着错两道起加倍 (不再往上翻),答对就重新数;最少扣到 0。矿石分解答对只给 1 金币,所以只扣 1 金币 + 1 宝石。数值在 `backend/api.py` 开头 (`WRONG_*`),算法是 `db.settle_wrongs()`,连错几道记在 `player_state.wrong_streak`,跨游戏一起数
- 英语不发金币,但答错一样扣;短文交卷按空的顺序一个一个算。不扣的: 前两步 (找谓语、找线索) 点错、矿石分解的观察题、仿写时自己打整句打错 (`typed`,对的写法多,怕冤枉)
- 加新的判题接口: 结果模型继承 `WrongLoss`,调 `_settle(correct)`。提示不用每个游戏写,`api.js` 看到结果里有 `coins_lost` 就会调 `Platform.showLoss()`

### 英语三步闯关 (san-bu)

初一英语综合填空,每个空走三步:找谓语 → 定词性 → 定形式。**不发金币**;和数学游戏共用 `daily_log` (每个空算一题) 和 `player_state` 的答题统计。

- 题库和判分规则都在 `backend/grammar.py` (改题只改这里;`tests/test_grammar_api.py` 会校验每道题的谓语都能在句子里点到)
- 表: `grammar_answers` (每个空一行)、`grammar_progress` (每关最好成绩/是否过关)、`grammar_book` (错题本);`player_state.grammar_unlock_all` 是家长"全部解锁"开关
- 端点: `GET /api/grammar/bank`、`GET /api/grammar/progress`、`POST /api/grammar/answer` (单句第三步)、`POST /api/grammar/stage` (单句关结算)、`POST /api/grammar/passage` (短文交卷)、`POST /api/grammar/unlock-all`
- 前两步 (找谓语、定词性) 是教学脚手架,在前端即时检查,只把点错次数报给后端;第三步的答案由后端判
- **试卷专练**: 把孩子真实试卷里的错题考点做成关卡 (现有 `U5A` / `U5B` / `U5C`,来自七上第五单元测试卷)。这些关在 `_STAGES` 里带 `open: True`,不参加解锁链 (一直开着,也不挡闯关线),`GROUPS` 里排第一所以显示在关卡页最上面。加新试卷: 在 `_ROWS` 加题、`_STAGES` 末尾加带 `open: True` 的关,再改 `tests/test_grammar_api.py` 里的关卡数
- **第七单元** (`U7A`–`U7E`,47 题): 照着练习卷的考点改写的句子,也是 `open: True`,自成一组。`open` 的关只接同一组的下一关。塔防的 Unit 7 玩法用的就是这五关

### 英语阅读闯关 (yue-du)

初一英语阅读理解 + 七选五,每道题走两步:找线索 → 选答案。**不发金币**,和三步闯关一样共用 `daily_log` (每道题算一题) 和 `player_state` 的答题统计。所有关卡都不上锁,没有错题本 (结算页可以直接重做错题)。

- 题库和判分都在 `backend/reading.py` (改题只改这里;`tests/test_reading_api.py` 会校验证据句、关联词都能在短文里点到,七选五的五个答案不重复)
- 两种关卡: `read` 阅读理解 (第一步在短文里点"证据句",第二步四选一)、`gap` 七选五 (第一步在空格所在的段落里点"关联词",第二步七选一)。考点 `SKILLS`: 细节理解 / 推理判断 / 信息匹配 / 主旨大意 / 词义猜测,以及七选五的名词关联 / 代词关联 / 逻辑关联
- 短文是照着孩子的试卷**改写**的 (同样的题型和陷阱,换了人名和细节),不是原文照抄:这样孩子不能凭记忆选,必须回原文找
- 表: `reading_answers` (每道题一行)、`reading_progress` (每关最好成绩/是否过关)
- 端点: `GET /api/reading/bank`、`GET /api/reading/progress`、`POST /api/reading/answer` (第二步选的字母)、`POST /api/reading/stage` (整关结算)
- 第一步 (找线索) 是教学脚手架,在前端即时检查,点错两次后可以点"告诉我在哪";只把点错次数报给后端。第二步的答案由后端判
- 前端在 `frontend/games/yue-du/`。顶栏、纸张、关卡按钮、结算卡直接用 `san-bu.css` 的 `sb-` 类,本游戏新增的样式在 `yue-du.css` (`yd-` 前缀)

### 蛋糕保卫战 (ta-fang)

3D 塔防 + 做题。句子怪身上是一道缺答案的题,三只单词怪各背一个答案;点中对的,小动物一起开火,句子怪的护盾破掉,得到绿宝石 (局内造塔用,和平台金币无关)。八种玩法: 20 以内进位加法、两位数进位加法、乘法、除法、乘除动脑筋、绝对值 (四关)、英语填空 (全部单句题)、英语 Unit 7 (只出 `U7` 开头的题,含下面两种没有空格的题)。

- 加法判题走 `POST /api/answer` (照常发金币);英语走 `POST /api/grammar/answer`,`mode='tafang'` (不发金币,答错进三步闯关的错题本)
- **乘除法** (二年级表内乘除法,来自孩子的数学试卷): 题目全在 `backend/cheng_chu.py`,用代码铺开成一批,每种题型一个 `kind`;试卷上错过的题型写在 `_FOCUS`,一轮出两次。端点 `GET/POST /api/ta-fang/cheng-chu`,记在 `cheng_chu_answers` 表 (不进家长仪表盘的加法错题表),和加法一样发金币
  - `mul` / `div` 是口诀、填空、几个几;`think` (动脑筋) 是应用题、比大小、选算式、换东西,题没答完时怪物走得慢 (`MODES` 里的 `slow`)
  - 难度 `level` 1–3: 从第 1、5、10 波起出 (`SUM_LEVELS`)。题目里带 `pic` 的,"帮帮我"会一份一份摆方块,最后一步留给孩子数
  - 选算式的乘法写成"每份数×份数" (老师按这个顺序批),两种顺序不要同时放进选项。原题答案在 `tests/test_cheng_chu_api.py` 里手算过
- **去绝对值** (七年级上): 和海底钓鱼同一个题库、同一个端点 (`backend/jue_dui_zhi.py`、`GET/POST /api/diao-yu/abs`),菜单上点“绝对值”再选四关,都不上锁,一样发金币
  - 解方程有四只单词怪,两个解都点到护盾才破 (`need` / `half`),宝石分两次给;走到蛋糕前只点到一个也算没答完,过一会儿再来
  - 第 2 关同一道题的三步连着出 (`dealChain`),错过的题不会插在中间;一波里没出完,下一波接着出。题没答完时怪物走得更慢 (`slow` .4)
  - 难度从第几波开始变写在 `MODES` 的 `levels`,没写就用 `SUM_LEVELS`。“帮帮我”画一条数轴 (`helpLine`): 解方程从中间往两边一格一格跳,比大小的把字母排好
- 英语题就是 `grammar.py` 的单句题,`backend/ta_fang.py` 只写每题的两个干扰词。加了新的单句题要在那里补上干扰词,`tests/test_ta_fang_api.py` 会检查
- Unit 7 玩法里,练习卷上错过的考点一轮出两次,其余的出一次;哪些算错过的写在 `backend/ta_fang.py` 的 `_FOCUS`。加新单元: 题号换个开头,在 `game.js` 的 `MODES` 加一行 `unit`,菜单加一个按钮
- Unit 7 玩法还有猜词义 (`U7W`,黄色的词是什么意思) 和读关键句 (`U7R`,一两句话加一个问题),写在 `backend/ta_fang.py` 的 `_WORDS` / `_READS`,用 `[[ ]]` 标出要看的地方。判题走 `POST /api/ta-fang/answer`,记在 `grammar_answers` 里,不发金币、不进错题本
- 仿写句子分三步:补词组 (`U7P`,`_PHRASES`,和别的题混着出) → 拼整句 (`U7S`,`_COPIES`,第 3 波起隔一波的第一道题,点词块,有一块多余) → 自己打整句 (有大怪的那几波的第一道题,用同一批 `U7S`)。拼词块时怪物走得慢,自己打字时怪物完全停下来等 (家长要求的);打字答对,这一波伤害更高;打错不扣绿宝石 (答案写法多,怕冤枉),点“帮帮我”改成拼词块。错的句子没改就再点“发射”,前端不提交,只提示改一改 (不然连点会记成好多道错题)。别的也对的写法补在 `_COPIES` 每行最后
- 答对英语题会朗读整句,放的是 `voice/<题号>.mp3` (Kokoro 提前合成,不联网也能放)。改了单句题或加了新题,要重跑 `tools/make_ta_fang_voice.py` (用法写在文件开头),测试会检查录音和句子是否一致
- 点错除了扣平台的金币和宝石,还扣局内的绿宝石 (家长要求的,最少扣到 0): 第一次扣 3 颗,同一道题里第二次点错乘 1.5;这道题以后出现又答错,每回再乘 1.5,最多乘四回,小数四舍五入
- 答错的题记在这一局的 `game.wrongs` 里,隔 3 道题左右再出现,要两次一下就点对才不再出现;没来得及答的题也会再出现一次。蛋糕被吃光就送宝石和新蛋糕,这一波重来,怪物血量少 20%,错题记录还在
- 前端在 `frontend/games/ta-fang/`,类名 `tf-` 前缀。难度数值 (怪物血量、波次、塔的价格、扣几颗) 都在 `game.js` 开头。一共 20 波,第 5、10、15、20 波有大怪;怪物和题目都从易到难 (加法的数越来越大,英语前 4 波先出第一关的句子)
- 3D 用 Three.js 0.180,放在 `vendor/` 里 (原样复制,别改),进游戏时才加载,不联网也能玩。模型全是代码拼的盒子,没有素材文件

### 海底钓鱼 (diao-yu)

照着街机钓鱼机做的 (`UNDER WATER WORLD`)。三条鱼各背一个答案;鱼钩左右摆,下钩后钩线伸长钩住鱼,再按着手柄画圈收线,把鱼拉上船。玩法和塔防一样八种: 两种进位加法、乘法、除法、乘除动脑筋、绝对值、英语填空、英语 Unit 7 (不含仿写整句)。

- 去绝对值的题库和塔防共用 (`GET/POST /api/diao-yu/abs`)。别的没有自己的题库和判题端点: 英语题、录音、乘除法题都用蛋糕保卫战的 (`GET /api/ta-fang/bank`、`games/ta-fang/voice/`、`GET /api/ta-fang/cheng-chu`);判题走 `POST /api/answer`、`POST /api/ta-fang/cheng-chu`、`POST /api/grammar/answer`、`POST /api/ta-fang/answer`,后两个带 `mode='diaoyu'`
- 乘除法一局 12 道,1、2、3 级各四道;“帮帮我”只给文字提示,没有塔防那样的方块图
- **去绝对值** (七年级上): 重点是先判断绝对值里面是正还是负,正的照抄,负的整体加负号,不是只算答案。题库和判分在 `backend/jue_dui_zhi.py`,端点 `GET/POST /api/diao-yu/abs`,记在 `jue_dui_zhi_answers` 表,和加法一样发金币。菜单上点“绝对值”再选关,四关都不上锁:
  - `abs1` 正还是负;`abs2` 去掉绝对值: 同一道题连着钓三条 (`chain` / `step`): 判正负 → 选 `(a - b)` 还是 `-(a - b)` → 代回 `c - |a - b|` 展开;`abs3` 解方程;`abs4` 有几个解 (含两层绝对值)
  - 解方程时海底画一条数轴,船停在中心,鱼停在自己的数上 (`onAxis`),两个解都钓到才算完 (`need`),所以一局 6 道。3 级的不画数轴,点“帮帮我”才画。别的关点“帮帮我”会把字母按大小排在数轴上 (`marks`)
  - 错过的题重出时不会插进连着的三步中间。算式用普通字体 (`MATH_FONT`、`.dy-math`): 像素字体里的竖线像字母 I,0 像方框
  - `tests/test_jue_dui_zhi_api.py` 会把数代进去验算每一道题,加题后跑一遍就知道答案对不对
- **瞄准的鱼会亮,下钩后只会钩那一条**,路过的鱼不会被误钩;什么都没瞄到就下钩是空钩,不提交。手指点在鱼身或答案牌上就钩那一条 (`touched`),别的鱼排在同一条线上也不会钩错。这样记下来的错题都是真的选错,不是手慢
- 钩错扣金币和宝石 (见“选错扣金币和宝石”),没有别的惩罚: 钩错的鱼游走、给提示,剩下的鱼接着钓;错过的题隔 3 道再出现一次;鱼挣脱了也只是再钩一次,不扣东西
- **收线时鱼会挣脱** (家长要求的,为了好玩): 鱼隔一会儿挣扎一次,手柄发抖、写着“松手！”,松手等一等就没事;硬摇,线越绷越红,绷满就挣脱。一直不摇,鱼游回原处后也会挣脱。挣脱的鱼已经答对过,再钩住直接收线,**不重新判题** (不然会重复记录、重复发金币)。同一条鱼最多挣脱两次。数值是 `game.js` 开头的 `TUG` / `TENSE` / `MAX_ESCAPE`
- 鱼上船后自动出下一题,不用点 (家长要求的): 算式停 1.8 秒,应用题 3 秒,英语至少 3 秒并等整句读完,钓错过的题至少 5 秒 (留时间看解析);点手柄可以提前跳过。秒数是 `game.js` 开头的 `REST_*`
- 每钓上一条得一颗珍珠,四颗换一次"鱼群"(10 秒点小银鱼,不用做题)。不做抽奖、彩票、大奖
- **图鉴** (家长选的玩法): 一共 41 种 (18 种平常的、小银鱼、6 种稀有的、7 种鱼竿引来的、9 种远古的);每条拉上船的鱼记一次,存在 `fish_album` 表 (`GET /api/diao-yu/album`、`POST /api/diao-yu/catch`),只是收集,不算答题、不发金币 (给宝石,见下面的鱼竿商城)。没钓到过的显示黑影;同一种鱼钓到 1、5、15 条各得一颗星 (银鱼是 10、50、150)。稀有鱼 (`rare`) 平时不露面,答对钩住后才有 8% 的机会现身,免得孩子为了它乱选答案
- **鱼的资料** (家长要求的): 图鉴里点一种鱼,看它的身长、体重、住多深、习性 (`fish-plate.js`,内容在 `facts.js`),还按真实大小和孩子比一比 (小的鱼和手比);没钓到的只有黑影和线索。资料要是真的,查不到就写“没人知道”。加新鱼也要加资料,测试会检查
- **鱼竿引来的鱼** (家长要求的): 每根买来的鱼竿有自己专门的鱼,越厉害的鱼要越高级的竿:1 级竿钓特别的鱼,远古的鱼 (`ancient`) 都要 2 级或 3 级竿。`art.js` 里写 `rod` / `lv`,`backend/diao_yu.py` 的 `ROD_FISH` 也要写,测试会检查;没有那根竿、等级不够时后端不收。和稀有鱼一样答对钩住后才现身,机会是 `game.js` 开头的 `ROD_FISH` (1、2、3 级竿 15%、20%、25%)。图鉴的黑影下面写着要哪根竿、几级,商城里每一级旁边画着这一级才钓得到的鱼
- 鱼、船、海底都是 `art.js` 里用代码画的像素画,加新鱼在 `FISH` 里加一项 (住多深、要摇几圈、是不是稀有),`backend/diao_yu.py` 的 `FISH_KINDS` 也要加上。三层水深都要有平常的鱼和稀有鱼;画布别超过 76×40,不然会挤到别的鱼。手感数值在 `game.js` 开头
- **鱼竿商城** (家长要求的,孩子喜欢酷炫): 八根鱼竿,用平台金币或宝石买,再用宝石升到 2、3 级。1 级鱼线有特效,2 级鱼身上也有,3 级鱼上船时放大招;越贵的收线越快。鱼竿只管好看和收线快慢,**不能帮孩子选答案**
  - 宝石存在 `player_state.gems`,钓上一条普通鱼 1 颗、稀有鱼 5 颗、鱼竿引来的鱼 3 颗、远古鱼 5 颗、小银鱼不给 (`gems_for`),八种玩法都有,所以做英语题也能攒。和塔防局内的绿宝石、换鱼群的珍珠都不是一回事
  - 价格、收线速度、升级费在 `backend/diao_yu.py` 的 `RODS` / `UPGRADE_GEMS`,前端从接口拿,不用改两处。名字、颜色、特效在 `rods.js` 的 `RODS`。加新鱼竿两边都加,测试会检查
  - 端点 `GET /api/diao-yu/rods`、`POST /api/diao-yu/rods/{buy,upgrade,equip}`,都返回最新的商城状态;买到的在 `fish_rods` 表,正在用的是 `player_state.equipped_rod`
  - 特效引擎 `DiaoYuRods.fx` 游戏和商城预览 (`rod-shop.js`) 共用。整屏的光只能柔柔亮一次,不要连着闪;系统开了“减少动态效果”时粒子变少、不闪
- 按钮、菜单直接用 `ta-fang.css` 的 `tf-` 类,自己的样式是 `dy-` 前缀。改 `ta-fang.css` 时两个游戏都要看一眼

### 方块突击队 (tu-ji)

第一人称 3D 射击 (家长要求的,男孩子爱玩的那种),自己走、自己瞄,不在轨道上。红石峡谷里五个战场用通道连着: 走进战场做题,几个机器人各举一个答案,打爆对的 → 一波小怪冲过来 → 能量门打开,去下一个战场 (光柱指路) → 最后打岩浆魔王,打对一题掉一块护甲。一局 12 道题 (解方程 7 道)。玩法: 两种进位加法、绝对值四关。

- 只有前端,没有自己的题库和判题端点: 加法走 `POST /api/answer`,绝对值走 `GET/POST /api/diao-yu/abs`,都照常发金币。按钮、题目牌、“帮帮我”的卡片用 `ta-fang.css` 的 `tf-` 类,自己的样式是 `tj-` 前缀;Three.js 用塔防 `vendor/` 里的那份
- `game.js` 是玩法,难度数值都在开头;`models.js` 是模型、峡谷和路线,全是代码拼的方块
- 操作 (家长要求的): 电脑 WASD 走路、鼠标瞄准 (Pointer Lock,锁不住就直接用鼠标移动)、左键开火、右键或 R 放火箭、空格跳、E 帮帮我、Esc 休息;平板左圆盘走路、右圆盘瞄准,左右各一个开火键,在画面上划也能转头
- 灵敏度 (家长要求的): 菜单和“休息一下”里有“设置”,1–10 档,5 档是原速;电脑调鼠标,平板调圆盘和划屏,分开记在浏览器的 localStorage (`SENSE_KEY`)
- 照顾小孩: 准星离怪 `ASSIST` 像素以内就算瞄到,圆盘瞄到怪时转得慢 (`STICKY`),平板上瞄到小怪自动开枪 (`AUTO`),要找的东西在画面外就在边上画箭头
- 峡谷是一张高度表 (`models.js` 的 `H`,一格 2 米): 走路、子弹、怪都用 `height(x, z)` 判断撞没撞到。战场里 1 格高的石块能跳上去。`botSpots()` 保证机器人站的位置看得见、打得到
- 一局分成一段一段的 (`go(phase)` / `arrive()`): `walk` → `ask` → `fight` → … → `rise` → `ask` / `rocks` 轮流 → `die` → `end`
- **按住连发、自动开枪都打不到举答案的机器人,只有按一下开火才算作答**,免得扫射时乱答。火箭也不会打到机器人
- **不能闲逛** (家长要求的): 做题时走不出脚下的光圈 (`RING`),身边的箱子、水晶也先收走;打怪时走不出战场;赶路超过 `WALK_MAX` 秒 (第一段 `WALK_FIRST`) 就直接传送到下一个战场。做题不限时,只是每过 `NAG` 秒提醒一次可以点“帮帮我”
- 打错扣金币和宝石 (见“选错扣金币和宝石”),没有别的惩罚: 机器人的护盾闪一下、给提示,接着打;怪冲到面前只是屏幕糊一团泥。错过的题隔 3 道再出现,结算页列出来
- 奖励: 连对 3、6 题光束枪升级 (这一局不会掉级),每连对 3 题送一发火箭。做题的时候音乐变轻,好专心想。枪只打方块怪和机器人,不打人,不流血
- 平板跑不动时会自动把画面画得粗一点 (`ratio`);`window.TuJi.debug` 给测试用

### 讲解弹窗 (两个英语游戏共用)

页面上带 "?" 的词都能点 (谓语、词性、形式、线索,还有解析前面的词性/考点标签、错题本里的考点),点了弹出一页讲解:它是什么、怎么认、例句。

- 内容都在 `backend/glossary.py`:`GRAMMAR` 随 `/api/grammar/bank` 发出去,`READING` 随 `/api/reading/bank` 发出去 (字段 `glossary`)。key 的约定: `pred` / `cat` / `cat:<词性>` / `form` / `tag:<考点>`;`clue:read` / `clue:gap` / `skill:<考点>`
- **例句不能和题库里的题一样** (孩子做题时随时能打开讲解,撞了题等于亮答案)。加新词性、新考点时也要加卡片。这两条 `tests/test_glossary.py` 都会查
- 弹窗组件是 `frontend/js/explain.js` (`window.Explain`: `open` / `close` / `term` / `chip`) + `frontend/css/explain.css` (`exp-` 前缀),挂在 `body` 上;游戏的 `exit()` 里要调 `Explain.close()`
- 没有规则提示的关卡 (第二关以后),第三步点"形式"只打开总览,不指出这道题考哪个考点

## 前端 (`frontend/`)

技术栈: **原生 HTML/CSS/JS,无框架**。理由: 项目小、孩子设备性能可能不高、避免构建步骤。

- `index.html` —— 游戏主页,只有最小骨架,内容由 `game.js` 渲染
- `dashboard.html` —— 家长仪表盘,用 Chart.js 画进度曲线 (`js/vendor/` 里,原样复制,别改)
- `login.html` —— 登录 / 注册页
- `fonts/` —— 字体和 `fonts.css`,都是 `tools/fetch_fonts.py` 下载、生成的。**不要引用外面的网址** (Google Fonts、CDN): 放到国内公网上会拿不到,家里断网时也要能玩
- `css/pixel.css` —— 像素风样式
- `js/game.js` —— **主控制器**,管理屏幕切换 (menu/tutorial/game/badges/victory) 和题目流程
- `js/api.js` —— `fetch` 封装,所有后端调用走这里
- `js/audio.js` —— Web Audio 现场合成 8-bit 音效 (无音频文件,体积小)
- `js/render.js` —— DOM 创建辅助函数 (`el()`, `renderBar()`, `renderSingles()` 等)
- `js/dashboard.js` —— 仪表盘逻辑

### 屏幕状态机

```
   menu ──┬─► tutorial ──┐
          │              │
          ├─► game ◄─────┘
          │    │
          │    └─► victory ──► menu
          │
          └─► badges ──► menu
```

`game.js` 里有个 `render(screenName)` 函数,所有切换走它。

## 开发规则

1. **改后端 schema 必须给迁移路径**。`db.py` 的 `init_db()` 用 `CREATE TABLE IF NOT EXISTS` + `ALTER TABLE` 加新字段。别让用户丢数据。
2. **前端不存业务数据**。所有金币/勋章/进度都从后端 `/api/state` 拿。前端 localStorage 只存 UI 偏好 (例如音量)。
3. **音效要可关**。有些孩子在课堂或公共场合玩,默认开,但要留个静音按钮。
4. **题目生成在前端做没关系**,但提交答案时 `correct` 由后端判定。
5. **不要引入构建工具** (webpack/vite/npm)。前端就是浏览器直接能跑的原生代码。
6. **CSS 类名用 kebab-case**, JS 变量用 camelCase, Python 用 snake_case。
7. **写新功能前**: 先看 `frontend/js/game.js` 里有没有可复用的渲染函数。`render.js` 是公共工具箱。

## 常见任务

### 加新题型 (例如退位减法)
1. `frontend/js/game.js` 的 `generateQuestion()` 加分支,接受难度参数
2. `backend/api.py` 的 `/api/answer` 不需要改,后端只看 `a, b, user_answer` 算总和判对错——但如果是减法要加 `op` 字段
3. 主菜单加难度选择按钮

### 加新的英语句子 (三步闯关和塔防一起有)
1. `backend/grammar.py` 的 `_ROWS`: 在合适的关里加一行 (句子、谓语、词性、答案、考点、线索、解析)
2. `backend/ta_fang.py` 的 `_WRONG`: 同一关、同一位置加两个干扰词。放进句子里必须是错的,别让孩子选了说得通的词却被判错
3. 重跑 `tools/make_ta_fang_voice.py` 录音 (只录变了的句子)。没录音也能玩,会退回浏览器自带的声音,但测试会提醒
4. 改 `tests/test_grammar_api.py` 里的每关题数,跑 `uv run pytest`

插在一关中间会让后面的题号往后挪 (题号是"关-第几题",错题本按题号记),尽量加在末尾。

### 加新勋章
1. `backend/db.py` 的 `BADGE_KEYS` 加新 key
2. `backend/api.py` 的 `check_badges()` 加判定逻辑
3. `frontend/js/game.js` 的 `BADGE_DEFS` 加图标和名字

### 调试
- 后端日志: uvicorn 直接打到 stdout
- 前端: Chrome DevTools, 手机连 USB 用远程调试
- 数据库: `uv run python -m backend.manage users` 看账号 id,然后 `sqlite3 data/players/<id>.db`,`.tables` `.schema`

## 已知限制

- 账号之间完全分开,没有排行榜、好友这些 (每人一个存档文件,跨账号查不了)。
- 服务器只能开一个进程 (SQLite + 内存里的登录限速)。
- 没有找回密码,没有注销账号的界面。
- 公网上一定要走 HTTPS (密码是明文传到服务器再算的)。
- 没做服务器端时区,`datetime('now', 'localtime')` 用服务器本地时间。
