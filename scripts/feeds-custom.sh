#!/usr/bin/env bash
set -euo pipefail

# 按开关注入第三方 OpenWrt feeds
# 用法: ./scripts/feeds-custom.sh <openwrt-dir> [enable_passwall=true|false] [enable_smartdns=true|false]

OPENWRT_DIR="${1:-openwrt}"
ENABLE_PASSWALL="${2:-true}"
ENABLE_SMARTDNS="${3:-true}"

if [ ! -f "${OPENWRT_DIR}/feeds.conf.default" ]; then
  echo "错误: 未找到 ${OPENWRT_DIR}/feeds.conf.default" >&2
  exit 1
fi

cd "${OPENWRT_DIR}"

add_feed() {
  local name="$1"
  local url="$2"
  if grep -q "src-git ${name} " feeds.conf.default; then
    echo "feed [${name}] 已存在，跳过。"
  else
    echo "src-git ${name} ${url}" >> feeds.conf.default
    echo "已添加 feed: ${name} -> ${url}"
  fi
}

# Argon 主题（与 OpenWrt 主线兼容分支）
add_feed "argon" "https://github.com/jerrykuku/luci-theme-argon.git"

# SmartDNS 官方 OpenWrt feed
if [ "${ENABLE_SMARTDNS}" = "true" ]; then
  add_feed "smartdns" "https://github.com/pymumu/openwrt-smartdns.git"
fi

# PassWall 及其依赖包 feed
if [ "${ENABLE_PASSWALL}" = "true" ]; then
  add_feed "passwall_packages" "https://github.com/xiaorouji/openwrt-passwall-packages.git;main"
  add_feed "passwall" "https://github.com/xiaorouji/openwrt-passwall.git;main"
fi
