#!/usr/bin/env bash
# 在新买的服务器上跑一次,把环境搭好。可以重复跑,不会动存档,也不会盖掉已经配好的 HTTPS。
#
# 要求: Ubuntu 24.04 或 Debian 12 (Python 3.11 以上),用 root 跑。
# 用法: bash setup-server.sh <域名> [备案号]
#   例: bash setup-server.sh game.example.com "京ICP备12345678号-1"
#   域名就是游戏的网址,只写这一个 (主域名、www 要不要指过来自己另外配)。
#   服务器不在中国大陆就不用备案号。
#
# 搭出来的样子:
#   /opt/math-game/app     代码 (deploy/push.sh 推上来,root 的,游戏进程只能读)
#   /opt/math-game/data    存档和账号 (只有游戏进程能读写;更新代码不会碰这里)
#   /opt/math-game/backup  每天自动备份一份存档,留 14 天
#   /opt/math-game/venv    Python 环境
#   /etc/math-game.env     设置 (数据目录、备案号、邀请码)
#   nginx (80 端口) → uvicorn (127.0.0.1:8000,只开一个进程)
set -euo pipefail

DOMAIN="${1:?用法: bash setup-server.sh <域名> [备案号]}"
ICP="${2:-}"
ROOT=/opt/math-game

python3 -c 'import sys; sys.exit(sys.version_info < (3, 11))' \
  || { echo "Python 要 3.11 以上,请用 Ubuntu 24.04 或 Debian 12"; exit 1; }

apt-get update
apt-get install -y nginx python3-venv rsync sqlite3 curl
timedatectl set-timezone Asia/Shanghai   # "今天做了几道题"按服务器的时间算

id mathgame >/dev/null 2>&1 || useradd --system --home "$ROOT" --shell /usr/sbin/nologin mathgame
mkdir -p "$ROOT/app" "$ROOT/data" "$ROOT/backup"
chown -R mathgame:mathgame "$ROOT/data"
chmod 700 "$ROOT/data" "$ROOT/backup"
[ -d "$ROOT/venv" ] || python3 -m venv "$ROOT/venv"

if [ ! -f /etc/math-game.env ]; then
  cat > /etc/math-game.env <<ENV
MATH_GAME_DATA="$ROOT/data"
# 备案号,写在登录页最下面
MATH_GAME_ICP="$ICP"
# 设了以后注册要填对这个邀请码;留空就谁都能注册
MATH_GAME_INVITE=""
# 最多多少个账号
MATH_GAME_MAX_USERS="500"
ENV
  chmod 640 /etc/math-game.env
  chgrp mathgame /etc/math-game.env
else
  echo "/etc/math-game.env 已经有了,没有改它 (要改备案号、邀请码直接编辑这个文件)"
fi

cat > /etc/systemd/system/math-game.service <<UNIT
[Unit]
Description=Math game (uvicorn)
After=network.target

[Service]
User=mathgame
WorkingDirectory=$ROOT/app
EnvironmentFile=/etc/math-game.env
# 只能开一个进程 (不要加 --workers): 存档是 SQLite,登录限速记在内存里
ExecStart=$ROOT/venv/bin/uvicorn backend.main:app --host 127.0.0.1 --port 8000 --proxy-headers --forwarded-allow-ips 127.0.0.1
Restart=always
RestartSec=2
# 新建的存档文件只有游戏进程自己能读
UMask=0077
MemoryMax=600M
# 下面都是把进程关在小盒子里: 只能写数据目录,碰不到系统别的地方
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
PrivateDevices=true
ProtectKernelTunables=true
ProtectKernelModules=true
ProtectControlGroups=true
RestrictSUIDSGID=true
LockPersonality=true
CapabilityBoundingSet=
RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX
ReadWritePaths=$ROOT/data

[Install]
WantedBy=multi-user.target
UNIT

# 管账号的命令: math-game-manage users | adopt <名字> | passwd <名字>
cat > /usr/local/bin/math-game-manage <<'WRAP'
#!/bin/sh
set -a; . /etc/math-game.env; set +a
cd /opt/math-game/app && exec runuser -u mathgame -- /opt/math-game/venv/bin/python -m backend.manage "$@"
WRAP
chmod 755 /usr/local/bin/math-game-manage

# 每天备份一份存档,留 14 天。用 SQLite 自己的备份,不会拷到写了一半的库。
# 备份和存档在同一块盘上,防不了服务器到期、误删: 隔一阵子要把 backup 目录拷回自己电脑
cat > /etc/cron.daily/math-game-backup <<'BACKUP'
#!/bin/sh
set -eu
umask 077
SRC=/opt/math-game/data
DST=/opt/math-game/backup/$(date +%F)
mkdir -p "$DST/players"
for f in "$SRC"/accounts.db "$SRC"/players/*.db; do
  [ -f "$f" ] && sqlite3 "$f" ".backup '$DST/${f#$SRC/}'"
done
find /opt/math-game/backup -mindepth 1 -maxdepth 1 -type d -mtime +14 -exec rm -rf {} +
BACKUP
chmod 755 /etc/cron.daily/math-game-backup

# certbot 开 HTTPS 时会改这个文件 (加 443 和证书),改过以后就不能再盖掉
if grep -qs 'managed by Certbot' /etc/nginx/sites-available/math-game; then
  echo "nginx 配置已经开了 HTTPS,没有改它"
else
  cat > /etc/nginx/sites-available/math-game <<NGINX
# 登录、注册、改密码:一个地址每秒 2 次,偶尔连着来 10 次以内不拦。
# 应用里还有按"输错几次"算的限速;这一层挡的是拿这几个接口猛刷、耗服务器 CPU 的
limit_req_zone \$binary_remote_addr zone=mathgame_auth:1m rate=2r/s;

# 不认识的域名、直接用 IP 来的 (多半是扫描器): 不理
server {
    listen 80 default_server;
    server_name _;
    return 444;
}

server {
    listen 80;
    server_name $DOMAIN;

    server_tokens off;
    client_max_body_size 64k;
    add_header X-Content-Type-Options nosniff always;
    add_header X-Frame-Options SAMEORIGIN always;

    gzip on;
    gzip_min_length 1024;
    gzip_types text/css application/javascript text/javascript application/json;

    proxy_set_header Host \$host;
    # 只写 nginx 看到的地址,不接着浏览器自己报的:登录限速按这个算,不能让人随便改
    proxy_set_header X-Forwarded-For \$remote_addr;
    proxy_set_header X-Forwarded-Proto \$scheme;

    # 接口文档不对外
    location ~ ^/(docs|redoc|openapi\.json)(/|\$) { return 404; }

    location ~ ^/api/auth/(login|register|password)\$ {
        limit_req zone=mathgame_auth burst=10 nodelay;
        limit_req_status 429;
        proxy_pass http://127.0.0.1:8000;
    }

    location / {
        proxy_pass http://127.0.0.1:8000;
    }
}
NGINX
fi
ln -sf /etc/nginx/sites-available/math-game /etc/nginx/sites-enabled/math-game
rm -f /etc/nginx/sites-enabled/default
nginx -t

systemctl daemon-reload
systemctl enable math-game
systemctl reload nginx

echo
echo "环境搭好了。接下来在自己电脑上跑 deploy/push.sh 把代码推上来。"
