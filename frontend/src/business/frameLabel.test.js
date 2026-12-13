import test from 'node:test'
import assert from 'node:assert/strict'
import { frameLabels, validFrameCount } from './frameLabel.js'
import { semiLabelHtml } from './semiLabel.js'
import { parseWorkOrderCode } from './scanCode.js'

const doc = {
  产品编码: 'A-32-32', 工单号: 'GD-2026-12-0017', 工单行号: 1, 混料单号: 'PL123',
  生产日期: '2026-12-14', 打印时间: '2026-12-14 23:59:59', 配料批次号: '2026121301',
  批次号: '20261214-01', 二维码内容: 'A-32-32|20261214-01', 张数: 3,
}

test('工单码拆行并限制整框张数', () => {
  assert.equal(parseWorkOrderCode('0@GD-2026-12-0017@1001').line, 1)
  for (const n of [1, 3, '100']) assert.ok(validFrameCount(n))
  for (const n of [undefined, '', -1, 0, 0.3, 101, '3.5', '3e1']) assert.ok(!validFrameCount(n))
})

test('一框一标，补打仍用首次确认日期和碳棒批次，不沿用袋标重量', () => {
  const labels = frameLabels(doc, 'data:image/png;base64,AA')
  assert.equal(labels.length, 3)
  for (const label of labels) {
    assert.equal(label.生产日期, '2026-12-14')
    assert.equal(label.二维码内容, 'A-32-32|20261214-01')
    assert.equal(label.批次, '20261214-01')
    assert.equal(label.订单编号, 'GD-2026-12-0017#1')
    assert.equal(label.重量, 0)
  }
  const html = semiLabelHtml(labels)
  assert.match(html, /@page\{size:75mm 100mm;margin:0\}/)
  assert.match(html, /width:75mm;height:99\.6mm;max-height:99\.6mm/)
  assert.equal(html.match(/<img /g).length, 3)
  assert.equal(html.match(/2026-12-14/g).length, 3)
  assert.ok(!html.includes(doc.配料批次号))
})

test('缺码、错批次、缺日期不能打印', () => {
  assert.deepEqual(frameLabels(doc, ''), [])
  for (const patch of [{ 二维码内容: 'A-32-32|2026121301|12.5' }, { 生产日期: '' }, { 张数: 101 }])
    assert.deepEqual(frameLabels({ ...doc, ...patch }, 'image'), [])
})
