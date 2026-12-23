import test from 'node:test'
import assert from 'node:assert/strict'
import { firstSamples, hasReading, moldKeyword, newPatrol } from './mobileMoldQuality.js'
import { rowsForColumn, seedDefaultColumns } from '../../core/qc/firstInspCols.js'

test('扫码和手输保留工单行，产品码不把批次当作行号', () => {
  for (const code of ['0@GD-2026-12-0017@1002@M','YJ@GD-2026-12-0017@1002','GD-2026-12-0017#2','0|GD-2026-12-0017|1002']) {
    assert.equal(moldKeyword(code),'GD-2026-12-0017#2')
  }
  for (const code of ['0@P-TB@20261212','P-TB|PL-21|5',' P-TB#123#4 ','P-TB']) {
    assert.equal(moldKeyword(code),'P-TB')
  }
  assert.equal(moldKeyword(' '),'')
})

test('手机首件和电脑共用九项十八格，读写标准和实测原行，隐藏历史浊度时保留原值', () => {
  const head = {}
  seedDefaultColumns(head)
  const {items} = head.detail
  const legacy = rowsForColumn({key:'turbidity', label:'浊度NTU', group:'浊度及压降'})
  legacy[7].实测数值 = '0.2'
  items.push(...legacy)
  const samples = firstSamples(items)
  assert.equal(samples.length,9)
  assert.equal(samples.flatMap(col=>col.entries).length,18)
  const pressure = samples.find(col=>col.key === 'pressure')
  assert.deepEqual(pressure.entries.map(row=>row.样品序号), ['7#','8#'])
  pressure.entries[0].实测数值 = '12'
  pressure.standardRow.标准 = '10～20'
  assert.equal(items.find(r=>r.检验列 === 'pressure' && r.样品序号 === '7#').实测数值, '12')
  assert.equal(items.find(r=>r.检验列 === 'pressure' && r.行类型 === '标准').标准, '10～20')
  assert.equal(legacy[7].实测数值, '0.2')
})

test('同日再次选择产品只带一个巡线块，标准不算实测，实测零有效', () => {
  const order = {生产车间:'二车间', 编号1:'P-TB', 重量标准1:'10～20 g'}
  const first = newPatrol(order,'2026-12-23','甲')
  const row = first.detail.items[0]
  assert.equal(row.重量标准1,order.重量标准1)
  assert.equal(hasReading(row), false)
  row.重量实测1 = 0
  assert.equal(hasReading(row), true)
  const next = newPatrol(order,'2026-12-23','乙')
  assert.equal(next.detail.items.length,1)
  assert.equal(next.detail.items[0].巡线人员,'乙')
  assert.equal(hasReading(next.detail.items[0]), false)
  assert.equal(next.单据编号,undefined)
})
