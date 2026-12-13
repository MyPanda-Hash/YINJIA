/**
 * mixRecordRows.test.js — 混料记录「**纸面 17 列**」纯逻辑单测(2026-12-06 改版)
 *
 * 夹具**照后端 `/px/mix/doc` 的真实形状**写(2026-12-06 直接查 `wo_mixing_list` +
 * `MixScanService.docRows` 取证:纸面抬头 11 个单据级字段 + 明细每行 6 个物料级字段)。
 *
 * 每条断言都对着一条生产口径,改坏必红:
 *   · 列契约 = 纸样《成型配料记录》YJ-QR-147 的 17 列,列序一字不差(左四 + 中六 + 右七)
 *   · 单据级列只有一格(rowspan = 物料行数),物料级列每行一个值
 *   · 单元格取值:数据键对不上就是整列空白(踩过的坑),数字去掉尾零
 *   · 空明细也要留一行(否则整张纸只剩表头,左/右那十一格无处显示)
 *   · 页面只做交互与请求:纸面走纯函数、出纸走 A4 横向那一套(2026-12-07 起按钮是「打印」)
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  MIX_SHEET_COLUMNS,
  DOC_CELL_KEYS,
  LINE_CELL_KEYS,
  docSubtitle,
  qtyText,
  toSheetView,
} from './mixRecordRows.js'

/* ── 夹具:`GET /px/mix/doc` 的真实形状(测试账套 PL2611180001) ────────── */
const SHEET = {
  面板: 'MIX_SCAN',
  单据编号: 'PL2611180001',
  标题: '成型配料记录',
  文件编码: 'YJ-QR-147',
  序号: 3,
  工单号: 'GD-2026-11-0009',
  工单行号: 1,
  车间: '成型1线',
  产品编号: 'T410',
  产品名称: 'T410 滤芯',
  配方版本号: 'V2',
  开始时间: '2026-11-18 09:01',
  结束时间: '2026-11-18 09:20',
  转速: '1200',
  配料批次号: 'PL2611180001',
  物料水分: '8.5%',
  配料人: 'zhangsan',
  确认人: 'lisi',
  打印次数: 1,
  明细: [
    { 物料编号: 'YJ-XH-002', 物料名: '鑫恒酸洗（80-250）', 添加比例: '49.50%', 应投重量: '79.2', 实投重量: '79', 物料批次: '20261118001' },
    { 物料编号: 'YJ-ZX-003', 物料名: 'M2-D胶粉', 添加比例: '33.38%', 应投重量: '53.4', 实投重量: '53', 物料批次: '20261118002' },
  ],
}

const EMPTY_SHEET = { ...SHEET, 明细: [] }

/* ── ① 列契约 = 纸样 17 列 ─────────────────────────────────────────── */

test('列契约:纸样《成型配料记录》17 列,列序一字不差(左四 + 中六 + 右七)', () => {
  assert.deepEqual(MIX_SHEET_COLUMNS.map((c) => c.key), [
    '序号', '车间', '产品编号', '配方版本号',
    '物料编号', '物料名', '添加比例', '应投重量', '实投重量', '物料批次',
    '开始时间', '结束时间', '转速', '配料批次号', '物料水分', '配料人', '确认人',
  ])
  assert.equal(MIX_SHEET_COLUMNS.length, 17)
})

test('列契约:左四 + 右七 = 单据级(整单只有一格),中间六列 = 物料级', () => {
  assert.deepEqual(DOC_CELL_KEYS, [
    '序号', '车间', '产品编号', '配方版本号',
    '开始时间', '结束时间', '转速', '配料批次号', '物料水分', '配料人', '确认人',
  ])
  assert.deepEqual(LINE_CELL_KEYS, ['物料编号', '物料名', '添加比例', '应投重量', '实投重量', '物料批次'])
  // 纸面「实投重量」是用户说的"电子秤实际多少"那一列,必须留在物料级(一行一个值)
  assert.ok(LINE_CELL_KEYS.includes('实投重量'))
})

/* ── ② 视图模型:单据级格子 + 物料行 ───────────────────────────────── */

