/** 运行：cd frontend && node --test src/business/pickSheet.test.js */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  toSheetRows, planRemaining, sheetTotals, buildGeneratePayload, appendWorkOrders,
  prioritizeWorkOrders, saveSheetDraft, resolveAssemblySheet,
} from './pickSheet.js'

function sheet() {
  return {
    工单: { 工单号: 'GD-2026-12-0001', 工单行号: 2, 排产数量: 1000 },
    BOM: { 单据编号: 'AP-1', 版本号: '3' },
    申请版本: 'f56e3bca',
    行: [
      { 行序: 1, 物料编码: 'A', 物料名称: '外壳', 计量单位: '个', 单件用量: 1,
        总需求数量: 1000, 待发数量: 150, 待审核数量: 50, 净已领数量: 300, 剩余数量: 500 },
      { 行序: 2, 物料编码: 'B', 物料名称: '密封圈', 计量单位: '个', 单件用量: 2,
        总需求数量: 2000, 待发数量: 0, 待审核数量: 0, 净已领数量: 0, 剩余数量: 2000 },
      { 行序: 3, 物料编码: 'C', 物料名称: '炭粉', 计量单位: 'kg', 单件用量: 0.01235,
        总需求数量: 12.35, 待发数量: 0, 待审核数量: 0, 净已领数量: 1, 剩余数量: 11.35 },
      { 行序: 4, 物料编码: 'D**TB', 是否半成品: true, 总需求数量: 0, 剩余数量: 0 },
    ],
  }
}

test('工单行排产 1000 件，按 BOM 和当前占用逐项展示，所有申请数量从 0 开始', () => {
  const data = sheet()
  data.行[0].建议数量 = 500
  const rows = toSheetRows(data)
  assert.deepEqual(rows[0], {
    行序: 1, 编码: 'A', 名称: '外壳', 规格: '', 单位: '个', 单件用量: 1,
    总需求: 1000, 请领上限: 1000, 待发: 150, 待审核: 50, 净已领: 300, 剩余: 500, 半成品: false, 请领: 0,
  })
  assert.equal(rows[1].总需求, 2000)
  assert.equal(rows[2].单件用量, 0.01235)
  assert.deepEqual(rows.map((r) => r.请领), [0, 0, 0, 0])
  assert.equal(buildGeneratePayload(rows, data), null)
})

test('只提交明确填写的物料，保留工单行、BOM 与申请版本，不携带成品数量或仓库实发字段', () => {
  const data = sheet()
  const rows = toSheetRows(data)
  rows[1].请领 = 1800
  rows[2].请领 = 1.2345
  assert.deepEqual(sheetTotals(rows), { chosen: 2, overRows: [], invalidRows: [] })
  assert.deepEqual(buildGeneratePayload(rows, data), {
    woNo: 'GD-2026-12-0001', line: 2, BOM单据编号: 'AP-1', BOM版本号: '3', 申请版本: 'f56e3bca',
    行: [{ 物料编码: 'B', 数量: 1800, 行序: 2 }, { 物料编码: 'C', 数量: 1.2345, 行序: 3 }],
  })
})

test('超过单项剩余额度 0.0001 也应拦截整张单，其他物料的剩余不可抵扣', () => {
  const data = sheet()
  const rows = toSheetRows(data)
  rows[0].请领 = 500.0001
  rows[1].请领 = 300
  assert.deepEqual(sheetTotals(rows).overRows, [1])
  assert.equal(buildGeneratePayload(rows, data), null)
  rows[0].请领 = 500
  assert.equal(buildGeneratePayload(rows, data).行.length, 2)
  rows[1].请领 = 4000
  assert.equal(buildGeneratePayload(rows, data), null)
})

test('普通数量只计原计划余额，前道实绩放宽的部分仅在追加时使用', () => {
  const r = { 总需求: 500, 待发: 20, 待审核: 50, 净已领: 420, 剩余: 18 }
  assert.equal(planRemaining(r), 10)
  assert.equal(planRemaining({ ...r, 净已领: 430, 剩余: 8 }), 0)
  assert.equal(planRemaining({ ...r, 净已领: 450, 剩余: 0 }), 0)
  assert.equal(planRemaining({ ...r, 剩余: 9.9 }), 9.9)
  assert.equal(planRemaining({ 总需求: 0.3, 待发: 0.1, 待审核: 0, 净已领: 0, 剩余: 0.209 }), 0.2)
})

test('按接口给出的含超产比例上限请领，已达计划量仍有额度，不能在每批重复放大', () => {
  const data = sheet()
  Object.assign(data.行[0], { 总需求数量: 500, 允许超产比例: 3, 请领上限: 515, 剩余数量: 15 })
  const rows = toSheetRows(data)
  assert.deepEqual([rows[0].总需求, rows[0].请领上限, rows[0].剩余], [500,515,15])
  rows[0].请领 = 15
  assert.deepEqual(buildGeneratePayload(rows, data).行, [{ 物料编码: 'A', 数量: 15, 行序: 1 }])
  rows[0].请领 = 16
  assert.equal(buildGeneratePayload(rows, data), null)
})

