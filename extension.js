const vscode = require('vscode')
const { allUsage, fmt, fmtCost, fmtDuration } = require('./usage')
const { openDashboard } = require('./dashboard')

const MODES = {
  today: { label: '今日', detail: '今天 0 点到现在' },
  block: { label: '5h', detail: '当前 5 小时窗口：用量、上限占比、燃烧速度、预计用量' },
  week: { label: '7天', detail: '最近 7 天（含今天）' },
  month: { label: '本月', detail: '本月 1 日到现在' },
  session: { label: '会话', detail: '最近活跃的会话：上下文占用、模型、本会话用量' },
}

let timer = null
let running = false
let last = null
let lastAt = 0
const warned = new Set() // 每个窗口每档只提醒一次

const config = () => vscode.workspace.getConfiguration('claudeTokenUsage')
const currentMode = () => (MODES[config().get('mode')] ? config().get('mode') : 'today')
const showCost = () => config().get('unit') === 'cost'
const opts = () => ({ prices: config().get('prices') || {}, blockLimit: config().get('blockLimit') })

const amount = t => (showCost() ? fmtCost(t.cost) + (t.unpriced && !t.cost ? '?' : '') : fmt(t.total))
const pct = p => `${Math.round(p * 100)}%`
const shortModel = m => String(m).replace(/^claude-/, '')

// 上限来源：自定义的叫「上限」，取历史最高的叫「历史最高窗口」，避免把个人纪录说成官方限额
const limitName = b => (b.limitSource === 'max' ? '历史最高窗口' : '上限')

const blockLine = b => {
  if (!b) return '无活动窗口'
  const parts = [`${fmt(b.total)}（剩 ${fmtDuration(b.end - Date.now())} 重置）`]
  if (b.limit) parts.push(`${limitName(b)} ${fmt(b.limit)} 的 ${pct(b.pct)}`)
  return parts.join('，')
}

const tooltipOf = (u, mode) => {
  const md = new vscode.MarkdownString()
  md.isTrusted = { enabledCommands: ['claudeTokenUsage.openDashboard', 'claudeTokenUsage.pickMode', 'claudeTokenUsage.refresh'] }
  md.appendMarkdown(`**Claude Code 用量** · [仪表盘](command:claudeTokenUsage.openDashboard) · [切换](command:claudeTokenUsage.pickMode)\n\n`)
  md.appendMarkdown(`| | tokens | 费用（估算） |\n|---|---:|---:|\n`)
  for (const [k, name] of [['today', '今日'], ['week', '近 7 天'], ['month', '本月']]) md.appendMarkdown(`| ${name} | ${fmt(u[k].total)} | ${fmtCost(u[k].cost)} |\n`)
  if (u.block) md.appendMarkdown(`| 5 小时窗口 | ${fmt(u.block.total)} | ${fmtCost(u.block.cost)} |\n`)
  md.appendMarkdown('\n')

  const b = u.block
  if (b) {
    md.appendMarkdown(`**5 小时窗口**：${blockLine(b)}\n\n`)
    if (b.perMinute) md.appendMarkdown(`燃烧速度 ${fmt(b.perMinute)}/分钟，按此速度本窗口预计 ${fmt(b.projected)}${b.projectedPct ? `（${limitName(b)}的 ${pct(b.projectedPct)}）` : ''}\n\n`)
  }
  const s = u.session
  if (s) md.appendMarkdown(`**当前会话**（${s.project} · \`${shortModel(s.model)}\`）：上下文 ${fmt(s.context)} / ${fmt(s.contextWindow)}（${pct(s.contextPct)}），本会话 ${fmt(s.total)} · ${fmtCost(s.cost)}\n\n`)

  const t = mode === 'block' ? b : mode === 'session' ? s : u[mode]
  if (t && t.byModel) {
    const models = Object.entries(t.byModel).filter(([, m]) => m.total > 0).sort((a, c) => c[1].total - a[1].total)
    if (models.length) {
      md.appendMarkdown(`| ${MODES[mode].label} · 模型 | 合计 | 输出 | 费用 |\n|---|---:|---:|---:|\n`)
      for (const [name, m] of models) md.appendMarkdown(`| \`${name}\` | ${fmt(m.total)} | ${fmt(m.output)} | ${m.unpriced && !m.cost ? '无单价' : fmtCost(m.cost)} |\n`)
    }
  }
  // 刷新间隔可能设成一小时，标明数字是什么时候的
  const at = new Date(lastAt)
  const sec = Math.max(10, Number(config().get('refreshSeconds')) || 60)
  md.appendMarkdown(`\n更新于 ${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')} · 每 ${sec >= 60 ? Math.round(sec / 60) + ' 分钟' : sec + ' 秒'}刷新 · [立即刷新](command:claudeTokenUsage.refresh)`)
  return md
}

const textOf = (u, mode) => {
  if (mode === 'block') {
    const b = u.block
    if (!b) return '$(pulse) 5h --'
    return `$(pulse) 5h ${amount(b)}${b.limit ? ' ' + pct(b.pct) : ''} · 剩${fmtDuration(b.end - Date.now())}`
  }
  if (mode === 'session') {
    const s = u.session
    return s ? `$(pulse) 会话 ${pct(s.contextPct)} · ${amount(s)}` : '$(pulse) 会话 --'
  }
  return `$(pulse) ${MODES[mode].label} ${amount(u[mode])}`
}

