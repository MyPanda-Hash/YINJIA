import { test } from 'node:test'
import assert from 'node:assert/strict'
import { displayWeight, fmtWeight, sourceWeight, weightUnit } from './mobileWeight.js'
import { issueParts, makeBatchRows, allocateScannedFirst, remainingPick, issueDraftPayload } from './mobilePick.js'

test('混料发料以 kg 录入，批次和领料单保留存货单位的四位小数', () => {
  const row = { BOM用量: 527343.211, 已提交数量: 50000, 单位: 'g' }
  const shown = displayWeight(remainingPick(row), row.单位)
  assert.equal(shown, 477.343211)
  const qty = sourceWeight(shown, row.单位)
  const lots = makeBatchRows([
    { 仓库: 'A', 批号: 'PC0000', 现存量: 300000 },
    { 仓库: 'A', 批号: 'L1', 现存量: 180000 },
  ])
  const parts = issueParts(allocateScannedFirst(lots, qty).rows, qty)
  const payload = issueDraftPayload({ id: 1, 领料类型: '混料' }, 'HP-08', 'HP-08', qty, parts)
  assert.equal(payload.qty, 477343.211)
  assert.deepEqual(payload.batches.map(b => b.数量), [300000, 177343.211])
  assert.equal(sourceWeight(null, 'g'), undefined)
  assert.equal(sourceWeight(0, 'g'), 0)
})

test('重量别名按千克双向换算，非重量单位不更名不换算', () => {
  for (const [unit, original, shown] of [
    [' G ', 12049.1444, '12.0491444'], ['克', 0.0001, '0.0000001'],
    ['kg', 34.8428, '34.8428'], ['毫克', 0.0001, '0.0000000001'], ['吨', 0.01, '10'],
  ]) {
    assert.equal(weightUnit(unit), 'kg')
    assert.equal(fmtWeight(original, unit), shown)
    assert.equal(sourceWeight(shown, unit), original)
  }
  assert.equal(weightUnit('件'), '件')
  assert.equal(sourceWeight(8, '件'), 8)
  assert.equal(fmtWeight(0, 'g'), '0')
})
