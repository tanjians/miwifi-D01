# 小米 D01（MiWiFi Mesh）解锁、备份与刷机手册

> **风险提示**：刷机存在变砖风险。请务必在写入任何新镜像前完整备份原厂分区，特别是 `0:ART`（含无线校准数据与 MAC 地址）。

## 一、硬件与分区布局概览

依据 [openwrt/openwrt#27704](https://github.com/openwrt/openwrt/pull/27704)：

- **SoC**：Qualcomm IPQ4019（四核 ARM Cortex-A7）
- **RAM / Flash**：256 MiB / 128 MiB NAND（ESMT PSU1GA30DT）
- **网口**：3× 1 GbE（2× LAN + 1× WAN，内置 QCA8337 交换芯片）
- **PLC 电力线**：Qualcomm QCA7550（挂在交换机 MAC5，RGMII）
- **UART**：板载已焊接排针，**115200 8N1**（BLSP1 UART1，GPIO16/17）
- **双槽位启动机制**：
  - OpenWrt 镜像仅替换 **`kernel0`（4 MiB，偏移 `0x800000`）** 与 **`rootfs0`（`ubi` 分区，32 MiB，偏移 `0x1000000`）**。
  - 原厂引导程序 **`bootmiwifi`**、**`0:ART`**（MAC 地址与无线校准数据）以及第二槽位 **`kernel1`/`rootfs1`** 均被完整保留。

---

## 二、准备编译产物

从 GitHub Actions Artifact 下载并校验 SHA256：

```bash
sha256sum -c sha256sums.txt
```

需要用到的核心文件：
- `*-xiaomi_miwifi-mesh-d01-zImage.itb`（内核 FIT 镜像，必须 ≤ 4 MiB）
- `*-xiaomi_miwifi-mesh-d01-squashfs-factory.ubi`（首次刷入的 rootfs 镜像，必须 ≤ 32 MiB）
- `*-xiaomi_miwifi-mesh-d01-squashfs-sysupgrade.bin`（后续从 OpenWrt 升级用）

---

## 三、原厂分区备份（强烈建议）

取得原厂 root/SSH 后，先查看分区表：

```bash
cat /proc/mtd
```

把关键分区（尤其是 `0:ART`、`bdata`、`0:APPSBL` 等）备份到 `/tmp` 并用 `scp` 拉回电脑异地保存：

```bash
# 示例：按实际 /proc/mtd 编号替换 mtdX
mkdir -p /tmp/backup
for i in $(awk -F: '/^mtd[0-9]+:/{print $1}' /proc/mtd); do
  dd if="/dev/${i}" of="/tmp/backup/${i}.bin" bs=64k
done
# 电脑端拉取:
# scp -r root@192.168.31.1:/tmp/backup ./d01-stock-backup
```

---

## 四、首次刷入 OpenWrt（二选一）

### 方法 A：免拆机（基于原厂 Web 管理后台）

PR #27704 作者在原厂 **`1.0.72`** 上验证了免拆机刷机工具：
- 仓库：[`stas2z/mesh-d01-pwner`](https://github.com/stas2z/mesh-d01-pwner)
- 脚本：`flash_stok.py`（利用已登录的小米 Web 后台漏洞获取 root 权限并直接写入两个镜像，无需拆机焊接 UART）

操作步骤概要：
1. 电脑网线连接 D01 的 LAN 口，登录原厂后台（`http://192.168.31.1`），从浏览器地址栏取得 `stok`。
2. 克隆 `stas2z/mesh-d01-pwner`，先阅读其 `README.md` 确认参数与前提条件。
3. 使用 `flash_stok.py` 写入 `*-zImage.itb` 与 `*-squashfs-factory.ubi`。
4. 等待重启完成后，浏览器访问 `http://192.168.31.1`（本仓库固件已预置与原厂一致的默认 LAN IP）。

> 注意：不能直接通过小米原厂网页“手动上传升级包”刷入 OpenWrt 镜像。

### 方法 B：拆机 UART + U-Boot TFTP（最稳妥 / 兼作救砖）

1. 拆机连接 **3.3V USB-to-TTL** 串口转接板（**切勿接 VCC/5V**，仅接 `TX ↔ RX`、`RX ↔ TX`、`GND ↔ GND`）。
2. 串口参数：`115200 8N1`。
3. 在电脑搭建 TFTP 服务器，将 `*-zImage.itb` 和 `*-squashfs-factory.ubi` 放入 TFTP 根目录。
4. 上电并在 U-Boot 倒计时期间中断启动，配置网络地址环境变量（如 `ipaddr`、`serverip`），然后执行 PR #27704 提供的标准命令：

```text
setenv flag_try_sys1_failed 0
setenv flag_try_sys2_failed 0
setenv flag_boot_success 1
setenv flag_last_success 0
setenv flag_boot_rootfs 0
saveenv

mw.b 0x84000000 0xff 0x400000
tftpboot 0x84000000 openwrt-ipq40xx-generic-xiaomi_miwifi-mesh-d01-zImage.itb
nand erase 0x800000 0x400000
nand write 0x84000000 0x800000 0x400000

mw.b 0x84000000 0xff 0x2000000
tftpboot 0x84000000 openwrt-ipq40xx-generic-xiaomi_miwifi-mesh-d01-squashfs-factory.ubi
nand erase 0x1000000 0x2000000
nand write 0x84000000 0x1000000 0x2000000
```

> 写入前请务必确认 `tftpboot` 返回字节数未超过对应分区大小（Kernel ≤ `0x400000`，UBI ≤ `0x2000000`）。

---

## 五、后续升级、恢复出厂与回滚

- **日常升级 OpenWrt**：直接在 LuCI 后台“系统 → 备份与升级”上传 `*-squashfs-sysupgrade.bin`（或 SSH 执行 `sysupgrade -v`）。
- **物理按键恢复出厂**：通电状态下用卡针按住背部 **Reset 孔 5 秒以上**，待正面指示灯变为**橙灯快闪**后松手。系统会执行 `firstboot -y && reboot` 清空用户 overlay 分区（**不会擦除**固件本体、`0:ART`、U-Boot 或第二槽位），重启后自动重新执行首启初始化：
  - 管理地址回到 **`http://192.168.31.1`**（恢复默认 DHCP）
  - Wi-Fi 回到**无密码开放状态**：`MiWiFi-D01-XXXX`（MAC 后 4 位，2.4GHz 与 5GHz 同时开启）
  - `d01-plc`、`d01-led`、`d01-auto-pair` 自动启用（未配对节点亮**白灯慢闪**并开始自动搜索主节点）
  - （仅短按 Reset 孔 < 5 秒为重启路由器；正面按键短按触发配对/探测，长按 5 秒重启。）
- **QCA7550 PLC 电力线**：本仓库定制固件已内置闭源 `mac-release-X.nvm`、`QCA7550_D01.pib` 与 `/etc/init.d/d01-plc` 常驻加载服务，开机自动初始化 QCA7550，无需再手动安装（多台 D01 在 `/etc/config/d01-plc` 或 LuCI「D01 组网 → PLC 电力线」中保持相同 `nmk` 即可）。
- **回滚原厂系统**：由于 OpenWrt 保留了 `kernel1`/`rootfs1`（第二槽位），可通过 UART 中断 U-Boot 切换回第二槽位启动，或通过 TFTP 重新刷回备份的原厂镜像。
