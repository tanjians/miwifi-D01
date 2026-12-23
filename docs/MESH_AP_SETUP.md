# 爱快主路由 + 小米 D01（Dumb AP）+ 三链路混合 Mesh 配置指南

本指南用于在多台已刷入本仓库 OpenWrt 固件的小米 D01 上，实现等价于原厂 Hy-Fi 的 **有线 + PLC 电力线 + 802.11s 无线三链路混合回程**，并作为 **爱快（iKuai）软路由的二层透明 AP** 使用。

> **推荐方式（Web 傻瓜式配置）**：
> 本固件已内置原生 LuCI 页面 **「D01 组网」**（顶部/侧边栏菜单）：
> 1. **主 D01**：进入 **D01 组网 → Mesh 哑 AP 向导**，选择「主节点」，配置静态 IP/网关（爱快 IP）、PLC NMK、无线回程与 AP 漫游参数，应用后点击 **「导出组网口令」**。
> 2. **副 D01**（默认无有线回程）：进入同一向导页，点击 **「导入组网口令」**，会自动设为「副节点（关闭有线回程，使用 PLC + 802.11s 双链路）」，只需修改本机管理 IP 后点击应用即可。
> 3. **状态验证**：进入 **D01 组网 → 状态总览**，实时查看三链路状态、`batctl` 邻居/选路/终端表与 `plctool` 输出。
>
> 以下内容为**底层命令行参考与排障手册**。

> **架构前提**：
> - **爱快主路由**：负责拨号、DHCP、DNS、流控与分流。
> - **小米 D01**：全部工作在 **哑 AP（Dumb AP）模式**，关闭 DHCP；内部通过 `batman-adv`（`BATMAN_V` 算法）统一管理三条回程链路，自动防环、按吞吐/质量选优、断线无缝切换。
> - **无缝漫游**：客户端连接普通 AP SSID，由 `wpad-mesh-openssl` + `usteer` 提供 `802.11k/v/r` 协同漫游。
> - **限制**：无法与未刷机的原厂 D01 混合组网；所有参与混合 Mesh 的 D01 必须都刷入本固件并启用 `d01-plc` 闭源固件。

---

## 一、刷机后前置准备

1. **确认核心包已存在**（本仓库 [d01-base.config](../configs/d01-base.config) 已显式加入）：
   ```sh
   opkg list-installed | grep -E 'batman-adv|batctl|usteer|open-plc-utils|wpad'
   ```
2. **确认内置的 QCA7550 PLC 电力线服务已运行**：
   - 本仓库固件已内置 `mac-release-X.nvm`、`QCA7550_D01.pib` 以及 `/etc/init.d/d01-plc` 常驻服务（`plchost`），开机自动下发固件并读取 `0:ART` 偏移 `0x12` 的本机 MAC。
   - 编辑 `/etc/config/d01-plc`，在**所有参与电力组网的 D01 上设置相同的 `nmk` 密钥**（如不设，可先用 `plctool -i plc0 -I` 查看默认状态）：
     ```sh
     uci set d01-plc.settings.nmk='C1:17:DE:71:34:FF:B1:73:47:E7:3D:81:0E:98:EC:04'
     uci commit d01-plc
     /etc/init.d/d01-plc restart
     ```
   - 替换完成后可再用 `plctool -i plc0 -I` 确认本机与对端 PLC 节点已发现并联通。
3. **在每台 D01 上查看实际网口名称**：
   ```sh
   ip -br link
   bridge link
   ```
   > 以下模板说明：
   > - `eth_wired`：请替换为你实际用作**有线回程**的网口（或独立 VLAN 子接口，如 `lan2.10` / `wan.10`）
   > - `plc0`：QCA7550 对应的 **PLC 电力线接口**（挂在交换机 MAC5 / RGMII 上）
   > - **不要**把已经交给 `bat0` 的回程物理口同时留在 `br-lan` 的 `ports` 里，否则会环路。

---

## 二、`/etc/config/network` 模板（哑 AP + `bat0`）

请为每台 D01 分配**同一爱快网段内不冲突的静态管理 IP**（假设爱快主路由为 `192.168.1.1`，主 D01 为 `192.168.1.2`，副 D01 为 `192.168.1.3`）。

