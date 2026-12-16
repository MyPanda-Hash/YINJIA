/**
 * materialCardSplit.test.js — 材料码「张数/零头」唯一口径(2026-12-15 抽出时补的纯函数单测)
 *
 * 用户口径(2026-11-11):「打印份数还是通过 打印数量/每箱数量 计算出来,零头箱也根据计算带出」
 * + 「每箱数量才等于标识卡上的数量」。
 * 这份实现被两处共用:打印材料码弹窗 / 历史送货单打印页 ⇒ 算法一变两边一起变。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { fullBoxes, remainderQty, cardsOfQty, deliveryLabelCards } from './materialCardSplit.js'

test('整箱向下取整 + 零头数量(不满一箱算零头,不四舍五入)', () => {
  assert.equal(fullBoxes(2450, 200), 12, '2450/200 = 12 箱整')
  assert.equal(remainderQty(2450, 200), 50, '零头 50')
  assert.equal(fullBoxes(2400, 200), 12)
  assert.equal(remainderQty(2400, 200), 0, '整除 ⇒ 没有零头')
  assert.equal(fullBoxes(10, 0), 0, '每箱数量 0 ⇒ 不拆箱')
  assert.equal(fullBoxes(10, 3), 3, '向下取整(3.33 ⇒ 3)')
  assert.equal(remainderQty(10, 3), 1)
})

test('张数 = 整箱张数 + (零头 > 0 ? 1 : 0)', () => {
  assert.equal(cardsOfQty(2450, 200).cards, 13, '12 整箱 + 1 张零头')
  assert.equal(cardsOfQty(2400, 200).cards, 12, '整除 ⇒ 只有 12 张')
  assert.equal(cardsOfQty(0, 200).cards, 0)
})

test('deliveryLabelCards:一行按每箱数量摊成多张卡,卡面数量 = 每箱数量,零头卡印零头', () => {
  const cards = deliveryLabelCards(
    [{ 物料编码: 'M-1', 规格型号: 'Φ20', 批次号: '20261215-01', 打印数量: 2450, 每箱数量: 200 }],
    { 采购订单号: 'YJ-20261215-01', 供应商: '福建鑫恒碳业有限公司', 生产日期: '2026-12-15' })
  assert.equal(cards.length, 13, '12 整箱 + 1 零头')
  assert.equal(cards[0].数量, 200, '整箱卡印每箱数量')
  assert.equal(cards[12].数量, 50, '零头卡印零头数量')
  assert.equal(cards[0].编码, 'M-1')
  assert.equal(cards[0].批次, '20261215-01', '批次号逐行(一张送货单可多个号)')
  assert.equal(cards[0].订单编号, 'YJ-20261215-01')
  assert.equal(cards[0].供应商名称, '福建鑫恒碳业有限公司')
  assert.equal(cards[0].生产日期, '2026-12-15')
  assert.equal(cards[0].每箱数量, 200, '二维码第 4 段带每箱数量')
})

test('deliveryLabelCards:没填每箱数量 ⇒ 回退"一张卡印整批"(历史单能打出纸)', () => {
  const cards = deliveryLabelCards([{ 物料编码: 'M-1', 打印数量: 30, 每箱数量: 0 }])
  assert.equal(cards.length, 1)
  assert.equal(cards[0].数量, 30)
  assert.equal(cards[0].批次, '', '没有批次号就是空串(不打 undefined)')
  assert.equal(cards[0].订单编号, '')
})

test('合单逐行带出采购订单号，重打沿用单头的批号', () => {
  const head = { 采购订单号: 'A、B', 批次号: 'P1' }
  const cards = deliveryLabelCards([{ 采购订单号: 'A' }, { 采购订单号: 'B', 批次号: 'P2' }], head)
  assert.deepEqual(cards.map(c => [c.订单编号, c.批次]), [['A', 'P1'], ['B', 'P2']])
})
