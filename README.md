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
- **DNS 与代理**：默认包含 **SmartDNS** 与 **PassWall 轻量框架**（含 `shadowsocks-libev-client` 与 `chinadns-ng`，已关闭 `geoview` 与大体积内核），控制体积安全落在 32 MiB 以内
- **PLC 电力线**：已内置 `mac-release-X.nvm`、`QCA7550_D01.pib`、`open-plc-utils-{plchost,modpib,plctool}` 及 `/etc/init.d/d01-plc` 常驻加载服务（私有仓库自用，开机自动初始化 QCA7550）
- **D01 组网定制 Web 界面**：原生 LuCI JS 模块（零额外依赖、适配 Argon 主题），菜单 **「D01 组网」** 包含 **状态总览**（`batctl`/`plctool` 实时看板）、**Mesh 哑 AP 向导**（默认按副节点无有线回程设计、防环校验、口令导入导出与一键回滚）及 **PLC 电力线** 管理页
- **指示灯与按键优化**：内置 `d01-led` WS2812B 全彩状态灯服务（蓝=正常、紫=弱回程、红=离线、白慢闪=未配对搜索、绿快闪=配对窗口、绿常亮=配对成功、橙快闪=重启/重置）及 `wps`/`reset` 双按键热插拔脚本（正面按键短按配对、长按 5s 重启；Reset 孔短按重启、长按 5s 恢复出厂）
- **首启/重置默认体验**：恢复出厂后默认回到 `192.168.31.1` 并开启无密码开放 Wi-Fi（`MiWiFi-D01-XXXX`），与原厂一致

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
   - `openwrt_ref`：默认锁定 PR #27704 基线 commit `e8dd3e1e151387c809c63eb49df1bfd3a309672b`，保证补丁应用最稳定。
   - `enable_extra`：是否包含 SmartDNS + PassWall 轻量框架（默认 `true`；纯哑 AP 场景可设为 `false` 以进一步精简并提速）。
   - `include_passwall_xray`：是否内置 Xray 内核（默认 `false`，防超 32 MiB）。
   - `include_zerotier`：是否内置 ZeroTier（默认 `false`）。
   - `lan_ip`：默认 `192.168.31.1`。
4. 工作流已开启 `CONFIG_CCACHE=y`、`CONFIG_IB=y`（产出定制 ImageBuilder），并分别缓存 `openwrt/dl`、`openwrt/.ccache` 以及 `openwrt/{staging_dir,build_dir}` 下的 `host`/`toolchain-*`（`dl/` 清理仅作用于顶层文件，避免误删 `go-mod-cache/`）；首次建完缓存后，后续全量编译会显著提速。
5. 等待编译完成，在 Workflow 运行页底部下载 `openwrt-miwifi-d01-<run_number>` Artifact（同时产出 `openwrt-d01-imagebuilder` Artifact）。
6. **日常快打包（2–4 分钟）**：后续若仅修改 `files/`（Web 界面、自动配对脚本、PLC 配置、默认 IP）而未改动 PR/内核/包集合，直接运行 **Fast Repack D01 Firmware (ImageBuilder)** 工作流（`.github/workflows/repack-d01.yml`），会自动拉取最新一次全量编译的定制 ImageBuilder 重新打包并做 4 MiB / 32 MiB 校验。

## 目录结构

```text
.
├── .github/workflows/build-d01.yml  # GitHub Actions 云编译工作流（含缓存与体积校验）
├── configs/
│   ├── d01-base.config              # 基线硬件与功能配置（含 batman-adv / open-plc-utils）
│   └── d01-extra.config             # SmartDNS + PassWall 轻量增强片段（已关闭 geoview）
├── files/
│   ├── etc/config/d01-led           # WS2812B 指示灯配置（亮度/色彩顺序/夜间关灯/弱回程阈值）
│   ├── etc/config/d01-plc           # QCA7550 PLC 服务配置（含 NMK 密钥）
│   ├── etc/init.d/d01-auto-pair     # 未配对节点自动加入探测服务
│   ├── etc/init.d/d01-led           # WS2812B 指示灯状态守护服务
│   ├── etc/init.d/d01-plc           # QCA7550 procd 常驻加载脚本（plchost）
│   ├── etc/rc.button/{wps,reset}    # 正面按键与 Reset 复位孔热插拔脚本
│   ├── etc/uci-defaults/99-d01-custom # 首启初始化（默认 IP、开放 Wi-Fi、启用服务）
│   ├── lib/firmware/plc/7500/       # 内置原厂闭源 PLC 固件（NVM / PIB）
│   └── usr/bin/{d01-auto-pair,d01-led-ctl} # 自动配对客户端与 RGB 指示灯控制器
├── scripts/
│   ├── apply-pr.sh                  # 应用 openwrt/openwrt#27704
│   └── feeds-custom.sh              # 注入第三方 feeds
└── docs/
    ├── FLASHING_AND_BACKUP.md       # 分区备份、免拆机/UART 刷机与回滚手册
    └── MESH_AP_SETUP.md             # 爱快主路由 + D01 哑 AP + 三链路混合 Mesh 配置指南
```

## 刷机与组网指南

- 分区备份、刷机与回滚：请先仔细阅读 [docs/FLASHING_AND_BACKUP.md](docs/FLASHING_AND_BACKUP.md)。
- 爱快软路由哑 AP + 有线/PLC/无线三链路混合 Mesh 配置：请阅读 [docs/MESH_AP_SETUP.md](docs/MESH_AP_SETUP.md)。
