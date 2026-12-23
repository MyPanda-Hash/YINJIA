import test from 'node:test'
import assert from 'node:assert/strict'
import { groupReports, reportsForSelection } from './mobileReportGroups.js'
import { reportLimitsEn, reportLimitsJa } from '../../i18n/reportLimits.js'

const base = { 工单号: 'GD-1', 工单行号: 1, 工序: '成型', 计量单位: '支', 完工状态: 'Y' }
test('切换工序只显示本工单行本工序，保留跨日逐笔、待审和本人撤回凭据', () => {
  const rows = [
    { ...base, 工序: '切炭 ', 报工人: '甲', requestId: 'mine', 完工状态: 'N' },
    { ...base, 工序: '切炭', 工单行号: 2 },
    { ...base, 工序: '切炭', 工单号: 'GD-2' },
    { ...base, 工序: '切炭', 工单行号: '1', 报工人: '乙', 单据日期: '2026-12-01' },
    base,
  ]
  const cut = reportsForSelection(rows, base, '切炭')
  assert.deepEqual(cut, [rows[0], rows[3]])
  assert.deepEqual(groupReports(cut)[0].rows, cut)
  assert.deepEqual(reportsForSelection(rows, base, '成型'), [base])
  assert.deepEqual(reportsForSelection([base], base, '切炭'), [])
  assert.deepEqual(reportsForSelection(rows, base, ''), [rows[0], rows[3], base])
  assert.equal(reportsForSelection(rows, null, '切炭'), rows)
})

test('各单各行独立，同一工序保留不同人的逐笔数量和单号', () => {
  const rows = [
    { ...base, 报工人: '甲', 报工数量: 1200, 报工单号: 'BG-4', requestId: 'mine' },
    { ...base, 工单号: 'GD-2', 报工人: '甲', 报工数量: 45, 报工单号: 'BG-3' },
    { ...base, 工单行号: 2, 报工人: '乙', 报工数量: 60, 报工单号: 'BG-2' },
    { ...base, 报工人: '乙', 报工数量: 800, 报工单号: 'BG-1' },
  ]
  const groups = groupReports(rows)
  assert.deepEqual(groups.map(g => [g.wo, g.line, g.totals[0].qty]), [
    ['GD-1', 1, 2000], ['GD-2', 1, 45], ['GD-1', 2, 60],
  ])
  assert.deepEqual(groups[0].rows, [rows[0], rows[3]])
})

test('已报数不加待审量，不跨工序或单位合计，保留四位小数和零值', () => {
  const [group] = groupReports([
    { ...base, 报工数量: 0.1111 }, { ...base, 报工数量: 0.2 },
    { ...base, 报工数量: 500, 完工状态: 'N' }, { ...base, 工序: '切炭', 报工数量: 0 },
    { ...base, 计量单位: '根', 报工数量: 8 },
  ])
  assert.equal(group.rows.length, 5)
  assert.deepEqual(group.totals.map(t => [t.op, t.unit, t.qty]), [
    ['成型', '支', 0.3111], ['切炭', '支', 0], ['成型', '根', 8],
  ])
  assert.deepEqual(groupReports([]), [])
})

test('手机报工新增文案有英日译名', () => {
  for (const key of ['今日全员报工', '工单报工记录', '该工单行还没有报工记录', '本工序还没有报工记录',
    '今天我还没有在本工序报工', '上道已报工', '查看工单']) {
    for (const dict of [reportLimitsEn, reportLimitsJa]) assert.ok(dict[key] && dict[key] !== key, key)
  }
})
