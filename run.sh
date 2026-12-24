#!/usr/bin/env bash
set -e

cd "$(dirname "$0")"

# 检查 uv 是否安装
if ! command -v uv &> /dev/null; then
    echo "❌ 没有装 uv,先运行:"
    echo "   curl -LsSf https://astral.sh/uv/install.sh | sh"
    exit 1
fi

# 同步依赖 (第一次运行会装)
uv sync --quiet

# 找这台电脑的局域网 IP。
# macOS 上网卡不一定叫 en0/en1 (接扩展坞的有线网卡可能是 en10),所以先问默认路由
# 走哪块网卡,再拿其余 en* 网卡兜底。只认 en*:开着 VPN 时默认路由是 utun*,
# 那个地址孩子的平板连不上。
lan_ip() {
    local ifc ip
    if [[ "$OSTYPE" == "darwin"* ]]; then
        for ifc in $(route -n get default 2>/dev/null | awk '/interface:/{print $2}') \
                   $(ifconfig -l 2>/dev/null); do
            [[ "$ifc" == en* ]] || continue
            ip=$(ipconfig getifaddr "$ifc" 2>/dev/null) && [ -n "$ip" ] && { echo "$ip"; return; }
        done
    else
        ip=$(hostname -I 2>/dev/null | awk '{print $1}')
        [ -n "$ip" ] && { echo "$ip"; return; }
    fi
    echo "未检测到"
}

# 显示局域网 IP
IP=$(lan_ip)
echo ""
echo "🎮 学习历险启动中..."
echo ""
echo "   🎯 孩子玩:    http://${IP}:8000/"
echo "   📊 家长仪表盘: http://${IP}:8000/dashboard"
echo "   📚 API 文档:   http://${IP}:8000/docs"
echo ""

# 启动
exec uv run uvicorn backend.main:app --host 0.0.0.0 --port 8000 "$@"
