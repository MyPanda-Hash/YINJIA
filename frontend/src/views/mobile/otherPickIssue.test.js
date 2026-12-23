import test from 'node:test'
import assert from 'node:assert/strict'
import { makeBatchRows, allocateScannedFirst, reallocate } from '../../business/mobilePick.js'
import { createRequest } from './otherPickRequest.js'
import { allocateSelection, issueAllocation, issueDraft, issueQuantityError, issueReceipt, issueSelection, locateIssueLine, pendingLines, scanMatches } from './otherPickIssue.js'

const line = { id: 3, 物料编码: 'X001', 待发数量: 6 }
const extra = { id: 7, 物料编码: 'Z003', 待发数量: 3 }
const doc = { id: 1, 版本: 0, 明细: [line, extra, { id: 9, 物料编码: 'Y002', 待发数量: 0 }] }

test('扫到单人或多人申请时列出每张单的目标明细，保留原申请和实际待发量', () => {
  const another = { id: 7, 版本: 'b', 明细: [extra, { ...line, id: 4, 待发数量: 2.25 }] }
  for (const raw of ['0@X001', '0@X001@LOT@20', 'X001|LOT|20', ' x001 ']) {
    assert.deepEqual(scanMatches({ 列表: [doc], 总数: 1 }, raw), [{ doc, line }])
    const matches = scanMatches({ 列表: [doc, another], 总数: 2 }, raw)
    assert.deepEqual(matches.map(m => [m.doc.id, m.line.id, m.line.待发数量]), [[1, 3, 6], [7, 4, 2.25]])
  }
})

test('仅明确零条待发时跳过选择，缺失数据、失效行、其他物料和模糊命中均不能放行', () => {
  assert.deepEqual(scanMatches({ 列表: [], 总数: 0 }, 'X001'), [])
  for (const result of [undefined, {}, { 列表: [] }, { 列表: [], 总数: 2 }, { 列表: [doc], 总数: 0 },
    { 列表: [{ ...doc, 版本: null }], 总数: 1 }]) {
    assert.equal(scanMatches(result, 'X001'), null)
  }
  for (const raw of ['0@Y002', 'X00', 'X001-1', '1@X001']) {
    assert.equal(scanMatches({ 列表: [doc], 总数: 1 }, raw), null)
  }
})

test('部分发料保留新版申请，发完自动退出，缺少回执或串单不清空申请', () => {
  const partial = { ...doc, 版本: 'new', 明细: [{ ...line, 待发数量: 0 }, extra] }
  const result = { 申请: partial, 出库单号: 'OO-1' }
  assert.deepEqual(issueReceipt(doc, result), { no: 'OO-1', remaining: partial })
  assert.equal(locateIssueLine(partial.明细, '0@X001'), null)
  assert.deepEqual(issueReceipt(doc, { ...result, 申请: { ...partial, 明细: [{ ...extra, 待发数量: 0 }] } }),
    { no: 'OO-1', remaining: null })
  for (const value of [null, {}, { ...partial, id: 4 }, { ...partial, 明细: [] }, { ...partial, 版本: '' }]) {
    assert.equal(issueReceipt(doc, { ...result, 申请: value }), null)
  }
})
const stock = [
  { 仓库: 'A', 仓库编码: 'C1', 批号: '20261222', 现存量: 1.5 },
  { 仓库: 'B', 仓库编码: 'C2', 批号: 'PC0000', 现存量: 3 },
]

test('仓库扫码定位只接受本单待发物料，忽略箱量，保留扫码批次', () => {
  assert.equal(pendingLines(doc), 2)
  assert.deepEqual(locateIssueLine(doc.明细, '0@X001@20261222@20'), { line, batch: '20261222' })
  assert.deepEqual(locateIssueLine(doc.明细, '0@X001'), { line, batch: '' })
  assert.deepEqual(locateIssueLine(doc.明细, ' z003 '), { line: extra, batch: '' })
  for (const code of ['0@Y002', '0@X00', '1@X001', '0@X001@20261222@0', '']) {
    assert.equal(locateIssueLine(doc.明细, code), null)
  }
})

test('多行分轮发料按扫码批次优先分摊，单据版本和明细行 ID 由申请带入', () => {
  const first = allocateScannedFirst(makeBatchRows(stock, '20261222'), 2).rows
  const staged = {
    3: issueAllocation(line, '2', first),
    7: issueAllocation(extra, '0.0001', [], { 仓库: 'B', 仓库编码: 'C2', 批号: '' }),
  }
  const result = issueDraft(doc, staged)
  assert.deepEqual(result, { id: 1, 版本: 0, 明细: [
    { 明细id: 3, 仓库编码: 'C2', 批号: 'PC0000', 数量: .5 },
    { 明细id: 3, 仓库编码: 'C1', 批号: '20261222', 数量: 1.5 },
    { 明细id: 7, 仓库编码: 'C2', 批号: '', 数量: .0001 },
  ] })
  const attempt = createRequest(result, null, () => 'first')
  assert.equal(createRequest(result, attempt, () => 'again').body.请求标识, 'first')
  assert.equal(createRequest({ ...result, 版本: 1 }, attempt, () => 'again').body.请求标识, 'again')
})

