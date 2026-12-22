import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import en from '../../i18n/locales/en.js'
import ja from '../../i18n/locales/ja.js'
import { loadWorkSummary } from './workReportSummary.js'

const row = (id, qty, name = '甲', code = '001', date = '2026-12-08') =>
  ({ id, 单据日期: date, 产品编码: code, 报工人: name, 报工数量: qty })

test('报工汇总界面词条均有英语和日语译名', () => {
  const vue = readFileSync(new URL('./WorkReportSummary.vue', import.meta.url), 'utf8')
  const labels = new Set([...vue.matchAll(/tt\('([^']+)'\)/g)].map(m => m[1]))
  assert.ok(labels.has('报工汇总'))
  for (const label of labels) {
    assert.ok(en.biz[label] && en.biz[label] !== label, label)
    assert.ok(ja.biz[label] && ja.biz[label] !== label, label)
  }
})

test('同日报工按产品分组，保留前导零，同人多笔累加，不同人员共享组总量', async () => {
  const list = [
    row(1, '0.1'), row(2, 0.2, '甲 ', '001 ', '2026-12-08 16:00:00'),
    row(3, 1.2345, '乙'), row(4, 10, '甲', '1'), row(5, 3, '甲', '001', '2026-12-09'),
    row(6, null, null, null),
  ]
  const result = await loadWorkSummary(() => ({ list, totalSize: 6, sums: { 报工数量: 14.5345 } }))
  assert.equal(result.total, 14.5345)
  assert.equal(result.rows.length, 4)
  assert.equal(result.rows[0].date, '2026-12-09')
  const group = result.rows.find(g => g.product === '001' && g.date === '2026-12-08')
  assert.equal(group.total, 1.5345)
  assert.deepEqual(group.people, [{ name: '甲', qty: 0.3 }, { name: '乙', qty: 1.2345 }])
  assert.deepEqual(result.rows.find(g => !g.product).people, [{ name: '', qty: 0 }])
})

test('从第一页开始跨页汇总，复用已查询条件及表头筛选，按未筛选总数校验服务端合计', async () => {
  const params = { panelCode: 'WO_REPORT_LIST', condition: { 开始日期: '2026-12-01' },
    keyword: '001', advFilters: [{ field: '工序', op: '=', value: '切炭' }], pageNo: 5, pageSize: 50 }
  const list = Array.from({ length: 1001 }, (_, i) => row(i, 1, i === 1 ? '乙' : '甲'))
  let calls = 0
  const result = await loadWorkSummary(p => {
    assert.deepEqual(p, { ...params, pageNo: ++calls, pageSize: 1000 })
    return { list: list.slice((calls - 1) * 1000, calls * 1000), totalSize: list.length, sums: { 报工数量: 1001 } }
  }, params, { 报工人: ['甲'], 产品编码: [] })
  assert.equal(calls, 2)
  assert.equal(result.count, 1000)
  assert.equal(result.rows[0].people[0].qty, 1000)
  assert.equal(result.total, 1000)
})

test('空查询返回空汇总，撤销后停止读取，缺行、重复、无效数量和合计不符时不展示误导性总数', async () => {
  const empty = () => ({ list: [], totalSize: 0 })
  assert.deepEqual(await loadWorkSummary(empty), { rows: [], total: 0, count: 0 })
  assert.equal(await loadWorkSummary(empty, {}, {}, () => true), null)
  await assert.rejects(loadWorkSummary(() => ({ list: [], totalSize: 1 })), /Incomplete/)
  await assert.rejects(loadWorkSummary(() => ({ list: [row(1, 1), row(1, 1)], totalSize: 2 })), /pagination/)
  await assert.rejects(loadWorkSummary(() => ({ list: [row(1, '异常')], totalSize: 1 })), /Invalid/)
  await assert.rejects(loadWorkSummary(() => ({
    list: [row(1, 1)], totalSize: 1, sums: { 报工数量: 2 },
  })), /total changed/)
})
