// 统计 Claude Code token 用量，口径同 ccusage：取 assistant 消息的 usage，message.id + requestId 去重
const fs = require('fs')
const os = require('os')
const path = require('path')
const { costOf, contextWindowOf } = require('./pricing')

const MIN = 60 * 1000
const HOUR = 60 * MIN
const DAY = 24 * HOUR
const BLOCK_MS = 5 * HOUR
const TOKEN_KEYS = ['input', 'output', 'cacheCreate', 'cacheRead']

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

// 解析一行；不是带 usage 的消息返回 null。file 用来在日志缺字段时兜底会话 id 和项目名
const parseLine = (line, file = '') => {
  if (!line.includes('"usage"')) return null
  let d
  try { d = JSON.parse(line) } catch { return null }
  const msg = d && d.message
  const u = msg && msg.usage
  if (!u || !d.timestamp) return null
  const ts = Date.parse(d.timestamp)
  if (isNaN(ts)) return null
  return {
    // requestId 为空时（经网关 / 中转，响应头里没有 request-id）只按 message.id 去重：
    // Claude Code 会把一条回复按内容块拆成多行、每行带同一份 usage，逐行累加会多算一倍多（ccusage 在这种情况下就会多算）
    key: msg.id ? `${msg.id}:${d.requestId || ''}` : null,
    ts,
    model: msg.model || 'unknown',
    sessionId: d.sessionId || path.basename(file, '.jsonl'),
    project: d.cwd ? path.basename(d.cwd) : path.basename(path.dirname(file)),
    input: num(u.input_tokens),
    output: num(u.output_tokens),
    cacheCreate: num(u.cache_creation_input_tokens),
    cacheCreate1h: num(u.cache_creation && u.cache_creation.ephemeral_1h_input_tokens),
    cacheRead: num(u.cache_read_input_tokens),
    speed: u.speed || 'standard',
  }
}

// 会话日志只追加不改写：按文件缓存已解析的记录和读到的字节位置，下次只读新增部分
const fileCache = new Map() // file -> { offset, entries }

const readEntries = (file, size) =>
  new Promise(resolve => {
    let c = fileCache.get(file)
    if (!c || size < c.offset) c = { offset: 0, entries: [] } // 文件变短：被重写过，从头读
    fileCache.set(file, c)
    if (size === c.offset && !c.tail) return resolve(c.entries)
    // 按字节流式切行：单个会话文件可能几百 MB，整读会超字符串上限；末尾没换行的部分不进缓存，下次重读
    let pending = Buffer.alloc(0)
    let pos = c.offset
    const stream = fs.createReadStream(file, { start: c.offset })
    stream.on('data', chunk => {
      const buf = pending.length ? Buffer.concat([pending, chunk]) : chunk
      let start = 0
      let nl
      while ((nl = buf.indexOf(10, start)) !== -1) {
        const e = parseLine(buf.toString('utf8', start, nl), file)
        if (e) c.entries.push(e)
        start = nl + 1
      }
      pos += start
      pending = buf.subarray(start)
    })
    const done = () => {
      c.offset = pos
      c.tail = pending.length ? parseLine(pending.toString('utf8'), file) : null // 写完但没换行的最后一行
      resolve(c.tail ? c.entries.concat(c.tail) : c.entries)
    }
    stream.on('end', done)
    stream.on('error', done) // 读到一半文件被轮转等：保留已读部分
  })

// 读出 [fromMs, toMs) 内的全部用量记录（已去重、按时间升序）
const collect = async (fromMs, toMs, dirs = projectDirs()) => {
  const seen = new Set()
  const out = []
  for (const dir of dirs) {
    for (const file of listJsonl(dir)) {
      let st
      try { st = fs.statSync(file) } catch { continue }
      if (st.mtimeMs < fromMs) continue // 区间开始后没写过的文件不可能有区间内的消息
      for (const e of await readEntries(file, st.size)) {
        if (e.ts < fromMs || e.ts >= toMs) continue
        if (e.key) {
          if (seen.has(e.key)) continue
          seen.add(e.key)
        }
        out.push(e)
      }
    }
  }
  return out.sort((a, b) => a.ts - b.ts)
}

