const vscode = require('vscode')
const { todayUsage, fmt } = require('./usage')

let timer = null
let running = false

const tooltipOf = t => {
  const md = new vscode.MarkdownString()
  md.appendMarkdown(`**Claude Code 今日用量**（口径同 ccusage daily）\n\n`)
  md.appendMarkdown(`| | tokens |\n|---|---:|\n`)
  md.appendMarkdown(`| 输入 | ${fmt(t.input)} |\n| 输出 | ${fmt(t.output)} |\n| 缓存写入 | ${fmt(t.cacheCreate)} |\n| 缓存读取 | ${fmt(t.cacheRead)} |\n| **合计** | **${fmt(t.total)}** |\n\n`)
  const models = Object.entries(t.byModel).filter(([, m]) => m.total > 0).sort((a, b) => b[1].total - a[1].total)
  if (models.length) {
    md.appendMarkdown(`| 模型 | 合计 | 输出 |\n|---|---:|---:|\n`)
    for (const [name, m] of models) md.appendMarkdown(`| ${name} | ${fmt(m.total)} | ${fmt(m.output)} |\n`)
  }
  md.appendMarkdown(`\n点击刷新`)
  return md
}

const refresh = async item => {
  if (running) return // 上一轮还没读完就不叠加
  running = true
  try {
    const t = await todayUsage()
    item.text = `$(pulse) 今日 ${fmt(t.total)}`
    item.tooltip = tooltipOf(t)
  } catch (e) {
    item.text = '$(pulse) 今日 --'
    item.tooltip = `读取失败：${e && e.message}`
  } finally {
    running = false
  }
}

function activate(context) {
  const cfg = vscode.workspace.getConfiguration('claudeTokenUsage')
  const alignment = cfg.get('alignment') === 'right' ? vscode.StatusBarAlignment.Right : vscode.StatusBarAlignment.Left
  const item = vscode.window.createStatusBarItem('claudeTokenUsage', alignment, cfg.get('priority', 0))
  item.name = 'Claude Token Usage'
  item.text = '$(pulse) 今日 …'
  item.command = 'claudeTokenUsage.refresh'
  item.show()

  const schedule = () => {
    if (timer) clearInterval(timer)
    const sec = Math.max(10, Number(vscode.workspace.getConfiguration('claudeTokenUsage').get('refreshSeconds')) || 60)
    timer = setInterval(() => refresh(item), sec * 1000)
  }

  context.subscriptions.push(
    item,
    vscode.commands.registerCommand('claudeTokenUsage.refresh', () => refresh(item)),
    vscode.workspace.onDidChangeConfiguration(e => e.affectsConfiguration('claudeTokenUsage.refreshSeconds') && schedule()),
    { dispose: () => timer && clearInterval(timer) }
  )
  schedule()
  refresh(item)
}

function deactivate() {
  if (timer) clearInterval(timer)
}

module.exports = { activate, deactivate }
