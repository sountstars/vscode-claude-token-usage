// 仪表盘面板：近 30 天按天 / 模型 / 项目 / 会话；数据在扩展侧算好，页面只负责画
const vscode = require('vscode')
const fs = require('fs')
const { dashboardData } = require('./usage')

let panel = null

const nonce = () => Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2)

const toCsv = data => {
  const head = ['date', 'input', 'output', 'cache_write', 'cache_read', 'total', 'cost_usd', 'unpriced_tokens']
  const rows = data.daily.map(d => [d.date, d.input, d.output, d.cacheCreate, d.cacheRead, d.total, d.cost.toFixed(4), d.unpriced])
  return [head, ...rows].map(r => r.join(',')).join('\n') + '\n'
}

const exportData = async (data, format) => {
  const uri = await vscode.window.showSaveDialog({
    defaultUri: vscode.Uri.file(`claude-usage-${data.daily[data.daily.length - 1].date}.${format}`),
    filters: format === 'csv' ? { CSV: ['csv'] } : { JSON: ['json'] },
  })
  if (!uri) return
  fs.writeFileSync(uri.fsPath, format === 'csv' ? toCsv(data) : JSON.stringify(data, null, 2))
  vscode.window.showInformationMessage(`已导出：${uri.fsPath}`)
}