const emptyBucket = () => ({ input: 0, output: 0, cacheCreate: 0, cacheRead: 0, total: 0, cost: 0, unpriced: 0 })

const addTo = (b, e, cost) => {
  for (const k of TOKEN_KEYS) b[k] += e[k]
  const s = e.input + e.output + e.cacheCreate + e.cacheRead
  b.total += s
  if (cost === null) b.unpriced += s
  else b.cost += cost
}

// 汇总；prices 为用户覆盖的单价。unpriced 是没有单价、没算进 cost 的 token 数
const sum = (entries, prices) => {
  const t = { ...emptyBucket(), byModel: {} }
  for (const e of entries) {
    const cost = costOf(e, prices)
    addTo(t, e, cost)
    addTo((t.byModel[e.model] = t.byModel[e.model] || emptyBucket()), e, cost)
  }
  return t
}

// 5 小时窗口，规则同 ccusage blocks：窗口从首条消息所在整点开始，满 5 小时或空档超过 5 小时就开新窗口
const blocksOf = entries => {
  const blocks = []
  let cur = null
  for (const e of entries) {
    if (!cur || e.ts >= cur.start + BLOCK_MS || e.ts - cur.last > BLOCK_MS) {
      const d = new Date(e.ts)
      d.setMinutes(0, 0, 0)
      cur = { start: d.getTime(), end: d.getTime() + BLOCK_MS, first: e.ts, last: e.ts, entries: [] }
      blocks.push(cur)
    }
    cur.entries.push(e)
    cur.last = e.ts
  }
  return blocks
}

const isActive = (b, now) => !!b && now < b.end && now - b.last <= BLOCK_MS

const activeBlock = (entries, now) => {
  const blocks = blocksOf(entries)
  const last = blocks[blocks.length - 1]
  return isActive(last, now) ? last : null
}

// 燃烧速度按首条到末条消息的时长算（同 ccusage），不足 1 分钟不给速度
const burnOf = (block, total, now) => {
  const minutes = (block.last - block.first) / MIN
  if (minutes < 1) return { perMinute: null, projected: null }
  const perMinute = total / minutes
  return { perMinute, projected: Math.round(total + perMinute * Math.max(0, (block.end - now) / MIN)) }
}

