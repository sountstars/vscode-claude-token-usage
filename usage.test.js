// 自测：node usage.test.js
const assert = require('assert')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { todayUsage, allUsage, dashboardData, activeBlock, blocksOf, burnOf, sum, fmt, fmtCost, fmtDuration } = require('./usage')
const { costOf, priceOf, contextWindowOf, normalizeModel } = require('./pricing')

const line = (ts, id, req, usage, model = 'm1', extra = {}) => JSON.stringify({ type: 'assistant', timestamp: ts, requestId: req, ...extra, message: { id, model, usage } })
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`)

;(async () => {
  // ── 单价 ──
  assert.strictEqual(normalizeModel('claude-opus-5-5-20260401'), 'claude-opus-5-5')
  assert.strictEqual(normalizeModel('claude-fable-5-1[1m]'), 'claude-fable-5-1')
  const e = (o = {}) => ({ model: 'claude-opus-5-5', input: 0, output: 0, cacheCreate: 0, cacheCreate1h: 0, cacheRead: 0, ...o })
  near(costOf(e({ input: 1e6, output: 1e6 })), 4 + 20)
  near(costOf(e({ cacheCreate: 1e6 })), 4 * 1.25) // 5 分钟缓存
  near(costOf(e({ cacheCreate: 1e6, cacheCreate1h: 1e6 })), 4 * 2) // 1 小时缓存
  near(costOf(e({ cacheRead: 1e6 })), 0.2)
  near(costOf(e({ output: 1e6, speed: 'fast' })), 40)
  near(costOf(e({ model: 'claude-haiku-5-5', input: 50000, output: 1e6 })), 0.005 + 0.5) // ≤100K 档
  near(costOf(e({ model: 'claude-haiku-5-5', input: 200000, output: 1e6 })), 0.1 + 2.5) // >100K 档
  assert.strictEqual(costOf(e({ model: 'relay-model-x', input: 1e6 })), null)
  near(costOf(e({ model: 'relay-model-x', input: 1e6, cacheRead: 1e6 }), { 'relay-model': { input: 2, output: 8 } }), 2 + 0.2) // 前缀覆盖，缓存读默认 0.1 倍
  assert.strictEqual(priceOf('claude-opus-5-5', { 'claude-opus-5-5': { input: 1, output: 2 } }).input, 1) // 覆盖优先于内置
  assert.strictEqual(contextWindowOf('claude-haiku-4-5', 1000), 2e5)
  assert.strictEqual(contextWindowOf('unknown-model', 300000), 1e6) // 实际已超 200K，按 1M

  // ── 读取、去重、日/周/月 ──
  const now = new Date(2026, 11, 22, 15, 0, 0)
  const today = new Date(2026, 11, 22, 9, 0, 0).toISOString()
  const yesterday = new Date(2026, 11, 21, 23, 0, 0).toISOString()
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ctu-'))
  const proj = path.join(dir, 'p1')
  fs.mkdirSync(proj)
  const u = { input_tokens: 1, output_tokens: 10, cache_creation_input_tokens: 100, cache_read_input_tokens: 1000 }
  fs.writeFileSync(
    path.join(proj, 'a.jsonl'),
    [
      line(today, 'msg1', 'req1', u, 'm1', { sessionId: 's1', cwd: '/x/repoA' }),
      line(today, 'msg1', 'req1', u, 'm1', { sessionId: 's1', cwd: '/x/repoA' }), // 重复：应去重
      line(today, 'msg2', 'req2', u, 'm2', { sessionId: 's1', cwd: '/x/repoA' }),
      line(yesterday, 'msg3', 'req3', u, 'm1', { sessionId: 's0', cwd: '/x/repoB' }), // 昨天：今日不计
      '{坏行',
      JSON.stringify({ type: 'user', timestamp: today, message: { content: 'hi' } }),
    ].join('\n')
  )
  const todaySec = new Date(2026, 11, 22, 10).getTime() / 1000
  fs.utimesSync(path.join(proj, 'a.jsonl'), todaySec, todaySec)
  const t = await todayUsage(now, [dir])
  assert.strictEqual(t.total, 2222)
  assert.strictEqual(t.output, 20)
  assert.deepStrictEqual(Object.keys(t.byModel).sort(), ['m1', 'm2'])
  assert.strictEqual(t.byModel.m1.total, 1111)
  assert.strictEqual(t.unpriced, 2222) // m1/m2 没有单价

  // 文件 mtime 早于最早统计区间：整文件跳过
  const old = new Date(2026, 10, 1).getTime() / 1000
  fs.utimesSync(path.join(proj, 'a.jsonl'), old, old)
  assert.strictEqual((await todayUsage(now, [dir])).total, 0)
  fs.utimesSync(path.join(proj, 'a.jsonl'), todaySec, todaySec)

  const proj2 = path.join(dir, 'p2')
  fs.mkdirSync(proj2)
  fs.writeFileSync(path.join(proj2, 'b.jsonl'), [line(new Date(2026, 11, 1, 9).toISOString(), 'msg9', 'req9', u), line(today, 'msg1', 'req1', u)].join('\n'))
  fs.utimesSync(path.join(proj2, 'b.jsonl'), todaySec, todaySec)
  const all = await allUsage(now, [dir])
  assert.strictEqual(all.month.total, 4444) // msg1 跨文件重复只算一次
  assert.strictEqual(all.week.total, 3333)
  assert.strictEqual(all.today.total, 2222)

  // 增量读取：追加一整行 + 半行，只计整行；补完半行后再计
  const extra = line(today, 'msg5', 'req5', u, 'm1', { sessionId: 's1', cwd: '/x/repoA' })
  fs.appendFileSync(path.join(proj2, 'b.jsonl'), '\n' + extra + '\n' + extra.replace('msg5', 'msg6').slice(0, 40))
  fs.utimesSync(path.join(proj2, 'b.jsonl'), todaySec, todaySec)
  assert.strictEqual((await todayUsage(now, [dir])).total, 3333)
  fs.appendFileSync(path.join(proj2, 'b.jsonl'), extra.replace('msg5', 'msg6').slice(40) + '\n')
  fs.utimesSync(path.join(proj2, 'b.jsonl'), todaySec, todaySec)
  assert.strictEqual((await todayUsage(now, [dir])).total, 4444)
  fs.writeFileSync(path.join(proj2, 'b.jsonl'), [line(new Date(2026, 11, 1, 9).toISOString(), 'msg9', 'req9', u), line(today, 'msg1', 'req1', u)].join('\n') + '\n') // 恢复（变短：从头重读）
  fs.utimesSync(path.join(proj2, 'b.jsonl'), todaySec, todaySec)

  // 会话：取最后一条消息所在会话；上下文 = 最后一条的输入 + 缓存
  assert.strictEqual(all.session.id, 's1')
  assert.strictEqual(all.session.project, 'repoA')
  assert.strictEqual(all.session.context, 1101)
  assert.strictEqual(all.session.total, 2222)

  // requestId 为空：同一条回复拆成多行、每行同一份 usage，只能按 message.id 算一次
  const nr = fs.mkdtempSync(path.join(os.tmpdir(), 'ctu-nr-'))
  fs.mkdirSync(path.join(nr, 'p'))
  const noReq = (id, ts) => JSON.stringify({ type: 'assistant', timestamp: ts, message: { id, model: 'm1', usage: u } })
  fs.writeFileSync(path.join(nr, 'p', 'x.jsonl'), [noReq('mA', today), noReq('mA', today), noReq('mA', today), noReq('mB', today)].join('\n'))
  fs.utimesSync(path.join(nr, 'p', 'x.jsonl'), todaySec, todaySec)
  assert.strictEqual((await todayUsage(now, [nr])).total, 2222)
  fs.rmSync(nr, { recursive: true, force: true })

  // ── 5 小时窗口 ──
  const at = (h, m = 0) => new Date(2026, 11, 22, h, m).getTime()
  const en = (ts, n = 1) => ({ ts, input: n, output: 0, cacheCreate: 0, cacheRead: 0, model: 'm' })
  const es = [en(at(1, 20)), en(at(3)), en(at(6, 10), 10), en(at(7), 20)]
  const b = activeBlock(es, at(8))
  assert.strictEqual(b.start, at(6)) // 01:20 开的窗口 06:00 到期，06:10 那条开新窗口，从 06:00 算
  assert.strictEqual(sum(b.entries).total, 30)
  assert.strictEqual(activeBlock(es, at(11, 30)), null)
  assert.strictEqual(activeBlock([en(at(1)), en(at(7))], at(7, 30)).start, at(7)) // 空档超 5 小时
  assert.strictEqual(blocksOf(es).length, 2)

  // 燃烧速度：30 tokens / 50 分钟，剩 3 小时 → 预计 30 + 0.6×180
  const burn = burnOf(b, 30, at(8))
  near(burn.perMinute, 0.6)
  assert.strictEqual(burn.projected, 30 + Math.round(0.6 * 180))
  assert.strictEqual(burnOf({ first: at(6), last: at(6), end: at(11) }, 5, at(6)).perMinute, null) // 不足 1 分钟

  // 上限：max 取已结束窗口的最高值；数字为自定义；off 关闭
  const bdir = fs.mkdtempSync(path.join(os.tmpdir(), 'ctu-b-'))
  fs.mkdirSync(path.join(bdir, 'p'))
  const big = { input_tokens: 0, output_tokens: 100, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 }
  const small = { ...big, output_tokens: 40 }
  fs.writeFileSync(path.join(bdir, 'p', 'c.jsonl'), [
    line(new Date(2026, 11, 21, 9).toISOString(), 'x1', 'r1', big),
    line(new Date(2026, 11, 22, 13).toISOString(), 'x2', 'r2', small),
    line(new Date(2026, 11, 22, 14).toISOString(), 'x3', 'r3', small),
  ].join('\n'))
  fs.utimesSync(path.join(bdir, 'p', 'c.jsonl'), todaySec + 5 * 3600, todaySec + 5 * 3600)
  const bm = (await allUsage(now, [bdir])).block
  assert.strictEqual(bm.limit, 100)
  near(bm.pct, 0.8)
  assert.strictEqual((await allUsage(now, [bdir], { blockLimit: 'off' })).block.limit, null)
  assert.strictEqual((await allUsage(now, [bdir], { blockLimit: 400 })).block.pct, 0.2)

  // ── 仪表盘 ──
  const dash = await dashboardData(now, 30, [dir])
  assert.strictEqual(dash.daily.length, 30)
  assert.strictEqual(dash.daily[29].date, '2026-12-22')
  assert.strictEqual(dash.daily[29].total, 2222)
  assert.strictEqual(dash.total.total, 4444)
  assert.deepStrictEqual(dash.projects.map(p => p.name), ['repoA', 'p2', 'repoB'])
  assert.strictEqual(dash.sessions[0].id, 's1')
  near(dash.cacheHitRate, 4000 / 4404)

  assert.strictEqual(fmt(308958535), '309.0M')
  assert.strictEqual(fmt(1500), '1.5K')
  assert.strictEqual(fmtCost(3.456), '$3.46')
  assert.strictEqual(fmtDuration(2 * 3600e3 + 5 * 60e3), '2h05m')
  fs.rmSync(dir, { recursive: true, force: true })
  fs.rmSync(bdir, { recursive: true, force: true })
  console.log('ok')
})().catch(e => { console.error(e); process.exit(1) })