```uci
config interface 'loopback'
	option device 'lo'
	option proto 'static'
	option ipaddr '127.0.0.1'
	option netmask '255.0.0.0'

# === 1. batman-adv 虚拟二层交换口（核心防环与选路层） ===
config interface 'bat0'
	option proto 'batadv'
	option routing_algo 'BATMAN_V'
	option aggregated_ogms '1'
	option ap_isolation '0'
	option bonding '0'
	option bridge_loop_avoidance '1'
	option distributed_arp_table '1'
	option fragmentation '1'
	option gw_mode 'off'
	option hop_penalty '30'
	option orig_interval '1000'
	option multicast_mode '1'
	option multicast_fanout '16'

# === 2. 有线回程链路（优先级最高，千兆口自动报 1000 Mbit/s） ===
config interface 'mesh_wired'
	option proto 'batadv_hardif'
	option master 'bat0'
	option device 'eth_wired'        # 替换为实际有线回程口或 VLAN 子接口
	option mtu '1560'

# === 3. PLC 电力线回程链路（关键：手动限制参考吞吐权重） ===
# 注意：QCA7550 走 RGMII 连接交换机，协商速率可能固定报 1000 Mbps。
# 必须设置 throughput_override，否则 BATMAN_V 会把电力线误判为与千兆网线同等速度！
config interface 'mesh_plc'
	option proto 'batadv_hardif'
	option master 'bat0'
	option device 'plc0'             # QCA7550 对应 PLC 接口
	option mtu '1560'
	option throughput_override '200mbit'   # 建议按实测调整为 150mbit ~ 300mbit

# === 4. 802.11s 无线 Mesh 回程链路（与 wireless 中的 mesh 接口绑定） ===
config interface 'mesh_wifi'
	option proto 'batadv_hardif'
	option master 'bat0'
	option mtu '1560'

# === 5. 终端业务网桥 br-lan（把 bat0 桥进来，对爱快保持二层透明） ===
config device
	option name 'br-lan'
	option type 'bridge'
	list ports 'lan1'                # 普通有线终端/上联爱快口（勿与 eth_wired/plc0 重复）
	list ports 'bat0'

config interface 'lan'
	option device 'br-lan'
	option proto 'static'
	option ipaddr '192.168.1.2'      # 每台 D01 改不同 IP
	option netmask '255.255.255.0'
	option gateway '192.168.1.1'     # 爱快主路由 IP
	list dns '192.168.1.1'           # 爱快主路由 IP
```

> **MTU 提示**：`batman-adv` 封装有额外开销，`hardif` 设为 `1560` 可避免 `bat0` 内层 `1500` 字节分片。如果某交换机芯片或驱动不支持 `mtu 1560`，可删掉对应 `option mtu '1560'` 依靠 `option fragmentation '1'` 自动分片。

> **关于上联爱快与有线回程**：
> - **主 D01**：一个普通 LAN 口（留在 `br-lan`）插爱快；另一个口作为 `eth_wired`（挂 `bat0`）接副 D01/交换机。
> - **副 D01**：`eth_wired` 接回主 D01 的 `eth_wired`（走 `bat0`）；**不要**把副 D01 的 `lan1` 也同时插回主路由交换机（若必须插同一个交换机，请用独立 VLAN 划分业务与回程，并确认 `bridge_loop_avoidance '1'` 已开启）。

---

## 三、`/etc/config/wireless` 模板（AP 漫游 + 802.11s 回程）

所有 D01 使用**完全相同的** `ssid`、`key`、`mesh_id`、`mobility_domain` 和 `radio` 信道（`802.11s` 要求各节点同射频工作在相同信道）。

```uci
# 以 5GHz 射频 radio1 为例（2.4GHz 可按需只开 AP 减少干扰）
config wifi-iface 'ap_5g'
	option device 'radio1'
	option network 'lan'
	option mode 'ap'
	option ssid 'MyHome-WiFi'
	option encryption 'psk2'
	option key 'YourWiFiPassword'
	option ieee80211r '1'
	option ieee80211k '1'
	option ieee80211v '1'
	option mobility_domain 'a1b2'
	option ft_over_ds '0'
	option ft_psk_generate_local '1'

# 802.11s 加密无线回程（挂载到 network.mesh_wifi -> bat0）
config wifi-iface 'mesh_5g'
	option device 'radio1'
	option network 'mesh_wifi'
	option mode 'mesh'
	option mesh_id 'd01-mesh-backhaul'
	option mesh_fwding '0'           # 必须关掉 802.11s 自带转发，交给 batman-adv 选路防环！
	option mesh_ttl '1'
	option mcast_rate '24000'
	option encryption 'sae'
	option key 'YourMeshBackhaulPassword'
```

