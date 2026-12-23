'use strict';
'require view';
'require rpc';
'require poll';
'require ui';

var callStatus = rpc.declare({
	object: 'luci.d01',
	method: 'status',
	expect: {}
});

var callLedGet = rpc.declare({
	object: 'luci.d01',
	method: 'led_get',
	expect: {}
});

var callLedSet = rpc.declare({
	object: 'luci.d01',
	method: 'led_set',
	params: [ 'enabled', 'brightness', 'color_order', 'weak_throughput_mbps' ],
	expect: {}
});

var callLedTest = rpc.declare({
	object: 'luci.d01',
	method: 'led_test',
	params: [ 'color' ],
	expect: {}
});

function modeLabel(mode) {
	if (mode === 'dumb_ap_mesh') return '哑 AP + 混合 Mesh';
	if (mode === 'dumb_ap') return '哑 AP（未启用 bat0）';
	return '默认路由模式';
}

function ledColorHex(color) {
	switch (color) {
		case 'blue':   return '#2563eb';
		case 'purple': return '#9333ea';
		case 'green':  return '#16a34a';
		case 'white':  return '#e5e7eb';
		case 'orange': return '#ea580c';
		case 'red':    return '#dc2626';
		default:       return '#6b7280';
	}
}

function ledStateLabel(state) {
	switch (state) {
		case 'normal':      return '正常运行';
		case 'weak':        return '弱回程降级';
		case 'offline':     return '离线 / 无上联';
		case 'pair_window': return '配对窗口开启';
		case 'pair_ok':     return '配对成功';
		case 'searching':   return '自动搜索配对中';
		case 'rebooting':   return '正在重启';
		case 'resetting':   return '正在恢复出厂';
		case 'upgrading':   return '升级中';
		case 'off':         return '已关闭（夜间模式）';
		default:            return state || '未知';
	}
}

function ledModeLabel(mode) {
	if (mode === 'blink-fast') return '快闪';
	if (mode === 'blink-slow') return '慢闪';
	return '常亮';
}

function linkCard(title, subtitle, stateText, color, isPrimary) {
	var stateNodes = [ E('span', {}, stateText) ];
	if (isPrimary) {
		stateNodes.push(E('span', {
			'style': 'margin-left:8px;padding:1px 6px;border-radius:4px;font-size:0.75em;font-weight:600;background:#dbeafe;color:#1d4ed8;vertical-align:middle;'
		}, '★ 主用'));
	}
	return E('div', {
		'class': 'cbi-section',
		'style': 'flex:1 1 220px;margin:0;padding:12px 16px;border-left:4px solid ' + color + ';'
	}, [
		E('div', { 'style': 'font-weight:600;font-size:1.05em;margin-bottom:4px;' }, title),
		E('div', { 'style': 'font-size:1.15em;font-weight:700;color:' + color + ';margin-bottom:4px;' }, stateNodes),
		E('div', { 'style': 'opacity:0.75;font-size:0.9em;' }, subtitle)
	]);
}

function ledStatusCard(data) {
	var state = data.led_state || 'normal';
	var color = data.led_color || 'blue';
	var mode = data.led_mode || 'solid';
	var hex = ledColorHex(color);
	var dotBorder = color === 'white' ? '1px solid #9ca3af' : 'none';

	return E('div', {
		'class': 'cbi-section',
		'style': 'flex:1 1 220px;margin:0;padding:12px 16px;border-left:4px solid ' + hex + ';'
	}, [
		E('div', { 'style': 'font-weight:600;font-size:1.05em;margin-bottom:4px;' }, '当前指示灯 (WS2812B)'),
		E('div', { 'style': 'display:flex;align-items:center;gap:8px;font-size:1.15em;font-weight:700;margin-bottom:4px;' }, [
			E('span', {
				'style': 'display:inline-block;width:12px;height:12px;border-radius:50%;background:' + hex + ';border:' + dotBorder + ';flex-shrink:0;'
			}),
			E('span', { 'style': 'color:' + (color === 'white' ? '#374151' : hex) + ';' }, ledStateLabel(state))
		]),
		E('div', { 'style': 'opacity:0.75;font-size:0.9em;' }, '颜色：' + color + ' · 灯效：' + (color === 'off' ? '熄灭' : ledModeLabel(mode)))
	]);
}