test('超本单待发量、缺仓库、空明细、错误精度、旧数量和遗漏版本均不能提交', () => {
  for (const qty of ['6.0001', '-1', '', '0', '0.00001', '1.2x']) assert.ok(issueQuantityError(line, qty))
  assert.equal(issueQuantityError(line, '6'), '')
  assert.equal(issueAllocation(line, 1, []), null)
  assert.equal(issueAllocation(line, 1, [], { 仓库: 'A', 仓库编码: '', 批号: '' }), null)
  assert.equal(issueDraft(doc, {}), null)
  const staged = { 3: issueAllocation(line, 4, [], { 仓库: 'A', 仓库编码: 'C1', 批号: '20261222' }) }
  assert.equal(issueDraft({ ...doc, 版本: null }, staged), null)
  assert.equal(issueDraft({ ...doc, 明细: [{ ...line, 待发数量: 3 }] }, staged), null)
  staged[3].parts[0].数量 = 3
  assert.equal(issueDraft(doc, staged), null)
})

test('库存不足按用户勾选的仓库合并同批差额，不选回已取消批次', () => {
  const selected = makeBatchRows(stock).map(r => ({ ...r, checked: r.warehouseCode === 'C1' }))
  const { rows, shortage } = reallocate(selected, 4)
  assert.equal(shortage, 2.5)
  assert.deepEqual(issueAllocation(line, 4, rows).parts,
    [{ 仓库: 'A', 仓库编码: 'C1', 批号: '20261222', 数量: 4 }])
  assert.equal(issueAllocation(line, 4, makeBatchRows(stock)), null)
})

const warehouses = stock.map(({ 仓库, 仓库编码 }) => ({ 仓库, 仓库编码 }))
const inventory = [...stock.map(s => ({ ...s, 存货编码: 'X001' })),
  { 存货编码: 'X001-X', 仓库: 'B', 仓库编码: 'C2', 批号: 'PC0000', 现存量: 12 }]

test('修改本轮保留手选仓库、批号和空批号，换扫新批号需要明确选择', () => {
  for (const lot of ['NEW', '']) {
    const draft = issueAllocation(line, '2', [], { ...warehouses[0], 批号: lot })
    const current = issueSelection(inventory, warehouses, 'X001', 'PC0000', draft)
    assert.equal(current.rows.length, 2, '只接受本物料的精确库存匹配')
    assert.ok(current.manual)
    assert.equal(current.warehouse, 'C1')
    assert.equal(current.lot, lot)
    const switched = issueSelection(inventory, warehouses, 'X001', 'PC0000')
    assert.equal(switched.manual, false)
    assert.equal(allocateSelection(switched.rows, 2, switched.checked).rows.find(r => r.checked).warehouseCode, 'C2')
  }
})

test('已勾单仓按仓库编码和批号回填，同批多仓不串，改量保留勾选', () => {
  const draft = issueAllocation(line, 1, allocateScannedFirst(makeBatchRows(stock, '20261222'), 1).rows)
  const other = { ...inventory[0], 仓库: 'B', 仓库编码: 'C2' }
  const current = issueSelection([other, ...inventory], warehouses, 'X001', '', draft)
  const { rows } = allocateSelection(current.rows, 1.2, current.checked)
  assert.deepEqual(issueAllocation(line, 1.2, rows).parts, [{ ...warehouses[0], 批号: '20261222', 数量: 1.2 }])
  const noStock = issueSelection([], warehouses, 'X001', '', draft)
  assert.ok(noStock.manual)
  assert.equal(noStock.warehouse, 'C1')
  assert.equal(noStock.lot, '20261222')
})

test('已分摊多批重新编辑时保留原数量，库存变化不暗改分摊，原批次缺失需重选', () => {
  const draft = issueAllocation(line, 2, allocateScannedFirst(makeBatchRows(stock, '20261222'), 2).rows)
  const more = inventory.map(s => ({ ...s, 现存量: 4 }))
  const current = issueSelection(more, warehouses, 'X001', 'PC0000', draft)
  const reopen = allocateSelection(current.rows, 2, current.checked, current.quantities)
  assert.deepEqual(issueAllocation(line, 2, reopen.rows).parts, draft.parts)
  const lost = issueSelection(inventory.slice(1), warehouses, 'X001', '', draft)
  assert.ok(lost.missing)
  assert.equal(issueAllocation(line, 2, allocateSelection(lost.rows, 2, lost.checked).rows), null)
})
