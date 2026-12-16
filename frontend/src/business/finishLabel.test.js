import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cardHtml, finishGroups, finishQuery, finishRequestId, packPlan } from './finishLabel.js'

test('手机识别工单、外箱和录入的单号，电脑固定当前入库单', () => {
  assert.deepEqual(finishQuery('0@GD-2026-12-0002@1007'), { q: 'GD-2026-12-0002', line: 7 })
  assert.deepEqual(finishQuery('0|GD-10|1001'), { q: 'GD-10', line: 1 })
  assert.deepEqual(finishQuery(' FG1:0001:25 '), { q: 'FG1:0001:25' })
  assert.deepEqual(finishQuery(' S031 '), { q: 'S031' })
  assert.deepEqual(finishQuery('FI-2', 'FI-1'), { receipt: 'FI-1' })
})

test('装箱总数守恒，尾箱用实际数量，整除不多打一张', () => {
  assert.deepEqual(packPlan('40', '25', 40), { full: 1, tail: 15, count: 2 })
  assert.deepEqual(packPlan(630, 50, 700), { full: 12, tail: 30, count: 13 })
  assert.deepEqual(packPlan(5, 25, 10), { full: 0, tail: 5, count: 1 })
  assert.deepEqual(packPlan(2500, 25, 2500), { full: 100, tail: 0, count: 100 })
  assert.match(packPlan(2501, 25, 2501).error, /100/)
  for (let q = 1; q < 1000; q++) {
    const { full, tail, count } = packPlan(q, 25, q)
    assert.equal(full * 25 + tail, q)
    assert.equal(count, Math.ceil(q / 25))
  }
})

test('缺少可打量、超量、非整数、零或负数不可发起打印', () => {
  for (const invalid of ['', 0, -1, 2.5, '1e2', '1000000000']) {
    assert.ok(packPlan(1, invalid, 50).error)
    assert.ok(packPlan(invalid, 10, 50).error)
  }
  for (const available of [undefined, 'NaN', 49, 49.9, 0]) assert.ok(packPlan(50, 25, available).error)
})

test('按打码单分组，单箱补打沿用原箱码', () => {
  const groups = finishGroups([
    { 单据编号: 'A', 箱码: 'A1' }, { 单据编号: 'B', 箱码: 'B1' }, { 单据编号: 'A', 箱码: 'A2' },
  ])
  assert.deepEqual(groups.map(g => g.boxes.map(x => x.箱码)), [['A1', 'A2'], ['B1']])
  const id = finishRequestId()
  assert.match(id, /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/)
  assert.notEqual(finishRequestId(), id)
})

test('三种纸型均按一箱一页输出，只接受同纸型的服务端 PNG', () => {
  const small = { 纸宽: 70, 纸高: 50, 成品卡图: 'data:image/png;base64,AA==' }
  const large = { ...small, 纸宽: 75, 纸高: 100 }
  const html = cardHtml([small, small])
  assert.match(html, /size:70mm 50mm/)
  assert.match(cardHtml([{ ...large, 纸宽: 100, 纸高: 75 }]), /size:100mm 75mm/)
  assert.match(cardHtml([large]), /size:75mm 100mm/)
  assert.equal(html.match(/<img /g).length, 2)
  assert.match(html, /break-before:page/)
  assert.doesNotMatch(html, /break-after/)
  for (const data of [[], [small, large], [{ ...large, 纸宽: 0 }], [{ ...small, 成品卡图: '" onload="x' }]]) {
    assert.throws(() => cardHtml(data))
  }
})
