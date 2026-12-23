'use strict';
'require view';
'require rpc';
'require ui';

var callInterfaces = rpc.declare({ object: 'luci.d01', method: 'interfaces', expect: {} });
var callGetWizard = rpc.declare({ object: 'luci.d01', method: 'get_wizard', expect: {} });
var callBackupInfo = rpc.declare({ object: 'luci.d01', method: 'backup_info', expect: {} });
var callGenNmk = rpc.declare({ object: 'luci.d01', method: 'gen_nmk', expect: {} });
var callExportProfile = rpc.declare({ object: 'luci.d01', method: 'export_profile', expect: {} });
var callApplyWizard = rpc.declare({
	object: 'luci.d01',
	method: 'apply_wizard',
	params: [
		'role', 'ipaddr', 'netmask', 'gateway', 'dns',
		'disable_dhcp', 'disable_extra_services', 'lan_ports',
		'enable_wired', 'wired_dev',
		'enable_plc', 'plc_dev', 'plc_throughput', 'plc_nmk',
		'enable_wifi_mesh', 'mesh_radio', 'mesh_id', 'mesh_key', 'enable_mtu_1560',
		'enable_ap', 'enable_ap_2g', 'ap_ssid', 'ap_key', 'ap_encryption', 'ap_channel',
		'enable_roaming', 'mobility_domain', 'lan_proto'
	],
	expect: {}
});
var callRollbackWizard = rpc.declare({ object: 'luci.d01', method: 'rollback_wizard', expect: {} });

function makeField(label, inputEl, desc) {
	return E('div', { 'class': 'cbi-value' }, [
		E('label', { 'class': 'cbi-value-title' }, label),
		E('div', { 'class': 'cbi-value-field' }, [
			inputEl,
			desc ? E('div', { 'class': 'cbi-value-description' }, desc) : ''
		])
	]);
}

function encodeProfile(obj) {
	var json = JSON.stringify(obj);
	try {
		return 'D01MESH1:' + btoa(unescape(encodeURIComponent(json)));
	} catch (e) {
		return JSON.stringify(obj, null, 2);
	}
}

function decodeProfile(text) {
	var s = (text || '').trim();
	if (s.indexOf('D01MESH1:') === 0) {
		s = decodeURIComponent(escape(atob(s.slice(9))));
	}
	return JSON.parse(s);
}

