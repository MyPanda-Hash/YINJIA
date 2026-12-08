import test from 'node:test'
import assert from 'node:assert/strict'
import { isUnscheduled, splitRows, missingInitialLines, toSubmitSteps } from './opSchedule.js'

test('isUnscheduled: 兼容 boolean/1/"1"/"Y"/"true",其余(false/空)算参与排产', () => {
  assert.equal(isUnscheduled({ 不排产: true }), true)
  assert.equal(isUnscheduled({ 不排产: 1 }), true)
  assert.equal(isUnscheduled({ 不排产: '1' }), true)
  assert.equal(isUnscheduled({ 不排产: 'Y' }), true)
  assert.equal(isUnscheduled({ 不排产: 'true' }), true)
  assert.equal(isUnscheduled({ 不排产: false }), false)
  assert.equal(isUnscheduled({}), false)
  assert.equal(isUnscheduled(null), false)
})

test('splitRows: 保持顺序拆成两组', () => {
  const rows = [
    { 工序: '投料', 不排产: true, 生产线: '投料1' },
    { 工序: '成型', 不排产: false, 生产线: '成型线' },
    { 工序: '切炭', 生产线: '切炭线' },
    { 工序: '组装', 不排产: '0', 生产线: '组装线' },
  ]
  const { scheduled, unscheduled } = splitRows(rows)
  assert.deepEqual(scheduled.map((r) => r.工序), ['成型', '切炭', '组装'])
  assert.deepEqual(unscheduled.map((r) => r.工序), ['投料'])
})

test('missingInitialLines: 只点没选初始线的不排产工序', () => {
  assert.deepEqual(missingInitialLines([]), [])
  assert.deepEqual(missingInitialLines([{ 工序: '投料', 生产线: '投料1' }]), [])
  assert.deepEqual(missingInitialLines([{ 工序: '投料', 生产线: '' }, { 工序: '混料', 生产线: '  ' }]), ['投料', '混料'])
})

test('toSubmitSteps: 不排产工序带线但不带计划日期;排产工序带日期', () => {
  const steps = toSubmitSteps([
    { 工序: '投料', 不排产: true, 生产线: '投料1', 计划开工日期: '2026-12-08', 计划完工日期: '2026-12-08' },
    { 工序: '成型', 生产线: '成型线', 计划开工日期: '2026-12-08', 计划完工日期: '2026-12-10' },
  ])
  assert.deepEqual(steps, [
    { 工序: '投料', 生产线: '投料1' },
    { 工序: '成型', 生产线: '成型线', 计划开工日期: '2026-12-08', 计划完工日期: '2026-12-10' },
  ])
})