const html = (webview, n) => `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${n}';">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
  :root { --bar: var(--vscode-charts-orange, #d18616); --muted: var(--vscode-descriptionForeground); --line: var(--vscode-panel-border, rgba(128,128,128,.25)); --card: var(--vscode-editorWidget-background, rgba(128,128,128,.06)); }
  body { font-family: var(--vscode-font-family); font-size: 13px; color: var(--vscode-foreground); background: var(--vscode-editor-background); margin: 0; padding: 20px 24px 40px; }
  h1 { font-size: 18px; margin: 0; } h2 { font-size: 14px; margin: 28px 0 10px; }
  .top { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
  .top .sub { color: var(--muted); } .spacer { flex: 1; }
  button { font: inherit; color: var(--vscode-button-secondaryForeground); background: var(--vscode-button-secondaryBackground); border: 0; border-radius: 4px; padding: 4px 10px; cursor: pointer; }
  button:hover { background: var(--vscode-button-secondaryHoverBackground); }
  button.on { color: var(--vscode-button-foreground); background: var(--vscode-button-background); }
  .cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; margin-top: 16px; }
  .card { background: var(--card); border: 1px solid var(--line); border-radius: 6px; padding: 12px 14px; }
  .card .k { color: var(--muted); font-size: 12px; } .card .v { font-size: 22px; font-weight: 600; margin-top: 4px; font-variant-numeric: tabular-nums; } .card .s { color: var(--muted); font-size: 12px; margin-top: 2px; }
  .chartbox { position: relative; background: var(--card); border: 1px solid var(--line); border-radius: 6px; padding: 12px 12px 4px; }
  .chartbox .head { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; } .chartbox .head .t { font-weight: 600; } .seg { display: inline-flex; gap: 2px; margin-left: auto; }
  svg text { fill: var(--muted); font-size: 11px; }
  .grid { stroke: var(--line); stroke-width: 1; } .bar { fill: var(--bar); } .hit { fill: transparent; cursor: default; } .hit:hover + .bar, .bar.hl { opacity: .8; }
  #tip { position: absolute; pointer-events: none; background: var(--vscode-editorHoverWidget-background); border: 1px solid var(--vscode-editorHoverWidget-border, var(--line)); color: var(--vscode-editorHoverWidget-foreground, inherit); border-radius: 4px; padding: 6px 8px; font-size: 12px; white-space: nowrap; display: none; z-index: 2; }
  table { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; }
  th, td { text-align: left; padding: 5px 8px; border-bottom: 1px solid var(--line); } th { color: var(--muted); font-weight: 500; }
  td.n, th.n { text-align: right; } .mono { font-family: var(--vscode-editor-font-family); font-size: 12px; }
  .cols { display: grid; grid-template-columns: repeat(auto-fit, minmax(380px, 1fr)); gap: 0 24px; }
  .note { color: var(--muted); font-size: 12px; margin-top: 8px; } details summary { cursor: pointer; color: var(--muted); margin-top: 12px; }
</style></head>
<body>
  <div class="top">
    <h1>Claude Code 用量</h1><span class="sub" id="range"></span><span class="spacer"></span>
    <button id="refresh">刷新</button><button data-export="csv">导出 CSV</button><button data-export="json">导出 JSON</button>
  </div>
  <div class="cards" id="cards"></div>
  <h2>每日用量</h2>
  <div class="chartbox"><div class="head"><span class="t" id="ctitle"></span><span class="seg"><button data-metric="total" class="on">Token</button><button data-metric="cost">费用</button></span></div>
    <svg id="chart" width="100%" height="220" role="img" aria-label="近 30 天每日用量柱状图"></svg><div id="tip"></div></div>
  <details><summary>按天明细表</summary><table id="daily"></table></details>
  <div class="cols">
    <div><h2>按模型</h2><table id="models"></table></div>
    <div><h2>按项目</h2><table id="projects"></table></div>
  </div>
  <h2>最近会话</h2><table id="sessions"></table>
  <p class="note" id="note"></p>
<script nonce="${n}">
  const vscode = acquireVsCodeApi();
  let data = null, metric = 'total';
  const fmt = n => n >= 1e9 ? (n/1e9).toFixed(2)+'B' : n >= 1e6 ? (n/1e6).toFixed(1)+'M' : n >= 1e3 ? (n/1e3).toFixed(1)+'K' : String(Math.round(n));
  const money = n => n >= 100 ? '$'+n.toFixed(0) : '$'+n.toFixed(2);
  const cost = r => r.unpriced && !r.cost ? '无单价' : money(r.cost) + (r.unpriced ? '*' : '');
  const dur = ms => { const m = Math.round(ms / 60000); return m < 60 ? m + ' 分' : m < 2880 ? (m / 60).toFixed(1) + ' 小时' : (m / 1440).toFixed(1) + ' 天'; };
  const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const time = ms => { const d = new Date(ms); return (d.getMonth()+1)+'-'+d.getDate()+' '+String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0'); };
  const table = (el, cols, rows) => { el.innerHTML = '<tr>'+cols.map(c => '<th class="'+(c.n?'n':'')+'">'+c.h+'</th>').join('')+'</tr>' + rows.map(r => '<tr>'+cols.map(c => '<td class="'+(c.n?'n ':'')+(c.mono?'mono':'')+'">'+c.f(r)+'</td>').join('')+'</tr>').join(''); };

  function niceMax(v) { if (v <= 0) return 1; const p = Math.pow(10, Math.floor(Math.log10(v))); for (const m of [1, 2, 2.5, 5, 10]) if (m*p >= v) return m*p; return 10*p; }

  function drawChart() {
    const svg = document.getElementById('chart'), tip = document.getElementById('tip');
    const W = svg.clientWidth || 800, H = 220, L = 52, R = 8, T = 10, B = 24;
    const days = data.daily, key = metric === 'cost' ? 'cost' : 'total';
    const max = niceMax(Math.max(...days.map(d => d[key])));
    const y = v => T + (H - T - B) * (1 - v / max), base = y(0);
    const step = (W - L - R) / days.length, bw = Math.max(2, Math.min(28, step - 2));
    let s = '';
    for (let i = 0; i <= 4; i++) { const v = max * i / 4, yy = y(v); s += '<line class="grid" x1="'+L+'" x2="'+(W-R)+'" y1="'+yy+'" y2="'+yy+'"/><text x="'+(L-6)+'" y="'+(yy+4)+'" text-anchor="end">'+(metric==='cost'?money(v):fmt(v))+'</text>'; }
    days.forEach((d, i) => {
      const x = L + i*step + (step - bw)/2, top = y(d[key]), h = base - top, r = Math.min(4, bw/2, h);
      const bar = h <= 0 ? '' : 'M'+x+','+base+' V'+(top+r)+' Q'+x+','+top+' '+(x+r)+','+top+' H'+(x+bw-r)+' Q'+(x+bw)+','+top+' '+(x+bw)+','+(top+r)+' V'+base+' Z';
      s += '<rect class="hit" data-i="'+i+'" x="'+(L+i*step)+'" y="'+T+'" width="'+step+'" height="'+(base-T)+'"/><path class="bar" d="'+bar+'"/>';
      if (i % 5 === (days.length - 1) % 5) s += '<text x="'+(x+bw/2)+'" y="'+(H-6)+'" text-anchor="middle">'+d.date.slice(5)+'</text>';
    });
    svg.innerHTML = s;
    svg.querySelectorAll('.hit').forEach(el => {
      el.addEventListener('mousemove', ev => {
        const d = days[+el.dataset.i], box = svg.parentElement.getBoundingClientRect();
        tip.innerHTML = '<b>'+d.date+'</b><br>合计 '+fmt(d.total)+' tokens<br>输出 '+fmt(d.output)+'<br>费用 '+money(d.cost)+(d.unpriced ? '（另有 '+fmt(d.unpriced)+' 无单价）' : '');
        tip.style.display = 'block';
        const left = ev.clientX - box.left + 12; tip.style.left = Math.min(left, box.width - tip.offsetWidth - 8) + 'px'; tip.style.top = (ev.clientY - box.top - 10) + 'px';
      });
      el.addEventListener('mouseleave', () => tip.style.display = 'none');
    });
    document.getElementById('ctitle').textContent = metric === 'cost' ? '每日费用（美元，估算）' : '每日 token';
  }

  function render() {
    const t = data.total, today = data.daily[data.daily.length - 1], week = data.daily.slice(-7);
    const wk = week.reduce((a, d) => ({ total: a.total + d.total, cost: a.cost + d.cost }), { total: 0, cost: 0 });
    document.getElementById('range').textContent = data.daily[0].date + ' ～ ' + today.date + ' · 更新于 ' + time(data.generatedAt);
    document.getElementById('cards').innerHTML = [
      ['今日', fmt(today.total), money(today.cost)],
      ['近 7 天', fmt(wk.total), money(wk.cost)],
      ['近 ' + data.days + ' 天', fmt(t.total), money(t.cost)],
      ['日均', fmt(t.total / data.days), money(t.cost / data.days)],
      ['缓存命中率', data.cacheHitRate == null ? '--' : (data.cacheHitRate * 100).toFixed(1) + '%', '缓存读取 / 全部输入'],
      ['输出 token', fmt(t.output), '占合计 ' + (t.total ? (t.output / t.total * 100).toFixed(2) : 0) + '%'],
    ].map(c => '<div class="card"><div class="k">'+c[0]+'</div><div class="v">'+c[1]+'</div><div class="s">'+c[2]+'</div></div>').join('');
    drawChart();
    table(document.getElementById('daily'), [
      { h: '日期', f: d => d.date }, { h: '输入', n: 1, f: d => fmt(d.input) }, { h: '输出', n: 1, f: d => fmt(d.output) },
      { h: '缓存写入', n: 1, f: d => fmt(d.cacheCreate) }, { h: '缓存读取', n: 1, f: d => fmt(d.cacheRead) }, { h: '合计', n: 1, f: d => fmt(d.total) }, { h: '费用', n: 1, f: cost },
    ], data.daily.slice().reverse());
    table(document.getElementById('models'), [
      { h: '模型', mono: 1, f: m => esc(m.name) }, { h: '合计', n: 1, f: m => fmt(m.total) }, { h: '占比', n: 1, f: m => (t.total ? m.total / t.total * 100 : 0).toFixed(1) + '%' },
      { h: '输出', n: 1, f: m => fmt(m.output) }, { h: '费用', n: 1, f: cost },
    ], data.models);
    table(document.getElementById('projects'), [
      { h: '项目', f: p => esc(p.name) }, { h: '会话', n: 1, f: p => p.sessions }, { h: '合计', n: 1, f: p => fmt(p.total) }, { h: '费用', n: 1, f: cost },
    ], data.projects.slice(0, 12));
    table(document.getElementById('sessions'), [
      { h: '最后活动', f: s => time(s.last) }, { h: '项目', f: s => esc(s.project) }, { h: '模型', mono: 1, f: s => esc(s.model) },
      { h: '跨度', n: 1, f: s => dur(s.last - s.start) }, { h: '合计', n: 1, f: s => fmt(s.total) }, { h: '费用', n: 1, f: cost },
    ], data.sessions);
    document.getElementById('note').textContent = '费用按 Anthropic 官方 API 单价估算，不是账单；订阅套餐不按此收费。' + (t.unpriced ? ' 有 ' + fmt(t.unpriced) + ' tokens 的模型没有单价，未计入费用（标 * 的金额不完整），可在设置 claudeTokenUsage.prices 里补。' : '');
  }

  document.getElementById('refresh').onclick = () => vscode.postMessage({ type: 'refresh' });
  document.querySelectorAll('[data-export]').forEach(b => b.onclick = () => vscode.postMessage({ type: 'export', format: b.dataset.export }));
  document.querySelectorAll('[data-metric]').forEach(b => b.onclick = () => { metric = b.dataset.metric; document.querySelectorAll('[data-metric]').forEach(x => x.classList.toggle('on', x === b)); drawChart(); });
  window.addEventListener('resize', () => data && drawChart());
  window.addEventListener('message', ev => { if (ev.data.type === 'data') { data = ev.data.data; render(); } });
  vscode.postMessage({ type: 'ready' });
</script></body></html>`

const openDashboard = getOpts => {
  if (panel) return panel.reveal()
  panel = vscode.window.createWebviewPanel('claudeTokenUsage', 'Claude Code 用量', vscode.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true })
  let last = null
  const load = async () => {
    try {
      last = await dashboardData(new Date(), 30, undefined, getOpts())
      panel && panel.webview.postMessage({ type: 'data', data: last })
    } catch (e) {
      vscode.window.showErrorMessage(`读取用量失败：${e && e.message}`)
    }
  }
  panel.webview.html = html(panel.webview, nonce())
  panel.webview.onDidReceiveMessage(msg => {
    if (msg.type === 'ready' || msg.type === 'refresh') load()
    if (msg.type === 'export' && last) exportData(last, msg.format).catch(e => vscode.window.showErrorMessage(`导出失败：${e.message}`))
  })
  panel.onDidDispose(() => { panel = null })
}

module.exports = { openDashboard, toCsv, html }
