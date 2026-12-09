/**
 * selfmadeQty.test.js — 自制料「数量 / 总数量 / 二维码文本」口径单测(2026-12-09)
 *
 * 用户口径:二维码格式 = `材料名#主批次#总数量`(总数量 = 所有子批次填写的数量之和)。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { fmtQty, qtyNumber, qtyText, selfmadeQrText, totalQtyOf } from './selfmadeQty.js'

test('数量取数:空/非数字按 0,数字字符串照收', () => {
  assert.equal(qtyNumber(''), 0)
  assert.equal(qtyNumber(null), 0)
  assert.equal(qtyNumber('abc'), 0)
  assert.equal(qtyNumber('12.5'), 12.5)
  assert.equal(qtyNumber(' 1,200.25 '), 1200.25)
})

test('数量显示:按 4 位小数收敛并去掉尾零', () => {
  assert.equal(fmtQty(12.5), '12.5')
  assert.equal(fmtQty('12.5000'), '12.5')
  assert.equal(fmtQty(30), '30')
  assert.equal(fmtQty('1.23456'), '1.2346')
})

test('没填过的行显示空,不印成 0', () => {
  assert.equal(qtyText(''), '')
  assert.equal(qtyText(null), '')
  assert.equal(qtyText(0), '0')
  assert.equal(qtyText('2.50'), '2.5')
})

test('总数量 = 所有子批次数量之和(空行按 0;浮点不产生 0.30000000000000004)', () => {
  assert.equal(totalQtyOf([{ 数量: '0.1' }, { 数量: '0.2' }]), 0.3)
  assert.equal(totalQtyOf([{ 数量: 10 }, { 数量: '' }, { 数量: '2.5' }]), 12.5)
  assert.equal(totalQtyOf([]), 0)
  assert.equal(totalQtyOf(null), 0)
})

test('二维码文本 = 材料名#主批次#总数量', () => {
  assert.equal(selfmadeQrText('BK1-D/10', '261025', 30), 'BK1-D/10#261025#30')
  assert.equal(selfmadeQrText(' BK1-D/10 ', ' 261025 ', '12.5000'), 'BK1-D/10#261025#12.5')
  assert.equal(selfmadeQrText('BK1-D/10', '261025', 0), 'BK1-D/10#261025#0')
  // 材料名/主批次没填全 ⇒ 不生成半截码
  assert.equal(selfmadeQrText('BK1-D/10', '', 30), '')
  assert.equal(selfmadeQrText('', '261025', 30), '')
})
