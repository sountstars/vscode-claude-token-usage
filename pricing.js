// Anthropic 官方 API 单价（美元 / 百万 token）与上下文窗口，2026-10 价目。
// 缓存写入按 5 分钟 TTL 1.25× 输入、1 小时 TTL 2× 输入计；缓存读取各模型不同，单列。
// 走中转 / Bedrock / Vertex 的价格不同，用设置 claudeTokenUsage.prices 覆盖。
const M = 1e6

const PRICES = {
  'claude-fable-5-1': { input: 10, output: 50, cacheRead: 0.25, context: 1e6 },
  'claude-mythos-5-1': { input: 10, output: 50, cacheRead: 0.25, context: 1e6 },
  'claude-fable-5': { input: 10, output: 50, cacheRead: 1, context: 1e6 },
  'claude-mythos-5': { input: 10, output: 50, cacheRead: 1, context: 1e6 },
  'claude-opus-5-5': { input: 4, output: 20, cacheRead: 0.2, context: 1e6 },
  'claude-opus-5': { input: 5, output: 25, cacheRead: 0.5, context: 1e6 },
  'claude-opus-4-8': { input: 5, output: 25, cacheRead: 0.5, context: 1e6 },
  'claude-opus-4-7': { input: 5, output: 25, cacheRead: 0.5, context: 1e6 },
  'claude-opus-4-6': { input: 5, output: 25, cacheRead: 0.5, context: 1e6 },
  'claude-sonnet-5-5': { input: 2, output: 10, cacheRead: 0.2, context: 1e6 },
  'claude-sonnet-5': { input: 2, output: 10, cacheRead: 0.2, context: 1e6 },
  'claude-sonnet-4-6': { input: 3, output: 15, cacheRead: 0.3, context: 1e6 },
  // Haiku 5.5 按单次请求的提示长度分档：≤100K 一档，>100K 另一档
  'claude-haiku-5-5': { input: 0.1, output: 0.5, cacheRead: 0.01, context: 1e6, over100k: { input: 0.5, output: 2.5, cacheRead: 0.05 } },
  'claude-haiku-4-5': { input: 1, output: 5, cacheRead: 0.1, context: 2e5 },
}

// 日志里的模型名可能带日期后缀或 [1m] 之类的标记，先归一
const normalizeModel = model =>
  String(model || '')
    .toLowerCase()
    .replace(/\[.*?\]$/, '')
    .replace(/-\d{8}$/, '')
    .replace(/^(anthropic\.|us\.anthropic\.|eu\.anthropic\.)/, '')

// overrides：{ "<模型名或前缀>": { input, output, cacheWrite?, cacheRead } }，优先于内置价目
const priceOf = (model, overrides = {}) => {
  const id = normalizeModel(model)
  const keys = Object.keys(overrides || {})
  const exact = keys.find(k => k.toLowerCase() === id)
  const prefix = keys.filter(k => id.startsWith(k.toLowerCase())).sort((a, b) => b.length - a.length)[0]
  const custom = overrides[exact || prefix]
  if (custom && Number.isFinite(custom.input) && Number.isFinite(custom.output)) return { cacheRead: custom.input * 0.1, ...custom }
  return PRICES[id] || null
}

// 单条记录的费用；无价格返回 null。fast 模式按官方 2 倍价计
const costOf = (e, overrides) => {
  const base = priceOf(e.model, overrides)
  if (!base) return null
  const prompt = e.input + e.cacheCreate + e.cacheRead
  const p = base.over100k && prompt > 100000 ? { ...base, ...base.over100k } : base
  const write5m = Number.isFinite(p.cacheWrite) ? p.cacheWrite : p.input * 1.25
  const write1h = Number.isFinite(p.cacheWrite) ? p.cacheWrite : p.input * 2
  const cache1h = Math.min(e.cacheCreate1h || 0, e.cacheCreate)
  // shortcut: fast 模式把四类 token 都按 2 倍计，官方只公布了输入输出的倍数；拿到缓存价后再细分
  const speed = e.speed === 'fast' ? 2 : 1
  return (
    speed *
    (e.input * p.input + e.output * p.output + (e.cacheCreate - cache1h) * write5m + cache1h * write1h + e.cacheRead * p.cacheRead) /
    M
  )
}

// 上下文窗口：价目里有就用；没有时默认 200K，实际用量已超过就按 1M 算
const contextWindowOf = (model, used = 0, overrides) => {
  const p = priceOf(model, overrides)
  const w = (p && p.context) || 2e5
  return used > w ? 1e6 : w
}

module.exports = { PRICES, priceOf, costOf, contextWindowOf, normalizeModel }
