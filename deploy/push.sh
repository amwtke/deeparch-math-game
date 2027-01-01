#!/usr/bin/env bash
# 在自己电脑上跑: 测试通过后把代码推到服务器并重启。存档在服务器的另一个目录里,不会被碰到。
#
# 用法: deploy/push.sh root@<服务器 IP>
# 第一次用之前,先在服务器上跑过 deploy/setup-server.sh。
set -euo pipefail

SERVER="${1:?用法: deploy/push.sh root@<服务器 IP>}"
APP=/opt/math-game/app
cd "$(dirname "$0")/.."

uv run pytest -q   # 坏代码不上线

REQ="$(mktemp)"
trap 'rm -f "$REQ"' EXIT
uv export --quiet --no-dev --no-hashes --no-emit-project -o "$REQ"

# 先装依赖再换代码: 装依赖慢、可能失败,这期间线上还是完整的旧版本
rsync -az --no-owner --no-group "$REQ" "$SERVER:$APP/requirements.txt"
ssh "$SERVER" "/opt/math-game/venv/bin/pip install -q -r $APP/requirements.txt -i https://mirrors.aliyun.com/pypi/simple/"

rsync -az --no-owner --no-group --delete --exclude '__pycache__' --exclude '.DS_Store' \
  backend frontend "$SERVER:$APP/"

ssh "$SERVER" "
  set -e
  chmod -R u=rwX,go=rX $APP
  systemctl restart math-game
  # 启动要一两秒,连不上就多试几次
  curl -fs --retry 10 --retry-delay 1 --retry-connrefused -o /dev/null http://127.0.0.1:8000/login \\
    || { echo '✗ 服务没起来,最后几行日志:'; journalctl -u math-game -n 20 --no-pager; exit 1; }
  echo '✓ 推好了,服务在跑'
"