function parseBatIfState(batIfText, devHint) {
	if (!batIfText) return null;
	var lines = batIfText.split('\n');
	for (var i = 0; i < lines.length; i++) {
		var line = lines[i].trim();
		if (!line) continue;
		if (devHint && line.indexOf(devHint + ':') === 0) {
			return line.indexOf('active') !== -1 ? 'active' : 'down';
		}
		if (!devHint && (line.indexOf('mesh') !== -1 || line.indexOf('phy') !== -1 || line.indexOf('wlan') !== -1)) {
			return line.indexOf('active') !== -1 ? 'active' : 'down';
		}
	}
	return null;
}

function renderStatus(container, data) {
	var mode = data.mode || 'router';
	var batIf = data.bat_if || '';
	var primaryIf = data.primary_if || '';

	var wiredState = '未启用（副节点常规模式）';
	var wiredColor = '#6b7280';
	var wiredPrimary = false;
	var wiredSub = '副节点无有线直连时无需开启';
	if (data.has_wired) {
		var ws = parseBatIfState(batIf, data.wired_dev);
		wiredSub = '接口：' + data.wired_dev + (data.wired_speed ? (' · 协商 ' + data.wired_speed + ' Mbit/s') : '');
		if (ws === 'active') {
			wiredState = '已连接 (active)';
			wiredColor = '#16a34a';
			wiredPrimary = primaryIf && primaryIf === data.wired_dev;
		} else {
			wiredState = '未连通 / down';
			wiredColor = '#dc2626';
		}
	}

	var plcState = '未加入 bat0';
	var plcColor = '#6b7280';
	var plcPrimary = false;
	var plcName = data.plc_dev || data.plc_iface || 'plc0';
	var plcSub = plcName;
	if (data.plc_tx_rate || data.plc_rx_rate) {
		plcSub += ' · PHY TX ' + (data.plc_tx_rate || '-') + ' / RX ' + (data.plc_rx_rate || '-') + ' Mbit/s';
	}
	if (data.plc_throughput) {
		plcSub += ' · 权重 ' + data.plc_throughput;
	} else if (!data.plc_tx_rate && !data.plc_rx_rate) {
		plcSub += ' · 无对端 PHY 速率';
	}
	if (data.has_plc) {
		var ps = parseBatIfState(batIf, data.plc_dev);
		if (data.plc_running && ps === 'active') {
			plcState = '运行中 (active)';
			plcColor = '#16a34a';
			plcPrimary = primaryIf && primaryIf === data.plc_dev;
		} else if (data.plc_running) {
			plcState = '服务运行中（待对端）';
			plcColor = '#d97706';
		} else {
			plcState = '服务未运行';
			plcColor = '#dc2626';
		}
	} else if (data.plc_running) {
		plcState = 'd01-plc 运行中（未加入 bat0）';
		plcColor = '#d97706';
	}

	var wifiState = '未启用';
	var wifiColor = '#6b7280';
	var wifiPrimary = false;
	var wifiSub = 'mesh_fwding=0（交由 bat0 选路）';
	if (data.has_wifi_mesh) {
		var ms = parseBatIfState(batIf, null);
		var rateParts = [];
		if (data.wifi_signal) rateParts.push(data.wifi_signal + ' dBm');
		if (data.wifi_tx_rate || data.wifi_rx_rate) {
			rateParts.push('TX ' + (data.wifi_tx_rate || '-') + ' / RX ' + (data.wifi_rx_rate || '-') + ' Mbit/s');
		}
		if (rateParts.length > 0) {
			wifiSub = rateParts.join(' · ');
		}
		if (ms === 'active') {
			wifiState = data.led_state === 'weak' ? '弱链路 (active)' : '已连接 (active)';
			wifiColor = data.led_state === 'weak' ? '#9333ea' : '#16a34a';
			wifiPrimary = primaryIf && data.wifi_mesh_if && primaryIf === data.wifi_mesh_if;
		} else {
			wifiState = '等待邻居 / down';
			wifiColor = '#d97706';
		}
	}

	var overviewRow = E('div', {
		'style': 'display:flex;flex-wrap:wrap;gap:12px;margin-bottom:16px;'
	}, [
		linkCard('当前工作模式', '节点：' + (data.hostname || '-') + '  IP：' + (data.lan_ip || '-'), modeLabel(mode), mode === 'dumb_ap_mesh' ? '#2563eb' : '#6b7280', false),
		ledStatusCard(data),
		linkCard('有线回程 (mesh_wired)', wiredSub, wiredState, wiredColor, wiredPrimary),
		linkCard('PLC 电力线 (mesh_plc)', plcSub, plcState, plcColor, plcPrimary),
		linkCard('无线回程 (802.11s)', wifiSub, wifiState, wifiColor, wifiPrimary)
	]);

	var btnRow = E('div', { 'style': 'margin-bottom:16px;display:flex;gap:8px;flex-wrap:wrap;' }, [
		E('a', { 'class': 'cbi-button cbi-button-apply', 'href': L.url('admin/d01/pair') }, '一键自动配对'),
		E('a', { 'class': 'cbi-button cbi-button-action', 'href': L.url('admin/d01/wizard') }, 'Mesh 哑 AP 向导'),
		E('a', { 'class': 'cbi-button cbi-button-neutral', 'href': L.url('admin/d01/plc') }, '管理 PLC 电力线')
	]);

	var blocks = [
		overviewRow,
		btnRow,
		E('div', { 'class': 'cbi-section' }, [
			E('h3', {}, 'batman-adv 底层链路 (batctl if)'),
			E('pre', { 'style': 'overflow:auto;max-height:180px;' }, data.bat_if || '尚未配置 bat0 或无输出')
		]),
		E('div', { 'class': 'cbi-section' }, [
			E('h3', {}, '邻居节点与吞吐评估 (batctl n)'),
			E('pre', { 'style': 'overflow:auto;max-height:220px;' }, data.bat_n || '暂无邻居节点')
		]),
		E('div', { 'class': 'cbi-section' }, [
			E('h3', {}, '优选路由下一跳 (batctl o)'),
			E('pre', { 'style': 'overflow:auto;max-height:220px;' }, data.bat_o || '暂无路由记录')
		]),
		E('div', { 'class': 'cbi-section' }, [
			E('h3', {}, '全局终端表 (batctl tg)'),
			E('pre', { 'style': 'overflow:auto;max-height:220px;' }, data.bat_tg || '暂无终端记录')
		]),
		E('div', { 'class': 'cbi-section' }, [
			E('h3', {}, 'PLC 节点信息 (plctool -i ' + (data.plc_iface || 'plc0') + ' -I)'),
			E('pre', { 'style': 'overflow:auto;max-height:220px;' }, data.plc_output || '无输出')
		])
	];

	container.innerHTML = '';
	for (var i = 0; i < blocks.length; i++) {
		container.appendChild(blocks[i]);
	}
}

