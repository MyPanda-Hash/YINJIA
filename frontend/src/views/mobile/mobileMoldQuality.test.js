import test from 'node:test'
import assert from 'node:assert/strict'
import { canSubmitPatrol, patrolSubmitBody, firstSamples, hasReading, moldKeyword, newPatrol } from './mobileMoldQuality.js'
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

test('巡线送审要求手机与电脑均可编制，且仅提交核对过的草稿编号和版本', () => {
  const page = 'MOBILE_LINE_PATROL', panel = 'QC_LINE_PATROL'
  const head = {单据编号:'XJ01',单据状态:'草稿',巡线版本:'版本1',detail:{items:[{长度实测1:'165.2'}]}}
  const user = {panelPerms:{[page]:'view,query,add',[panel]:'view,query,modify'}}
  assert.equal(canSubmitPatrol(user,page,head), true)
  for (const code of [page,panel]) {
    assert.equal(canSubmitPatrol({panelPerms:{...user.panelPerms,[code]:'view,query'}},page,head),false)
  }
  assert.equal(canSubmitPatrol(user,page,{...head,单据状态:'审批中'}),false)
  assert.deepEqual(patrolSubmitBody(head), {
    panelCode:panel,buttonName:'提交审批',formData:{编号:'XJ01',巡线版本:'版本1'},
  })
  assert.throws(()=>patrolSubmitBody({...head,巡线版本:''}),/刷新/)
  assert.equal(head.detail.items[0].长度实测1,'165.2')
})
