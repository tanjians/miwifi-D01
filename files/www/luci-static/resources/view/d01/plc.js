'use strict';
'require view';
'require form';
'require rpc';
'require ui';

var callPlcInfo = rpc.declare({ object: 'luci.d01', method: 'plc_info', expect: {} });
var callGenNmk = rpc.declare({ object: 'luci.d01', method: 'gen_nmk', expect: {} });
var callRestartPlc = rpc.declare({ object: 'luci.d01', method: 'restart_plc', expect: {} });

return view.extend({
	load: function() {
		return callPlcInfo();
	},

	render: function(info) {
		info = info || {};

		var m, s, o;
		m = new form.Map('d01-plc', 'QCA7550 PLC 电力线配置',
			'管理内置闭源固件与 plchost 常驻加载服务。多台 D01 填写相同 NMK 密钥并重启服务即可通过电力线组网。');

		s = m.section(form.NamedSection, 'settings', 'd01-plc', '服务设置');
		s.anonymous = true;

		o = s.option(form.Flag, 'enabled', '启用 d01-plc 服务');
		o.rmempty = false;
		o.default = '1';

		o = s.option(form.Value, 'interface', 'PLC 物理接口', '默认为 plc0；加入网桥或 bat0 后会自动解析 master 接口。');
		o.default = 'plc0';
		o.rmempty = false;

		o = s.option(form.Value, 'mac', '自定义 MAC 地址',
			'留空则自动从 0:ART 偏移 0x12 读取本机硬件 MAC' + (info.art_mac ? ('（当前读取到：' + info.art_mac + '）') : '') + '。');
		o.datatype = 'macaddr';
		o.placeholder = info.art_mac || '留空自动读取';

		o = s.option(form.Value, 'nmk', '电力线网络密钥 (NMK)',
			'16 字节冒号分隔十六进制（例如 C1:17:DE:71:...）。所有参与电力线组网的 D01 必须一致。');
		o.placeholder = 'XX:XX:XX:XX:XX:XX:XX:XX:XX:XX:XX:XX:XX:XX:XX:XX';
		o.validate = function(section_id, value) {
			if (!value) return true;
			if (!/^([0-9a-fA-F]{2}:){15}[0-9a-fA-F]{2}$/.test(value.trim())) {
				return 'NMK 格式无效，需为 16 字节冒号分隔的十六进制字符串';
			}
			return true;
		};

		var plcPre = E('pre', { 'style': 'overflow:auto;max-height:240px;' }, info.plctool_output || '无输出');
		var statusBadge = E('span', {
			'style': 'font-weight:700;color:' + (info.running ? '#16a34a' : '#dc2626') + ';'
		}, info.running ? '运行中' : '未运行');

		var actionBar = E('div', { 'style': 'display:flex;gap:8px;flex-wrap:wrap;margin:10px 0;' }, [
			E('button', {
				'class': 'cbi-button cbi-button-neutral',
				'type': 'button',
				'click': function() {
					callGenNmk().then(function(res) {
						if (!res.nmk) return;
						var input = document.querySelector('input[name="cbid.d01-plc.settings.nmk"]');
						if (input) {
							input.value = res.nmk;
							input.dispatchEvent(new Event('change'));
						}
						ui.addNotification(null, E('p', {}, '已填入随机 NMK：' + res.nmk + '（请点击「保存并应用」生效）'));
					});
				}
			}, '随机生成 NMK'),
			E('button', {
				'class': 'cbi-button cbi-button-action',
				'type': 'button',
				'click': function() {
					callRestartPlc().then(function(res) {
						if (res && res.ok) {
							ui.addNotification(null, E('p', {}, res.message || 'd01-plc 已重启'));
						} else {
							ui.addNotification(null, E('p', {}, '重启失败：' + ((res && res.error) || '未知错误')), 'error');
						}
						return callPlcInfo();
					}).then(function(fresh) {
						if (!fresh) return;
						plcPre.textContent = fresh.plctool_output || '无输出';
						statusBadge.textContent = fresh.running ? '运行中' : '未运行';
						statusBadge.style.color = fresh.running ? '#16a34a' : '#dc2626';
					});
				}
			}, '重启 PLC 服务'),
			E('button', {
				'class': 'cbi-button',
				'type': 'button',
				'click': function() {
					callPlcInfo().then(function(fresh) {
						if (!fresh) return;
						plcPre.textContent = fresh.plctool_output || '无输出';
						statusBadge.textContent = fresh.running ? '运行中' : '未运行';
						statusBadge.style.color = fresh.running ? '#16a34a' : '#dc2626';
					});
				}
			}, '刷新状态')
		]);

		return m.render().then(function(formEl) {
			return E('div', {}, [
				formEl,
				E('div', { 'class': 'cbi-section' }, [
					E('h3', {}, '运行状态与节点发现'),
					E('p', {}, [ '当前服务状态：', statusBadge, '　|　0:ART 硬件 MAC：', E('code', {}, info.art_mac || '未知') ]),
					actionBar,
					plcPre
				])
			]);
		});
	}
});
