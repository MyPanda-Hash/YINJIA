import test from 'node:test'
import assert from 'node:assert/strict'
import { deletionTargets, numberSubBatches } from './selfmadeRows.js'

function row(no, id, sub) {
  return { 单据编号: no, 明细id: String(id), 材料名: 'TS34-30', 主批次: '261210',
    子批次: '261210-' + sub, 单据行数: 2, 流程卡附件: [{ id: 3 }] }
}

test('同材料同批次按单号区分，过滤出一行不触发整单作废', () => {
  const targets = deletionTargets([row('A', 1, 1), row('B', 3, 1), row('A', 2, 2)])
  assert.deepEqual(targets.map((r) => [r.明细id, r.作废整单]), [[1,true],[3,false],[2,true]])
  assert.ok(!('流程卡附件' in targets[0]))
  assert.equal(deletionTargets([row('B', 3, 1)])[0].作废整单, false)
})

test('缺单号、缺整单计数或明细 ID 无效及重复时不提交', () => {
  const r = row('A', 1, 1)
  for (const bad of [{ 单据编号: '' }, { 单据行数: undefined }, { 明细id: '' }, { 明细id: 1 }]) {
    assert.deepEqual(deletionTargets([r, { ...r, ...bad }]), [])
  }
})

test('重新打开保留断号，新增子批次不与后续存量行重号', () => {
  const rows = [{ id: 31, 序号: '1' }, { id: 33, 序号: '3' }, {}, {}]
  numberSubBatches(rows, '261210')
  assert.deepEqual(rows.map((r) => r.子批次), ['261210-1','261210-3','261210-4','261210-5'])
  rows.splice(2, 1)
  numberSubBatches(rows, 'B')
  assert.deepEqual(rows.map((r) => r.子批次), ['B-1','B-3','B-4'])
})
