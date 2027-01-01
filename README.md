# 凑十大冒险 (Math Adventure)

一年级进位加法练习游戏,《我的世界》像素风。

孩子在平板上玩游戏,家长在另一台设备打开仪表盘看进度。

## 快速启动

```bash
# 1. 安装 uv (一次)
curl -LsSf https://astral.sh/uv/install.sh | sh

# 2. 安装依赖
uv sync

# 3. 启动服务器
./run.sh
# 或者
uv run uvicorn backend.main:app --host 0.0.0.0 --port 8000 --reload
```

启动后:

- **孩子玩**: 在平板浏览器打开 `http://192.168.1.110:8000/`,第一次要登录 (没有账号就点"新玩家"注册)
- **家长看进度**: 在电脑浏览器打开 `http://192.168.1.110:8000/dashboard`
- **API 文档**: `http://192.168.1.110:8000/docs`

(把 `192.168.1.110` 换成你电脑的实际局域网 IP——Mac/Linux 用 `ifconfig`,Windows 用 `ipconfig`)

## 账号

每个玩家有自己的名字和密码,进度各存各的。同一个账号可以在几台设备上接着玩。

- 注册: 登录页点"新玩家"。名字 2–12 个字,密码至少 6 位
- 改密码、退出: 家长仪表盘最下面
- 忘了密码: 没有找回,在服务器上跑 `uv run python -m backend.manage passwd <名字>`
- 看有哪些账号: `uv run python -m backend.manage users`

**从以前的单玩家版本升级**: 老进度在 `data/game.db` 里,要交给一个账号才看得到:

```bash
uv run python -m backend.manage adopt <名字>   # 会问密码;账号没有就新建,game.db 原样留着
```

## 数据存哪

都在 `data/` 下面,SQLite,会自动创建。备份整个 `data/` 就备份了所有账号和进度。

- `data/accounts.db` —— 账号和登录记录 (密码是算过的,不存原文)
- `data/players/<账号 id>.db` —— 每个账号一份存档
- `data/game.db` —— 以前单玩家时的存档,升级后只当备份

## 放到公网上

家里局域网用上面的 `./run.sh` 就行。要放到自己的域名上,买一台云服务器 (Ubuntu 24.04):

```bash
# 1. 服务器上跑一次 (root): 先把系统更新装上,再搭环境。<域名> 是游戏的网址,只写一个
scp deploy/setup-server.sh root@<IP>:
ssh root@<IP> 'apt-get update && apt-get -y full-upgrade && bash setup-server.sh <域名> "<备案号>"'
ssh root@<IP> reboot

# 2. 自己电脑上跑,推代码 (以后每次更新也是这一句)
deploy/push.sh root@<IP>

# 3. 把家里的老进度带上去 (只做一次,要在这个名字登录游戏之前做)
sqlite3 data/game.db ".backup /tmp/game.db"
scp /tmp/game.db root@<IP>:/opt/math-game/data/game.db
ssh -t root@<IP> 'chown mathgame: /opt/math-game/data/game.db && math-game-manage adopt <名字>'

# 4. 域名解析指到服务器 IP 以后,开 HTTPS。开好之前不要登录: 密码是明着传的
ssh -t root@<IP> 'apt-get install -y certbot python3-certbot-nginx && certbot --nginx --redirect --hsts -d <域名>'
```

- 设置在服务器的 `/etc/math-game.env`: 备案号、注册邀请码 (`MATH_GAME_INVITE`,设了就只有知道的人能注册;不设谁都能注册)、账号上限。改完 `systemctl restart math-game`
- 存档在 `/opt/math-game/data`,推代码不会碰。服务器每天自动备份一份到 `/opt/math-game/backup`,留 14 天。备份和存档在同一台机器上,隔一阵子拷回家: `rsync -az root@<IP>:/opt/math-game/backup/ ~/math-game-backup/`
- 只用域名能打开,直接用 IP 打不开 (挡扫描器)
- 服务器在中国大陆的话,域名要先备案,不然会被拦住

## 项目结构

```
backend/        FastAPI 后端
frontend/       静态前端 (HTML/CSS/JS)
data/           SQLite 数据库
deploy/         放到公网服务器上用的脚本
```

详见 `CLAUDE.md`。

## 开发

用 Claude Code 开发。先读 `CLAUDE.md` 了解架构约定。

```bash
# 启动开发模式 (代码改动自动重载)
uv run uvicorn backend.main:app --reload
```
