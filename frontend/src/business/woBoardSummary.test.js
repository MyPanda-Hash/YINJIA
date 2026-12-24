import test from 'node:test'
import assert from 'node:assert/strict'
import { boardRenderColumns, boardColumnProps, DAY_PLAN_COL_PROP } from './woBoardColumns.js'
import { boardSummary, workshopSummary } from './woBoardSummary.js'
import { dayCellView } from './dayPlan.js'

const dayCell = (row, d) => dayCellView(row.日计划?.[d], row.日报工?.[d], row.原计划?.[d], d < '2026-12-24')
function summary(keys, data) {
  const columns = keys.map(key => typeof key === 'string' ? { property: key } : key)
  return boardSummary({ columns, data }, dayCell, 'Total')
}

test('只合计数量，千分位、零、负数、小数精度及旧接口兜底', () => {
  const data = [
    { 加工单号: '01', 物料编码: 5, 工单行号: 1, 打印次数: 1, 交期紧迫度: 4, 需求数量: '33000',
      本线排产数量: 0, 当前工序计划量: 5, 当前工序可加工量: 0.1, 当前工序待报量: '0', 未交量: -1 },
    { 需求数量: 9467, 当前工序计划量: 1234.5678, 当前工序可加工量: 0.2, 当前工序待流入量: null, 未交量: -2 },
  ]
  assert.deepEqual(summary([{}, '加工单号', '物料编码', '工单行号', '打印次数', '交期紧迫度', '需求数量',
    '本线排产数量', '当前工序可加工量', '当前工序待报量', '当前工序待流入量', '未交量', '生产状态'], data),
  ['', 'Total', '', '', '', '', '42,467', '1,234.5678', '0.3', '0', '', '-3', ''])
  assert.deepEqual(summary(['加工单号', '需求数量', '本线排产数量'], []), ['Total', '', ''])
})

test('列设置隐藏、换序、左右固定、日期窗口变化后按行数据键对齐', () => {
  const visible = ['待流入量', DAY_PLAN_COL_PROP, '7天已排', '订单数量', '未交量', '15天需交付']
  const draft = boardColumnProps().reverse().map(prop => ({
    prop, visible: visible.includes(prop), pin: prop === '未交量' ? 'right' : prop === '7天已排' ? 'left' : '',
  }))
  const rendered = boardRenderColumns(draft, undefined, ['2026-12-25'])
  const cols = rendered.map(c => ({ property: c.key || c.prop, columnKey: c.date }))
  assert.deepEqual(summary(cols, [{ 需求数量: 10, '7天已排': 11, 日计划: { '2026-12-24': 20, '2026-12-25': 12 },
    '15天需交付': 13, 当前工序待流入量: 14, 未交量: 15, 入库数量: 999 }]), ['10', '11', '12', '13', '14', '15'])
})

test('日排产分别累计画面上的计划和报工，保留历史零报工，空白和区间外不加', () => {
  const [past, zero, actual, today, blank] = ['20', '21', '22', '24', '25'].map(d => '2026-12-' + d)
  const columns = [past, zero, actual, today, blank].map(columnKey => ({ columnKey }))
  assert.deepEqual(summary(columns, [
    { 原计划: { [past]: 800, [zero]: 12 }, 日报工: { [past]: 5, [actual]: 10 }, 日计划: { [today]: 100 } },
    { 原计划: { [past]: 300, [today]: 50 }, 日报工: { [today]: 18 }, 日计划: { [today]: 999 } },
    {},
  ]), ['1,100/5', '12/0', '10', '150/18', ''])
})

test('车间统计独立于当前明细，未完成优先用本线未完工量，旧接口逐线截断', () => {
  const lines = [
    { 生产线: '甲', 本线排产数量: 80, 本线已报完工量: 60, 本线未完工量: 30, 未交量: 9999 },
    { 生产线: '乙', 本线排产数量: 10, 本线已报完工量: 15 },
    { 生产线: '丙', 本线排产数量: 8, 本线已报完工量: 1 },
  ]
  assert.deepEqual(workshopSummary(lines, ['乙', '甲']), { plan: 90, done: 75, remaining: 30, selected: [lines[1], lines[0]] })
  assert.deepEqual(workshopSummary(lines, []), { plan: 98, done: 76, remaining: 37, selected: lines })
})
