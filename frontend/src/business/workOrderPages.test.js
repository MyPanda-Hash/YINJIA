import test from 'node:test'
import assert from 'node:assert/strict'
import { workOrderPageRows, targetsClosedOrder } from './workOrderPages.js'
import { menuTree, filterMenuTree } from './menus.js'

const rows = [
  { 行id: 1, 工单号: 'GD-1', 结案: 'N', 生产状态: '完工' },
  { 行id: 2, 工单号: 'GD-1', 结案: 'Y', 生产状态: '已结案' },
  { 行id: 3, 工单号: 'GD-2', 结案: 'Y', 生产状态: '未排产', 强制结案原因: '余量不再生产' },
  { 行id: 4, 工单号: 'GD-3', 结案: 'N', 结案异常: 'Y' },
]

test('按行分开，完工未结案和异常留在原页，正常及强制结案进入已结案页', () => {
  assert.deepEqual(workOrderPageRows(rows, false), [rows[0], rows[3]])
  assert.deepEqual(workOrderPageRows(rows, true), [rows[1], rows[2]])
})

test('刷新后结案和取消结案的工单行只在目标页出现', () => {
  const after = [{ ...rows[0], 结案: 'Y' }, { ...rows[1], 结案: 'N' }]
  assert.deepEqual(workOrderPageRows(after, false), [after[1]])
  assert.deepEqual(workOrderPageRows(after, true), [after[0]])
})

test('追溯优先按行定位，单号跳转须精确匹配且该单全部结案', () => {
  assert.equal(targetsClosedOrder(rows, { keyword: 'GD-1', focus: '2' }), true)
  assert.equal(targetsClosedOrder(rows, { keyword: 'GD-1', focus: '1' }), false)
  assert.equal(targetsClosedOrder(rows, { keyword: 'GD-1' }), false)
  assert.equal(targetsClosedOrder(rows, { keyword: 'GD-2' }), true)
  assert.equal(targetsClosedOrder(rows, { keyword: 'GD-2', focus: '99' }), false)
  assert.equal(targetsClosedOrder(rows, { keyword: 'GD' }), false)
  assert.equal(targetsClosedOrder([], { keyword: 'GD-1' }), false)
})

test('两页沿用生产工单权限，不额外授权', () => {
  const entries = panels => filterMenuTree(menuTree, panels, false).find(n => n.code === 'plan')?.children || []
  assert.deepEqual(entries(['WORK_ORDER_LIST']).map(n => n.code), ['manufactureOrder', 'workOrderClosed'])
  assert.deepEqual(entries([]), [])
})