test('toSheetView:单据级格子出一份,rowspan = 物料行数', () => {
  const v = toSheetView(SHEET)
  assert.equal(v.title, '成型配料记录')
  assert.equal(v.code, 'YJ-QR-147')
  assert.equal(v.rowspan, 2, '2 个物料 ⇒ 左/右那十一格各跨 2 行')
  assert.deepEqual(v.docCells.map((c) => c.text), [
    '3', '成型1线', 'T410', 'V2',
    '2026-11-18 09:01', '2026-11-18 09:20', '1200', 'PL2611180001', '8.5%', 'zhangsan', 'lisi',
  ])
})

test('toSheetView:物料行按「物料编号/物料名/添加比例/应投/实投/物料批次」取值', () => {
  const v = toSheetView(SHEET)
  assert.equal(v.rows.length, 2)
  assert.deepEqual(v.rows[0].values, ['YJ-XH-002', '鑫恒酸洗（80-250）', '49.50%', '79.2', '79', '20261118001'])
  assert.deepEqual(v.rows[1].values, ['YJ-ZX-003', 'M2-D胶粉', '33.38%', '53.4', '53', '20261118002'])
})

test('toSheetView:新记录的主单号、额外比例和逐秤数据不改变原版纸面', () => {
  const original = toSheetView(SHEET)
  const current = toSheetView({
    ...SHEET,
    混料主单号: 'HL14',
    明细: SHEET.明细.map((r) => ({
      ...r, 配方比例: '50%', 本锅应投比例: r.添加比例, 实际投料比例: '49.10%',
      称量明细: [{ 重量: 30 }, { 重量: 49 }],
    })),
  })
  assert.deepEqual(current.heads, original.heads)
  assert.deepEqual(current.rowCells, original.rowCells)
})

test('toSheetView.rowCells:按 17 列原序渲染,单据级列只在第一行出格子(带 rowspan)', () => {
  const v = toSheetView(SHEET)
  const r0 = v.rowCells[0].filter(Boolean)
  assert.equal(r0.length, 17, '第一行 17 格都要有')
  assert.deepEqual(r0.map((c) => c.key), MIX_SHEET_COLUMNS.map((c) => c.key), '列序必须是纸样那 17 列')
  assert.equal(r0.filter((c) => c.doc).length, 11, '左四 + 右七 = 11 个单据级格子')
  assert.ok(r0.filter((c) => c.doc).every((c) => c.rowspan === 2), '单据级格子跨满 2 个物料行')
  // 位置也要对:第 1 格是序号、第 5 格是物料编号、第 11 格是开始时间(中间六列夹在两坨合并格之间)
  assert.equal(r0[0].key, '序号')
  assert.equal(r0[4].key, '物料编号')
  assert.equal(r0[10].key, '开始时间')
  // 第二行只剩中间六列(单据级那 11 格由上一行跨下来,不能重复渲染,否则整行错列)
  const r1 = v.rowCells[1].filter(Boolean)
  assert.equal(r1.length, 6)
  assert.ok(r1.every((c) => !c.doc))
  assert.deepEqual(r1.map((c) => c.key), LINE_CELL_KEYS)
})

test('toSheetView:空明细也留一行(只在表头下面没有格子,左/右那十一格就无处显示)', () => {
  const v = toSheetView(EMPTY_SHEET)
  assert.equal(v.rowspan, 1)
  assert.equal(v.rows.length, 1)
  assert.deepEqual(v.rows[0].values, ['', '', '', '', '', ''])
  // 单据级格子照样有值(车间/配方版本号/签字不因为没明细就消失)
  assert.equal(v.docCells[1].text, '成型1线')
  assert.equal(v.docCells[10].text, 'lisi')
})

test('toSheetView:脏输入不炸,缺字段给空串(老单据没有工艺参数)', () => {
  for (const bad of [null, undefined, {}, { 明细: 'x' }]) {
    const v = toSheetView(bad)
    assert.equal(v.rowspan, 1)
    assert.equal(v.rows.length, 1)
    assert.equal(v.docCells[0].text, '')
    assert.equal(v.code, 'YJ-QR-147', '缺文件编码时兜纸样那个号')
  }
})

