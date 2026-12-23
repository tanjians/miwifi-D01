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

var OVERVIEW_CSS = [
	'.d01-ov {',
	'  --d01-bg: transparent;',
	'  --d01-surface: #ffffff;',
	'  --d01-surface-soft: #f8fafc;',
	'  --d01-border: rgba(15, 23, 42, 0.09);',
	'  --d01-text: #1e293b;',
	'  --d01-muted: #64748b;',
	'  --d01-accent: #4f46e5;',
	'  --d01-accent-soft: rgba(79, 70, 229, 0.10);',
	'  --d01-ok: #16a34a;',
	'  --d01-ok-soft: rgba(22, 163, 74, 0.12);',
	'  --d01-warn: #d97706;',
	'  --d01-warn-soft: rgba(217, 119, 6, 0.13);',
	'  --d01-err: #dc2626;',
	'  --d01-err-soft: rgba(220, 38, 38, 0.12);',
	'  --d01-purple: #9333ea;',
	'  --d01-purple-soft: rgba(147, 51, 234, 0.12);',
	'  --d01-idle: #64748b;',
	'  --d01-idle-soft: rgba(100, 116, 139, 0.12);',
	'  --d01-shadow: 0 1px 2px rgba(15, 23, 42, 0.04), 0 4px 12px rgba(15, 23, 42, 0.03);',
	'  color: var(--d01-text);',
	'  display: flex;',
	'  flex-direction: column;',
	'  gap: 14px;',
	'}',
	':root[data-argon-mode="dark"] .d01-ov, html[data-darkmode="true"] .d01-ov, body.dark .d01-ov, :root[data-theme="dark"] .d01-ov {',
	'  --d01-surface: #252527;',
	'  --d01-surface-soft: #1c1c1e;',
	'  --d01-border: rgba(255, 255, 255, 0.10);',
	'  --d01-text: #e6e6e6;',
	'  --d01-muted: #a1a1aa;',
	'  --d01-accent: #818cf8;',
	'  --d01-accent-soft: rgba(129, 140, 248, 0.20);',
	'  --d01-ok: #4ade80;',
	'  --d01-ok-soft: rgba(74, 222, 128, 0.16);',
	'  --d01-warn: #fbbf24;',
	'  --d01-warn-soft: rgba(251, 191, 36, 0.16);',
	'  --d01-err: #f87171;',
	'  --d01-err-soft: rgba(248, 113, 113, 0.16);',
	'  --d01-purple: #c084fc;',
	'  --d01-purple-soft: rgba(192, 132, 252, 0.16);',
	'  --d01-idle: #a1a1aa;',
	'  --d01-idle-soft: rgba(161, 161, 170, 0.16);',
	'  --d01-shadow: 0 2px 10px rgba(0, 0, 0, 0.28);',
	'}',
	'@media (prefers-color-scheme: dark) {',
	'  :root:not([data-argon-mode="light"]):not([data-argon-mode="dark"]) .d01-ov {',
	'    --d01-surface: #252527;',
	'    --d01-surface-soft: #1c1c1e;',
	'    --d01-border: rgba(255, 255, 255, 0.10);',
	'    --d01-text: #e6e6e6;',
	'    --d01-muted: #a1a1aa;',
	'    --d01-accent: #818cf8;',
	'    --d01-accent-soft: rgba(129, 140, 248, 0.20);',
	'    --d01-ok: #4ade80;',
	'    --d01-ok-soft: rgba(74, 222, 128, 0.16);',
	'    --d01-warn: #fbbf24;',
	'    --d01-warn-soft: rgba(251, 191, 36, 0.16);',
	'    --d01-err: #f87171;',
	'    --d01-err-soft: rgba(248, 113, 113, 0.16);',
	'    --d01-purple: #c084fc;',
	'    --d01-purple-soft: rgba(192, 132, 252, 0.16);',
	'    --d01-idle: #a1a1aa;',
	'    --d01-idle-soft: rgba(161, 161, 170, 0.16);',
	'    --d01-shadow: 0 2px 10px rgba(0, 0, 0, 0.28);',
	'  }',
	'}',
	'.d01-ov h2, .d01-ov h3 {',
	'  background: transparent !important;',
	'  border: none !important;',
	'  box-shadow: none !important;',
	'  padding: 0 !important;',
	'  margin: 0 !important;',
	'  color: var(--d01-text) !important;',
	'}',
	'.d01-card {',
	'  background: var(--d01-surface);',
	'  border: 1px solid var(--d01-border);',
	'  border-radius: 10px;',
	'  box-shadow: var(--d01-shadow);',
	'  padding: 16px 18px;',
	'  min-width: 0;',
	'}',
	/* Hero Header */
	'.d01-hero {',
	'  display: flex;',
	'  align-items: center;',
	'  justify-content: space-between;',
	'  gap: 16px;',
	'  flex-wrap: wrap;',
	'  padding: 16px 20px;',
	'}',
	'.d01-hero-left { display: flex; flex-direction: column; gap: 6px; min-width: 0; }',
	'.d01-hero-title-row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }',
	'.d01-hero-title { margin: 0; font-size: 1.35em; font-weight: 700; color: var(--d01-text); line-height: 1.25; }',
	'.d01-hero-meta { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; font-size: 0.88em; color: var(--d01-muted); }',
	'.d01-hero-meta-item { display: inline-flex; align-items: center; gap: 5px; }',
	'.d01-hero-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }',
	'.d01-btn {',
	'  display: inline-flex;',
	'  align-items: center;',
	'  justify-content: center;',
	'  gap: 6px;',
	'  padding: 7px 14px;',
	'  font-size: 0.88em;',
	'  font-weight: 600;',
	'  border-radius: 7px;',
	'  border: 1px solid var(--d01-border);',
	'  background: var(--d01-surface-soft);',
	'  color: var(--d01-text);',
	'  text-decoration: none;',
	'  cursor: pointer;',
	'  transition: opacity 0.15s ease, border-color 0.15s ease;',
	'  line-height: 1.3;',
	'}',
	'.d01-btn:hover { opacity: 0.88; border-color: var(--d01-accent); }',
	'.d01-btn-primary { background: var(--d01-accent); border-color: var(--d01-accent); color: #fff; }',
	'.d01-btn-primary:hover { color: #fff; opacity: 0.92; }',
	/* Badges */
	'.d01-badge {',
	'  display: inline-flex;',
	'  align-items: center;',
	'  gap: 4px;',
	'  padding: 2px 8px;',
	'  border-radius: 999px;',
	'  font-size: 0.78em;',
	'  font-weight: 600;',
	'  white-space: nowrap;',
	'}',
	'.d01-badge-accent { background: var(--d01-accent-soft); color: var(--d01-accent); }',
	'.d01-badge-ok { background: var(--d01-ok-soft); color: var(--d01-ok); }',
	'.d01-badge-warn { background: var(--d01-warn-soft); color: var(--d01-warn); }',
	'.d01-badge-err { background: var(--d01-err-soft); color: var(--d01-err); }',
	'.d01-badge-purple { background: var(--d01-purple-soft); color: var(--d01-purple); }',
	'.d01-badge-idle { background: var(--d01-idle-soft); color: var(--d01-idle); }',
	'.d01-live-dot {',
	'  width: 7px; height: 7px; border-radius: 50%;',
	'  background: var(--d01-ok);',
	'  display: inline-block;',
	'  animation: d01-pulse 2.2s ease-in-out infinite;',
	'}',
	'@keyframes d01-pulse { 0%,100% { opacity: 1; } 50% { opacity: 0.4; } }',
	/* 3-col Equal Backhaul Grid */
	'.d01-links-grid {',
	'  display: grid;',
	'  grid-template-columns: repeat(3, minmax(0, 1fr));',
	'  gap: 14px;',
	'}',
	'@media (max-width: 900px) {',
	'  .d01-links-grid { grid-template-columns: 1fr; }',
	'}',
	'.d01-link-card {',
	'  display: flex;',
	'  flex-direction: column;',
	'  gap: 8px;',
	'  border-top: 3px solid var(--d01-idle);',
	'  padding-top: 14px;',
	'}',
	'.d01-link-card.tone-ok { border-top-color: var(--d01-ok); }',
	'.d01-link-card.tone-warn { border-top-color: var(--d01-warn); }',
	'.d01-link-card.tone-err { border-top-color: var(--d01-err); }',
	'.d01-link-card.tone-purple { border-top-color: var(--d01-purple); }',
	'.d01-link-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }',
	'.d01-link-title { font-size: 0.93em; font-weight: 600; color: var(--d01-muted); display: inline-flex; align-items: center; gap: 6px; }',
	'.d01-link-badges { display: inline-flex; align-items: center; gap: 6px; }',
	'.d01-link-metric { font-size: 1.28em; font-weight: 700; color: var(--d01-text); line-height: 1.3; letter-spacing: -0.01em; }',
	'.d01-link-sub { font-size: 0.84em; color: var(--d01-muted); line-height: 1.4; }',
	/* Main 2-col Section */
	'.d01-main-grid {',
	'  display: grid;',
	'  grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr);',
	'  gap: 14px;',
	'  align-items: stretch;',
	'}',
	'@media (max-width: 1024px) {',
	'  .d01-main-grid { grid-template-columns: 1fr; }',
	'}',
	'.d01-card-head {',
	'  display: flex;',
	'  align-items: center;',
	'  justify-content: space-between;',
	'  gap: 10px;',
	'  margin-bottom: 12px;',
	'  flex-wrap: wrap;',
	'}',
	'.d01-card-title { margin: 0; font-size: 1.02em; font-weight: 700; color: var(--d01-text); }',
	'.d01-stat-pills { display: flex; gap: 6px; flex-wrap: wrap; }',
	'.d01-subhead { font-size: 0.84em; font-weight: 600; color: var(--d01-muted); margin: 12px 0 6px; }',
	'.d01-subhead:first-of-type { margin-top: 0; }',
	/* Tables */
	'.d01-table-wrap { overflow-x: auto; border: 1px solid var(--d01-border); border-radius: 7px; }',
	'.d01-table { width: 100%; border-collapse: collapse; font-size: 0.86em; }',
	'.d01-table th {',
	'  text-align: left;',
	'  padding: 7px 10px;',
	'  font-weight: 600;',
	'  font-size: 0.88em;',
	'  color: var(--d01-muted);',
	'  background: var(--d01-surface-soft);',
	'  border-bottom: 1px solid var(--d01-border);',
	'  white-space: nowrap;',
	'}',
	'.d01-ov .d01-table tr, .d01-ov .d01-table tr:nth-child(even), .d01-ov .d01-table tr:nth-child(odd) {',
	'  background: transparent !important;',
	'}',
	'.d01-ov .d01-table td {',
	'  padding: 8px 10px;',
	'  border-bottom: 1px solid var(--d01-border);',
	'  color: var(--d01-text) !important;',
	'  background: transparent !important;',
	'  white-space: nowrap;',
	'}',
	'.d01-ov .d01-table tr:last-child td { border-bottom: none; }',
	'.d01-ov .d01-table tr.is-best td { background: var(--d01-accent-soft) !important; }',
	'.d01-mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 0.94em; }',
	'.d01-bar-wrap { display: inline-flex; align-items: center; gap: 8px; min-width: 115px; }',
	'.d01-bar-track { flex: 1; height: 6px; border-radius: 999px; background: var(--d01-idle-soft); overflow: hidden; min-width: 54px; }',
	'.d01-bar-fill { height: 100%; border-radius: 999px; background: var(--d01-ok); }',
	'.d01-empty { padding: 14px 12px; text-align: center; color: var(--d01-muted); font-size: 0.88em; background: var(--d01-surface-soft); border-radius: 7px; border: 1px dashed var(--d01-border); }',
	/* LED Card */
	'.d01-led-banner {',
	'  display: flex;',
	'  align-items: center;',
	'  gap: 12px;',
	'  padding: 12px 14px;',
	'  border-radius: 8px;',
	'  background: var(--d01-surface-soft);',
	'  border: 1px solid var(--d01-border);',
	'  margin-bottom: 14px;',
	'}',
	'.d01-led-orb {',
	'  width: 18px;',
	'  height: 18px;',
	'  border-radius: 50%;',
	'  flex-shrink: 0;',
	'}',
	'.d01-led-orb.blink-fast { animation: d01-blink 0.45s steps(2, start) infinite; }',
	'.d01-led-orb.blink-slow { animation: d01-blink 1.4s ease-in-out infinite; }',
	'@keyframes d01-blink { 0%,100% { opacity: 1; } 50% { opacity: 0.18; } }',
	'.d01-led-state { font-size: 1.05em; font-weight: 700; color: var(--d01-text); line-height: 1.25; }',
	'.d01-led-desc { font-size: 0.84em; color: var(--d01-muted); margin-top: 2px; }',
	'.d01-form-grid {',
	'  display: grid;',
	'  grid-template-columns: repeat(2, minmax(0, 1fr));',
	'  gap: 10px 14px;',
	'  margin-bottom: 12px;',
	'}',
	'@media (max-width: 560px) { .d01-form-grid { grid-template-columns: 1fr; } }',
	'.d01-field { display: flex; flex-direction: column; gap: 4px; font-size: 0.85em; color: var(--d01-muted); }',
	'.d01-field-check { grid-column: 1 / -1; flex-direction: row; align-items: center; gap: 8px; color: var(--d01-text); cursor: pointer; padding: 2px 0; }',
	'.d01-field input[type="number"], .d01-field select {',
	'  width: 100%;',
	'  padding: 6px 10px;',
	'  border-radius: 6px;',
	'  border: 1px solid var(--d01-border);',
	'  background: var(--d01-surface-soft);',
	'  color: var(--d01-text);',
	'  font-size: 0.95em;',
	'}',
	'.d01-led-footer { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 12px; }',
	'.d01-swatch-row { display: flex; flex-wrap: wrap; gap: 6px; padding-top: 10px; border-top: 1px solid var(--d01-border); }',
	'.d01-swatch-btn {',
	'  display: inline-flex;',
	'  align-items: center;',
	'  gap: 6px;',
	'  padding: 5px 10px;',
	'  border-radius: 999px;',
	'  font-size: 0.81em;',
	'  font-weight: 500;',
	'  background: var(--d01-surface-soft);',
	'  color: var(--d01-text);',
	'  border: 1px solid var(--d01-border);',
	'  cursor: pointer;',
	'}',
	'.d01-swatch-btn:hover { border-color: var(--d01-accent); }',
	'.d01-swatch-dot { width: 9px; height: 9px; border-radius: 50%; flex-shrink: 0; }',
	/* Collapsible Raw Diagnostics */
	'.d01-diag > summary {',
	'  list-style: none;',
	'  cursor: pointer;',
	'  display: flex;',
	'  align-items: center;',
	'  justify-content: space-between;',
	'  gap: 10px;',
	'  font-weight: 600;',
	'  font-size: 0.95em;',
	'  color: var(--d01-text);',
	'  user-select: none;',
	'}',
	'.d01-diag > summary::-webkit-details-marker { display: none; }',
	'.d01-diag-toggle { display: inline-flex; align-items: center; gap: 6px; color: var(--d01-muted); font-size: 0.85em; font-weight: 500; }',
	'.d01-diag-chevron { display: inline-block; font-size: 0.78em; transition: transform 0.15s ease; }',
	'.d01-diag[open] .d01-diag-chevron { transform: rotate(90deg); }',
	'.d01-diag-hint-open { display: none; }',
	'.d01-diag[open] .d01-diag-hint-closed { display: none; }',
	'.d01-diag[open] .d01-diag-hint-open { display: inline; }',
	'.d01-diag-grid {',
	'  display: grid;',
	'  grid-template-columns: repeat(2, minmax(0, 1fr));',
	'  gap: 12px;',
	'  margin-top: 14px;',
	'}',
	'@media (max-width: 900px) { .d01-diag-grid { grid-template-columns: 1fr; } }',
	'.d01-diag-item { min-width: 0; }',
	'.d01-diag-item.span-2 { grid-column: 1 / -1; }',
	'.d01-diag-label { font-size: 0.82em; font-weight: 600; color: var(--d01-muted); margin-bottom: 5px; }',
	'.d01-pre {',
	'  margin: 0;',
	'  padding: 10px 12px;',
	'  border-radius: 7px;',
	'  background: var(--d01-surface-soft);',
	'  border: 1px solid var(--d01-border);',
	'  color: var(--d01-text);',
	'  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;',
	'  font-size: 0.8em;',
	'  line-height: 1.5;',
	'  overflow: auto;',
	'  max-height: 200px;',
	'}'
].join('\n');

