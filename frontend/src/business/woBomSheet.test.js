import test from 'node:test'
import assert from 'node:assert/strict'
import QRCode from 'qrcode'
import { parseBarcode } from './scanPick.js'

import {
  colPercents,
  materialQrImage,
  semiChoices,
  sheetHtml, resolveWoBomLookup, woBomStationFeedback,
} from './woBomSheet.js'

/** 服务端真实形状的组装纸面(8 列,与 WoBomSheetService.ASM_COLUMNS 同序) */
function asmSheet() {
  return {
    版式: 'A4_TABLE',
    标题: '组装物料表',
    抬头: [
      { 标签: '工单号', 值: 'GD-2026-10-0229' },
      { 标签: '行号', 值: '1' },
      { 标签: '产品编码', 值: 'C-95-43' },
      { 标签: '产品名称', 值: '1217项目/后置副龙头芯' },
      { 标签: '产品规格', 值: '80*35*184' },
      { 标签: 'BOM来源', 值: '标准组装物料清单' },
      { 标签: '清单单号', 值: 'A-48-41_V0001' },
      { 标签: '版本号', 值: 'V0001' },
    ],
    续页: { 左: 'GD-2026-10-0229 #1', 右: 'C-95-43 1217项目/后置副龙头芯' },
    列: [
      { 标题: '行序', 键: '行序', 宽: 5, 对齐: 'center' },
      { 标题: '子件编码', 键: '子件编码', 宽: 13, 对齐: 'left' },
      { 标题: '子件名称', 键: '子件名称', 宽: 19, 对齐: 'left' },
      { 标题: '子件规格', 键: '子件规格', 宽: 18, 对齐: 'left' },
      { 标题: '计量单位', 键: '计量单位', 宽: 7, 对齐: 'center' },
      { 标题: '标准用量', 键: '标准用量', 宽: 9, 对齐: 'right' },
      { 标题: '损耗量', 键: '损耗量', 宽: 8, 对齐: 'right' },
      { 标题: '备注', 键: '备注', 宽: 12, 对齐: 'left' },
    ],
  }
}

/** 服务端真实形状的混料纸面(8 列) */
function mixSheet() {
  return {
    版式: 'A4_TABLE',
    标题: '混料物料表',
    抬头: [
      { 标签: '工单号', 值: 'GD-2026-10-0229' },
      { 标签: '行号', 值: '1' },
      { 标签: '成品', 值: 'C-95-43 1217项目/后置副龙头芯' },
      { 标签: '混料半成品', 值: 'C-95-43**TB X烧结炭棒/滤芯' },
      { 标签: '排产数量', 值: '24' },
      { 标签: '半成品需求基数', 值: '24' },
      { 标签: '混料清单单号', 值: 'MIX-2026-11-0003' },
      { 标签: '版本号', 值: 'V2026-11-18-03' },
    ],
    续页: { 左: 'GD-2026-10-0229 #1', 右: 'C-95-43 1217项目/后置副龙头芯 C-95-43**TB' },
    列: [
      { 标题: '行序', 键: '行序', 宽: 5, 对齐: 'center' },
      { 标题: '原料编码', 键: '物料编号', 宽: 13, 对齐: 'left' },
      { 标题: '原料名称', 键: '物料名称', 宽: 19, 对齐: 'left' },
      { 标题: '规格型号', 键: '规格型号', 宽: 16, 对齐: 'left' },
      { 标题: '单位', 键: '单位', 宽: 6, 对齐: 'center' },
      { 标题: '添加比例', 键: '添加比例', 宽: 9, 对齐: 'center' },
      { 标题: '单支标准用量', 键: '标准用量', 宽: 11, 对齐: 'right' },
      { 标题: '本工单应配量', 键: '应配量', 宽: 11, 对齐: 'right' },
    ],
  }
}