const startOfDay = (now, daysAgo = 0) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo).getTime()
const localDate = ms => {
  const d = new Date(ms)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// 最近活跃的会话：模型、用量、上下文占用（最后一条消息的输入 + 缓存 = 当时上下文大小）
const sessionOf = (entries, prices) => {
  const lastEntry = entries[entries.length - 1]
  if (!lastEntry) return null
  const list = entries.filter(e => e.sessionId === lastEntry.sessionId)
  const context = lastEntry.input + lastEntry.cacheCreate + lastEntry.cacheRead
  const window = contextWindowOf(lastEntry.model, context, prices)
  return {
    id: lastEntry.sessionId,
    project: lastEntry.project,
    model: lastEntry.model,
    last: lastEntry.ts,
    context,
    contextWindow: window,
    contextPct: context / window,
    ...sum(list, prices),
  }
}

/**
 * 一次读取，算出状态栏要的全部统计。
 * opts.prices：单价覆盖；opts.blockLimit：'max'（历史最高窗口）/ 'off' / 数字
 */
const allUsage = async (now = new Date(), dirs = projectDirs(), opts = {}) => {
  const nowMs = now.getTime()
  const from = Math.min(new Date(now.getFullYear(), now.getMonth(), 1).getTime(), startOfDay(now, 29))
  const entries = await collect(from, nowMs + 1, dirs)
  const since = ms => sum(entries.filter(e => e.ts >= ms), opts.prices)
  const blocks = blocksOf(entries)
  const lastBlock = blocks[blocks.length - 1]
  const active = isActive(lastBlock, nowMs) ? lastBlock : null

  let block = null
  if (active) {
    const t = sum(active.entries, opts.prices)
    const done = blocks.filter(b => b !== active)
    const custom = Number(opts.blockLimit)
    const limitSource = opts.blockLimit === 'off' ? null : Number.isFinite(custom) && custom > 0 ? 'custom' : done.length ? 'max' : null
    const limit = limitSource === 'custom' ? custom : limitSource === 'max' ? Math.max(...done.map(b => sum(b.entries).total)) : null
    block = { ...t, start: active.start, end: active.end, limit, limitSource, pct: limit ? t.total / limit : null, ...burnOf(active, t.total, nowMs) }
    block.projectedPct = limit && block.projected ? block.projected / limit : null
  }

  return {
    today: since(startOfDay(now)),
    week: since(startOfDay(now, 6)),
    month: since(new Date(now.getFullYear(), now.getMonth(), 1).getTime()),
    block,
    session: sessionOf(entries, opts.prices),
  }
}

const todayUsage = async (now = new Date(), dirs = projectDirs(), opts) => (await allUsage(now, dirs, opts)).today

// 仪表盘：近 days 天按天 / 模型 / 项目 / 会话汇总
const dashboardData = async (now = new Date(), days = 30, dirs = projectDirs(), opts = {}) => {
  const from = startOfDay(now, days - 1)
  const entries = await collect(from, now.getTime() + 1, dirs)
  const group = (keyOf) => {
    const m = new Map()
    for (const e of entries) {
      const k = keyOf(e)
      if (!m.has(k)) m.set(k, [])
      m.get(k).push(e)
    }
    return m
  }
  const daily = []
  const byDay = group(e => localDate(e.ts))
  for (let i = days - 1; i >= 0; i--) {
    const date = localDate(startOfDay(now, i))
    const t = sum(byDay.get(date) || [], opts.prices)
    daily.push({ date, ...t, byModel: undefined })
  }
  const total = sum(entries, opts.prices)
  const projects = [...group(e => e.project)].map(([name, list]) => ({
    name,
    sessions: new Set(list.map(e => e.sessionId)).size,
    ...sum(list, opts.prices),
    byModel: undefined,
  })).sort((a, b) => b.total - a.total)
  const sessions = [...group(e => e.sessionId)].map(([id, list]) => {
    const t = sum(list, opts.prices)
    const model = Object.entries(t.byModel).sort((a, b) => b[1].total - a[1].total)[0][0]
    return { id, project: list[0].project, model, start: list[0].ts, last: list[list.length - 1].ts, ...t, byModel: undefined }
  }).filter(s => s.total > 0).sort((a, b) => b.last - a.last) // 去掉 <synthetic> 之类 0 用量的会话
  const models = Object.entries(total.byModel).map(([name, t]) => ({ name, ...t })).filter(m => m.total > 0).sort((a, b) => b.total - a.total)
  const promptTokens = total.input + total.cacheCreate + total.cacheRead
  return {
    generatedAt: now.getTime(),
    days,
    total: { ...total, byModel: undefined },
    cacheHitRate: promptTokens ? total.cacheRead / promptTokens : null,
    daily,
    models,
    projects,
    sessions: sessions.slice(0, 20),
  }
}

const fmt = n => (n >= 1e9 ? (n / 1e9).toFixed(2) + 'B' : n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'K' : String(Math.round(n)))
const fmtCost = n => (n >= 100 ? '$' + n.toFixed(0) : '$' + n.toFixed(2))

const fmtDuration = ms => {
  const min = Math.max(0, Math.round(ms / 60000))
  return min >= 60 ? `${Math.floor(min / 60)}h${String(min % 60).padStart(2, '0')}m` : `${min}m`
}

module.exports = { allUsage, todayUsage, dashboardData, activeBlock, blocksOf, burnOf, collect, sum, fmt, fmtCost, fmtDuration, localDate, DAY }
