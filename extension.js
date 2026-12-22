const vscode = require('vscode')
const { allUsage, fmt, fmtDuration } = require('./usage')

const MODES = {
  today: { label: '今日', detail: '今天 0 点到现在' },
  block: { label: '5h', detail: '当前 5 小时计费窗口（同 ccusage blocks）' },
  week: { label: '7天', detail: '最近 7 天（含今天）' },
  month: { label: '本月', detail: '本月 1 日到现在' },
}

let timer = null
let running = false
let last = null

const config = () => vscode.workspace.getConfiguration('claudeTokenUsage')
const currentMode = () => (MODES[config().get('mode')] ? config().get('mode') : 'today')

const blockLine = b => (b ? `${fmt(b.total)}（剩 ${fmtDuration(b.end - Date.now())} 重置）` : '无活动窗口')

const tooltipOf = (u, mode) => {
  const md = new vscode.MarkdownString()
  md.appendMarkdown(`**Claude Code 用量**（点击切换显示类型）\n\n`)
  md.appendMarkdown(`| | tokens |\n|---|---:|\n`)
  md.appendMarkdown(`| 今日 | ${fmt(u.today.total)} |\n| 5 小时窗口 | ${blockLine(u.block)} |\n| 近 7 天 | ${fmt(u.week.total)} |\n| 本月 | ${fmt(u.month.total)} |\n\n`)
  const t = u[mode]
  if (t) {
    md.appendMarkdown(`**${MODES[mode].label}明细**\n\n| | tokens |\n|---|---:|\n`)
    md.appendMarkdown(`| 输入 | ${fmt(t.input)} |\n| 输出 | ${fmt(t.output)} |\n| 缓存写入 | ${fmt(t.cacheCreate)} |\n| 缓存读取 | ${fmt(t.cacheRead)} |\n\n`)
    const models = Object.entries(t.byModel).filter(([, m]) => m.total > 0).sort((a, b) => b[1].total - a[1].total)
    if (models.length) {
      md.appendMarkdown(`| 模型 | 合计 | 输出 |\n|---|---:|---:|\n`)
      for (const [name, m] of models) md.appendMarkdown(`| ${name} | ${fmt(m.total)} | ${fmt(m.output)} |\n`)
    }
  }
  return md
}

const render = item => {
  if (!last) return
  const mode = currentMode()
  const label = MODES[mode].label
  if (mode === 'block') {
    const b = last.block
    item.text = b ? `$(pulse) 5h ${fmt(b.total)} · 剩${fmtDuration(b.end - Date.now())}` : '$(pulse) 5h --'
  } else {
    item.text = `$(pulse) ${label} ${fmt(last[mode].total)}`
  }
  item.tooltip = tooltipOf(last, mode)
}

const refresh = async item => {
  if (running) return // 上一轮还没读完就不叠加
  running = true
  try {
    last = await allUsage()
    render(item)
  } catch (e) {
    item.text = '$(pulse) --'
    item.tooltip = `读取失败：${e && e.message}`
  } finally {
    running = false
  }
}

const pickMode = async item => {
  const mode = currentMode()
  const picked = await vscode.window.showQuickPick(
    [
      ...Object.entries(MODES).map(([id, m]) => ({ id, label: `${id === mode ? '$(check) ' : ''}${m.label}`, description: m.detail })),
      { id: 'refresh', label: '$(refresh) 立即刷新' },
    ],
    { placeHolder: '状态栏显示哪种统计' }
  )
  if (!picked) return
  if (picked.id === 'refresh') return refresh(item)
  await config().update('mode', picked.id, vscode.ConfigurationTarget.Global)
  render(item)
}

function activate(context) {
  const cfg = config()
  const alignment = cfg.get('alignment') === 'right' ? vscode.StatusBarAlignment.Right : vscode.StatusBarAlignment.Left
  const item = vscode.window.createStatusBarItem('claudeTokenUsage', alignment, cfg.get('priority', 0))
  item.name = 'Claude Token Usage'
  item.text = '$(pulse) …'
  item.command = 'claudeTokenUsage.pickMode'
  item.show()

  const schedule = () => {
    if (timer) clearInterval(timer)
    const sec = Math.max(10, Number(config().get('refreshSeconds')) || 60)
    timer = setInterval(() => refresh(item), sec * 1000)
  }

  context.subscriptions.push(
    item,
    vscode.commands.registerCommand('claudeTokenUsage.refresh', () => refresh(item)),
    vscode.commands.registerCommand('claudeTokenUsage.pickMode', () => pickMode(item)),
    vscode.workspace.onDidChangeConfiguration(e => {
      if (e.affectsConfiguration('claudeTokenUsage.refreshSeconds')) schedule()
      if (e.affectsConfiguration('claudeTokenUsage.mode')) render(item)
    }),
    { dispose: () => timer && clearInterval(timer) }
  )
  schedule()
  refresh(item)
}

function deactivate() {
  if (timer) clearInterval(timer)
}

module.exports = { activate, deactivate }