> **`option mesh_fwding '0'` 非常重要**：否则 `802.11s` 自身转发与 `batman-adv` 会重叠干扰。

---

## 四、关闭 D01 上的 DHCP / 多余服务

在每台 D01 上执行：

```sh
uci set dhcp.lan.ignore='1'
uci set dhcp.lan.ra=''
uci set dhcp.lan.dhcpv6=''
uci commit dhcp

/etc/init.d/dnsmasq restart
/etc/init.d/network restart
/etc/init.d/usteer restart
```

（哑 AP 模式下建议顺便在后台停用 D01 上不需要的 `passwall`、`smartdns`、`firewall` 端口转发，统一交给爱快处理。）

---

## 五、验证三条链路与自动选优

在任意一台 D01 上通过 SSH 执行：

```sh
# 1. 查看已加入 bat0 的底层链路（应看到有线 / PLC / 无线 mesh 接口均为 active）
batctl if

# 2. 查看邻居与各链路 BATMAN_V 吞吐评估（Throughput）
batctl n

# 3. 查看当前去往各节点的优选下一跳（Outgoing interface）
batctl o

# 4. 查看当前 batman-adv 全局终端表（能看到挂在其他 D01 下的设备）
batctl tg
```

**验收标准**：
- **全部连通时**：`batctl o` 应优先走千兆有线回程口 `eth_wired`。
- **拔掉有线回程**：几秒内自动切换到 `plc0`（电力线），ping 爱快主路由不掉或仅丢 1–2 包。
- **断开 PLC 或电力干扰过大**：自动切换到 `mesh_5g`（无线回程）。
- **插回网线**：自动平滑回切到 `eth_wired`。

---

## 六、指示灯与按键说明

本固件内置 **WS2812B 全彩状态灯服务（`d01-led`）** 与 **双按键热插拔脚本**（`/etc/rc.button/{wps,reset}`），色彩语义对齐小米原厂直觉：

### 1. 指示灯状态对照（单颗 RGB LED，主/副节点正常统一蓝灯）

| 优先级 | 颜色 / 灯效 | 含义 |
| :--- | :--- | :--- |
| 1 | **橙灯快闪** | 正在重启、升级或长按 Reset 孔恢复出厂（按满 5 秒触发，提示松手） |
| 2 | **熄灭** | 已开启夜间关灯模式（`d01-led.settings.enabled='0'`） |
| 3 | **绿灯快闪** | 主节点配对窗口已开启（临时 Wi-Fi `D01-PAIR-SETUP` 生效中） |
| 4 | **绿灯常亮（3s）** | 副节点自动配对成功反馈 |
| 5 | **白灯慢闪** | 未配对节点正在自动搜索主节点配对窗口 |
| 6 | **红灯常亮** | 离线 / 异常（无有效上联且无 Mesh 邻居） |
| 7 | **紫灯常亮** | 弱回程降级（无有线回程且吞吐低于阈值，默认 `30 Mbit/s`） |
| 8 | **蓝灯常亮** | **正常运行**（主/副节点统一，回程链路良好） |

### 2. 物理按键操作

| 按键 | 硬件引脚 | 短按（< 5 秒） | 长按（≥ 5 秒） |
| :--- | :--- | :--- | :--- |
| **正面 / Mesh 按键** | `gpio40` (`wps`) | **主节点**：开启/延长 120s 配对窗口；**未配对节点**：立即触发一次自动配对探测 | 橙灯快闪确认后**安全重启** |
| **Reset 复位孔** | `gpio39` (`reset`) | 橙灯快闪后**重启**路由器 | 满 5s 橙灯快闪提示松手，松手后**恢复出厂**（`firstboot -y && reboot`） |

### 3. 指示灯常用配置与实机校准

```sh
# 查看当前评估的状态与颜色
/usr/bin/d01-led-ctl eval

# 查看 sysfs LED 节点名，并测试绿色是否显示正常
ls /sys/class/leds/
/usr/bin/d01-led-ctl set green

# 若实机红绿通道互换，切换为 grb 顺序
uci set d01-led.settings.color_order='grb'
uci commit d01-led

# 调整亮度（1-255，默认 64）或夜间关灯（0 关闭 / 1 开启）
uci set d01-led.settings.brightness='48'
uci set d01-led.settings.enabled='0'
uci commit d01-led
```