test('toSheetView:表头可走 tt(),数据不受影响', () => {
  const v = toSheetView(SHEET, (k) => `EN:${k}`)
  assert.equal(v.heads[0], 'EN:序号')
  assert.equal(v.docCells[0].text, '3')
})

test('toSheetView.columns:页面用**百分比**铺满整宽(定宽会把右侧工艺参数挤出屏幕)', () => {
  const v = toSheetView(SHEET)
  assert.equal(v.columns.length, 17)
  const sum = v.columns.reduce((s, c) => s + c.pct, 0)
  assert.ok(Math.abs(sum - 100) < 0.05, `17 列比例合计必须是 100%(实际 ${sum})`)
  assert.ok(v.columns.every((c) => c.pct > 0), '每列都要有正的百分比')
  // width 是纸样列宽(px 口径),页面用它折算百分比
  assert.ok(v.columns.every((c) => c.width > 0))
})

/* ── ③ 数量文案 ───────────────────────────────────────────────────── */

test('qtyText:去尾零、最多 4 位小数;空值给空串(不是 0)', () => {
  assert.equal(qtyText(79.2), '79.2')
  assert.equal(qtyText('7.60000000'), '7.6')
  assert.equal(qtyText(21.042), '21.042')
  assert.equal(qtyText(0), '0')
  assert.equal(qtyText(86.17200001), '86.172', '浮点尾差不外泄')
  assert.equal(qtyText(null), '')
  assert.equal(qtyText(undefined), '')
  assert.equal(qtyText(''), '')
})

test('toSheetView:重量列按 qtyText 收敛尾零,但比例列原样保留百分号', () => {
  const v = toSheetView({
    ...SHEET,
    明细: [{ 物料编号: 'A', 物料名: 'B', 添加比例: '18.67%', 应投重量: '86.17200000', 实投重量: 86.172 }],
  })
  assert.equal(v.rows[0].values[2], '18.67%')
  assert.equal(v.rows[0].values[3], '86.172')
  assert.equal(v.rows[0].values[4], '86.172', '数字按 qtyText 收敛(不出现 86.17200000000001)')
})

/* ── ⑤ 左侧单据选择 ───────────────────────────────────────────────── */

test('docSubtitle:左列表副标题 = 产品 · 工单 · 行数', () => {
  assert.equal(docSubtitle({ 产品名称: 'T410 滤芯', 工单号: 'GD-1', 行数: 5 }), 'T410 滤芯 · GD-1 · 5 项')
  assert.equal(docSubtitle({ 工单号: 'GD-1' }), 'GD-1')
  assert.equal(docSubtitle(null), '')
})

/* ── ⑥ 页面静态检查(改回"平表"或绕开纸面契约就红) ───────────────── */

