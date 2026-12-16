import test from 'node:test'
import assert from 'node:assert/strict'
import { DELIVERY_SITES, newDeliveryHeader, printDocument } from './deliveryHeader.js'

test('送货单重打以快照为准，不能带上当前选择或订单日期', () => {
  const order = { ...newDeliveryHeader(), 单据日期: '2026-12-01', 单据编号: 'PO1' }
  const record = { 打印版式: '无金额', 送货地址: DELIVERY_SITES[1], 送货日期: '2026-12-17' }
  const paper = printDocument(order, record)
  assert.equal(paper.送货日期, '2026-12-17')
  assert.match(paper.送货地址, /同安路/)
  assert.match(order.送货地址, /龙海二路/)
  const legacy = printDocument(order, { 打印版式: '无金额' })
  assert.equal(legacy.送货地址, '')
  assert.equal(legacy.送货日期, '')
  assert.equal(printDocument(order, { 打印版式: '有金额' }), order)
})
