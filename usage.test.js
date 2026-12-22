// 自测：node usage.test.js
const assert = require('assert')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { todayUsage, allUsage, activeBlock, sum, fmt, fmtDuration } = require('./usage')

const line = (ts, id, req, usage, model = 'm1') => JSON.stringify({ type: 'assistant', timestamp: ts, requestId: req, message: { id, model, usage } })

;(async () => {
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
      line(today, 'msg1', 'req1', u),
      line(today, 'msg1', 'req1', u), // 重复：应去重
      line(today, 'msg2', 'req2', u, 'm2'),
      line(yesterday, 'msg3', 'req3', u), // 昨天：不计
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

  // 文件 mtime 早于最早统计区间（本月 1 日）：整文件跳过
  const old = new Date(2026, 10, 20).getTime() / 1000
  fs.utimesSync(path.join(proj, 'a.jsonl'), old, old)
  assert.strictEqual((await todayUsage(now, [dir])).total, 0)
  fs.utimesSync(path.join(proj, 'a.jsonl'), todaySec, todaySec)

  // 5 小时窗口：从首条所在整点开始；满 5 小时或空档超 5 小时换窗口
  const at = (h, m = 0) => new Date(2026, 11, 22, h, m).getTime()
  const e = (ts, n = 1) => ({ ts, input: n, output: 0, cacheCreate: 0, cacheRead: 0, model: 'm' })
  const es = [e(at(1, 20)), e(at(3)), e(at(6, 10), 10), e(at(7), 20)]
  const b = activeBlock(es, at(8))
  assert.strictEqual(b.start, at(6)) // 01:20 开的窗口 06:00 到期，06:10 那条开新窗口，从 06:00 算
  assert.strictEqual(sum(b.entries).total, 30)
  assert.strictEqual(activeBlock(es, at(11, 30)), null) // 06:00+5h 已过
  assert.strictEqual(activeBlock([e(at(1)), e(at(7))], at(7, 30)).start, at(7)) // 空档超 5 小时
  assert.strictEqual(fmtDuration(2 * 3600e3 + 5 * 60e3), '2h05m')

  // allUsage：本月包含 12-01，近 7 天不含
  const proj2 = path.join(dir, 'p2')
  fs.mkdirSync(proj2)
  fs.writeFileSync(path.join(proj2, 'b.jsonl'), [line(new Date(2026, 11, 1, 9).toISOString(), 'msg9', 'req9', u), line(today, 'msg1', 'req1', u)].join('\n'))
  fs.utimesSync(path.join(proj2, 'b.jsonl'), todaySec, todaySec)
  const all = await allUsage(now, [dir])
  // a.jsonl（mtime 12-20）有今天 msg1、msg2 和昨天 msg3；b.jsonl 有 12-01 的 msg9 和重复的 msg1（去重后只算一次）
  assert.strictEqual(all.month.total, 4444)
  assert.strictEqual(all.week.total, 3333)
  assert.strictEqual(all.today.total, 2222)

  assert.strictEqual(fmt(308958535), '309.0M')
  assert.strictEqual(fmt(1500), '1.5K')
  fs.rmSync(dir, { recursive: true, force: true })
  console.log('ok')
})().catch(e => { console.error(e); process.exit(1) })
