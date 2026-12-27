/** 运行：cd frontend && node --test src/business/pickSheet.test.js */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  toSheetRows, planRemaining, sheetTotals, buildGeneratePayload, appendWorkOrders,
  prioritizeWorkOrders, saveSheetDraft, resolveAssemblySheet, resolveMixLine, mixRequestItem, mixQuantityError, pendingMixLines,
} from './pickSheet.js'
import { en, ja } from '../i18n/workOrderPickTrace.js'
import { productionSettingsEn, productionSettingsJa } from '../i18n/productionSettings.js'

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

test('组装在计划余额内隐藏超产提示，上道折成品提高上限时只按服务端余额提交', () => {
  for (const [incoming, limit] of [[0,330], [200,330], [300,330], [320,352], [340,374]]) {
    const data = sheet()
    data.请领依据 = { 允许超产比例: 10, 上道折成品: incoming, 按上道实绩: incoming > 300 }
    Object.assign(data.行[0], { 总需求数量: 300, 待发数量: 20, 待审核数量: 10, 净已领数量: 70,
      请领上限: limit, 剩余数量: limit - 100 })
    const rows = toSheetRows(data)
    assert.equal(planRemaining(rows[0]), 200)
    rows[0].请领 = limit - 100
    assert.equal(buildGeneratePayload(rows, data).行[0].数量, limit - 100)
    rows[0].请领++
    assert.equal(buildGeneratePayload(rows, data), null)
  }
})

test('混料默认不传数量，调整后仅传成品数，上限随上道折成品数变化，重复开单沿用原单', () => {
  const q = { woNo: 'GD-1', line: 1 }
  const original = { ...q, kind: '混料' }
  assert.deepEqual(mixRequestItem(q), original)
  q.mix = { 排产数量: 300, 小数位数: 0, 允许超产比例: 10, 请领上限: 330, 请领生产数量: 300 }
  assert.deepEqual(mixRequestItem(q), original)
  q.mix.请领生产数量 = 330
  assert.deepEqual(mixRequestItem(q), { ...original, 请领生产数量: 330 })
  q.mix.请领生产数量 = 374
  assert.equal(mixRequestItem(q), null)
  Object.assign(q.mix, { 上道折成品: 340, 按上道实绩: true, 请领上限: 374 })
  assert.deepEqual(mixRequestItem(q), { ...original, 请领生产数量: 374 })
  q.mix.请领生产数量++
  assert.equal(mixRequestItem(q), null)
  q.mix.已开单 = true
  assert.deepEqual(mixRequestItem(q), original)
})

test('混料上限读取中、读取失败、少领或精度无效时均不能悄悄按原计划生成', () => {
  const q = { woNo: 'GD-1', line: 1, mix: { 排产数量: 300, 小数位数: 2, 请领上限: 330, 请领生产数量: 300.12 } }
  assert.equal(mixRequestItem(q).请领生产数量, 300.12)
  assert.equal(mixRequestItem({ ...q, loading: true }), null)
  assert.equal(mixRequestItem({ ...q, error: '加载失败' }), null)
  for (const qty of [null, undefined, NaN, 299.99, 300.123]) {
    q.mix.请领生产数量 = qty
    assert.ok(mixQuantityError(q.mix))
    assert.equal(mixRequestItem(q), null)
  }
})

test('混料不带行号的工单解析后合并重复扫码，保留调整数并按刷新后的上限重验', () => {
  const q = { woNo: 'GD-1', line: 0 }
  const saved = { woNo: 'GD-1', line: 1, mix: { 排产数量: 300, 请领生产数量: 374 } }
  const other = { woNo: 'GD-1', line: 2 }
  const basis = { 工单行号: 1, 排产数量: 300, 小数位数: 0, 请领上限: 330 }
  assert.deepEqual(pendingMixLines([q, other]), [])
  assert.deepEqual(pendingMixLines([q, saved, other]), [q])
  const queue = resolveMixLine([q, saved, other], q, basis)
  assert.deepEqual(queue, [q, other])
  assert.equal(q.line, 1)
  assert.equal(q.mix.请领生产数量, 374)
  assert.equal(mixRequestItem(q), null)
  assert.deepEqual(appendWorkOrders(queue, [{ woNo: 'gd-1', line: 0 }, other]), queue)
})

test('组装和混料只有超出原计划才显示比例和上道实绩，提示支持英日文', () => {
  const src = readFileSync(new URL('../views/mobile/MobilePickCreate.vue', import.meta.url), 'utf8')
  const hint = readFileSync(new URL('../views/mobile/PickRequestLimit.vue', import.meta.url), 'utf8')
  assert.match(src, /PickRequestLimit v-if="sheetEditable && r\.请领 > planRemaining\(r\)"/)
  assert.match(src, /PickRequestLimit v-if="q\.mix\.请领生产数量 > q\.mix\.排产数量"/)
  assert.doesNotMatch(src, /tt\('允许超产比例'\)/)
  assert.match(hint, /basis\?\.允许超产比例 != null/)
  assert.match(hint, /v-if="basis\?\.按上道实绩"/)
  for (const key of ['按上道实绩计算', '恢复原计划', '调整数量', '按成品数量请领', '超计划请领']) {
    assert.ok(en[key] && ja[key], key)
  }
  assert.ok(productionSettingsEn.允许超产比例 && productionSettingsJa.允许超产比例)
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
  assert.match(src, /mixQueue\.value\.map\(mixRequestItem\)/)
  assert.match(src, /items: mixItems\.value/)
  assert.match(src, /assemblyQueue\.value\.shift\(\)/)
  assert.deepEqual([...src.matchAll(/request\.post\('([^']+)'/g)].map((m) => m[1]).sort(),
    ['/px/mobilePick/create/batch', '/px/mobilePick/generateBatch'])
  assert.doesNotMatch(src, /prodQty|本批计划数量|router\.push/)
})
