#!/usr/bin/env bash
set -euo pipefail

# 按开关注入第三方 OpenWrt feeds 与单包仓库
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

clone_pkg() {
  local dest="$1"
  local url="$2"
  if [ -d "${dest}" ]; then
    echo "包目录 [${dest}] 已存在，跳过。"
  else
    git clone --depth=1 "${url}" "${dest}"
    echo "已克隆单包: ${dest} <- ${url}"
  fi
}

# 单包仓库不能直接写进 feeds.conf.default（根目录含 Makefile 会导致 feeds 索引失败），
# 必须直接克隆到 package/ 目录下。
clone_pkg "package/luci-theme-argon" "https://github.com/jerrykuku/luci-theme-argon.git"

# SmartDNS LuCI 界面（smartdns 主程序已在 passwall_packages / 官方 feeds 中提供）
if [ "${ENABLE_SMARTDNS}" = "true" ]; then
  clone_pkg "package/luci-app-smartdns" "https://github.com/pymumu/luci-app-smartdns.git"
fi

# PassWall 及其依赖包 feed（仓库已迁移至 Openwrt-Passwall 组织）
if [ "${ENABLE_PASSWALL}" = "true" ]; then
  add_feed "passwall_packages" "https://github.com/Openwrt-Passwall/openwrt-passwall-packages.git;main"
  add_feed "passwall" "https://github.com/Openwrt-Passwall/openwrt-passwall.git;main"
fi