return view.extend({
	load: function() {
		return Promise.all([
			callInterfaces(),
			callGetWizard(),
			callBackupInfo()
		]);
	},

	render: function(results) {
		var ifInfo = results[0] || {};
		var cfg = results[1] || {};
		var bakInfo = results[2] || {};
		var ports = ifInfo.ports || ['lan1', 'lan2', 'wan', 'plc0'];
		var radios = ifInfo.radios || [{ name: 'radio1', band: '5g', channel: '36' }];
		var selectedLanPorts = (cfg.lan_ports || 'lan1 lan2 wan').split(/\s+/).filter(Boolean);
		if (!cfg.enable_wired && selectedLanPorts.indexOf('wan') === -1 && ports.indexOf('wan') !== -1 && cfg.disable_dhcp !== true) {
			selectedLanPorts.push('wan');
		}

		// 默认将无有线回程的副节点作为常规选项
		var defaultRole = cfg.role || 'satellite';

		var roleEl = E('select', { 'class': 'cbi-input-select' }, [
			E('option', { 'value': 'satellite', 'selected': defaultRole === 'satellite' ? 'selected' : null }, '副节点（推荐：默认无有线回程，走 PLC + 802.11s）'),
			E('option', { 'value': 'main', 'selected': defaultRole === 'main' ? 'selected' : null }, '主节点（有线连接爱快主路由，可按需开启有线回程）')
		]);

		var curLanProto = cfg.lan_proto === 'dhcp' ? 'dhcp' : 'static';
		var lanProtoEl = E('select', { 'class': 'cbi-input-select' }, [
			E('option', { 'value': 'dhcp', 'selected': curLanProto === 'dhcp' ? 'selected' : null }, 'DHCP 自动获取（推荐副节点，免冲突）'),
			E('option', { 'value': 'static', 'selected': curLanProto === 'static' ? 'selected' : null }, '静态固定 IP（主节点推荐，或自定义副节点固定 IP）')
		]);
		var dhcpInfoEl = E('div', { 'class': 'cbi-value-description', 'style': 'padding-top:6px;' },
			'当前生效：' + (cfg.current_ip || '等待分配') +
			(cfg.current_gateway ? (' / 网关 ' + cfg.current_gateway) : '') +
			(cfg.current_dns ? (' / DNS ' + cfg.current_dns) : '')
		);

		var ipEl = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'value': cfg.ipaddr || cfg.current_ip || '192.168.1.3' });
		var maskEl = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'value': cfg.netmask || '255.255.255.0' });
		var gwEl = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'value': cfg.gateway || cfg.current_gateway || '192.168.1.1' });
		var dnsEl = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'value': cfg.dns || cfg.current_dns || cfg.current_gateway || '192.168.1.1' });
		var staticFieldsWrap = E('div', {});
		var dhcpInfoWrap = E('div', {});
		function syncLanProtoUI() {
			var isDhcp = lanProtoEl.value === 'dhcp';
			staticFieldsWrap.style.display = isDhcp ? 'none' : '';
			dhcpInfoWrap.style.display = isDhcp ? '' : 'none';
			if (!isDhcp) {
				if (!ipEl.value.trim()) ipEl.value = cfg.current_ip || '192.168.1.3';
				if (!gwEl.value.trim()) gwEl.value = cfg.current_gateway || '192.168.1.1';
				if (!dnsEl.value.trim()) dnsEl.value = cfg.current_dns || cfg.current_gateway || '192.168.1.1';
			}
		}
		lanProtoEl.addEventListener('change', syncLanProtoUI);
		syncLanProtoUI();
		var disableDhcpEl = E('input', { 'type': 'checkbox', 'checked': cfg.disable_dhcp !== false ? 'checked' : null });
		var disableExtraEl = E('input', { 'type': 'checkbox', 'checked': 'checked' });

		// 业务 LAN 口多选
		var lanPortBoxes = {};
		var lanPortContainer = E('div', { 'style': 'display:flex;gap:12px;flex-wrap:wrap;padding-top:4px;' });
		ports.forEach(function(p) {
			if (p === 'plc0') return;
			var cb = E('input', {
				'type': 'checkbox',
				'checked': selectedLanPorts.indexOf(p) !== -1 ? 'checked' : null
			});
			lanPortBoxes[p] = cb;
			lanPortContainer.appendChild(E('label', { 'style': 'display:inline-flex;align-items:center;gap:4px;' }, [ cb, p ]));
		});

		// 可选有线回程（副节点默认关闭）
		var enableWiredEl = E('input', { 'type': 'checkbox', 'checked': cfg.enable_wired ? 'checked' : null });
		var wiredDevEl = E('select', { 'class': 'cbi-input-select' }, [
			E('option', { 'value': '' }, '-- 请选择 --')
		].concat(ports.filter(function(p) { return p !== 'plc0'; }).map(function(p) {
			return E('option', { 'value': p, 'selected': cfg.wired_dev === p ? 'selected' : null }, p);
		})));

		// PLC 回程
		var enablePlcEl = E('input', { 'type': 'checkbox', 'checked': cfg.enable_plc !== false ? 'checked' : null });
		var plcDevEl = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'value': cfg.plc_dev || 'plc0' });
		var plcThrEl = E('select', { 'class': 'cbi-input-select' }, [
			'100mbit', '150mbit', '200mbit', '250mbit', '300mbit'
		].map(function(v) {
			return E('option', { 'value': v, 'selected': (cfg.plc_throughput || '200mbit') === v ? 'selected' : null }, v + (v === '200mbit' ? '（推荐）' : ''));
		}));
		var plcNmkEl = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'value': cfg.plc_nmk || '', 'placeholder': '留空保持当前，或点击右侧随机生成' });

		// 802.11s 无线回程
		var enableMeshEl = E('input', { 'type': 'checkbox', 'checked': cfg.enable_wifi_mesh !== false ? 'checked' : null });
		var meshRadioEl = E('select', { 'class': 'cbi-input-select' }, radios.map(function(r) {
			var label = r.name + (r.band ? (' (' + r.band + ')') : '');
			return E('option', { 'value': r.name, 'selected': (cfg.mesh_radio || 'radio1') === r.name ? 'selected' : null }, label);
		}));
		var meshIdEl = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'value': cfg.mesh_id || 'd01-mesh-backhaul' });
		var meshKeyEl = E('input', { 'type': 'password', 'class': 'cbi-input-text', 'value': cfg.mesh_key || '', 'placeholder': 'SAE 加密密码（至少 8 位）' });
		var mtuEl = E('input', { 'type': 'checkbox', 'checked': cfg.enable_mtu_1560 !== false ? 'checked' : null });

		// AP 与 802.11k/v/r 漫游
		var enableApEl = E('input', { 'type': 'checkbox', 'checked': cfg.enable_ap !== false ? 'checked' : null });
		var enableAp2gEl = E('input', { 'type': 'checkbox', 'checked': cfg.enable_ap_2g !== false ? 'checked' : null });
		var apSsidEl = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'value': cfg.ap_ssid || '', 'placeholder': '例如 MyHome-WiFi' });
		var apEncEl = E('select', { 'class': 'cbi-input-select' }, [
			E('option', { 'value': 'psk2', 'selected': (cfg.ap_encryption || 'psk2') === 'psk2' ? 'selected' : null }, 'WPA2-PSK (兼容性最佳)'),
			E('option', { 'value': 'psk2+ccmp', 'selected': cfg.ap_encryption === 'psk2+ccmp' ? 'selected' : null }, 'WPA2-PSK (AES/CCMP)'),
			E('option', { 'value': 'sae-mixed', 'selected': cfg.ap_encryption === 'sae-mixed' ? 'selected' : null }, 'WPA2/WPA3 混合')
		]);
		var apKeyEl = E('input', { 'type': 'password', 'class': 'cbi-input-text', 'value': cfg.ap_key || '', 'placeholder': 'Wi-Fi 密码（至少 8 位）' });
		var apChanEl = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'value': cfg.ap_channel || '149', 'placeholder': '推荐 149（CN 功率更高），所有节点须同信道' });
		var enableRoamingEl = E('input', { 'type': 'checkbox', 'checked': cfg.enable_roaming !== false ? 'checked' : null });
		var mdEl = E('input', { 'type': 'text', 'class': 'cbi-input-text', 'value': cfg.mobility_domain || 'a1b2', 'placeholder': '4 位十六进制，如 a1b2' });

		var wiredWrap = E('div', {});
		function syncRoleUI() {
			var isSat = roleEl.value === 'satellite';
			wiredWrap.style.opacity = enableWiredEl.checked ? '1' : '0.6';
			wiredDevEl.disabled = !enableWiredEl.checked;
			if (isSat && !cfg.enable_wired) {
				wiredHint.textContent = '副节点通常不插网线到主路由，保持关闭即可；普通 LAN 口均可安全接电视/电脑等终端。';
			} else {
				wiredHint.textContent = '仅当本机用独立网线直连其他 D01 或专用回程口时开启；所选口会自动从 br-lan 移除以防环。';
			}
		}
		var wiredHint = E('div', { 'class': 'cbi-value-description' });
		roleEl.addEventListener('change', function() {
			if (roleEl.value === 'satellite') {
				enableWiredEl.checked = false;
			}
			syncRoleUI();
		});
		enableWiredEl.addEventListener('change', syncRoleUI);
		syncRoleUI();

		var genBtn = E('button', {
			'class': 'cbi-button cbi-button-neutral',
			'type': 'button',
			'style': 'margin-left:8px;',
			'click': function() {
				callGenNmk().then(function(res) {
					if (res.nmk) plcNmkEl.value = res.nmk;
					if (res.mobility_domain) mdEl.value = res.mobility_domain;
					ui.addNotification(null, E('p', {}, '已生成随机 NMK 与 Mobility Domain，请记得应用后导出给其他 D01 节点。'));
				});
			}
		}, '随机生成 NMK 与漫游 ID');

		function collectParams() {
			var lanPorts = Object.keys(lanPortBoxes).filter(function(p) { return lanPortBoxes[p].checked; });
			return {
				role: roleEl.value,
				lan_proto: lanProtoEl.value,
				ipaddr: ipEl.value.trim(),
				netmask: maskEl.value.trim(),
				gateway: gwEl.value.trim(),
				dns: dnsEl.value.trim(),
				disable_dhcp: disableDhcpEl.checked,
				disable_extra_services: disableExtraEl.checked,
				lan_ports: lanPorts.join(' '),
				enable_wired: enableWiredEl.checked,
				wired_dev: enableWiredEl.checked ? wiredDevEl.value : '',
				enable_plc: enablePlcEl.checked,
				plc_dev: plcDevEl.value.trim(),
				plc_throughput: plcThrEl.value,
				plc_nmk: plcNmkEl.value.trim(),
				enable_wifi_mesh: enableMeshEl.checked,
				mesh_radio: meshRadioEl.value,
				mesh_id: meshIdEl.value.trim(),
				mesh_key: meshKeyEl.value,
				enable_mtu_1560: mtuEl.checked,
				enable_ap: enableApEl.checked,
				enable_ap_2g: enableAp2gEl.checked,
				ap_ssid: apSsidEl.value.trim(),
				ap_key: apKeyEl.value,
				ap_encryption: apEncEl.value,
				ap_channel: apChanEl.value.trim(),
				enable_roaming: enableRoamingEl.checked,
				mobility_domain: mdEl.value.trim()
			};
		}

		function validateLocal(p) {
			var lanList = p.lan_ports ? p.lan_ports.split(/\s+/) : [];
			if (p.enable_wired) {
				if (!p.wired_dev) return '已开启有线回程，请选择一个物理网口。';
				if (lanList.indexOf(p.wired_dev) !== -1) {
					return '防环拦截：有线回程口「' + p.wired_dev + '」不能同时勾选为业务 LAN 口！';
				}
			}
			if (p.enable_plc && lanList.indexOf(p.plc_dev) !== -1) {
				return '防环拦截：PLC 回程口「' + p.plc_dev + '」不能同时勾选为业务 LAN 口！';
			}
			if (!p.enable_wired && !p.enable_plc && !p.enable_wifi_mesh) {
				return '请至少启用一条回程链路（PLC 电力线、802.11s 无线或有线）。';
			}
			return null;
		}

		var exportBtn = E('button', {
			'class': 'cbi-button cbi-button-action',
			'type': 'button',
			'click': function() {
				callExportProfile().then(function(profile) {
					var code = encodeProfile(profile);
					var ta = E('textarea', { 'style': 'width:100%;height:120px;font-family:monospace;' }, code);
					ui.showModal('导出组网口令（复制到副 D01 导入）', [
						E('p', {}, '包含网关、DNS、PLC NMK、吞吐权重、无线回程与 AP 漫游参数；不包含单机 IP 与网口选择。请妥善保管（内含密码）。'),
						ta,
						E('div', { 'class': 'right', 'style': 'margin-top:12px;' }, [
							E('button', {
								'class': 'cbi-button cbi-button-apply',
								'click': function() {
									ta.select();
									document.execCommand('copy');
									ui.hideModal();
									ui.addNotification(null, E('p', {}, '组网口令已复制。'));
								}
							}, '复制并关闭'),
							' ',
							E('button', { 'class': 'cbi-button', 'click': ui.hideModal }, '关闭')
						])
					]);
				});
			}
		}, '导出组网口令');

		var importBtn = E('button', {
			'class': 'cbi-button cbi-button-neutral',
			'type': 'button',
			'click': function() {
				var ta = E('textarea', { 'style': 'width:100%;height:120px;font-family:monospace;', 'placeholder': '粘贴主 D01 导出的 D01MESH1:... 口令' });
				ui.showModal('导入组网口令（自动配置为副节点）', [
					E('p', {}, '导入后将自动填入共享参数，并默认将本机设为「副节点（关闭有线回程）」。请手动确认本机管理 IP 不与其他节点冲突。'),
					ta,
					E('div', { 'class': 'right', 'style': 'margin-top:12px;' }, [
						E('button', {
							'class': 'cbi-button cbi-button-apply',
							'click': function() {
								try {
									var d = decodeProfile(ta.value);
									roleEl.value = 'satellite';
									enableWiredEl.checked = false;
									if (d.netmask) maskEl.value = d.netmask;
									if (d.gateway) gwEl.value = d.gateway;
									if (d.dns) dnsEl.value = d.dns;
									if (d.plc_nmk) plcNmkEl.value = d.plc_nmk;
									if (d.plc_throughput) plcThrEl.value = d.plc_throughput;
									if (d.mesh_radio) meshRadioEl.value = d.mesh_radio;
									if (d.mesh_id) meshIdEl.value = d.mesh_id;
									if (d.mesh_key) meshKeyEl.value = d.mesh_key;
									if (typeof d.enable_ap_2g === 'boolean') enableAp2gEl.checked = d.enable_ap_2g;
									if (d.ap_ssid) apSsidEl.value = d.ap_ssid;
									if (d.ap_key) apKeyEl.value = d.ap_key;
									if (d.ap_encryption) apEncEl.value = d.ap_encryption;
									if (d.ap_channel) apChanEl.value = d.ap_channel;
									if (typeof d.enable_roaming === 'boolean') enableRoamingEl.checked = d.enable_roaming;
									if (d.mobility_domain) mdEl.value = d.mobility_domain;
									syncRoleUI();
									ui.hideModal();
									ui.addNotification(null, E('p', {}, '已导入组网参数！请核对本机「管理 IP」后点击「预览并应用配置」。'));
								} catch (e) {
									ui.addNotification(null, E('p', {}, '口令解析失败：' + e.message), 'error');
								}
							}
						}, '解析并填入'),
						' ',
						E('button', { 'class': 'cbi-button', 'click': ui.hideModal }, '取消')
					])
				]);
			}
		}, '导入组网口令');

		var applyBtn = E('button', {
			'class': 'cbi-button cbi-button-apply',
			'type': 'button',
			'click': function() {
				var p = collectParams();
				var err = validateLocal(p);
				if (err) {
					ui.addNotification(null, E('p', {}, err), 'error');
					return;
				}
				var summary = [
					'节点角色：' + (p.role === 'satellite' ? '副节点（无有线回程）' : '主节点'),
					'管理 IP：' + (p.lan_proto === 'dhcp'
						? ('DHCP 自动获取' + (cfg.current_ip ? ('（当前 ' + cfg.current_ip + '）') : ''))
						: (p.ipaddr + ' / 网关：' + p.gateway)),
					'业务 LAN 口：' + (p.lan_ports || '(无)') + ' + bat0',
					'有线回程：' + (p.enable_wired ? p.wired_dev : '未启用'),
					'PLC 回程：' + (p.enable_plc ? (p.plc_dev + ' (' + p.plc_throughput + ')') : '未启用'),
					'无线回程：' + (p.enable_wifi_mesh ? (p.mesh_radio + ' / ' + p.mesh_id + ' / mesh_fwding=0') : '未启用'),
					'无线 AP：' + (p.enable_ap ? (p.ap_ssid + ' / 5G 信道 ' + p.ap_channel + ' (VHT80)' + (p.enable_ap_2g ? ' + 2.4G 双频合一' : '')) : '未启用'),
					'关闭 DHCP/RA：' + (p.disable_dhcp ? '是' : '否'),
					'停用冗余服务：' + (p.disable_extra_services ? '是（smartdns / passwall）' : '否')
				];
				ui.showModal('确认应用向导配置', [
					E('p', {}, '系统将自动备份当前配置到 /etc/d01-backup/last/，然后写入以下变更并重启网络：'),
					E('ul', {}, summary.map(function(s) { return E('li', {}, s); })),
					E('div', { 'class': 'right', 'style': 'margin-top:12px;' }, [
						E('button', {
							'class': 'cbi-button cbi-button-apply',
							'click': function() {
								ui.hideModal();
								ui.showModal('正在应用配置...', [ E('p', { 'class': 'spinning' }, '正在写入并后台重载网络，请稍候...') ]);
								callApplyWizard(
									p.role, p.ipaddr, p.netmask, p.gateway, p.dns,
									p.disable_dhcp, p.disable_extra_services, p.lan_ports,
									p.enable_wired, p.wired_dev,
									p.enable_plc, p.plc_dev, p.plc_throughput, p.plc_nmk,
									p.enable_wifi_mesh, p.mesh_radio, p.mesh_id, p.mesh_key, p.enable_mtu_1560,
									p.enable_ap, p.enable_ap_2g, p.ap_ssid, p.ap_key, p.ap_encryption, p.ap_channel,
									p.enable_roaming, p.mobility_domain, p.lan_proto
								).then(function(res) {
									ui.hideModal();
									if (res && res.ok) {
										ui.addNotification(null, E('p', {}, res.message || (p.lan_proto === 'dhcp' ? '已应用，继续使用 DHCP 自动获取地址' : ('已应用，请访问 http://' + p.ipaddr))));
									} else {
										ui.addNotification(null, E('p', {}, '应用失败：' + ((res && res.error) || '未知错误')), 'error');
									}
								}).catch(function(e) {
									ui.hideModal();
									ui.addNotification(null, E('p', {}, p.lan_proto === 'dhcp' ? '请求中断（网络正在重载，请稍后刷新当前页面）' : ('请求中断（若管理 IP 已变更属正常现象）：请尝试访问 http://' + p.ipaddr)));
								});
							}
						}, '确认写入并应用'),
						' ',
						E('button', { 'class': 'cbi-button', 'click': ui.hideModal }, '取消')
					])
				]);
			}
		}, '预览并应用配置');

		var rollbackBtn = E('button', {
			'class': 'cbi-button cbi-button-reset',
			'type': 'button',
			'disabled': bakInfo.has_backup ? null : 'disabled',
			'click': function() {
				ui.showModal('确认回滚上次配置', [
					E('p', {}, '将恢复 ' + (bakInfo.timestamp || '上次') + ' 的向导前配置备份并重载网络。'),
					E('div', { 'class': 'right', 'style': 'margin-top:12px;' }, [
						E('button', {
							'class': 'cbi-button cbi-button-apply',
							'click': function() {
								ui.hideModal();
								callRollbackWizard().then(function(res) {
									if (res && res.ok) {
										ui.addNotification(null, E('p', {}, res.message));
									} else {
										ui.addNotification(null, E('p', {}, '回滚失败：' + ((res && res.error) || '未知错误')), 'error');
									}
								});
							}
						}, '确认回滚'),
						' ',
						E('button', { 'class': 'cbi-button', 'click': ui.hideModal }, '取消')
					])
				]);
			}
		}, bakInfo.has_backup ? ('回滚至上次备份 (' + bakInfo.timestamp + ')') : '暂无可用备份');

		wiredWrap.appendChild(makeField('有线回程网口', wiredDevEl, wiredHint));
		dhcpInfoWrap.appendChild(makeField('当前 DHCP 状态', dhcpInfoEl, '保存时将保持 DHCP 模式，不会改为静态 IP。'));
		staticFieldsWrap.appendChild(makeField('本机管理 IP', ipEl, '同一网段内每台 D01 需使用不冲突的静态 IP，例如主 192.168.9.10、副 192.168.9.11。'));
		staticFieldsWrap.appendChild(makeField('子网掩码', maskEl));
		staticFieldsWrap.appendChild(makeField('主路由网关', gwEl, '爱快主路由 LAN IP。'));
		staticFieldsWrap.appendChild(makeField('DNS 服务器', dnsEl, '通常与主路由网关相同。'));

		return E('div', { 'class': 'cbi-map' }, [
			E('h2', {}, 'Mesh 哑 AP 向导（batman-adv 三链路混合回程）'),
			E('div', { 'class': 'cbi-map-descr' }, '面向爱快主路由 + 小米 D01 哑 AP 场景。默认按「副节点无有线回程」设计，优先使用 PLC 电力线 + 802.11s 无线双链路自动防环选优。'),

			E('div', { 'style': 'margin-bottom:14px;display:flex;gap:8px;flex-wrap:wrap;' }, [
				exportBtn, importBtn, genBtn
			]),

			E('div', { 'class': 'cbi-section' }, [
				E('h3', {}, '1. 节点角色与管理网络'),
				makeField('节点角色', roleEl, '副节点无需有线连接主路由，默认不启用有线回程。'),
				makeField('管理 IP 获取方式', lanProtoEl, '副节点自动配对后默认 DHCP；如需固定 IP 可切换为「静态固定 IP」（会自动预填当前 DHCP 地址/网关）。'),
				dhcpInfoWrap,
				staticFieldsWrap,
				makeField('关闭 DHCP / IPv6 RA', disableDhcpEl, '哑 AP 必选，防止与主路由抢分配地址。'),
				makeField('停用冗余服务', disableExtraEl, '哑 AP 推荐：同时停止并禁用 smartdns 与 passwall。')
			]),

			E('div', { 'class': 'cbi-section' }, [
				E('h3', {}, '2. 回程链路与防环配置'),
				makeField('业务 LAN 口（br-lan）', lanPortContainer, '哑 AP 模式下无有线回程时建议全选（lan1/lan2/wan 盲插任意口均可通爱快；勾选 wan 会自动释放默认 WAN 接口防冲突）。bat0 会自动加入网桥。'),
				makeField('启用有线回程 (可选)', enableWiredEl, '副节点无有线直连时请保持关闭。'),
				wiredWrap,
				makeField('启用 PLC 电力线回程', enablePlcEl, '绑定 QCA7550 电力线接口至 bat0。'),
				makeField('PLC 接口名', plcDevEl),
				makeField('PLC 吞吐权重', plcThrEl, '关键：防止 BATMAN_V 将 RGMII 误判为千兆网线。'),
				makeField('PLC NMK 密钥', plcNmkEl, '所有参与电力线组网的 D01 必须一致。'),
				makeField('启用 802.11s 无线回程', enableMeshEl, '自动强制写入 mesh_fwding=0 与 SAE 加密。'),
				makeField('无线回程射频', meshRadioEl),
				makeField('Mesh ID', meshIdEl),
				makeField('Mesh SAE 密码', meshKeyEl),
				makeField('启用 MTU 1560', mtuEl, '避免 bat0 内层 1500 字节分片；如遇交换机不支持可关闭依靠自动分片。')
			]),

			E('div', { 'class': 'cbi-section' }, [
				E('h3', {}, '3. 无线 AP 与 802.11k/v/r 无缝漫游'),
				makeField('配置主 Wi-Fi AP', enableApEl),
				makeField('同时开启 2.4GHz（双频合一）', enableAp2gEl, '穿墙/远距离强烈建议开启！与 5GHz 共用 SSID/密码及 802.11k/v/r 无缝切换。'),
				makeField('Wi-Fi SSID', apSsidEl, '所有 D01 保持完全一致。'),
				makeField('加密方式', apEncEl),
				makeField('Wi-Fi 密码', apKeyEl),
				makeField('5GHz 无线信道', apChanEl, 'CN 法规下 149–165 允许发射功率更高，穿墙优于 36（默认设为 VHT80）；802.11s 要求所有节点同信道。'),
				makeField('开启 802.11k/v/r', enableRoamingEl),
				makeField('Mobility Domain', mdEl, '所有 D01 须一致（4 位十六进制）。')
			]),

			E('div', { 'style': 'display:flex;gap:10px;flex-wrap:wrap;margin-top:16px;' }, [
				applyBtn, rollbackBtn
			])
		]);
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
