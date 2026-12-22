// 自测：node usage.test.js
const assert = require('assert')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { todayUsage, fmt } = require('./usage')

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

  // 文件 mtime 早于今天：整文件跳过
  const old = new Date(2026, 11, 20).getTime() / 1000
  fs.utimesSync(path.join(proj, 'a.jsonl'), old, old)
  assert.strictEqual((await todayUsage(now, [dir])).total, 0)

  assert.strictEqual(fmt(308958535), '309.0M')
  assert.strictEqual(fmt(1500), '1.5K')
  fs.rmSync(dir, { recursive: true, force: true })
  console.log('ok')
})().catch(e => { console.error(e); process.exit(1) })
