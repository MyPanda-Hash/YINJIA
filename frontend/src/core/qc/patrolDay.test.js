import test from 'node:test'
import assert from 'node:assert/strict'
import { patrolPanel, patrolSubmission } from './patrolDay.js'
import { patrolDayEn, patrolDayJa, patrolError } from '../../i18n/patrolDay.js'

test('送审、直审只用同单本次保存回执，重新载入和并行操作不能替换版本', () => {
  for (const action of ['提交审批', '审核']) {
    const first = patrolSubmission(patrolPanel, action, 'XJ1')
    const second = patrolSubmission(patrolPanel, action, 'XJ1')
    first.capture({ 编号: 'XJ1', 巡线版本: 'v1' })
    second.capture({ 编号: 'XJ1', 巡线版本: 'v2' })
    assert.deepEqual(first.fields(patrolPanel, 'XJ1'), { 巡线版本: 'v1' })
    assert.deepEqual(second.fields(patrolPanel, 'XJ1'), { 巡线版本: 'v2' })
    assert.throws(() => first.fields(patrolPanel, 'XJ2'), /刷新/)
    assert.throws(() => first.fields('QC_FIRST_INSP', 'XJ1'), /刷新/)
  }
})

test('错单或缺少版本必须刷新，驳回和其他面板不依赖巡线版本', () => {
  const pending = patrolSubmission(patrolPanel, '提交审批', 'XJ1')
  for (const result of [{ 编号: 'XJ2', 巡线版本: 'v2' }, { 编号: 'XJ1' }]) {
    pending.capture(result)
    assert.throws(() => pending.fields(patrolPanel, 'XJ1'), /刷新/)
  }
  for (const action of ['审批通过', '审批驳回', '撤回审批', '弃审'])
    assert.equal(patrolSubmission(patrolPanel, action, 'XJ1'), null)
  assert.equal(patrolSubmission('QC_FIRST_INSP', '提交审批', 'SJ1'), null)
})

test('巡线固定提示分别提供英日文，其他业务消息原样保留', () => {
  assert.deepEqual(Object.keys(patrolDayEn), Object.keys(patrolDayJa))
  for (const dict of [patrolDayEn, patrolDayJa]) {
    for (const key of Object.keys(dict)) assert.notEqual(patrolError(key, k => dict[k]), key)
    assert.equal(patrolError('XJ-123', () => 'unexpected'), 'XJ-123')
  }
})
