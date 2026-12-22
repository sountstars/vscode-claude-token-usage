// 统计 Claude Code 当天 token 用量，口径同 ccusage daily：按本地日期取 assistant 消息的 usage，message.id + requestId 去重
const fs = require('fs')
const os = require('os')
const path = require('path')
const readline = require('readline')

const projectDirs = () => {
  const env = process.env.CLAUDE_CONFIG_DIR
  const roots = env ? env.split(',').map(s => s.trim()).filter(Boolean) : [path.join(os.homedir(), '.config/claude'), path.join(os.homedir(), '.claude')]
  return roots.map(r => path.join(r, 'projects')).filter(d => fs.existsSync(d))
}

const listJsonl = dir => {
  const out = []
  const walk = d => {
    let entries
    try { entries = fs.readdirSync(d, { withFileTypes: true }) } catch { return }
    for (const e of entries) {
      const p = path.join(d, e.name)
      if (e.isDirectory()) walk(p)
      else if (e.name.endsWith('.jsonl')) out.push(p)
    }
  }
  walk(dir)
  return out
}

const localDate = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

const emptyTotals = () => ({ input: 0, output: 0, cacheCreate: 0, cacheRead: 0, total: 0, byModel: {} })

// 把一行日志累加进 totals；返回 true 表示计入
const addLine = (totals, seen, line, day) => {
  if (!line.includes('"usage"')) return false
  let d
  try { d = JSON.parse(line) } catch { return false }
  const msg = d && d.message
  const u = msg && msg.usage
  if (!u || !d.timestamp) return false
  const ts = new Date(d.timestamp)
  if (isNaN(ts) || localDate(ts) !== day) return false
  if (msg.id && d.requestId) {
    const key = `${msg.id}:${d.requestId}`
    if (seen.has(key)) return false
    seen.add(key)
  }
  const n = v => (Number.isFinite(v) ? v : 0)
  const row = { input: n(u.input_tokens), output: n(u.output_tokens), cacheCreate: n(u.cache_creation_input_tokens), cacheRead: n(u.cache_read_input_tokens) }
  const sum = row.input + row.output + row.cacheCreate + row.cacheRead
  const model = msg.model || 'unknown'
  const m = (totals.byModel[model] = totals.byModel[model] || { input: 0, output: 0, cacheCreate: 0, cacheRead: 0, total: 0 })
  for (const k of Object.keys(row)) { totals[k] += row[k]; m[k] += row[k] }
  totals.total += sum
  m.total += sum
  return true
}

const todayUsage = async (now = new Date(), dirs = projectDirs()) => {
  const day = localDate(now)
  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const totals = emptyTotals()
  const seen = new Set()
  for (const dir of dirs) {
    for (const file of listJsonl(dir)) {
      let st
      try { st = fs.statSync(file) } catch { continue }
      if (st.mtimeMs < dayStart) continue // 今天没写过的文件不可能有今天的消息
      // 逐行流式读：单个会话文件可能几百 MB，整读会超字符串上限
      const rl = readline.createInterface({ input: fs.createReadStream(file, { encoding: 'utf8' }), crlfDelay: Infinity })
      try {
        for await (const line of rl) addLine(totals, seen, line, day)
      } catch { /* 读到一半文件被轮转等：跳过该文件剩余部分 */ }
    }
  }
  return totals
}

const fmt = n => (n >= 1e9 ? (n / 1e9).toFixed(2) + 'B' : n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'K' : String(n))

module.exports = { todayUsage, addLine, emptyTotals, localDate, fmt }
