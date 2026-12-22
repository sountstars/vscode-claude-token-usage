// 统计 Claude Code token 用量，口径同 ccusage：取 assistant 消息的 usage，message.id + requestId 去重
const fs = require('fs')
const os = require('os')
const path = require('path')
const readline = require('readline')

const HOUR = 3600 * 1000
const BLOCK_MS = 5 * HOUR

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

const num = v => (Number.isFinite(v) ? v : 0)

// 解析一行；不是带 usage 的消息返回 null
const parseLine = line => {
  if (!line.includes('"usage"')) return null
  let d
  try { d = JSON.parse(line) } catch { return null }
  const msg = d && d.message
  const u = msg && msg.usage
  if (!u || !d.timestamp) return null
  const ts = Date.parse(d.timestamp)
  if (isNaN(ts)) return null
  return {
    key: msg.id && d.requestId ? `${msg.id}:${d.requestId}` : null,
    ts,
    model: msg.model || 'unknown',
    input: num(u.input_tokens),
    output: num(u.output_tokens),
    cacheCreate: num(u.cache_creation_input_tokens),
    cacheRead: num(u.cache_read_input_tokens),
  }
}

// 读出 [fromMs, toMs) 内的全部用量记录（已去重、按时间升序）
const collect = async (fromMs, toMs, dirs = projectDirs()) => {
  const seen = new Set()
  const out = []
  for (const dir of dirs) {
    for (const file of listJsonl(dir)) {
      let st
      try { st = fs.statSync(file) } catch { continue }
      if (st.mtimeMs < fromMs) continue // 区间开始后没写过的文件不可能有区间内的消息
      // 逐行流式读：单个会话文件可能几百 MB，整读会超字符串上限
      const rl = readline.createInterface({ input: fs.createReadStream(file, { encoding: 'utf8' }), crlfDelay: Infinity })
      try {
        for await (const line of rl) {
          const e = parseLine(line)
          if (!e || e.ts < fromMs || e.ts >= toMs) continue
          if (e.key) {
            if (seen.has(e.key)) continue
            seen.add(e.key)
          }
          out.push(e)
        }
      } catch { /* 读到一半文件被轮转等：跳过该文件剩余部分 */ }
    }
  }
  return out.sort((a, b) => a.ts - b.ts)
}

const sum = entries => {
  const t = { input: 0, output: 0, cacheCreate: 0, cacheRead: 0, total: 0, byModel: {} }
  for (const e of entries) {
    const m = (t.byModel[e.model] = t.byModel[e.model] || { input: 0, output: 0, cacheCreate: 0, cacheRead: 0, total: 0 })
    const s = e.input + e.output + e.cacheCreate + e.cacheRead
    for (const k of ['input', 'output', 'cacheCreate', 'cacheRead']) { t[k] += e[k]; m[k] += e[k] }
    t.total += s
    m.total += s
  }
  return t
}

// 5 小时窗口，规则同 ccusage blocks：窗口从首条消息所在整点开始，满 5 小时或空档超过 5 小时就开新窗口
const activeBlock = (entries, now) => {
  let start = null
  let last = null
  let list = []
  for (const e of entries) {
    if (start === null || e.ts >= start + BLOCK_MS || e.ts - last > BLOCK_MS) {
      const d = new Date(e.ts)
      d.setMinutes(0, 0, 0)
      start = d.getTime()
      list = []
    }
    list.push(e)
    last = e.ts
  }
  if (start === null || now >= start + BLOCK_MS || now - last > BLOCK_MS) return null
  return { start, end: start + BLOCK_MS, entries: list }
}

const startOfDay = (now, daysAgo = 0) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo).getTime()

// 一次读取，同时算出四种统计
const allUsage = async (now = new Date(), dirs = projectDirs()) => {
  const nowMs = now.getTime()
  const ranges = {
    today: startOfDay(now),
    week: startOfDay(now, 6),
    month: new Date(now.getFullYear(), now.getMonth(), 1).getTime(),
  }
  const blockFrom = nowMs - 2 * BLOCK_MS // 活动窗口的起点最多在 5 小时前，多读一段用来判断窗口边界
  const entries = await collect(Math.min(ranges.month, ranges.week, blockFrom), nowMs + 1, dirs)
  const since = from => sum(entries.filter(e => e.ts >= from))
  const block = activeBlock(entries.filter(e => e.ts >= blockFrom), nowMs)
  return {
    today: since(ranges.today),
    week: since(ranges.week),
    month: since(ranges.month),
    block: block ? { ...sum(block.entries), start: block.start, end: block.end } : null,
  }
}

const todayUsage = async (now = new Date(), dirs = projectDirs()) => (await allUsage(now, dirs)).today

const fmt = n => (n >= 1e9 ? (n / 1e9).toFixed(2) + 'B' : n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'K' : String(n))

const fmtDuration = ms => {
  const min = Math.max(0, Math.round(ms / 60000))
  return min >= 60 ? `${Math.floor(min / 60)}h${String(min % 60).padStart(2, '0')}m` : `${min}m`
}

module.exports = { allUsage, todayUsage, activeBlock, collect, sum, fmt, fmtDuration }
