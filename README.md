# miwifi-D01 — 小米路由器 Mesh（D01）定制 OpenWrt 固件

基于 **OpenWrt 官方主线源码** + [**PR #27704**](https://github.com/openwrt/openwrt/pull/27704)（`ipq40xx: add support for Xiaomi MiWiFi Mesh D01`），通过 **GitHub Actions 云编译** 构建适合日常长期使用的定制固件。

## 特性与默认配置

- **目标机型**：`xiaomi_miwifi-mesh-d01`（IPQ4019 四核 / 256 MiB RAM / 128 MiB NAND）
- **默认管理地址**：`http://192.168.31.1`（与小米原厂保持一致，可在云编译参数中覆盖）
- **时区与语言**：`Asia/Shanghai` + LuCI 中文界面 + **Argon 主题**
- **原厂等价功能**：IPv6、防火墙/端口转发、DDNS、UPnP、SQM QoS、流量监控（`nlbwmon`）、网络唤醒（`wol`）、多 SSID 访客网络
- **Mesh 与无缝漫游**：`wpad-mesh-openssl`（802.11s + 802.11k/v/r）+ `usteer` + `batman-adv`（`kmod-batman-adv` + `batctl-default`，支持有线/PLC/无线三链路混合回程防环与选优）
- **基础运维工具**：SSH（Dropbear）、`openssh-sftp-server`、`curl`、`htop`、`iperf3`、`luci-app-ttyd`、`ca-certificates`
- **异地组网**：内置内核态 **WireGuard**；工作流可选勾选 **ZeroTier**
- **DNS 与代理**：默认包含 **SmartDNS** 与 **PassWall 轻量框架**（含 `shadowsocks-libev-client` 与 `chinadns-ng`），控制体积安全落在 32 MiB 以内
- **PLC 电力线**：已内置 `mac-release-X.nvm`、`QCA7550_D01.pib`、`open-plc-utils-{plchost,modpib,plctool}` 及 `/etc/init.d/d01-plc` 常驻加载服务（私有仓库自用，开机自动初始化 QCA7550）

## 关于 32 MiB 分区上限（重要）

D01 的 `rootfs0`（`ubi`）分区硬上限为 **32 MiB（32768 KiB）**，内存为 **256 MiB**：
- 工作流会在编译结束时自动校验：
  - `*-zImage.itb` ≤ **4 MiB**
  - `*-squashfs-factory.ubi` ≤ **32 MiB**
- AdGuard Home、Tailscale、完整 Xray/Sing-box/Mihomo 二进制体积较大，默认**不打入基础固件**，以避免溢出或 256 MiB 内存 OOM。若需将 Xray 内核打入固件，可在 GitHub Actions 触发时手动勾选 `include_passwall_xray`（以实际镜像大小校验为准）。

## 使用 GitHub Actions 云编译

1. 将本仓库推送至你的 GitHub 仓库（公开或私有均可）。
2. 进入仓库 **Actions** → 选择 **Build OpenWrt for Xiaomi MiWiFi Mesh D01** → 点击 **Run workflow**。
3. 按需调整参数：
   - `openwrt_ref`：默认锁定 PR #27704 基线 commit `25d6de1d29f696e9ec58eb3a0ae4bd0982e8e95a`，保证补丁应用最稳定。
   - `enable_extra`：是否包含 SmartDNS + PassWall 轻量框架（默认 `true`）。
   - `include_passwall_xray`：是否内置 Xray 内核（默认 `false`，防超 32 MiB）。
   - `include_zerotier`：是否内置 ZeroTier（默认 `false`）。
   - `lan_ip`：默认 `192.168.31.1`。
4. 等待编译完成，在 Workflow 运行页底部下载 `openwrt-miwifi-d01-<run_number>` Artifact。

## 目录结构

```text
.
├── .github/workflows/build-d01.yml  # GitHub Actions 云编译工作流
├── configs/
│   ├── d01-base.config              # 基线硬件与功能配置
│   └── d01-extra.config             # SmartDNS + PassWall 增强片段
├── files/etc/uci-defaults/
│   └── 99-d01-custom                # 首启初始化脚本
├── scripts/
│   ├── apply-pr.sh                  # 应用 openwrt/openwrt#27704
│   └── feeds-custom.sh              # 注入第三方 feeds
└── docs/
    ├── FLASHING_AND_BACKUP.md       # 分区备份、免拆机/UART 刷机与回滚手册
    └── MESH_AP_SETUP.md             # 爱快主路由 + D01 哑 AP + 三链路混合 Mesh 配置指南
```

## 刷机与备份

请先仔细阅读 [docs/FLASHING_AND_BACKUP.md](docs/FLASHING_AND_BACKUP.md)。
