'use strict';
'require view';
'require rpc';
'require poll';
'require ui';

var callPairStatus = rpc.declare({ object: 'luci.d01', method: 'pair_status', expect: {} });
var callPairStart = rpc.declare({
	object: 'luci.d01',
	method: 'pair_start',
	params: [ 'duration', 'max_nodes' ],
	expect: {}
});
var callPairStop = rpc.declare({ object: 'luci.d01', method: 'pair_stop', expect: {} });

function renderState(container, data) {
	var active = !!data.active;
	var color = active ? '#16a34a' : '#6b7280';

	var card = E('div', {
		'class': 'cbi-section',
		'style': 'border-left:4px solid ' + color + ';padding:14px 18px;'
	}, [
		E('div', { 'style': 'font-size:1.2em;font-weight:700;color:' + color + ';margin-bottom:6px;' },
			active ? '配对窗口已开启 — 等待副 D01 自动加入' : '配对窗口已关闭（安全状态）'),
		active
			? E('div', { 'style': 'font-size:1.05em;' },
				'剩余时间：' + (data.expires_in || 0) + ' 秒　|　剩余可接入名额：' + (data.remaining || 0) + ' 台')
			: E('div', { 'style': 'opacity:0.75;' },
				'平时不会响应任何自动加入请求。点击下方按钮开启限时窗口，副 D01 插电即可自动加入。')
	]);

	var logBox = E('div', { 'class': 'cbi-section' }, [
		E('h3', {}, '已自动加入的节点记录'),
		E('pre', { 'style': 'overflow:auto;max-height:200px;' }, data.joined_log || '暂无配对记录')
	]);

	container.innerHTML = '';
	container.appendChild(card);
	container.appendChild(logBox);
}

return view.extend({
	load: function() {
		return callPairStatus();
	},

	render: function(initialData) {
		var statusBox = E('div', { 'id': 'd01-pair-status' });
		renderState(statusBox, initialData || {});

		var durationEl = E('select', { 'class': 'cbi-input-select' }, [
			E('option', { 'value': '60' }, '60 秒'),
			E('option', { 'value': '120', 'selected': 'selected' }, '120 秒（推荐）'),
			E('option', { 'value': '300' }, '300 秒')
		]);

		var maxNodesEl = E('select', { 'class': 'cbi-input-select' }, [
			E('option', { 'value': '1', 'selected': 'selected' }, '1 台'),
			E('option', { 'value': '2' }, '2 台'),
			E('option', { 'value': '3' }, '3 台'),
			E('option', { 'value': '5' }, '5 台')
		]);

		var startBtn = E('button', {
			'class': 'cbi-button cbi-button-apply',
			'type': 'button',
			'click': function() {
				var duration = parseInt(durationEl.value, 10) || 120;
				var maxNodes = parseInt(maxNodesEl.value, 10) || 1;
				callPairStart(duration, maxNodes).then(function(res) {
					if (res && res.ok) {
						ui.addNotification(null, E('p', {}, res.message));
					} else {
						ui.addNotification(null, E('p', {}, '开启失败：' + ((res && res.error) || '未知错误')), 'error');
					}
					return callPairStatus();
				}).then(function(fresh) {
					renderState(statusBox, fresh || {});
				});
			}
		}, '允许新节点加入');

		var stopBtn = E('button', {
			'class': 'cbi-button cbi-button-reset',
			'type': 'button',
			'click': function() {
				callPairStop().then(function(res) {
					if (res && res.ok) {
						ui.addNotification(null, E('p', {}, res.message));
					}
					return callPairStatus();
				}).then(function(fresh) {
					renderState(statusBox, fresh || {});
				});
			}
		}, '立即关闭窗口');

		poll.add(function() {
			return callPairStatus().then(function(data) {
				renderState(statusBox, data || {});
			});
		}, 2);

		return E('div', { 'class': 'cbi-map' }, [
			E('h2', {}, '一键自动配对（全程只操作主 D01）'),
			E('div', { 'class': 'cbi-map-descr' },
				'无需同时连接主、副 D01，也无需手动抄写配对码。将未组网的新副 D01 插上电后，只需在本页点击「允许新节点加入」，副 D01 就会自动拉取共享配置、关闭自身 DHCP、通过爱快自动领 IP（主机名 D01-XXXX）并接入 PLC + 802.11s 双链路 Mesh。'),

			E('div', { 'class': 'cbi-section' }, [
				E('h3', {}, '操作步骤'),
				E('ol', { 'style': 'margin:6px 0 0 18px;line-height:1.8;' }, [
					E('li', {}, '先确保本机（主 D01）已在「Mesh 哑 AP 向导」中完成 Wi-Fi 与 PLC NMK 配置。'),
					E('li', {}, '将新刷机的副 D01 插上电（默认无需插网线、无需登录副 D01）。'),
					E('li', {}, '在下方选择窗口时长与放行台数，点击「允许新节点加入」，等待 10–20 秒自动上线。')
				])
			]),

			E('div', { 'class': 'cbi-section' }, [
				E('div', { 'class': 'cbi-value' }, [
					E('label', { 'class': 'cbi-value-title' }, '配对窗口时长'),
					E('div', { 'class': 'cbi-value-field' }, durationEl)
				]),
				E('div', { 'class': 'cbi-value' }, [
					E('label', { 'class': 'cbi-value-title' }, '最多接入台数'),
					E('div', { 'class': 'cbi-value-field' }, maxNodesEl)
				]),
				E('div', { 'style': 'display:flex;gap:10px;flex-wrap:wrap;margin-top:12px;' }, [
					startBtn, stopBtn,
					E('a', { 'class': 'cbi-button cbi-button-action', 'href': L.url('admin/d01/overview') }, '查看状态总览')
				])
			]),

			statusBox
		]);
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