function ensureStyles() {
	if (document.getElementById('d01-ov-style')) return;
	var st = document.createElement('style');
	st.id = 'd01-ov-style';
	st.textContent = OVERVIEW_CSS;
	document.head.appendChild(st);
}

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
		case 'off':    return '#64748b';
		default:       return '#64748b';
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

function parseBatIfList(text) {
	var list = [];
	if (!text) return list;
	var lines = text.split('\n');
	for (var i = 0; i < lines.length; i++) {
		var line = lines[i].trim();
		if (!line) continue;
		var parts = line.split(':');
		if (parts.length >= 2) {
			list.push({ name: parts[0].trim(), state: parts.slice(1).join(':').trim() });
		}
	}
	return list;
}

function parseBatNeighbors(text) {
	var rows = [];
	if (!text) return rows;
	var lines = text.split('\n');
	for (var i = 0; i < lines.length; i++) {
		var line = lines[i].trim();
		if (!line || /^\[B\.A\.T\.M\.A\.N\./i.test(line) || /^(IF|Neighbor)\s+/i.test(line) || /^No\s+/i.test(line)) continue;
		// BATMAN_V real format: Neighbor   last-seen   (  speed)   [  IF]
		var mv = line.match(/^([0-9a-fA-F:]{17})\s+(\S+)\s+\(\s*([0-9.]+)\s*\)\s+\[\s*([^\]]+?)\s*\]/);
		if (mv) {
			var vMbps = parseFloat(mv[3]);
			rows.push({ iface: mv[4].trim(), neighbor: mv[1], lastSeen: mv[2], throughput: mv[3] + ' Mbit', mbps: vMbps });
			continue;
		}
		// Fallback / legacy format: IF   Neighbor   last-seen   throughput
		var m = line.match(/^(\S+)\s+([0-9a-fA-F:]{17})\s+(\S+)\s+([0-9.]+)\s*(Mbit|Kbit|Gbit)?/i);
		if (m) {
			var val = parseFloat(m[4]);
			var unit = (m[5] || 'Mbit').toLowerCase();
			var mbps = unit === 'gbit' ? val * 1000 : (unit === 'kbit' ? val / 1000 : val);
			rows.push({ iface: m[1], neighbor: m[2], lastSeen: m[3], throughput: m[4] + (m[5] || ''), mbps: mbps });
		}
	}
	return rows;
}