test('页面 MixRecordList.vue 走「左侧单据选择 + 右侧 17 列纸面」', () => {
  const page = readFileSync(new URL('../core/views/MixRecordList.vue', import.meta.url), 'utf8')
  assert.match(page, /toSheetView\(/, '纸面视图必须走纯函数(不在组件里另写一份 17 列)')
  assert.match(page, /:rowspan="cell\.rowspan"/, '左四 + 右七列必须靠 rowspan 整单合并(与纸面一致)')
  assert.doesNotMatch(page, /mr-pots|mr-weights|MixWeighHistory/)
  assert.match(page, /view\.rowCells/, '按 17 列原序逐格渲染(单据级格子夹在中间六列两侧)')
  assert.match(page, /\/px\/mix\/records/, '左侧列表走按**单据**分页的窄接口')
  assert.match(page, /\/px\/mix\/doc/, '选中单据后取纸面抬头 + 明细')
  assert.match(page, /import \{ tt \} from '@\/i18n'/, '显示层文案一律 tt()')
  assert.doesNotMatch(page, /queryFormDataList/, '通用报表接口是按物料行分页的,会把一张单劈成两半')
  // 已经被替换掉的上一版(16 列单据式列表)不该留下痕迹
  assert.doesNotMatch(page, /span-method/, '2026-12-02 的 el-table 合并列表已按用户口径换成纸面')
})

test('页面 MixRecordList.vue:工具栏是「打印」(A4 横向),不再是导出 Excel', () => {
  const page = readFileSync(new URL('../core/views/MixRecordList.vue', import.meta.url), 'utf8')
  // 2026-12-07 用户口径:「混料记录不是要导出,而是要打印,打印的大小就是 A4 纸横过来」
  assert.match(page, /printInPage\(/, '出纸走全系统唯一的浏览器打印层(printInPage)')
  assert.match(page, /mixSheetHtml\(/, '按《成型配料记录》那套版式出纸 —— 与打印代理同一张纸(A4 横向)')
  assert.match(page, /buildMixSlipPayload\(/, '载荷走混料单专用口径(纸面抬头 + 明细),别自己拼一份')
  assert.match(page, /\/px\/mix\/printed/, '出纸成功要留痕(打印次数 +1)')
  assert.doesNotMatch(page, /导出 Excel/, '导出 Excel 已按用户口径换成打印')
  assert.doesNotMatch(page, /sheetAoa|xlsx/, '导出的二维表与 xlsx 依赖一并删掉(代码规范 E1 无死代码)')
})

test('页面 MixRecordList.vue:每个 tt() 文案都有英文译名(否则切 en 还是中文)', () => {
  const page = readFileSync(new URL('../core/views/MixRecordList.vue', import.meta.url), 'utf8')
  const en = readFileSync(new URL('../i18n/locales/en.js', import.meta.url), 'utf8')
  const keys = [...page.matchAll(/tt\('([^']+)'\)/g)].map((m) => m[1])
  const missing = [...new Set(keys)].filter((k) => !en.includes(`'${k}'`) && !en.includes(`"${k}"`))
  assert.deepEqual(missing, [], '这些文案缺英文译名: ' + missing.join(' / '))
  assert.ok(new Set(keys).size > 20, '页面文案不该被抽空')
})

test('页面 MixRecordList.vue:老单据要给出"为什么空"的说明', () => {
  const page = readFileSync(new URL('../core/views/MixRecordList.vue', import.meta.url), 'utf8')
  // 2026-12-06 起才有 转速/物料水分/物料批次;改造前保存的单必然空 —— 不解释就像"数据丢了"
  assert.match(page, /const legacyNote = computed/, '要有老单据判定(legacyNote)')
  // 判据 = 保存时间早于 2026-12-06(2026-12-07 起确认人不再随提交写,不能当判据)
  assert.match(page, /saved >= '2026-12-06'/, '判据用 保存时间')
  assert.match(page, /class="mr-legacy"/, '说明条要挂在纸面上方')
  assert.match(page, /\.mr-legacy \{/, '说明条要有自己的样式(淡黄底提示,不是报错)')
})

test('页面 MixRecordList.vue:左栏不许顶出栏外 —— 日期改两个单日期框,带搜索与展开', () => {
  const page = readFileSync(new URL('../core/views/MixRecordList.vue', import.meta.url), 'utf8')
  // 2026-12-04 现场:区间日期控件(el-date-editor--daterange)默认 350px 起步,
  // 塞进 268px 的左栏会把「开始日期 至 结束日期」顶到纸面区上
  assert.doesNotMatch(page, /type="daterange"/, '左栏日期不能用区间控件(350px 起步,必然溢出)')
  assert.match(page, /class="mr-side-dates"/, '日期用「开始 / 至 / 结束」两个单日期框拼一行')
  assert.match(page, /:prefix-icon="Search"/, '搜索框要有放大镜,让人一眼看出能搜')
  assert.match(page, /WIDE_KEY/, '展开状态要记在本地(localStorage)')
  assert.match(page, /is-wide/, '左栏要有展开态(长单号/产品名不被省略号截断)')
  assert.match(page, /toggleWide/, '标题右侧要有展开/收起按钮')
  assert.match(page, /\.mr-side \{[^}]*overflow: hidden/, '左栏要裁掉溢出,任何控件都不许压到纸面区')
})