function buildLedSettingsSection(ledCfg) {
	var cfg = ledCfg || {};
	var enabledEl = E('input', {
		'type': 'checkbox',
		'id': 'd01-led-enabled',
		'checked': cfg.enabled !== false && cfg.enabled !== 0 ? 'checked' : null
	});
	var brightnessEl = E('input', {
		'type': 'number',
		'class': 'cbi-input-text',
		'id': 'd01-led-brightness',
		'min': '1',
		'max': '255',
		'style': 'width:100px;',
		'value': String(cfg.brightness || 64)
	});
	var orderEl = E('select', {
		'class': 'cbi-input-select',
		'id': 'd01-led-order',
		'style': 'width:120px;'
	}, [
		E('option', { 'value': 'rgb', 'selected': (cfg.color_order || 'rgb') === 'rgb' ? 'selected' : null }, 'RGB（默认）'),
		E('option', { 'value': 'grb', 'selected': cfg.color_order === 'grb' ? 'selected' : null }, 'GRB（互换）')
	]);
	var thrEl = E('input', {
		'type': 'number',
		'class': 'cbi-input-text',
		'id': 'd01-led-threshold',
		'min': '1',
		'max': '1000',
		'style': 'width:100px;',
		'value': String(cfg.weak_throughput_mbps || 30)
	});

	var saveBtn = E('button', {
		'class': 'cbi-button cbi-button-apply',
		'click': function() {
			var payload = {
				enabled: enabledEl.checked,
				brightness: parseInt(brightnessEl.value, 10) || 64,
				color_order: orderEl.value || 'rgb',
				weak_throughput_mbps: parseInt(thrEl.value, 10) || 30
			};
			callLedSet(payload.enabled, payload.brightness, payload.color_order, payload.weak_throughput_mbps)
				.then(function(res) {
					ui.addNotification(null, E('p', {}, (res && res.message) || '指示灯设置已保存并应用'), 'info');
				})
				.catch(function(err) {
					ui.addNotification(null, E('p', {}, '保存指示灯设置失败：' + err.message), 'error');
				});
		}
	}, '保存指示灯设置');

	var testColors = [
		{ id: 'blue',   label: '蓝（正常）' },
		{ id: 'purple', label: '紫（弱链路）' },
		{ id: 'green',  label: '绿（配对）' },
		{ id: 'white',  label: '白（搜索）' },
		{ id: 'orange', label: '橙（重启/重置）' },
		{ id: 'red',    label: '红（离线）' },
		{ id: 'off',    label: '熄灭' }
	];

	var testButtons = testColors.map(function(item) {
		return E('button', {
			'class': 'cbi-button cbi-button-neutral',
			'style': 'border-bottom:3px solid ' + ledColorHex(item.id) + ';',
			'click': function() {
				callLedTest(item.id).then(function(res) {
					ui.addNotification(null, E('p', {}, (res && res.message) || ('已触发 ' + item.label)), 'info');
				}).catch(function(err) {
					ui.addNotification(null, E('p', {}, '测试灯效失败：' + err.message), 'error');
				});
			}
		}, item.label);
	});

	return E('div', { 'class': 'cbi-section', 'style': 'margin-bottom:16px;' }, [
		E('h3', {}, '指示灯设置（WS2812B）'),
		E('div', { 'style': 'display:flex;flex-wrap:wrap;gap:16px;align-items:center;margin-bottom:12px;' }, [
			E('label', { 'style': 'display:flex;align-items:center;gap:6px;cursor:pointer;' }, [
				enabledEl,
				E('span', {}, '启用指示灯（取消勾选即为夜间关灯）')
			]),
			E('label', { 'style': 'display:flex;align-items:center;gap:6px;' }, [
				E('span', {}, '亮度 (1-255)'),
				brightnessEl
			]),
			E('label', { 'style': 'display:flex;align-items:center;gap:6px;' }, [
				E('span', {}, '色彩顺序'),
				orderEl
			]),
			E('label', { 'style': 'display:flex;align-items:center;gap:6px;' }, [
				E('span', {}, '弱回程紫灯阈值 (Mbit/s)'),
				thrEl
			]),
			saveBtn
		]),
		E('div', { 'style': 'display:flex;flex-wrap:wrap;gap:8px;align-items:center;' }, [
			E('span', { 'style': 'opacity:0.75;font-size:0.9em;' }, '灯效测试（3 秒后自动恢复）：')
		].concat(testButtons))
	]);
}

return view.extend({
	load: function() {
		return Promise.all([ callStatus(), callLedGet() ]);
	},

	render: function(loaded) {
		var initialData = (loaded && loaded[0]) || {};
		var initialLed = (loaded && loaded[1]) || {};
		var container = E('div', { 'id': 'd01-status-container' });
		renderStatus(container, initialData);

		poll.add(L.bind(function() {
			return callStatus().then(function(data) {
				renderStatus(container, data || {});
			}).catch(function(err) {
				ui.addNotification(null, E('p', {}, '刷新 D01 状态失败：' + err.message));
			});
		}, this), 5);

		return E('div', { 'class': 'cbi-map' }, [
			E('h2', {}, 'D01 混合 Mesh 与 PLC 状态总览'),
			E('div', { 'class': 'cbi-map-descr' }, '每 5 秒自动刷新。副 D01 在无有线回程场景下默认使用 PLC 电力线 + 802.11s 无线双链路组网。'),
			container,
			buildLedSettingsSection(initialLed)
		]);
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
