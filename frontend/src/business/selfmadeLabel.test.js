import { prepareSelfmadeLabel, printSelfmadeLabel } from './selfmadeLabelPrint.js'
import { parseBarcode } from './scanPick.js'
import { parseMaterialCode } from './scanCode.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  LABEL_ROW_KEYS, LABEL_SIZE, PORTRAIT_SIZE, LABEL_TITLE, LABEL_WEIGHT_UNIT, labelRows, selfmadeLabelHtml,
  selfmadeLabelOf, weightWithUnit,
} from './selfmadeLabel.js'

test('卡面三行:物料编码 / 物料批次 / 物料重量(顺序 = 用户口径)', () => {
  assert.deepEqual([...LABEL_ROW_KEYS], ['物料编码', '物料批次', '物料重量'])
  assert.equal(LABEL_TITLE, '自制料标识卡')
})

test('忽略旧单数量和旧码，未填重量无法打印', async () => {
  const old = { 材料名: ' TEST-A/1 ', 主批次: ' 010101 ', 数量: 20, 总数量: 99, 二维码内容: '旧码', 二维码图: '旧图' }
  const empty = selfmadeLabelOf(old)
  assert.deepEqual(labelRows(empty), [['物料编码', 'TEST-A/1'], ['物料批次', '010101'], ['物料重量', '']])
  assert.equal(empty.二维码内容, '')
  assert.equal(await prepareSelfmadeLabel(old), null)
  assert.equal(printSelfmadeLabel(empty, {}), false)
  const card = await prepareSelfmadeLabel({ ...old, 物料重量: '12.5000' })
  assert.equal(card.物料重量, '12.5')
  assert.equal(card.二维码内容, 'TEST-A/1#010101#12.5')
  assert.match(card.二维码图, /^data:image\/png;base64,/)
  const next = await prepareSelfmadeLabel({ ...card, 物料重量: 10 })
  assert.equal(next.二维码内容, 'TEST-A/1#010101#10')
  assert.notEqual(next.二维码图, card.二维码图)
  assert.equal(old.总数量, 99)
})

test('自制料卡面与扫码保留材料名中的 #，从右侧识别批次和重量', async () => {
  for (const code of ['样料2#', '#A#1##', '普通料']) {
    const label = await prepareSelfmadeLabel({ 材料名: code, 主批次: '010102', 物料重量: '800' })
    assert.equal(label.二维码内容, `${code}#010102#800`)
    assert.match(label.二维码图, /^data:image\/png;base64,/)
    assert.ok(selfmadeLabelHtml([label], PORTRAIT_SIZE).includes(`>${code}</span>`))
    const expected = { ok: true, code, batch: '010102', boxQty: 800 }
    assert.deepEqual(parseBarcode(label.二维码内容), { ...expected, qty: 800 })
    assert.deepEqual(parseMaterialCode(label.二维码内容), expected)
  }
  assert.deepEqual(parseBarcode('样料2#'), { ok: true, code: '样料2#', batch: '' })
})

test('卡面三行:值空也保留这一行(少一行现场就不知道那格填什么)', () => {
  const rows = labelRows({ 物料编码: 'A', 物料批次: '', 物料重量: '1' })
  assert.deepEqual(rows, [['物料编码', 'A'], ['物料批次', ''], ['物料重量', '1 kg']])
})

// 2026-12-11 用户口径:「在这个物料重量这里增加对应的单位kg」
test('物料重量带单位 kg:值 + 单位、空值不留单位、手带单位不重复补、二维码仍纯数字', () => {
  assert.equal(LABEL_WEIGHT_UNIT, 'kg')
  assert.equal(weightWithUnit('175'), '175 kg')
  assert.equal(weightWithUnit(12.5), '12.5 kg')
  assert.equal(weightWithUnit(''), '', '空重量不许只剩一个 kg')
  assert.equal(weightWithUnit(null), '')
  assert.equal(weightWithUnit('90kg'), '90kg', '已经带单位就不重复补(不做成 90kg kg)')
  assert.equal(weightWithUnit('90 公斤'), '90 公斤')
  // 三行里只有物料重量带单位,编码/批次不许被污染
  const rows = labelRows(selfmadeLabelOf({ 材料名: 'A', 主批次: 'B', 物料重量: 175 }))
  assert.deepEqual(rows, [['物料编码', 'A'], ['物料批次', 'B'], ['物料重量', '175 kg']])
  // 🔴 二维码内容不许带上单位:仓库扫码按段解析第三段,`Number('175 kg') = NaN` 会扫不动
  const l = selfmadeLabelOf({ 材料名: 'A', 主批次: 'B', 物料重量: 175 })
  assert.equal(l.物料重量, '175', '卡面数据层仍是纯数字')
  assert.equal(l.二维码内容, 'A#B#175')
})

