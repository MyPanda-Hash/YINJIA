import test from 'node:test'
import assert from 'node:assert/strict'
import { fmtQty, qtyNumber, qtyText, selfmadeQrText, printWeight } from './selfmadeQty.js'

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

test('打印重量必须是有效正数，精度最多 4 位，保留大数末位', () => {
  for (const bad of ['', null, '0', '0.0000', '-3', '1e2', '1,2', '1.00001', '123456789012345', '2kg']) {
    assert.equal(printWeight(bad), '')
    assert.equal(selfmadeQrText('A', 'B', bad), '')
  }
  assert.equal(printWeight('000.0001'), '0.0001')
  assert.equal(printWeight('99999999999999.9999'), '99999999999999.9999')
})

test('二维码允许材料名包含 #，仍拒绝缺段和含 # 的主批次', () => {
  assert.equal(selfmadeQrText(' BK1-D/10 ', ' 261025 ', '12.5000'), 'BK1-D/10#261025#12.5')
  assert.equal(selfmadeQrText('A#1', 'B', 1), 'A#1#B#1')
  for (const [code, batch] of [['', 'B'], ['A', ''], ['A', 'B#1']]) {
    assert.equal(selfmadeQrText(code, batch, 1), '')
  }
})