function parseBatOriginators(text) {
	var rows = [];
	if (!text) return rows;
	var lines = text.split('\n');
	for (var i = 0; i < lines.length; i++) {
		var line = lines[i].trim();
		if (!line || /^\[B\.A\.T\.M\.A\.N\./i.test(line) || /^Originator\s+/i.test(line) || /^No\s+/i.test(line)) continue;
		var best = /^\*/.test(line);
		var cleaned = line.replace(/^\*\s*/, '');
		// Supports both BATMAN_V '(  200.0)' throughput and BATMAN_IV '(255)' TQ
		var m = cleaned.match(/^([0-9a-fA-F:]{17})\s+(\S+)\s+\(\s*([0-9.]+)\s*\)\s+([0-9a-fA-F:]{17})\s+\[\s*([^\]]+?)\s*\]/);
		if (m) {
			var rawScore = m[3].trim();
			var scoreLabel = rawScore.indexOf('.') !== -1 ? (rawScore + ' Mbit') : (rawScore + '/255');
			rows.push({
				best: best,
				originator: m[1],
				lastSeen: m[2],
				score: scoreLabel,
				nexthop: m[4],
				outIf: m[5].trim()
			});
		}
	}
	return rows;
}

function countBatTg(text) {
	if (!text) return 0;
	var count = 0;
	var lines = text.split('\n');
	for (var i = 0; i < lines.length; i++) {
		var line = lines[i].trim();
		if (!line || /^\[B\.A\.T\.M\.A\.N\./i.test(line) || /^Client\s+/i.test(line) || /^No\s+/i.test(line) || /^Table\s+/i.test(line)) continue;
		if (/[0-9a-fA-F]{2}(:[0-9a-fA-F]{2}){5}/.test(line)) count++;
	}
	return count;
}

function createLinkCard(title) {
	var stateBadge = E('span', { 'class': 'd01-badge d01-badge-idle' }, '未启用');
	var primaryBadge = E('span', { 'class': 'd01-badge d01-badge-accent', 'style': 'display:none;' }, '★ 主用');
	var metricEl = E('div', { 'class': 'd01-link-metric' }, '-');
	var subEl = E('div', { 'class': 'd01-link-sub' }, '-');
	var root = E('div', { 'class': 'd01-card d01-link-card' }, [
		E('div', { 'class': 'd01-link-head' }, [
			E('div', { 'class': 'd01-link-title' }, title),
			E('div', { 'class': 'd01-link-badges' }, [ primaryBadge, stateBadge ])
		]),
		metricEl,
		subEl
	]);
	return {
		root: root,
		stateBadge: stateBadge,
		primaryBadge: primaryBadge,
		metricEl: metricEl,
		subEl: subEl
	};
}

function setLinkCard(card, tone, stateText, metricText, subText, isPrimary) {
	card.root.className = 'd01-card d01-link-card tone-' + tone;
	card.stateBadge.className = 'd01-badge d01-badge-' + tone;
	card.stateBadge.textContent = stateText;
	card.primaryBadge.style.display = isPrimary ? 'inline-flex' : 'none';
	card.metricEl.textContent = metricText;
	card.subEl.textContent = subText;
}

function buildSkeleton(initialLed) {
	/* Hero */
	var hostnameEl = E('h2', { 'class': 'd01-hero-title' }, 'MiWiFi-D01');
	var modeBadge = E('span', { 'class': 'd01-badge d01-badge-idle' }, '默认路由模式');
	var ipMeta = E('span', { 'class': 'd01-hero-meta-item' }, 'IP: -');
	var gwMeta = E('span', { 'class': 'd01-hero-meta-item' }, '');
	var hero = E('div', { 'class': 'd01-card d01-hero' }, [
		E('div', { 'class': 'd01-hero-left' }, [
			E('div', { 'class': 'd01-hero-title-row' }, [ hostnameEl, modeBadge ]),
			E('div', { 'class': 'd01-hero-meta' }, [
				ipMeta,
				gwMeta,
				E('span', { 'class': 'd01-hero-meta-item' }, [
					E('span', { 'class': 'd01-live-dot' }),
					E('span', {}, '每 5 秒自动刷新')
				])
			])
		]),
		E('div', { 'class': 'd01-hero-actions' }, [
			E('a', { 'class': 'd01-btn d01-btn-primary', 'href': L.url('admin/d01/pair') }, '一键自动配对'),
			E('a', { 'class': 'd01-btn', 'href': L.url('admin/d01/wizard') }, 'Mesh 向导'),
			E('a', { 'class': 'd01-btn', 'href': L.url('admin/d01/plc') }, 'PLC 管理')
		])
	]);

	/* 3 Backhaul Cards */
	var wiredCard = createLinkCard('有线回程');
	var plcCard = createLinkCard('PLC 电力线');
	var wifiCard = createLinkCard('无线回程 802.11s');
	var linksGrid = E('div', { 'class': 'd01-links-grid' }, [
		wiredCard.root, plcCard.root, wifiCard.root
	]);

	/* Mesh Topology Card */
	var pillIf = E('span', { 'class': 'd01-badge d01-badge-idle' }, '接口 0');
	var pillN = E('span', { 'class': 'd01-badge d01-badge-idle' }, '邻居 0');
	var pillO = E('span', { 'class': 'd01-badge d01-badge-idle' }, '路由 0');
	var pillTg = E('span', { 'class': 'd01-badge d01-badge-accent' }, '终端 0');
	var neighborWrap = E('div', {});
	var routeWrap = E('div', {});

	var topoCard = E('div', { 'class': 'd01-card' }, [
		E('div', { 'class': 'd01-card-head' }, [
			E('h3', { 'class': 'd01-card-title' }, 'Mesh 拓扑摘要'),
			E('div', { 'class': 'd01-stat-pills' }, [ pillIf, pillN, pillO, pillTg ])
		]),
		E('div', { 'class': 'd01-subhead' }, '邻居节点与吞吐评估 (batctl n)'),
		neighborWrap,
		E('div', { 'class': 'd01-subhead' }, '优选路由下一跳 (batctl o)'),
		routeWrap
	]);

	/* LED Status + Settings Card */
	var ledOrb = E('span', { 'class': 'd01-led-orb' });
	var ledStateEl = E('div', { 'class': 'd01-led-state' }, '正常运行');
	var ledDescEl = E('div', { 'class': 'd01-led-desc' }, '颜色：blue · 灯效：常亮');

	var cfg = initialLed || {};
	var enabledEl = E('input', {
		'type': 'checkbox',
		'id': 'd01-led-enabled',
		'checked': cfg.enabled !== false && cfg.enabled !== 0 ? 'checked' : null
	});
	var brightnessEl = E('input', {
		'type': 'number',
		'id': 'd01-led-brightness',
		'min': '1',
		'max': '255',
		'value': String(cfg.brightness || 64)
	});
	var orderEl = E('select', { 'id': 'd01-led-order' }, [
		E('option', { 'value': 'rgb', 'selected': (cfg.color_order || 'rgb') === 'rgb' ? 'selected' : null }, 'RGB（默认）'),
		E('option', { 'value': 'grb', 'selected': cfg.color_order === 'grb' ? 'selected' : null }, 'GRB（互换）')
	]);
	var thrEl = E('input', {
		'type': 'number',
		'id': 'd01-led-threshold',
		'min': '1',
		'max': '1000',
		'value': String(cfg.weak_throughput_mbps || 30)
	});
	var saveBtn = E('button', {
		'class': 'd01-btn d01-btn-primary',
		'type': 'button',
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
	}, '保存设置');

	var testColors = [
		{ id: 'blue',   label: '蓝 · 正常' },
		{ id: 'purple', label: '紫 · 弱链路' },
		{ id: 'green',  label: '绿 · 配对' },
		{ id: 'white',  label: '白 · 搜索' },
		{ id: 'orange', label: '橙 · 重启' },
		{ id: 'red',    label: '红 · 离线' },
		{ id: 'off',    label: '熄灭' }
	];
	var swatchButtons = testColors.map(function(item) {
		var hex = ledColorHex(item.id);
		var dotBorder = item.id === 'white' ? '1px solid #94a3b8' : 'none';
		return E('button', {
			'class': 'd01-swatch-btn',
			'type': 'button',
			'click': function() {
				callLedTest(item.id).then(function(res) {
					ui.addNotification(null, E('p', {}, (res && res.message) || ('已触发 ' + item.label)), 'info');
				}).catch(function(err) {
					ui.addNotification(null, E('p', {}, '测试灯效失败：' + err.message), 'error');
				});
			}
		}, [
			E('span', { 'class': 'd01-swatch-dot', 'style': 'background:' + hex + ';border:' + dotBorder + ';' }),
			E('span', {}, item.label)
		]);
	});

	var ledCard = E('div', { 'class': 'd01-card' }, [
		E('div', { 'class': 'd01-card-head' }, [
			E('h3', { 'class': 'd01-card-title' }, 'WS2812B 指示灯')
		]),
		E('div', { 'class': 'd01-led-banner' }, [
			ledOrb,
			E('div', {}, [ ledStateEl, ledDescEl ])
		]),
		E('div', { 'class': 'd01-form-grid' }, [
			E('label', { 'class': 'd01-field d01-field-check' }, [
				enabledEl,
				E('span', {}, '启用指示灯（取消勾选即为夜间关灯）')
			]),
			E('label', { 'class': 'd01-field' }, [
				E('span', {}, '亮度 (1-255)'),
				brightnessEl
			]),
			E('label', { 'class': 'd01-field' }, [
				E('span', {}, '色彩顺序'),
				orderEl
			]),
			E('label', { 'class': 'd01-field' }, [
				E('span', {}, '弱回程紫灯阈值 (Mbit/s)'),
				thrEl
			])
		]),
		E('div', { 'class': 'd01-led-footer' }, [
			E('span', { 'style': 'font-size:0.8em;color:var(--d01-muted);' }, '点击下方色点可试灯 3 秒'),
			saveBtn
		]),
		E('div', { 'class': 'd01-swatch-row' }, swatchButtons)
	]);

	var mainGrid = E('div', { 'class': 'd01-main-grid' }, [ topoCard, ledCard ]);

	/* Collapsible Raw Diagnostics */
	var preBatIf = E('pre', { 'class': 'd01-pre' }, '');
	var preBatN = E('pre', { 'class': 'd01-pre' }, '');
	var preBatO = E('pre', { 'class': 'd01-pre' }, '');
	var preBatTg = E('pre', { 'class': 'd01-pre' }, '');
	var prePlc = E('pre', { 'class': 'd01-pre' }, '');
	var plcLabel = E('div', { 'class': 'd01-diag-label' }, 'PLC 节点信息 (plctool -i plc0 -I)');

	var diagCard = E('details', { 'class': 'd01-card d01-diag' }, [
		E('summary', {}, [
			E('span', {}, '原始诊断输出（batctl / plctool）'),
			E('span', { 'class': 'd01-diag-toggle' }, [
				E('span', { 'class': 'd01-diag-chevron' }, '▶'),
				E('span', { 'class': 'd01-diag-hint-closed' }, '展开查看'),
				E('span', { 'class': 'd01-diag-hint-open' }, '收起')
			])
		]),
		E('div', { 'class': 'd01-diag-grid' }, [
			E('div', { 'class': 'd01-diag-item' }, [
				E('div', { 'class': 'd01-diag-label' }, 'batman-adv 底层链路 (batctl if)'),
				preBatIf
			]),
			E('div', { 'class': 'd01-diag-item' }, [
				plcLabel,
				prePlc
			]),
			E('div', { 'class': 'd01-diag-item' }, [
				E('div', { 'class': 'd01-diag-label' }, '邻居节点与吞吐评估 (batctl n)'),
				preBatN
			]),
			E('div', { 'class': 'd01-diag-item' }, [
				E('div', { 'class': 'd01-diag-label' }, '优选路由下一跳 (batctl o)'),
				preBatO
			]),
			E('div', { 'class': 'd01-diag-item span-2' }, [
				E('div', { 'class': 'd01-diag-label' }, '全局终端表 (batctl tg)'),
				preBatTg
			])
		])
	]);

	var root = E('div', { 'class': 'd01-ov' }, [ hero, linksGrid, mainGrid, diagCard ]);
	return {
		root: root,
		hostnameEl: hostnameEl,
		modeBadge: modeBadge,
		ipMeta: ipMeta,
		gwMeta: gwMeta,
		wiredCard: wiredCard,
		plcCard: plcCard,
		wifiCard: wifiCard,
		pillIf: pillIf,
		pillN: pillN,
		pillO: pillO,
		pillTg: pillTg,
		neighborWrap: neighborWrap,
		routeWrap: routeWrap,
		ledOrb: ledOrb,
		ledStateEl: ledStateEl,
		ledDescEl: ledDescEl,
		plcLabel: plcLabel,
		preBatIf: preBatIf,
		preBatN: preBatN,
		preBatO: preBatO,
		preBatTg: preBatTg,
		prePlc: prePlc
	};
}

function renderNeighborsTable(wrap, rows) {
	wrap.innerHTML = '';
	if (!rows.length) {
		wrap.appendChild(E('div', { 'class': 'd01-empty' }, '暂无邻居节点'));
		return;
	}
	var maxMbps = 100;
	for (var i = 0; i < rows.length; i++) {
		if (rows[i].mbps > maxMbps) maxMbps = rows[i].mbps;
	}
	var tbody = E('tbody', {}, rows.map(function(r) {
		var pct = Math.max(4, Math.min(100, Math.round((r.mbps / maxMbps) * 100)));
		return E('tr', {}, [
			E('td', { 'class': 'd01-mono' }, r.iface),
			E('td', { 'class': 'd01-mono' }, r.neighbor),
			E('td', {}, r.lastSeen),
			E('td', {}, E('div', { 'class': 'd01-bar-wrap' }, [
				E('div', { 'class': 'd01-bar-track' }, E('div', { 'class': 'd01-bar-fill', 'style': 'width:' + pct + '%;' })),
				E('span', { 'class': 'd01-mono' }, r.throughput)
			]))
		]);
	}));
	wrap.appendChild(E('div', { 'class': 'd01-table-wrap' }, E('table', { 'class': 'd01-table' }, [
		E('thead', {}, E('tr', {}, [
			E('th', {}, '接口'),
			E('th', {}, '邻居 MAC'),
			E('th', {}, '最后活跃'),
			E('th', {}, '吞吐评估')
		])),
		tbody
	])));
}

function renderRoutesTable(wrap, rows) {
	wrap.innerHTML = '';
	if (!rows.length) {
		wrap.appendChild(E('div', { 'class': 'd01-empty' }, '暂无路由记录'));
		return;
	}
	var tbody = E('tbody', {}, rows.map(function(r) {
		return E('tr', { 'class': r.best ? 'is-best' : '' }, [
			E('td', { 'class': 'd01-mono' }, (r.best ? '★ ' : '') + r.originator),
			E('td', {}, r.score),
			E('td', { 'class': 'd01-mono' }, r.outIf),
			E('td', {}, r.lastSeen)
		]);
	}));
	wrap.appendChild(E('div', { 'class': 'd01-table-wrap' }, E('table', { 'class': 'd01-table' }, [
		E('thead', {}, E('tr', {}, [
			E('th', {}, '目标节点'),
			E('th', {}, '吞吐 / TQ'),
			E('th', {}, '出接口'),
			E('th', {}, '最后活跃')
		])),
		tbody
	])));
}

function updateStatus(refs, data) {
	var mode = data.mode || 'router';
	var batIf = data.bat_if || '';
	var primaryIf = data.primary_if || '';

	/* Hero */
	refs.hostnameEl.textContent = data.hostname || 'MiWiFi-D01';
	refs.modeBadge.textContent = modeLabel(mode);
	refs.modeBadge.className = 'd01-badge ' + (mode === 'dumb_ap_mesh' ? 'd01-badge-accent' : 'd01-badge-idle');
	refs.ipMeta.textContent = 'IP: ' + (data.lan_ip || 'DHCP 分配中');
	refs.gwMeta.textContent = data.gateway ? ('网关: ' + data.gateway) : '';
	refs.gwMeta.style.display = data.gateway ? 'inline-flex' : 'none';

	/* Wired Card */
	var wiredTone = 'idle', wiredState = '未启用', wiredMetric = '未使用有线回程', wiredSub = '副节点常规模式无需直连网线', wiredPrimary = false;
	if (data.has_wired) {
		var ws = parseBatIfState(batIf, data.wired_dev);
		wiredSub = '接口: ' + data.wired_dev;
		if (ws === 'active') {
			wiredTone = 'ok';
			wiredState = '已连接';
			wiredMetric = data.wired_speed ? (data.wired_speed + ' Mbit/s') : 'Active';
			wiredPrimary = primaryIf && primaryIf === data.wired_dev;
		} else {
			wiredTone = 'err';
			wiredState = '未连通';
			wiredMetric = 'Link Down';
		}
	}
	setLinkCard(refs.wiredCard, wiredTone, wiredState, wiredMetric, wiredSub, wiredPrimary);

	/* PLC Card */
	var plcTone = 'idle', plcState = '未加入 bat0', plcMetric = '未配置', plcSub = data.plc_dev || data.plc_iface || 'plc0', plcPrimary = false;
	var plcSubParts = [ data.plc_dev || data.plc_iface || 'plc0' ];
	if (data.plc_throughput) plcSubParts.push('权重 ' + data.plc_throughput);
	if (data.plc_tx_rate || data.plc_rx_rate) {
		plcMetric = 'TX ' + (data.plc_tx_rate || '-') + ' / RX ' + (data.plc_rx_rate || '-') + ' Mbps';
	} else {
		plcMetric = data.plc_running ? '待对端握手' : '未运行';
	}
	if (data.has_plc) {
		var ps = parseBatIfState(batIf, data.plc_dev);
		if (data.plc_running && ps === 'active') {
			plcTone = 'ok';
			plcState = '运行中';
			plcPrimary = primaryIf && primaryIf === data.plc_dev;
		} else if (data.plc_running) {
			plcTone = 'warn';
			plcState = '待对端';
		} else {
			plcTone = 'err';
			plcState = '服务未运行';
		}
	} else if (data.plc_running) {
		plcTone = 'warn';
		plcState = '仅服务运行';
	}
	setLinkCard(refs.plcCard, plcTone, plcState, plcMetric, plcSubParts.join(' · '), plcPrimary);

	/* Wi-Fi Mesh Card */
	var wifiTone = 'idle', wifiState = '未启用', wifiMetric = '未配置', wifiSub = 'mesh_fwding=0（交由 bat0 选路）', wifiPrimary = false;
	if (data.has_wifi_mesh) {
		var ms = parseBatIfState(batIf, null);
		var subParts = [];
		if (data.wifi_mesh_if) subParts.push(data.wifi_mesh_if);
		if (data.wifi_tx_rate || data.wifi_rx_rate) {
			subParts.push('TX ' + (data.wifi_tx_rate || '-') + ' / RX ' + (data.wifi_rx_rate || '-') + ' Mbit/s');
		}
		if (subParts.length) wifiSub = subParts.join(' · ');
		wifiMetric = data.wifi_signal ? (data.wifi_signal + ' dBm') : (ms === 'active' ? 'Active' : '等待邻居');
		if (ms === 'active') {
			wifiTone = data.led_state === 'weak' ? 'purple' : 'ok';
			wifiState = data.led_state === 'weak' ? '弱链路' : '已连接';
			wifiPrimary = primaryIf && data.wifi_mesh_if && primaryIf === data.wifi_mesh_if;
		} else {
			wifiTone = 'warn';
			wifiState = '等待邻居';
		}
	}
	setLinkCard(refs.wifiCard, wifiTone, wifiState, wifiMetric, wifiSub, wifiPrimary);

	/* Mesh Topology Summary */
	var ifList = parseBatIfList(batIf);
	var neighbors = parseBatNeighbors(data.bat_n);
	var routes = parseBatOriginators(data.bat_o);
	var tgCount = countBatTg(data.bat_tg);

	refs.pillIf.textContent = '接口 ' + ifList.length;
	refs.pillN.textContent = '邻居 ' + neighbors.length;
	refs.pillO.textContent = '路由 ' + routes.length;
	refs.pillTg.textContent = '终端 ' + tgCount;
	renderNeighborsTable(refs.neighborWrap, neighbors);
	renderRoutesTable(refs.routeWrap, routes);

	/* LED Status Banner */
	var lState = data.led_state || 'normal';
	var lColor = data.led_color || 'blue';
	var lMode = data.led_mode || 'solid';
	var hex = ledColorHex(lColor);
	refs.ledOrb.className = 'd01-led-orb' + (lColor !== 'off' && (lMode === 'blink-fast' || lMode === 'blink-slow') ? (' ' + lMode) : '');
	refs.ledOrb.style.background = hex;
	refs.ledOrb.style.border = lColor === 'white' ? '1px solid #94a3b8' : 'none';
	refs.ledOrb.style.boxShadow = lColor === 'off' ? 'none' : ('0 0 10px ' + hex + '88');
	refs.ledStateEl.textContent = ledStateLabel(lState);
	refs.ledDescEl.textContent = '颜色：' + lColor + ' · 灯效：' + (lColor === 'off' ? '熄灭' : ledModeLabel(lMode));

	/* Raw Diagnostics (update textContent in-place to preserve <details> open state) */
	refs.plcLabel.textContent = 'PLC 节点信息 (plctool -i ' + (data.plc_iface || 'plc0') + ' -I)';
	refs.preBatIf.textContent = data.bat_if || '尚未配置 bat0 或无输出';
	refs.preBatN.textContent = data.bat_n || '暂无邻居节点';
	refs.preBatO.textContent = data.bat_o || '暂无路由记录';
	refs.preBatTg.textContent = data.bat_tg || '暂无终端记录';
	refs.prePlc.textContent = data.plc_output || '无输出';
}

return view.extend({
	load: function() {
		return Promise.all([ callStatus(), callLedGet() ]);
	},

	render: function(loaded) {
		ensureStyles();
		var initialData = (loaded && loaded[0]) || {};
		var initialLed = (loaded && loaded[1]) || {};
		var refs = buildSkeleton(initialLed);
		updateStatus(refs, initialData);

		poll.add(L.bind(function() {
			return callStatus().then(function(data) {
				updateStatus(refs, data || {});
			}).catch(function(err) {
				ui.addNotification(null, E('p', {}, '刷新 D01 状态失败：' + err.message));
			});
		}, this), 5);

		return refs.root;
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
