import test from 'node:test'
import assert from 'node:assert/strict'
import { groupActs, rowHasAct } from './permissionColumns.js'
import { sampleStockRoleActions } from '../core/views/sampleStock.js'

test('样品生单显示在两种外部样品单下，不给同组面板增列，保留全选所用的原始动作', () => {
  const stock = [['samplein', '生成产成品入库单'], ['sampleout', '生成销售出库单']]
  const source = { panelCode: 'RD_SAMPLE_EXT', actions: [['view', '可见'], ...stock] }
  const other = { ...source, panelCode: 'RD_SAMPLE_ND' }
  const cols = groupActs({ name: '研发管理', panels: [source, other] })
  assert.deepEqual(cols.map(c => c.code), ['view'])
  assert.deepEqual(sampleStockRoleActions(source), stock)
  assert.deepEqual(sampleStockRoleActions(other), stock)
  assert.deepEqual(sampleStockRoleActions({ panelCode: source.panelCode }), [])
  assert.deepEqual(source.actions.map(([code]) => code), ['view', 'samplein', 'sampleout'])
})

const panels = [
  { actions: [['view', '可见'], ['print', '打印工单二维码'], ['pick', '扫码核销']] },
  { actions: [['view', '可见'], ['print', '打印标签'], ['pick', '扫码退料']] },
]

test('手机扫码同码不同名分列，每行仅出现对应的操作', () => {
  const cols = groupActs({ name: '手机扫码', panels })
  assert.deepEqual(cols.map(c => c.label), ['可见', '打印工单二维码', '扫码核销', '打印标签', '扫码退料'])
  for (const row of panels) {
    assert.deepEqual(cols.filter(c => rowHasAct(row, c)).map(c => [c.code, c.label]), row.actions)
  }
})

test('其他分组仍按动作编码合并', () => {
  const cols = groupActs({ name: '生产计划', panels })
  assert.deepEqual(cols.map(c => c.code), ['view', 'print', 'pick'])
  assert.ok(panels.every(r => cols.every(c => rowHasAct(r, c))))
})
