#!/usr/bin/env bash
set -euo pipefail

# 在本地 Docker 中拉起真实 OpenWrt rootfs 容器，验证:
# 1. luci.d01 在真实 jshn.sh + uci + busybox ash 下的运行结果
# 2. 主节点 / 副节点（默认无有线回程）向导写入逻辑
# 3. 防环拦截（回程口与 br-lan 冲突必须被拒绝）
# 4. NMK 校验与随机生成
# 5. export_profile / backup_info / rollback_wizard
# 6. ubus / rpcd 真实注册（如容器内包含 rpcd）

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

IMAGE="${OPENWRT_IMAGE:-openwrt/rootfs:armsr-armv8}"
CONTAINER_NAME="d01-luci-test-$$"

cleanup() {
  docker rm -f "${CONTAINER_NAME}" >/dev/null 2>&1 || true
}
trap cleanup EXIT

echo "=== 启动 OpenWrt 测试容器 (${IMAGE}) ==="
docker run -d --name "${CONTAINER_NAME}" \
  -v "${REPO_ROOT}/files/usr:/tmp/repo_usr:ro" \
  -v "${REPO_ROOT}/files/www:/tmp/repo_www:ro" \
  -v "${REPO_ROOT}/files/etc/config/d01-plc:/tmp/repo_d01_plc:ro" \
  -v "${REPO_ROOT}/files/etc/uci-defaults/99-d01-custom:/tmp/repo_99_d01_custom:ro" \
  "${IMAGE}" sleep 300 >/dev/null

echo "=== 注入 D01 Web 文件与模拟环境 ==="
docker exec -i "${CONTAINER_NAME}" sh -s <<'EOF'
set -eu