test('colPercents:折算成百分比且正好铺满 100(最后一列吃余数)', () => {
  const pct = colPercents(asmSheet().列)
  assert.equal(pct.length, 8)
  const sum = pct.reduce((a, b) => a + b, 0)
  assert.ok(Math.abs(sum - 100) < 0.005, `列宽合计应 = 100,实际 ${sum}`)
  // 宽 19 的「子件名称」必须是最大列之一,宽 5 的「行序」必须最小
  assert.ok(pct[2] > pct[0])
  // 脏数据(宽为空/0/负数)不炸,按默认权重 10 处理
  const dirty = colPercents([{ 键: 'a' }, { 键: 'b', 宽: 0 }, { 键: 'c', 宽: -3 }])
  assert.deepEqual(dirty.length, 3)
  assert.ok(Math.abs(dirty.reduce((a, b) => a + b, 0) - 100) < 0.005)
  assert.deepEqual(colPercents([]), [])
})

test('sheetHtml(组装):标题 / 抬头 / 8 个列头 / 明细值原文,一个不少', () => {
  const rows = [
    { 行序: '1', 子件编码: 'A-48-41**TB', 子件名称: 'PP复合阻垢炭棒', 子件规格: '63*50*149.5', 计量单位: '支', 标准用量: '1', 损耗量: '0', 备注: '' },
    { 行序: '2', 子件编码: 'YJ-KG-C12', 子件名称: '阻垢料', 子件规格: '', 计量单位: 'kg', 标准用量: '0.0644', 损耗量: '0', 备注: '首批' },
  ]
  const html = sheetHtml(asmSheet(), rows)
  assert.ok(html.includes('组装物料表'), '纸面标题')
  assert.ok(html.includes('GD-2026-10-0229'), '抬头 工单号')
  assert.ok(html.includes('1217项目/后置副龙头芯'), '抬头 产品名称')
  assert.ok(html.includes('A-48-41_V0001'), '抬头 清单单号')
  // 列头 8 个都要在(方案 §2 明细列)
  for (const h of ['行序', '子件编码', '子件名称', '子件规格', '计量单位', '标准用量', '损耗量', '备注']) {
    assert.ok(html.includes(`>${h}</th>`), `缺列头 ${h}`)
  }
  // 值**原样**出现(前端不许再格式化:0.0644 不能变成 0.06 或 6.44E-2)
  assert.ok(html.includes('>A-48-41**TB</td>'))
  assert.ok(html.includes('>0.0644</td>'))
  assert.ok(html.includes('>首批</td>'))
  // 单据身份行(续页重复的那一行)
  assert.ok(html.includes('GD-2026-10-0229 #1'))
  // 对齐类:行序居中、标准用量右对齐
  assert.ok(html.includes('<td class="c">1</td>'))
  assert.ok(html.includes('<td class="r">0.0644</td>'))
})

test('混料物料表预览和打印保留工艺比例和净用量，不展示投料误差', () => {
  const rows = [
    { 行序: '1', 物料编号: 'YJ-KG-C12', 物料名称: '阻垢料', 规格型号: '', 单位: 'kg', 添加比例: '21.3%', 标准用量: '0.023000', 应配量: '0.552' },
    { 行序: '2', 物料编号: 'YJ-SS-002', 物料名称: '阻垢料', 规格型号: '', 单位: 'kg', 添加比例: '1.0%', 标准用量: '0.001000', 应配量: '0.024' },
  ]
  const html = sheetHtml(mixSheet(), rows)
  assert.ok(html.includes('混料物料表'))
  assert.ok(html.includes('C-95-43**TB X烧结炭棒/滤芯'), '抬头 混料半成品')
  assert.ok(html.includes('MIX-2026-11-0003'), '抬头 混料清单单号')
  assert.doesNotMatch(html, /误差|超额比例|±/)
  for (const h of ['原料编码', '原料名称', '规格型号', '添加比例', '单支标准用量', '本工单应配量']) {
    assert.ok(html.includes(`>${h}</th>`), `缺列头 ${h}`)
  }
  assert.ok(html.includes('>0.023000</td>') && html.includes('>0.552</td>'))
  assert.ok(html.includes('>0.001000</td>') && html.includes('>0.024</td>'))
  assert.ok(html.includes('>21.3%</td>'), '添加比例原样')
  const preview = sheetHtml(mixSheet(), rows, { preview: true })
  assert.doesNotMatch(preview, /误差|超额比例|±/)
  assert.ok(preview.includes('>21.3%</td>') && preview.includes('>0.552</td>'))
})