test('自制料固定 75×100 走纸，横向只旋转原三行和右下二维码', async () => {
  const label = await prepareSelfmadeLabel({ 材料名: 'CB<1>', 主批次: 'B&1', 物料重量: 175 })
  const html = selfmadeLabelHtml([label])
  assert.deepEqual(LABEL_SIZE, { w: 75, h: 100 })
  assert.match(html, /@page\{size:75mm 100mm;margin:0\}/)
  assert.match(html, /width:75mm;height:99\.6mm;max-height:99\.6mm/)
  assert.match(html, /padding:6mm/)
  assert.match(html, /flex-direction:column;justify-content:space-between/)
  assert.match(html, /\.sm-field\{display:flex;align-items:flex-start;gap:1mm;font-size:4\.4mm/)
  assert.match(html, /物料重量：<\/span><span class="sm-value">175 kg<\/span>/)
  assert.match(html, /\.sm-sheet img\{align-self:flex-end;display:block;width:30mm;height:30mm;flex:none/)
  const png = Buffer.from(label.二维码图.split(',')[1], 'base64')
  assert.equal(png.readUInt32BE(16), 240)
  assert.equal(png.readUInt32BE(20), 240)
  assert.match(html, /CB&lt;1&gt;/)
  assert.match(html, /B&amp;1/)
  assert.ok(html.includes(label.二维码图))
  const landscape = selfmadeLabelHtml([label], { w: 100, h: 75 }, (key) => key === '物料重量' ? 'Weight' : key)
  assert.match(landscape, /@page\{size:75mm 100mm;margin:0\}/)
  assert.match(landscape, /width:75mm;height:99\.6mm/)
  assert.match(landscape, /rotate\(90deg\) scale\(0\.7\)/)
  assert.doesNotMatch(landscape, /flex-direction:row|\.sm-field\{display:block/)
  const rotated = selfmadeLabelHtml([label], { rotate: true })
  assert.equal(rotated.split('</style>')[1], html.split('</style>')[1])
  assert.doesNotMatch(html, /rotate\(/)
  assert.match(landscape, /Weight：/)
})

test('自制料非法纸型回到竖版，长材料名和批次完整保留且只压缩长卡', async () => {
  const long = await prepareSelfmadeLabel({ 材料名: '料'.repeat(99) + '#', 主批次: '批'.repeat(60), 物料重量: '99999999999999.9999' })
  const short = selfmadeLabelOf({ 材料名: 'DEMO-A', 主批次: 'LOT-0001', 物料重量: '12345' })
  const html = selfmadeLabelHtml([long, short], { w: 70, h: 50 })
  assert.match(html, /@page\{size:75mm 100mm;margin:0\}/)
  assert.equal((html.match(/class="sm-fields sm-compact"/g) || []).length, 1)
  assert.match(html, /\.sm-compact \+ img\{width:36mm;height:36mm/)
  assert.ok(Buffer.from(long.二维码图.split(',')[1], 'base64').readUInt32BE(16) > 240)
  for (const [, value] of labelRows(long)) assert.ok(html.includes('>' + value + '</span>'))
  assert.equal(short.二维码内容, 'DEMO-A#LOT-0001#12345')
})

test('只在相邻标签间换页，空数组不补空白卡', () => {
  const labels = ['A', 'B', 'C'].map((材料名) => selfmadeLabelOf({ 材料名, 主批次: 'Lot', 物料重量: 1 }))
  const html = selfmadeLabelHtml(labels)
  assert.equal((html.match(/class="sm-sheet"/g) || []).length, 3)
  assert.match(html, /\.sm-page \+ \.sm-page\{break-before:page/)
  assert.match(html, /break-inside:avoid/)
  assert.doesNotMatch(html, /break-after/)
  assert.doesNotMatch(selfmadeLabelHtml([]), /class="sm-sheet"/)
})