mkdir -p /usr/libexec/rpcd /usr/bin /www/cgi-bin /usr/share/luci/menu.d /usr/share/rpcd/acl.d /www/luci-static/resources/view/d01 /etc/config
cp -f /tmp/repo_usr/libexec/rpcd/luci.d01 /usr/libexec/rpcd/luci.d01
cp -f /tmp/repo_usr/bin/d01-auto-pair /usr/bin/d01-auto-pair
cp -f /tmp/repo_www/cgi-bin/d01-pair /www/cgi-bin/d01-pair
cp -f /tmp/repo_usr/share/luci/menu.d/luci-app-d01.json /usr/share/luci/menu.d/luci-app-d01.json
cp -f /tmp/repo_usr/share/rpcd/acl.d/luci-app-d01.json /usr/share/rpcd/acl.d/luci-app-d01.json
cp -f /tmp/repo_www/luci-static/resources/view/d01/*.js /www/luci-static/resources/view/d01/
cp -f /tmp/repo_d01_plc /etc/config/d01-plc
chmod +x /usr/libexec/rpcd/luci.d01 /usr/bin/d01-auto-pair /www/cgi-bin/d01-pair

# 构造基础 UCI 配置供测试
cat > /etc/config/system <<'UCI'
config system
	option hostname 'MiWiFi-D01'
	option zonename 'Asia/Shanghai'
	option timezone 'CST-8'
UCI

cat > /etc/config/network <<'UCI'
config interface 'loopback'
	option device 'lo'
	option proto 'static'
	option ipaddr '127.0.0.1'
	option netmask '255.0.0.0'

config device
	option name 'br-lan'
	option type 'bridge'
	list ports 'lan1'
	list ports 'lan2'

config interface 'lan'
	option device 'br-lan'
	option proto 'static'
	option ipaddr '192.168.31.1'
	option netmask '255.255.255.0'
UCI

cat > /etc/config/wireless <<'UCI'
config wifi-device 'radio0'
	option type 'mac80211'
	option band '2g'
	option channel '1'

config wifi-device 'radio1'
	option type 'mac80211'
	option band '5g'
	option channel '36'
UCI

cat > /etc/config/dhcp <<'UCI'
config dhcp 'lan'
	option interface 'lan'
	option start '100'
	option limit '150'
UCI

# 仅在容器内 mock 硬件命令 batctl / plctool，其余 jshn.sh / uci / busybox ash 全部真实运行
cat > /usr/bin/batctl <<'SH'
#!/bin/sh
case "$1" in
  if) echo "plc0: active"; echo "mesh_5g: active" ;;
  n)  echo "IF             Neighbor              last-seen  throughput" ; echo "plc0           aa:bb:cc:dd:ee:01     0.200s     180.0Mbit" ;;
  o)  echo "Originator        last-seen (#/255) Nexthop           [outgoingIF]" ; echo "aa:bb:cc:dd:ee:01  0.100s   (255) aa:bb:cc:dd:ee:01 [      plc0]" ;;
  tg) echo "Client            VID Flags Last seen" ;;
esac
SH
chmod +x /usr/bin/batctl

cat > /usr/bin/plctool <<'SH'
#!/bin/sh
echo "P/L 50:D2:F5:00:00:01 QCA7550 MAC"
SH
chmod +x /usr/bin/plctool

# 1. 验证 list 输出合法 JSON（用 jsonfilter 检查）
LIST_OUT=$(/usr/libexec/rpcd/luci.d01 list)
echo "$LIST_OUT" | jsonfilter -e '@.apply_wizard.role' >/dev/null
echo "[PASS] luci.d01 list returns valid JSON with real jshn.sh"

# 2. 验证 status / plc_info / interfaces / get_wizard / gen_nmk / backup_info
/usr/libexec/rpcd/luci.d01 call status | jsonfilter -e '@.mode' | grep -qx 'router'
echo "[PASS] initial status mode=router"

NMK=$(/usr/libexec/rpcd/luci.d01 call gen_nmk | jsonfilter -e '@.nmk')
echo "$NMK" | grep -Eiq '^([0-9a-f]{2}:){15}[0-9a-f]{2}$'
echo "[PASS] gen_nmk generated valid 16-byte NMK: $NMK"

/usr/libexec/rpcd/luci.d01 call backup_info | jsonfilter -e '@.has_backup' | grep -qx 'false'
echo "[PASS] backup_info initially false"

# 3. 验证防环拦截：wired_dev=lan1 与 lan_ports="lan1 lan2" 冲突
ERR_JSON=$(printf '%s' '{"role":"main","ipaddr":"192.168.1.2","netmask":"255.255.255.0","gateway":"192.168.1.1","dns":"192.168.1.1","disable_dhcp":true,"disable_extra_services":true,"lan_ports":"lan1 lan2","enable_wired":true,"wired_dev":"lan1","enable_plc":true,"plc_dev":"plc0","plc_throughput":"200mbit","plc_nmk":"","enable_wifi_mesh":true,"mesh_radio":"radio1","mesh_id":"d01-mesh-backhaul","mesh_key":"MeshPass123","enable_mtu_1560":true,"enable_ap":true,"enable_ap_2g":true,"ap_ssid":"MyHome","ap_key":"WifiPass123","ap_encryption":"psk2","ap_channel":"36","enable_roaming":true,"mobility_domain":"a1b2"}' | /usr/libexec/rpcd/luci.d01 call apply_wizard || true)
echo "$ERR_JSON" | jsonfilter -e '@.ok' | grep -qx 'false'
echo "[PASS] anti-loop blocked wired_dev inside br-lan: $(echo "$ERR_JSON" | jsonfilter -e '@.error')"

# 4. 验证副节点（默认无有线回程）正常写入
OK_JSON=$(printf '%s' "{\"role\":\"satellite\",\"ipaddr\":\"192.168.1.3\",\"netmask\":\"255.255.255.0\",\"gateway\":\"192.168.1.1\",\"dns\":\"192.168.1.1\",\"disable_dhcp\":true,\"disable_extra_services\":true,\"lan_ports\":\"lan1 lan2\",\"enable_wired\":false,\"wired_dev\":\"\",\"enable_plc\":true,\"plc_dev\":\"plc0\",\"plc_throughput\":\"200mbit\",\"plc_nmk\":\"${NMK}\",\"enable_wifi_mesh\":true,\"mesh_radio\":\"radio1\",\"mesh_id\":\"d01-mesh-backhaul\",\"mesh_key\":\"MeshPass123\",\"enable_mtu_1560\":true,\"enable_ap\":true,\"enable_ap_2g\":true,\"ap_ssid\":\"MyHome\",\"ap_key\":\"WifiPass123\",\"ap_encryption\":\"psk2\",\"ap_channel\":\"36\",\"enable_roaming\":true,\"mobility_domain\":\"a1b2\"}" | /usr/libexec/rpcd/luci.d01 call apply_wizard)
echo "$OK_JSON" | jsonfilter -e '@.ok' | grep -qx 'true'
[ -z "$(uci -q get network.mesh_wired.proto)" ]
[ "$(uci -q get network.mesh_plc.throughput_override)" = "200mbit" ]
[ "$(uci -q get wireless.mesh_5g.mesh_fwding)" = "0" ]
[ "$(uci -q get dhcp.lan.ignore)" = "1" ]
[ "$(uci -q get network.lan.ipaddr)" = "192.168.1.3" ]
[ "$(uci -q get d01-plc.settings.nmk)" = "${NMK}" ]
echo "[PASS] satellite wizard applied cleanly (no mesh_wired, throughput_override=200mbit, mesh_fwding=0, dhcp ignored)"

# 4b. 验证副节点 DHCP 模式 apply_wizard 与 get_wizard（不覆盖为假静态 IP）
DHCP_JSON=$(printf '%s' "{\"role\":\"satellite\",\"lan_proto\":\"dhcp\",\"ipaddr\":\"\",\"netmask\":\"255.255.255.0\",\"gateway\":\"\",\"dns\":\"\",\"disable_dhcp\":true,\"disable_extra_services\":true,\"lan_ports\":\"lan1 lan2\",\"enable_wired\":false,\"wired_dev\":\"\",\"enable_plc\":true,\"plc_dev\":\"plc0\",\"plc_throughput\":\"200mbit\",\"plc_nmk\":\"${NMK}\",\"enable_wifi_mesh\":true,\"mesh_radio\":\"radio1\",\"mesh_id\":\"d01-mesh-backhaul\",\"mesh_key\":\"MeshPass123\",\"enable_mtu_1560\":true,\"enable_ap\":true,\"enable_ap_2g\":true,\"ap_ssid\":\"MyHome\",\"ap_key\":\"WifiPass123\",\"ap_encryption\":\"psk2\",\"ap_channel\":\"36\",\"enable_roaming\":true,\"mobility_domain\":\"a1b2\"}" | /usr/libexec/rpcd/luci.d01 call apply_wizard)
echo "$DHCP_JSON" | jsonfilter -e '@.ok' | grep -qx 'true'
[ "$(uci -q get network.lan.proto)" = "dhcp" ]
[ -z "$(uci -q get network.lan.ipaddr)" ]
GW_JSON=$(/usr/libexec/rpcd/luci.d01 call get_wizard)
echo "$GW_JSON" | jsonfilter -e '@.lan_proto' | grep -qx 'dhcp'
! echo "$GW_JSON" | jsonfilter -e '@.ipaddr' | grep -qx '192.168.1.3'
echo "[PASS] satellite wizard lan_proto=dhcp preserved DHCP and omitted fake static IP"

# 5. 验证应用后 status 自动识别为 dumb_ap_mesh 且 has_wired=false
STATUS_AFTER=$(/usr/libexec/rpcd/luci.d01 call status)
echo "$STATUS_AFTER" | jsonfilter -e '@.mode' | grep -qx 'dumb_ap_mesh'
echo "$STATUS_AFTER" | jsonfilter -e '@.has_wired' | grep -qx 'false'
echo "$STATUS_AFTER" | jsonfilter -e '@.has_plc' | grep -qx 'true'
echo "$STATUS_AFTER" | jsonfilter -e '@.has_wifi_mesh' | grep -qx 'true'
echo "[PASS] status after apply reports dumb_ap_mesh with PLC + wifi mesh (no wired)"

# 6. 验证 export_profile 不包含单机 IP 和网口
PROF=$(/usr/libexec/rpcd/luci.d01 call export_profile)
echo "$PROF" | jsonfilter -e '@.plc_nmk' | grep -qx "${NMK}"
! echo "$PROF" | grep -q '192.168.1.3'
echo "[PASS] export_profile contains shared params and omits node IP"

# 7. 验证 rollback_wizard 恢复初始 IP 与清除 bat0
sleep 1
RB_JSON=$(/usr/libexec/rpcd/luci.d01 call rollback_wizard)
echo "$RB_JSON" | jsonfilter -e '@.ok' | grep -qx 'true'
[ "$(uci -q get network.lan.ipaddr)" = "192.168.31.1" ]
[ -z "$(uci -q get network.bat0.proto)" ]
echo "[PASS] rollback_wizard restored pre-wizard IP (192.168.31.1) and removed bat0"

# 8. 验证单端自动配对 CGI 与窗口控制
CLOSED_OUT=$(QUERY_STRING="action=join&node=D01-TEST" /www/cgi-bin/d01-pair)
echo "$CLOSED_OUT" | grep -q '403 Forbidden'
echo "[PASS] d01-pair CGI returns 403 when pairing window is closed"

# 先重新写入主节点配置供 CGI 导出
printf '%s' "{\"role\":\"main\",\"ipaddr\":\"192.168.1.2\",\"netmask\":\"255.255.255.0\",\"gateway\":\"192.168.1.1\",\"dns\":\"192.168.1.1\",\"disable_dhcp\":true,\"disable_extra_services\":true,\"lan_ports\":\"lan1\",\"enable_wired\":true,\"wired_dev\":\"lan2\",\"enable_plc\":true,\"plc_dev\":\"plc0\",\"plc_throughput\":\"200mbit\",\"plc_nmk\":\"${NMK}\",\"enable_wifi_mesh\":true,\"mesh_radio\":\"radio1\",\"mesh_id\":\"d01-mesh-backhaul\",\"mesh_key\":\"MeshPass123\",\"enable_mtu_1560\":true,\"enable_ap\":true,\"enable_ap_2g\":true,\"ap_ssid\":\"MyHome\",\"ap_key\":\"WifiPass123\",\"ap_encryption\":\"psk2\",\"ap_channel\":\"36\",\"enable_roaming\":true,\"mobility_domain\":\"a1b2\"}" | /usr/libexec/rpcd/luci.d01 call apply_wizard >/dev/null

START_OUT=$(printf '%s' '{"duration":120,"max_nodes":1}' | /usr/libexec/rpcd/luci.d01 call pair_start)
echo "$START_OUT" | jsonfilter -e '@.ok' | grep -qx 'true'
/usr/libexec/rpcd/luci.d01 call pair_status | jsonfilter -e '@.active' | grep -qx 'true'
echo "[PASS] pair_start opened 120s pairing window for 1 node"

DISC_OUT=$(QUERY_STRING="action=discover" /www/cgi-bin/d01-pair)
echo "$DISC_OUT" | grep -q '200 OK'
echo "[PASS] d01-pair discover returns 200 OK while window active"

JOIN_RAW=$(QUERY_STRING="action=join&node=D01-BEEF&mac=50:D2:F5:11:BE:EF" /www/cgi-bin/d01-pair)
echo "$JOIN_RAW" | grep -q '200 OK'
JOIN_BODY=$(echo "$JOIN_RAW" | sed '1,/^\r*$/d')
echo "$JOIN_BODY" | jsonfilter -e '@.plc_nmk' | grep -qx "${NMK}"
echo "[PASS] d01-pair join served profile and logged satellite D01-BEEF"

# 名额用尽后应自动关闭窗口
EXHAUST_OUT=$(QUERY_STRING="action=join&node=D01-INTRUDER" /www/cgi-bin/d01-pair)
echo "$EXHAUST_OUT" | grep -q '403 Forbidden'
echo "[PASS] pairing window auto-closed after max_nodes reached"

# 9. 验证副节点 d01-auto-pair 自动写入 DHCP 客户端模式与唯一主机名
cat > /usr/bin/curl <<SH
#!/bin/sh
cat <<'JSON'
${JOIN_BODY}
JSON
SH
chmod +x /usr/bin/curl
# 模拟未配对副节点初始状态
uci delete network.bat0 2>/dev/null || true
uci delete network.mesh_wired 2>/dev/null || true
uci set network.lan.proto='static'
uci set network.lan.ipaddr='192.168.31.1'
uci commit network
rm -f /etc/d01-paired

D01_PAIR_ONCE=1 D01_PAIR_SKIP_RELOAD=1 D01_PAIR_TARGETS="http://127.0.0.1" /usr/bin/d01-auto-pair
[ -f /etc/d01-paired ]
[ "$(uci -q get network.lan.proto)" = "dhcp" ]
[ "$(uci -q get dhcp.lan.ignore)" = "1" ]
[ -z "$(uci -q get network.mesh_wired.proto)" ]
[ "$(uci -q get network.mesh_plc.throughput_override)" = "200mbit" ]
[ "$(uci -q get wireless.mesh_5g.mesh_fwding)" = "0" ]
uci -q get system.@system[0].hostname | grep -q '^D01-'
echo "[PASS] d01-auto-pair configured satellite (dhcp client, no mesh_wired, unique hostname, paired flag)"

# 10. 验证 99-d01-custom 在出厂 / 主节点升级 / 副节点升级 / 普通路由已改配置 四种场景下的幂等行为
# 10a. 全新出厂态
cat > /etc/config/system <<'UCI'
config system
	option hostname 'OpenWrt'
	option zonename 'UTC'
	option timezone 'GMT0'
UCI
cat > /etc/config/network <<'UCI'
config interface 'lan'
	option device 'br-lan'
	option proto 'static'
	option ipaddr '192.168.1.1/24'
UCI
cat > /etc/config/wireless <<'UCI'
config wifi-device 'radio0'
	option type 'mac80211'
	option band '2g'
	option disabled '1'
config wifi-iface 'default_radio0'
	option device 'radio0'
	option network 'lan'
	option mode 'ap'
	option ssid 'OpenWrt'
	option encryption 'none'
UCI
cat > /etc/config/firewall <<'UCI'
config defaults
	option syn_flood '1'
UCI
rm -f /etc/d01-paired
uci delete d01-plc.settings.role 2>/dev/null || true
uci commit d01-plc
sh /tmp/repo_99_d01_custom
[ "$(uci -q get system.@system[0].hostname)" = "MiWiFi-D01" ]
[ "$(uci -q get system.@system[0].timezone)" = "CST-8" ]
[ "$(uci -q get network.lan.ipaddr)" = "192.168.31.1" ]
[ "$(uci -q get firewall.@defaults[0].flow_offloading)" = "1" ]
[ "$(uci -q get wireless.default_radio0.encryption)" = "none" ]
uci -q get wireless.default_radio0.ssid | grep -q '^MiWiFi-D01'
echo "[PASS] 99-d01-custom initialized fresh factory state"

# 10b. 主 D01 升级态（静态非默认 IP + bat0 + role=main + 加密 ap_5g）
cat > /etc/config/system <<'UCI'
config system
	option hostname 'D01-MAIN'
	option zonename 'Asia/Shanghai'
	option timezone 'CST-8'
UCI
cat > /etc/config/network <<'UCI'
config interface 'lan'
	option device 'br-lan'
	option proto 'static'
	option ipaddr '192.168.1.2'
	option netmask '255.255.255.0'
config interface 'bat0'
	option proto 'batadv'
UCI
cat > /etc/config/wireless <<'UCI'
config wifi-device 'radio1'
	option type 'mac80211'
	option band '5g'
	option country 'CN'
	option disabled '0'
config wifi-iface 'ap_5g'
	option device 'radio1'
	option mode 'ap'
	option ssid 'MyHome'
	option encryption 'psk2'
	option key 'Secret123'
UCI
uci set d01-plc.settings.role='main'
uci commit d01-plc
sh /tmp/repo_99_d01_custom
[ "$(uci -q get system.@system[0].hostname)" = "D01-MAIN" ]
[ "$(uci -q get network.lan.ipaddr)" = "192.168.1.2" ]
[ "$(uci -q get wireless.ap_5g.ssid)" = "MyHome" ]
[ -z "$(uci -q get wireless.default_radio1.ssid)" ]
echo "[PASS] 99-d01-custom preserved main D01 config on sysupgrade"

# 10c. 副 D01 升级态（dhcp 客户端无 ipaddr + /etc/d01-paired + D01-BEEF）
cat > /etc/config/system <<'UCI'
config system
	option hostname 'D01-BEEF'
	option zonename 'Asia/Shanghai'
	option timezone 'CST-8'
UCI
cat > /etc/config/network <<'UCI'
config interface 'lan'
	option device 'br-lan'
	option proto 'dhcp'
config interface 'bat0'
	option proto 'batadv'
UCI
touch /etc/d01-paired
uci set d01-plc.settings.role='satellite'
uci commit d01-plc
sh /tmp/repo_99_d01_custom
[ "$(uci -q get system.@system[0].hostname)" = "D01-BEEF" ]
[ "$(uci -q get network.lan.proto)" = "dhcp" ]
[ -z "$(uci -q get network.lan.ipaddr)" ]
echo "[PASS] 99-d01-custom preserved satellite D01 DHCP mode on sysupgrade"

# 10d. 普通路由模式手动改过 IP/Wi-Fi 升级态（无 bat0/无 role/无 d01-paired）
rm -f /etc/d01-paired
uci delete d01-plc.settings.role 2>/dev/null || true
uci commit d01-plc
cat > /etc/config/system <<'UCI'
config system
	option hostname 'MyRouter'
	option zonename 'Asia/Shanghai'
	option timezone 'CST-8'
UCI
cat > /etc/config/network <<'UCI'
config interface 'lan'
	option device 'br-lan'
	option proto 'static'
	option ipaddr '192.168.50.1'
	option netmask '255.255.255.0'
UCI
cat > /etc/config/wireless <<'UCI'
config wifi-device 'radio0'
	option type 'mac80211'
	option band '2g'
	option country 'CN'
	option disabled '0'
config wifi-iface 'default_radio0'
	option device 'radio0'
	option mode 'ap'
	option ssid 'MyWifi'
	option encryption 'psk2'
	option key 'Pass12345'
UCI
sh /tmp/repo_99_d01_custom
[ "$(uci -q get system.@system[0].hostname)" = "MyRouter" ]
[ "$(uci -q get network.lan.ipaddr)" = "192.168.50.1" ]
[ "$(uci -q get wireless.default_radio0.ssid)" = "MyWifi" ]
[ "$(uci -q get wireless.default_radio0.encryption)" = "psk2" ]
echo "[PASS] 99-d01-custom preserved customized standalone router config"

echo ""
echo "=== OpenWrt 容器端到端测试全部通过 ==="
EOF
