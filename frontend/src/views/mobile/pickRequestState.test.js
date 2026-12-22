/** 运行：cd frontend && node --test src/views/mobile/pickRequestState.test.js */
import test from 'node:test'
import assert from 'node:assert/strict'
import { canRequest, canStopOrder, inRequestScope, requestChange, requestStopped } from './pickRequestState.js'

const row = {
  工单号: 'GD-03', 工单行号: 2, 已开单: false, 请领状态: '请领中', 请领可变更: true,
  请领版本: 'v7', 已停请: false, 整单总行数: 3, 整单可停请行数: 2, 整单已停请行数: 1,
}

test('未请领过也能结束本行，不传物料、数量或单据操作', () => {
  assert.equal(canRequest(row), true)
  assert.deepEqual(requestChange(row), { woNo: 'GD-03', line: 2, 停止: true, 整单: false, 请领版本: 'v7' })
})

test('一个批次完成不代表工单行领料完成，仍可提交或确认结束', () => {
  const open = { ...row, 已开单: true, 状态: '已完成', 请领待办: '请领单未结单' }
  assert.equal(requestStopped(open), false)
  assert.equal(canRequest(open), true)
  assert.equal(requestChange(open).停止, true)
})

test('待仓库处理和领料完成均不允许新增，恢复仅针对本行', () => {
  for (const 请领状态 of ['待仓库处理', '领料完成']) {
    const stopped = { ...row, 已停请: true, 请领状态 }
    assert.equal(canRequest(stopped), false)
    assert.equal(canStopOrder(stopped), false)
    assert.deepEqual(requestChange(stopped), { woNo: 'GD-03', line: 2, 停止: false, 整单: false, 请领版本: 'v7' })
    assert.equal(requestChange(stopped, true), null)
  }
})

test('整单范围按后台总行数校验，过滤掉的未排产行也阻止整单结束', () => {
  assert.equal(canStopOrder(row), true)
  assert.deepEqual(requestChange(row, true), { ...requestChange(row), 整单: true })
  assert.equal(requestChange({ ...row, 整单总行数: 4 }, true), null)
  assert.equal(requestChange({ ...row, 整单可停请行数: 1, 整单已停请行数: 2 }, true), null)
})

test('未排产及结案行不可新增和变更，缺少版本或行号也不可确认', () => {
  for (const 请领状态 of ['未排产', '已结案', '领料完成']) {
    const locked = { ...row, 请领状态, 请领可变更: false }
    assert.equal(canRequest(locked), false)
    assert.equal(requestChange(locked), null)
  }
  for (const missing of [{ 工单号: '  ' }, { 工单行号: 0 }, { 请领版本: '' }]) {
    assert.equal(requestChange({ ...row, ...missing }), null)
  }
})

test('队列只移除选中的工单行，未解析的行号不可误删其他行', () => {
  const targets = [1, 2, 0].map(line => ({ woNo: 'gd-03', line }))
  targets.push({ woNo: 'GD-04', line: 2 })
  assert.deepEqual(targets.map(q => inRequestScope(row, q)), [false, true, false, false])
  assert.deepEqual(targets.map(q => inRequestScope(row, q, true)), [true, true, true, false])
  assert.equal(inRequestScope({ ...row, 整单总行数: 1 }, targets[2]), true)
  assert.equal(inRequestScope(row, undefined), false)
})