test('旧版混料纸面保留原始标签与应配量', () => {
  const sheet = mixSheet()
  sheet.抬头.push({ 标签: '超额比例', 值: '3%' })
  const html = sheetHtml(sheet, [{ 行序: '1', 标准用量: '0.023690', 应配量: '0.5686' }])
  assert.ok(html.includes('超额比例') && html.includes('>3%</span>'))
  assert.ok(html.includes('>0.5686</td>'))
  assert.ok(!html.includes('允许投料误差'))
})

test('组装、混料、排产明细都生成商品码，保留前导零并排除批号和需求量', async () => {
  for (const [sheet, key, code] of [[asmSheet(), '子件编码', '00017**TB'], [mixSheet(), '物料编号', 'YJ-料-A']]) {
    const rows = [{ 行序: '1', [key]: ' ' + code + ' ', 批次号: '20260101', 应配量: 9, 标准用量: 2 },
      { 行序: '2', [key]: code }, { 行序: '3', [key]: ' ' }]
    const expected = '0@' + code
    const image = materialQrImage(code)
    assert.equal(decodeURIComponent(image.split(',')[1]),
      await QRCode.toString(expected, { type: 'svg', margin: 4, errorCorrectionLevel: 'M' }))
    assert.deepEqual(parseBarcode(expected), { ok: true, code, batch: '' })
    for (const preview of [true, false]) {
      const html = sheetHtml(sheet, rows, { preview, t: s => s === '二维码' ? 'QR code' : s })
      assert.equal(html.match(/<img /g).length, 2)
      assert.equal(html.split(`src="${image}"`).length, 3)
      assert.ok(html.includes('>QR code</th>'))
      assert.ok(html.includes('colspan="9"'))
      assert.ok(html.includes('break-inside:avoid'))
      assert.equal(sheet.列.length, 8)
    }
  }
  assert.equal(materialQrImage(' '), '')
})