test('工单总量已被占满或历史超额，当前可申请量为 0', () => {
  const data = sheet()
  data.行[0].剩余数量 = -2
  data.行[1].剩余数量 = 0
  const rows = toSheetRows(data)
  assert.equal(rows[0].剩余, 0)
  rows[0].请领 = 1
  rows[1].请领 = 1
  assert.deepEqual(sheetTotals(rows).overRows, [1, 2])
  assert.equal(buildGeneratePayload(rows, data), null)
})

test('清空输入、零用量、半成品均不参与提交，也不与其他单位相加', () => {
  const data = sheet()
  const rows = toSheetRows(data)
  rows[0].请领 = null
  rows[1].请领 = ''
  rows[3].请领 = 20
  assert.equal(buildGeneratePayload(rows, data), null)
  rows[2].请领 = 0.0001
  assert.deepEqual(buildGeneratePayload(rows, data).行, [{ 物料编码: 'C', 数量: 0.0001, 行序: 3 }])
})

test('负数、非数值、超出四位小数不能被静默截断、舍弃或提交', () => {
  const data = sheet()
  const rows = toSheetRows(data)
  rows[0].请领 = 1
  for (const bad of [-1, 0.00001, NaN, Infinity, 'xyz']) {
    rows[2].请领 = bad
    assert.deepEqual(sheetTotals(rows).invalidRows, [3])
    assert.equal(buildGeneratePayload(rows, data), null)
  }
})

test('缺少申请版本时拒绝使用旧接口数据，临时工单允许无 BOM 编号', () => {
  const data = sheet()
  data.BOM = { 来源: '临时工单' }
  const rows = toSheetRows(data)
  rows[0].请领 = 1
  assert.equal(buildGeneratePayload(rows, data).BOM单据编号, '')
  delete data.申请版本
  assert.equal(buildGeneratePayload(rows, data), null)
})

test('多扫工单按工单行去重，组装与混料各自排队', () => {
  const first = { woNo: 'GD-01', line: 1 }
  const second = { woNo: 'GD-01', line: 2 }
  const prev = [first]
  const assembly = appendWorkOrders(prev, [first, second, second])
  const mix = appendWorkOrders([], [second, second])
  assert.deepEqual(prev, [first])
  assert.deepEqual(assembly, [first, second])
  assert.deepEqual(mix, [second])
})

test('新一批组装工单优先展示，重扫旧单直接切回，同行去重，不同行分别保留', () => {
  const first = { woNo: 'GD-01', line: 1 }
  const next = { woNo: 'GD-01', line: 2 }
  const other = { woNo: 'GD-02', line: 1 }
  const queue = prioritizeWorkOrders([first], [next, other, next])
  assert.deepEqual(queue, [next, other, first])
  const switched = prioritizeWorkOrders(queue, [{ woNo: 'gd-01', line: 1 }])
  assert.deepEqual(switched, [first, next, other])
  assert.equal(switched[0], first)
})

test('已填数量随工单行切换，不串行；省略行号解析到同一行后不重复；切回时校验版本', () => {
  const data = sheet()
  const active = { woNo: data.工单.工单号, line: 2 }
  const next = { ...active, line: 1 }
  const rows = toSheetRows(data)
  rows[0].请领 = 18
  const queue = prioritizeWorkOrders([active], [next])
  saveSheetDraft(queue, data, rows)
  const second = resolveAssemblySheet(queue, { ...data, 工单: { ...data.工单, 工单行号: 1 } })
  assert.equal(second.rows[0].请领, 0)
  const pending = prioritizeWorkOrders(second.queue, [{ ...active, line: 0 }])
  const back = resolveAssemblySheet(pending, data)
  assert.equal(back.queue.length, 2)
  assert.equal(back.rows[0].请领, 18)
  assert.equal(back.stale, false)
  assert.equal(buildGeneratePayload(back.rows, data).line, 2)
  const updated = resolveAssemblySheet(pending, { ...data, 申请版本: 'v2' })
  assert.equal(updated.stale, true)
  assert.equal(updated.rows[0].请领, 0)
  assert.equal(buildGeneratePayload(updated.rows, data), null)
})

test('申请页只有混料走批量生成，组装逐单提交，明细只读且无仓库操作入口', () => {
  const src = readFileSync(new URL('../views/mobile/MobilePickCreate.vue', import.meta.url), 'utf8')
  assert.match(src, /items: mixQueue\.value\.map\(.*kind: '混料'/)
  assert.match(src, /assemblyQueue\.value\.shift\(\)/)
  assert.deepEqual([...src.matchAll(/request\.post\('([^']+)'/g)].map((m) => m[1]).sort(),
    ['/px/mobilePick/create/batch', '/px/mobilePick/generateBatch'])
  assert.doesNotMatch(src, /prodQty|本批计划数量|router\.push/)
})
