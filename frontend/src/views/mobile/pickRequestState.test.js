/** 运行：cd frontend && node --test src/views/mobile/pickRequestState.test.js */
import test from 'node:test'
import assert from 'node:assert/strict'
import { canRequest, inRequestScope, requestStopped } from './pickRequestState.js'

const row = {
  工单号: 'GD-03', 工单行号: 2, 已开单: false, 请领状态: '请领中', 整单总行数: 3,
}

test('一个批次完成不代表工单行领料完成，仍可提交', () => {
  const open = { ...row, 已开单: true, 状态: '已完成', 请领待办: '请领单未结单' }
  assert.equal(requestStopped(open), false)
  assert.equal(canRequest(open), true)
})

test('完工、结案和待仓库处理都禁止新增，未排产仍保留提示', () => {
  for (const 请领状态 of ['生产完工', '已完工', '完工', '已结案', '待仓库处理', '领料完成']) {
    assert.equal(canRequest({ ...row, 请领状态 }), false)
    assert.equal(requestStopped({ ...row, 请领状态 }), true)
  }
  assert.equal(canRequest({ ...row, 请领状态: '未排产' }), false)
  assert.equal(canRequest(row), true)
})

test('按行匹配，未解析行号不误判其他行', () => {
  const targets = [1, 2, 0].map(line => ({ woNo: 'gd-03', line }))
  targets.push({ woNo: 'GD-04', line: 2 })
  assert.deepEqual(targets.map(q => inRequestScope(row, q)), [false, true, false, false])
  assert.equal(inRequestScope({ ...row, 整单总行数: 1 }, targets[2]), true)
  assert.equal(inRequestScope(row, undefined), false)
})
