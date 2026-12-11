/**
 * woBomSheet.test.js —— 工单物料表纸面/纯逻辑的护栏(2026-12-11)
 *
 * 钉死三件容易回归的事:
 *   ① 列宽按权重折算后**正好铺满 100%**(少一列/多一列都会让 A4 版面错位);
 *   ② 纸面 HTML 里出现的是**服务端下发的值原文**(前端不许自己格式化/换算);
 *   ③ 打印类型 code 与后端 `PrintStationController.PRINT_TYPES` 逐字一致(改名 = 派单失败)。
 * 另外覆盖:抬头 / 明细表头 / 单据身份行(续页重复)/ 空明细兜底 / 转义 / 入队结果文案。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  KIND_ASM,
  KIND_MIX,
  PRINT_TYPE_ASM,
  PRINT_TYPE_MIX,
  colPercents,
  printTypeOf,
  semiChoices,
  sheetHtml,
  stationMessage,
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
      { 标签: '超额比例', 值: '3%' },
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

test('打印类型 code 必须与后端 PRINT_TYPES 逐字一致', () => {
  assert.equal(PRINT_TYPE_ASM, 'WO_ASM_BOM_SHEET')
  assert.equal(PRINT_TYPE_MIX, 'WO_MIX_BOM_SHEET')
  assert.equal(printTypeOf(KIND_ASM), PRINT_TYPE_ASM)
  assert.equal(printTypeOf(KIND_MIX), PRINT_TYPE_MIX)
  // 认不出(空/脏值)按组装 —— 与页面默认页签一致,不会因为少传一个字段就报错
  assert.equal(printTypeOf(''), PRINT_TYPE_ASM)
  assert.equal(printTypeOf('ASSEMBLY'), PRINT_TYPE_ASM)
})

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

test('sheetHtml(混料):本工单应配量 + 添加比例 + 需求基数都在纸上', () => {
  const rows = [
    { 行序: '1', 物料编号: 'YJ-KG-C12', 物料名称: '阻垢料', 规格型号: '', 单位: 'kg', 添加比例: '21.3%', 标准用量: '0.023690', 应配量: '0.5686' },
    { 行序: '2', 物料编号: 'YJ-SS-002', 物料名称: '阻垢料', 规格型号: '', 单位: 'kg', 添加比例: '1.0%', 标准用量: '0.001030', 应配量: '0.0247' },
  ]
  const html = sheetHtml(mixSheet(), rows)
  assert.ok(html.includes('混料物料表'))
  assert.ok(html.includes('C-95-43**TB X烧结炭棒/滤芯'), '抬头 混料半成品')
  assert.ok(html.includes('MIX-2026-11-0003'), '抬头 混料清单单号')
  assert.ok(html.includes('3%'), '抬头 超额比例')
  for (const h of ['原料编码', '原料名称', '规格型号', '添加比例', '单支标准用量', '本工单应配量']) {
    assert.ok(html.includes(`>${h}</th>`), `缺列头 ${h}`)
  }
  assert.ok(html.includes('>0.5686</td>'), '应配量原样')
  assert.ok(html.includes('>21.3%</td>'), '添加比例原样')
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

test('sheetHtml:预览壳与打印纸面同源(只多一层白纸容器)', () => {
  const rows = [{ 行序: '1', 子件编码: 'X', 子件名称: 'Y' }]
  const print = sheetHtml(asmSheet(), rows)
  const preview = sheetHtml(asmSheet(), rows, { preview: true })
  assert.ok(print.includes('@page{size:A4 portrait'), '打印版必须钉死 A4 纵向(方案 §2)')
  assert.ok(!preview.includes('@page'), '预览不该带 @page(会影响整页打印)')
  assert.ok(preview.includes('wbs-wrap'))
  assert.ok(preview.includes('>X</td>'), '预览与打印是同一份内容')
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


test('stationMessage:已入队/离线进缓存/一台都没订阅 三种口径', () => {
  // 已发送
  assert.deepEqual(stationMessage({ queued: true, online: true, message: '' }), { ok: true, text: '已发送' })
  // 目标电脑离线但缓存开着 ⇒ 已排队,恢复后补打(不能报失败,否则现场会再点一次)
  const cached = stationMessage({ queued: true, online: false, cached: 1, message: '' })
  assert.equal(cached.ok, true)
  assert.ok(cached.text.includes('补打'))
  // 没有可用站点 ⇒ 明确提示到电脑端出纸(方案 §4)
  const none = stationMessage({ queued: false, online: false, message: '' })
  assert.equal(none.ok, false)
  assert.ok(none.text.includes('电脑端'))
  // 服务端给了原因就原样显示(不吞掉),但补一句"也能到电脑端打"(现场马上有替代路径)
  const why = stationMessage({ queued: false, message: '没有可用的打印电脑:请打开自动打印' })
  assert.equal(why.ok, false)
  assert.ok(why.text.startsWith('没有可用的打印电脑:请打开自动打印'))
  assert.ok(why.text.includes('电脑端「工单物料表」'))
  // 服务端已经说了电脑端 ⇒ 不重复追加
  const already = stationMessage({ queued: false, message: '没有可用的打印电脑:可到电脑端「工单物料表」出纸' })
  assert.equal(already.text, '没有可用的打印电脑:可到电脑端「工单物料表」出纸')
})