// 状态栏底色：5h 窗口按上限、会话按上下文占用；不管当前显示哪种都生效
const levelOf = (u, mode) => {
  const b = u.block
  if (b && b.pct >= 1) return 'error'
  if (b && (b.pct >= 0.8 || b.projectedPct >= 1)) return 'warning'
  if (mode === 'session' && u.session && u.session.contextPct >= 0.8) return 'warning'
  return null
}

const notify = u => {
  if (!config().get('notifications', true)) return
  const b = u.block
  if (b && b.limit) {
    const fire = (key, msg) => { if (!warned.has(key)) { warned.add(key); vscode.window.showWarningMessage(msg) } }
    const name = limitName(b)
    if (b.pct >= 1) fire(`${b.start}:100`, `Claude Code 本 5 小时窗口已用 ${fmt(b.total)}，超过${name} ${fmt(b.limit)}。${fmtDuration(b.end - Date.now())} 后重置。`)
    else if (b.pct >= 0.8) fire(`${b.start}:80`, `Claude Code 本 5 小时窗口已到${name}的 ${pct(b.pct)}（${fmt(b.total)} / ${fmt(b.limit)}），${fmtDuration(b.end - Date.now())} 后重置。`)
    else if (b.projectedPct >= 1) fire(`${b.start}:proj`, `按当前速度，本 5 小时窗口预计用到 ${fmt(b.projected)}，会超过${name} ${fmt(b.limit)}。`)
  }
  const s = u.session
  if (s && s.contextPct >= 0.9) {
    const key = `${s.id}:ctx`
    if (!warned.has(key)) { warned.add(key); vscode.window.showWarningMessage(`当前会话上下文已用 ${pct(s.contextPct)}，可以考虑 /compact。`) }
  }
}

const render = item => {
  if (!last) return
  const mode = currentMode()
  item.text = textOf(last, mode)
  item.tooltip = tooltipOf(last, mode)
  const level = levelOf(last, mode)
  item.backgroundColor = level ? new vscode.ThemeColor(`statusBarItem.${level}Background`) : undefined
}

const refresh = async item => {
  if (running) return // 上一轮还没读完就不叠加
  running = true
  try {
    last = await allUsage(new Date(), undefined, opts())
    lastAt = Date.now()
    render(item)
    notify(last)
  } catch (e) {
    item.text = '$(pulse) --'
    item.tooltip = `读取失败：${e && e.message}（点击重试）`
  } finally {
    running = false
    item.show() // 读完才显示：不再出现占位的「…」
  }
}

const pickMode = async item => {
  const mode = currentMode()
  const picked = await vscode.window.showQuickPick(
    [
      ...Object.entries(MODES).map(([id, m]) => ({ id, label: `${id === mode ? '$(check) ' : '      '}${m.label}`, description: m.detail })),
      { id: '', label: '', kind: vscode.QuickPickItemKind.Separator },
      { id: 'unit', label: showCost() ? '$(symbol-number) 改为显示 token' : '$(credit-card) 改为显示费用（估算）' },
      { id: 'dashboard', label: '$(graph) 打开仪表盘' },
      { id: 'refresh', label: '$(refresh) 立即刷新' },
    ],
    { placeHolder: '状态栏显示哪种统计' }
  )
  if (!picked || !picked.id) return
  if (picked.id === 'refresh') return refresh(item)
  if (picked.id === 'dashboard') return openDashboard(opts)
  if (picked.id === 'unit') return config().update('unit', showCost() ? 'tokens' : 'cost', vscode.ConfigurationTarget.Global)
  await config().update('mode', picked.id, vscode.ConfigurationTarget.Global)
}

function activate(context) {
  const cfg = config()
  const alignment = cfg.get('alignment') === 'right' ? vscode.StatusBarAlignment.Right : vscode.StatusBarAlignment.Left
  const item = vscode.window.createStatusBarItem('claudeTokenUsage', alignment, cfg.get('priority', 0))
  item.name = 'Claude Token Usage'
  item.command = 'claudeTokenUsage.pickMode'

  // 同一窗口里已有另一份在跑（改名 / 重复安装后未重载）：命令名被占，这一份安静退出，不往状态栏加东西
  let commands
  try {
    commands = [
      vscode.commands.registerCommand('claudeTokenUsage.refresh', () => refresh(item)),
      vscode.commands.registerCommand('claudeTokenUsage.pickMode', () => pickMode(item)),
      vscode.commands.registerCommand('claudeTokenUsage.openDashboard', () => openDashboard(opts)),
    ]
  } catch (e) {
    item.dispose()
    console.warn('[claude-token-usage] 已有另一份在运行，本份不启动：', e && e.message)
    return
  }

  const schedule = () => {
    if (timer) clearInterval(timer)
    const sec = Math.max(10, Number(config().get('refreshSeconds')) || 60)
    timer = setInterval(() => refresh(item), sec * 1000)
  }

  context.subscriptions.push(
    item,
    ...commands,
    vscode.workspace.onDidChangeConfiguration(e => {
      if (e.affectsConfiguration('claudeTokenUsage.refreshSeconds')) schedule()
      if (e.affectsConfiguration('claudeTokenUsage.prices') || e.affectsConfiguration('claudeTokenUsage.blockLimit')) refresh(item)
      else if (e.affectsConfiguration('claudeTokenUsage')) render(item)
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