test('跨页长表逐项出码且物料编码不会成为 HTML 属性', () => {
  const rows = Array.from({ length: 80 }, (_, i) => ({ 行序: i + 1, 子件编码: 'X-' + i }))
  rows[0].子件编码 = 'A" onerror="x'
  const html = sheetHtml(asmSheet(), rows)
  assert.equal(html.match(/<img /g).length, rows.length)
  assert.match(html, /alt="A&quot; onerror=&quot;x"/)
  assert.doesNotMatch(html, / onerror="/)
  assert.ok(html.includes(materialQrImage('X-79')))
})

test('sheetHtml:抬头/值做 HTML 转义(规格里有 < > & 也不会破版)', () => {
  const sheet = asmSheet()
  sheet.抬头[4].值 = '<80*35> & "184"'
  const html = sheetHtml(sheet, [])
  assert.ok(html.includes('&lt;80*35&gt; &amp; &quot;184&quot;'))
  assert.ok(!html.includes('<80*35>'))
})

test('sheetHtml:空明细给「（无明细）」而不是空白表格', () => {
  const html = sheetHtml(asmSheet(), [])
  assert.ok(html.includes('（无明细）'))
  // 全空的明细行不画(防脏数据撑出一堆空格子)
  const blank = sheetHtml(asmSheet(), [{ 行序: '', 子件编码: '', 子件名称: '' }])
  assert.ok(blank.includes('（无明细）'))
})

test('组装物料表横打、混料物料表纵打，切换语言和页签不影响方向', () => {
  for (const [sheet, key, orientation] of [
    [asmSheet(), '子件编码', 'landscape'],
    [mixSheet(), '物料编号', 'portrait'],
  ]) {
    const rows = [{ 行序: '1', [key]: 'X' }]
    const t = () => 'Translated'
    const print = sheetHtml(sheet, rows, { t })
    assert.deepEqual(print.match(/@page\{size:A4 \w+/g), [`@page{size:A4 ${orientation}`])
    const preview = sheetHtml(sheet, rows, { preview: true, t })
    assert.ok(!preview.includes('@page'), '预览不该带 @page(会影响整页打印)')
    assert.ok(preview.includes('wbs-wrap'))
    assert.ok(preview.includes('>X</td>') && print.includes('>X</td>'))
  }
})

test('sheetHtml:传入 t 时列头/抬头走翻译,值不动(数据键与业务事实永远原文)', () => {
  const t = (s) => ({ 行序: 'No.', 子件编码: 'Component code', 工单号: 'Work order no.' }[s] || s)
  const html = sheetHtml(asmSheet(), [{ 行序: '1', 子件编码: 'A' }], { t })
  assert.ok(html.includes('>No.</th>'))
  assert.ok(html.includes('Component code'))
  assert.ok(html.includes('Work order no.'))
  assert.ok(html.includes('>A</td>'), '业务事实值不翻译')
})

test('semiChoices:混料半成品候选(去空、编码必填、用量转数字)', () => {
  assert.deepEqual(semiChoices(null), [])
  assert.deepEqual(semiChoices({}), [])
  const list = semiChoices({
    半成品可选: [
      { 编码: 'C-95-43**TB', 名称: 'X烧结炭棒/滤芯', 规格: '', 单件用量: 2 },
      { 编码: '  ', 名称: '空编码', 单件用量: 1 },
      { 编码: 'B-1**TB', 名称: 'B', 单件用量: '1.5' },
    ],
  })
  assert.equal(list.length, 2)
  assert.equal(list[0].编码, 'C-95-43**TB')
  assert.equal(list[0].单件用量, 2)
  assert.equal(list[1].单件用量, 1.5)
})


test('同编码半成品按子件行区分', () => {
  const options = semiChoices({ 半成品可选: [1, 2].map(n => ({
    子件行id: 100 + n, 行序: n, 编码: 'X**TB', 单件用量: n,
  })) })
  assert.deepEqual(options.map(s => [s.子件行id, s.行序, s.单件用量]), [['101', 1, 1], ['102', 2, 2]])
})

test('物料表扫码按二维码精确定位；手输单号查询整单', () => {
  assert.deepEqual(resolveWoBomLookup('  GD-2026-10-0221 '), { params: { orderNo: 'GD-2026-10-0221' } })
  assert.deepEqual(resolveWoBomLookup('0@GD-2026-10-0221@1002'), { params: { orderNo: 'GD-2026-10-0221', lineNo: 2 } })
  assert.equal(resolveWoBomLookup('0@GD-2026-10-0221@1002@M@LL-2026-12-0007').params.lineNo, 2)
  for (const invalid of ['', '0@GD-2026-10-0221@1000', '0@GD-2026-10-0221@x', 'AA@BA@1002',
    '9@GD-1@1002', 'GD-1@1002', '0@GD-1@@1002', '0@@GD-1@1002', '0@GD-1@9999999999999999']) {
    assert.ok(resolveWoBomLookup(invalid).error)
  }
})
test('车间打印反馈区分发送、离线排队和未发送', () => {
  assert.deepEqual(woBomStationFeedback({ queued: true, cached: 0 }), { ok: true, text: '已发送到车间打印电脑' })
  assert.deepEqual(woBomStationFeedback({ queued: true, cached: 1 }), { ok: true, text: '已排队，打印电脑恢复连接后出纸' })
  assert.deepEqual(woBomStationFeedback({ queued: false, message: '未配置打印站' }),
    { ok: false, text: '未配置打印站。未能发送到车间打印电脑，可在电脑端打印' })
})
