#!/usr/bin/env bash
set -euo pipefail

# 应用 OpenWrt PR #27704 (ipq40xx: add support for Xiaomi MiWiFi Mesh D01)
# 用法: ./scripts/apply-pr.sh <openwrt-dir>

OPENWRT_DIR="${1:-openwrt}"
PR_NUMBER="${PR_NUMBER:-27704}"
PR_BASE_SHA="${PR_BASE_SHA:-25d6de1d29f696e9ec58eb3a0ae4bd0982e8e95a}"
PR_HEAD_SHA="${PR_HEAD_SHA:-9a8b65851d9128a553afb7552a3d375b2a4784e5}"
PR_REPO_URL="${PR_REPO_URL:-https://github.com/stas2z/openwrt.git}"

if [ ! -d "${OPENWRT_DIR}/.git" ]; then
  echo "错误: ${OPENWRT_DIR} 不是有效的 git 仓库" >&2
  exit 1
fi

cd "${OPENWRT_DIR}"

git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"

# 检查是否已包含 D01 设备定义（若上游已合并则跳过）
if grep -q "Device/xiaomi_miwifi-mesh-d01" target/linux/ipq40xx/image/generic.mk; then
  echo "检测到 target/linux/ipq40xx/image/generic.mk 已包含 xiaomi_miwifi-mesh-d01，跳过 PR 补丁。"
  exit 0
fi

echo "==> 尝试获取 PR #${PR_NUMBER} 提交 (${PR_HEAD_SHA}) ..."
if git fetch --depth=20 "${PR_REPO_URL}" "${PR_HEAD_SHA}" 2>/dev/null; then
  COMMITS="$(git rev-list --reverse "${PR_BASE_SHA}..${PR_HEAD_SHA}" 2>/dev/null || true)"
  if [ -n "${COMMITS}" ]; then
    echo "==> 按顺序 cherry-pick PR 提交:"
    echo "${COMMITS}"
    # shellcheck disable=SC2086
    if git cherry-pick --no-edit ${COMMITS}; then
      echo "==> 成功应用 PR #${PR_NUMBER}。"
      exit 0
    fi
    git cherry-pick --abort || true
    echo "警告: cherry-pick 冲突，回退到 curl 下载 PR .patch 尝试 ..."
  fi
fi

PATCH_FILE="/tmp/openwrt-pr-${PR_NUMBER}.patch"
echo "==> 下载 https://github.com/openwrt/openwrt/pull/${PR_NUMBER}.patch ..."
curl -fsSL "https://github.com/openwrt/openwrt/pull/${PR_NUMBER}.patch" -o "${PATCH_FILE}"
git am --3way "${PATCH_FILE}"
rm -f "${PATCH_FILE}"
echo "==> 成功通过 .patch 应用 PR #${PR_NUMBER}。"
