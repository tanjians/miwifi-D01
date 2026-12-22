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

function modeLabel(mode) {
	if (mode === 'dumb_ap_mesh') return '哑 AP + 混合 Mesh';
	if (mode === 'dumb_ap') return '哑 AP（未启用 bat0）';
	return '默认路由模式';
}

function linkCard(title, subtitle, stateText, color) {
	return E('div', {
		'class': 'cbi-section',
		'style': 'flex:1 1 220px;margin:0;padding:12px 16px;border-left:4px solid ' + color + ';'
	}, [
		E('div', { 'style': 'font-weight:600;font-size:1.05em;margin-bottom:4px;' }, title),
		E('div', { 'style': 'font-size:1.15em;font-weight:700;color:' + color + ';margin-bottom:4px;' }, stateText),
		E('div', { 'style': 'opacity:0.75;font-size:0.9em;' }, subtitle)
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

	var wiredState = '未启用（副节点常规模式）';
	var wiredColor = '#6b7280';
	if (data.has_wired) {
		var ws = parseBatIfState(batIf, data.wired_dev);
		if (ws === 'active') {
			wiredState = '已连接 (active)';
			wiredColor = '#16a34a';
		} else {
			wiredState = '未连通 / down';
			wiredColor = '#dc2626';
		}
	}

	var plcState = '未加入 bat0';
	var plcColor = '#6b7280';
	if (data.has_plc) {
		var ps = parseBatIfState(batIf, data.plc_dev);
		if (data.plc_running && ps === 'active') {
			plcState = '运行中 (active)';
			plcColor = '#16a34a';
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
	if (data.has_wifi_mesh) {
		var ms = parseBatIfState(batIf, null);
		if (ms === 'active') {
			wifiState = '已连接 (active)';
			wifiColor = '#16a34a';
		} else {
			wifiState = '等待邻居 / down';
			wifiColor = '#d97706';
		}
	}

	var overviewRow = E('div', {
		'style': 'display:flex;flex-wrap:wrap;gap:12px;margin-bottom:16px;'
	}, [
		linkCard('当前工作模式', '节点：' + (data.hostname || '-') + '  IP：' + (data.lan_ip || '-'), modeLabel(mode), mode === 'dumb_ap_mesh' ? '#2563eb' : '#6b7280'),
		linkCard('有线回程 (mesh_wired)', data.has_wired ? ('接口：' + data.wired_dev) : '副节点无有线直连时无需开启', wiredState, wiredColor),
		linkCard('PLC 电力线 (mesh_plc)', (data.plc_dev || data.plc_iface || 'plc0') + (data.plc_throughput ? (' · 权重 ' + data.plc_throughput) : ''), plcState, plcColor),
		linkCard('无线回程 (802.11s)', 'mesh_fwding=0（交由 bat0 选路）', wifiState, wifiColor)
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

return view.extend({
	load: function() {
		return callStatus();
	},

	render: function(initialData) {
		var container = E('div', { 'id': 'd01-status-container' });
		renderStatus(container, initialData || {});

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
			container
		]);
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
