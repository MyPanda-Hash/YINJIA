/**
 * mixRecordRows.test.js — 混料记录「单据式列表」纯逻辑单测(2026-12-02)
 *
 * 夹具**照测试账套(HSDZ_MES_TEST)的真实数据形状**写(2026-12-02 直接查
 * `wo_mixing_list` 取证:5 张已保存单 + 2 行未保存草稿,单内 2~5 个物料,
 * 序号是文本 '1'..'5',计划/实际用量 decimal(18,8) 形态 `79.20000000`):
 *
 *   PL2611180001 / GD-2026-11-0009 #1 → 5 个物料(应投合计 160,投料合计 159.4)
 *   PL2611170001 / GD-2026-11-0015 #1 → 2 个物料(应投 107.214,投料 107.214)
 *   草稿(无单号) / GD-2026-10-0089 #3 → 2 个物料(应投 281.41,投料 0.78)
 *
 * 每条断言都对着一条生产口径,改坏必红:
 *   · 单据级列只有组内第一行带跨度,其余为 0(否则整张表塌成一格)
 *   · 单据级列 = 前 9 列,物料列不参与合并(合并了就看不出每行投了多少)
 *   · 数量文案去尾零、差异正负号/着色口径
 *   · 页脚合计只算本页,且抹掉浮点尾差
 *   · 导出 Excel = 明细口径(单据级列逐行重复),列序与页面同一份契约
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  RECORD_COLUMNS,
  DOC_COL_INDEXES,
  docKeyOf,
  toRecordRows,
  spanMethod,
  qtyText,
  diffOf,
  cellText,
  pageSums,
  recordAoa,
} from './mixRecordRows.js'

/* ── 夹具:后端 /px/mix/records 的真实形状 ───────────────────────────── */
const line = (no, code, name, spec, unit, should, actual, batch = '') => ({
  行号: String(no), 物料编号: code, 物料名称: name, 规格型号: spec, 单位: unit,
  应投数量: should, 投料数量: actual, 物料批次: batch,
})

const DOC_DONE = {
  单据编号: 'PL2611180001',
  分组键: 'N|PL2611180001',
  单据状态: '已保存',
  单据日期: '2026-11-18',
  创建时间: '2026-11-18 09:27',
  保存时间: '2026-11-18 09:29',
  工单号: 'GD-2026-11-0009',
  工单行号: 1,
  产品编码: 'T410',
  产品名称: 'T410 滤芯',
  生产线: '炭棒线',
  操作人: 'admin',
  打印次数: 0,
  行数: 5,
  应投合计: 160,
  投料合计: 159.4,
  明细: [
    line(1, 'YJ-XH-002', '鑫恒酸洗（80-250）', '', 'kg', 79.2, 79.0),
    line(2, 'YJ-ZX-003', 'M2-D胶粉', '', 'kg', 53.4, 53.0),
    line(3, 'KG-AJE-A01', 'ANGEL-阻垢', '', 'kg', 15, 15),
    line(4, 'YJ-YPS-002', '依品晟（250-400）', '', 'kg', 4.8, 4.8),
    line(5, 'YJ-SLD-009', '4012T1', '', 'kg', 7.6, 7.6),
  ],
}

const DOC_TWO = {
  单据编号: 'PL2611170001',
  分组键: 'N|PL2611170001',
  单据状态: '已保存',
  单据日期: '2026-11-17',
  工单号: 'GD-2026-11-0015',
  工单行号: 1,
  产品编码: 'C-87',
  产品名称: 'C-87 炭棒',
  行数: 2,
  应投合计: 107.214,
  投料合计: 107.214,
  明细: [
    line(1, 'YJ-TJHZ-001', '雅可比CS（80-200）', '', 'kg', 86.172, 86.172, '20261118001'),
    line(2, 'YJ-YKRS-005', '英克瑞斯椰壳活性炭粉', '150-400目', 'kg', 21.042, 21.042, '20261118002'),
  ],
}

const DOC_DRAFT = {
  单据编号: '',
  分组键: 'D|GD-2026-10-0089#3',
  单据状态: '未保存',
  单据日期: '2026-10-21',
  工单号: 'GD-2026-10-0089',
  工单行号: 3,
  产品编码: '',
  产品名称: '',
  行数: 2,
  应投合计: 281.41,
  投料合计: 0.78,
  明细: [
    line(1, 'YJ-YKRS-005', '英克瑞斯椰完活性炭', '', 'kg', 226.18, 0.39),
    line(2, 'YJ-YKRS-005', '英克瑞斯椰完活性炭', '', 'kg', 55.23, 0.39),
  ],
}

const DOCS = [DOC_DONE, DOC_TWO, DOC_DRAFT]

/* ── ① 分组键 / 行展开 ─────────────────────────────────────────────── */

test('docKeyOf:已保存用单号、草稿用「工单号#行号」,与后端 RECORD_GKEY 同口径', () => {
  assert.equal(docKeyOf(DOC_DONE), 'N|PL2611180001')
  assert.equal(docKeyOf(DOC_DRAFT), 'D|GD-2026-10-0089#3')
  // 服务端没给分组键时按同一套约定现拼(老接口兼容)
  assert.equal(docKeyOf({ 单据编号: 'PL1', 工单号: 'X', 工单行号: 2 }), 'N|PL1')
  assert.equal(docKeyOf({ 单据编号: '', 工单号: 'X', 工单行号: 2 }), 'D|X#2')
})

test('toRecordRows:一张单拆成 N 行,只有组内第一行带跨度', () => {
  const rows = toRecordRows(DOCS)
  assert.equal(rows.length, 5 + 2 + 2, '总行数 = 各单物料数之和')
  assert.deepEqual(rows.slice(0, 5).map((r) => r.__span), [5, 0, 0, 0, 0], '第一张单:5 行合并成一格')
  assert.deepEqual(rows.slice(5, 7).map((r) => r.__span), [2, 0])
  assert.deepEqual(rows.slice(7, 9).map((r) => r.__span), [2, 0], '草稿单同样成组')
  // 每行都指向自己那张单(页面上「物料 → 单据」的对应关系不能丢)
  assert.equal(rows[0].__doc['单据编号'], 'PL2611180001')
  assert.equal(rows[5].__doc['单据编号'], 'PL2611170001')
  assert.equal(rows[7].__doc['单据状态'], '未保存')
  // 行键唯一(el-table row-key 用)
  assert.equal(new Set(rows.map((r) => r.__key)).size, rows.length)
})

test('toRecordRows:没有物料的空单也留一行(不能凭空消失)', () => {
  const rows = toRecordRows([{ 单据编号: 'PL9', 分组键: 'N|PL9', 明细: [] }])
  assert.equal(rows.length, 1)
  assert.equal(rows[0].__span, 1)
  assert.equal(rows[0].__line, null)
})

test('toRecordRows:脏输入不炸(空数组 / 非数组 / 空元素)', () => {
  assert.deepEqual(toRecordRows([]), [])
  assert.deepEqual(toRecordRows(null), [])
  assert.deepEqual(toRecordRows([null, undefined]), [])
})

/* ── ② 合并单元格 ─────────────────────────────────────────────────── */

test('spanMethod:只合并单据级列(前 7 列:单据编号→投料合计),物料列一律不合并', () => {
  assert.deepEqual(DOC_COL_INDEXES, [0, 1, 2, 3, 4, 5, 6], '单据级列 = 列契约里 doc:true 的那 7 列')
  const first = { __span: 5 }
  assert.deepEqual(spanMethod({ row: first, columnIndex: 0 }), { rowspan: 5, colspan: 1 })
  assert.deepEqual(spanMethod({ row: first, columnIndex: 6 }), { rowspan: 5, colspan: 1 })
  // 组内第二行起:跨度 0 ⇒ el-table 不渲染这一格
  assert.deepEqual(spanMethod({ row: { __span: 0 }, columnIndex: 2 }), { rowspan: 0, colspan: 0 })
  // 物料列(7 起)不合并 —— 否则「每行投了多少」看不出来
  assert.equal(spanMethod({ row: first, columnIndex: 7 }), undefined)
  assert.equal(spanMethod({ row: first, columnIndex: RECORD_COLUMNS.length - 1 }), undefined)
})

test('列契约:单据级列在前、物料级列在后,列序号与 DOC_COL_INDEXES 不矛盾', () => {
  const firstLine = RECORD_COLUMNS.findIndex((c) => c.line)
  assert.equal(firstLine, DOC_COL_INDEXES.length, 'doc 列必须连续排在 line 列之前(span 才认列号)')
  assert.ok(RECORD_COLUMNS.every((c) => c.doc || c.line), '每列必须声明 doc 或 line')
  // 用户口径「主要是对投料数量做记录」:投料数量必须是物料级列
  const qtyCol = RECORD_COLUMNS.find((c) => c.key === '投料数量')
  assert.ok(qtyCol && qtyCol.line, '投料数量 = 物料级列(每行一个值)')
})

/* ── ③ 数量 / 差异文案 ─────────────────────────────────────────────── */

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

test('diffOf:投料 − 应投,正=多投 / 负=少投 / 0=刚好', () => {
  assert.deepEqual(diffOf(79.2, 79.0), { text: '-0.2', kind: 'under' })
  assert.deepEqual(diffOf(7.6, 7.6), { text: '0', kind: 'ok' })
  assert.deepEqual(diffOf(15, 15.5), { text: '+0.5', kind: 'over' })
  // 0.1+0.2 这类浮点尾差不能变成 ±0.0000001
  assert.deepEqual(diffOf(0.1, 0.3), { text: '+0.2', kind: 'over' })
  // 没投(草稿 0.39 / 应投 226.18)是新口径下最常见的一格
  assert.deepEqual(diffOf(226.18, 0.39), { text: '-225.79', kind: 'under' })
})

test('cellText:单据级列读 __doc、物料级列读 __line、差异算出来', () => {
  const rows = toRecordRows([DOC_DONE])
  const row = rows[1] // 第二行:跨度 0,但自己那份单据仍然读得到
  const col = (k) => {
    const c = RECORD_COLUMNS.find((x) => x.key === k)
    assert.ok(c, `列契约里必须有「${k}」`)
    return c
  }
  assert.equal(cellText(row, col('单据编号')), 'PL2611180001')
  assert.equal(cellText(row, col('产品名称')), 'T410 滤芯')
  assert.equal(cellText(row, col('应投合计')), '160')
  assert.equal(cellText(row, col('物料编号')), 'YJ-ZX-003')
  assert.equal(cellText(row, col('投料数量')), '53')
  assert.equal(cellText(row, col('差异')), '-0.4')
  // 空单行(没有物料)不会抛:物料列与算出来的差异都给空串(0 会被读成"没投")
  assert.equal(cellText({ __doc: DOC_DONE, __line: null }, col('物料编号')), '')
  assert.equal(cellText({ __doc: DOC_DONE, __line: null }, col('差异')), '')
  assert.equal(cellText({ __doc: DOC_DONE, __line: null }, col('工单号')), 'GD-2026-11-0009')
})

test('列契约:只留 16 列(产品编码/行数 退到悬浮提示),数量三兄弟紧跟物料名', () => {
  assert.equal(RECORD_COLUMNS.length, 16, '16 列才铺得满 1264px 内容区而不截关键字段')
  const keys = RECORD_COLUMNS.map((c) => c.key)
  assert.ok(!keys.includes('产品编码'), '产品编码不占列(进单据编号的悬浮提示)')
  assert.ok(!keys.includes('行数'), '行数不占列(进单据编号的悬浮提示)')
  // 用户口径「主要是对投料数量做记录」:应投/投料/差异 必须紧跟在物料名称后面
  const nameIdx = keys.indexOf('物料名称')
  assert.deepEqual(keys.slice(nameIdx + 1, nameIdx + 4), ['应投数量', '投料数量', '差异'])
})

/* ── ④ 页脚合计 ───────────────────────────────────────────────────── */

test('pageSums:只算本页,累加抹掉浮点尾差', () => {
  const s = pageSums(DOCS)
  assert.equal(s.docs, 3)
  assert.equal(s.lines, 9)
  assert.equal(s.应投合计, Math.round((160 + 107.214 + 281.41) * 10000) / 10000)
  assert.equal(s.投料合计, Math.round((159.4 + 107.214 + 0.78) * 10000) / 10000)
  assert.deepEqual(pageSums(null), { docs: 0, lines: 0, 应投合计: 0, 投料合计: 0 })
})

/* ── ⑤ 导出 Excel ─────────────────────────────────────────────────── */

test('recordAoa:明细口径 —— 一个物料一行,单据级列逐行重复,列序 = 页面列序', () => {
  const aoa = recordAoa(DOCS)
  assert.equal(aoa.length, 1 + 9, '表头 + 9 个物料行')
  assert.equal(aoa[0].length, RECORD_COLUMNS.length)
  assert.deepEqual(aoa[0], RECORD_COLUMNS.map((c) => c.key))
  // 同一张单的 5 个物料行,单据编号/工单号/产品名一个都不缺(拿去筛选才有意义)
  const idx = (k) => RECORD_COLUMNS.findIndex((c) => c.key === k)
  for (let i = 1; i <= 5; i++) {
    assert.equal(aoa[i][idx('单据编号')], 'PL2611180001')
    assert.equal(aoa[i][idx('工单号')], 'GD-2026-11-0009')
    assert.equal(aoa[i][idx('产品名称')], 'T410 滤芯')
  }
  // 数量列是**数字**(Excel 才能求和),差异列带符号
  assert.equal(aoa[2][idx('投料数量')], 53)
  assert.equal(aoa[2][idx('差异')], -0.4)
})

test('recordAoa:表头可走 tt(),数据不受影响', () => {
  const aoa = recordAoa([DOC_TWO], (k) => `EN:${k}`)
  assert.equal(aoa[0][0], 'EN:单据编号')
  assert.equal(aoa[1][0], 'PL2611170001')
})

/* ── ⑥ 页面静态检查(改回"平表"或绕开 tt 就红) ───────────────────── */

test('页面 MixRecordList.vue 走单据式合并 + tt() 文案 + 单据式接口', () => {
  const page = readFileSync(new URL('../core/views/MixRecordList.vue', import.meta.url), 'utf8')
  assert.match(page, /:span-method="spanMethod"/, '单据级列必须靠 span-method 纵向合并(合单生单同款)')
  assert.match(page, /toRecordRows\(/, '行展开必须走纯函数(不在组件里另写一份)')
  assert.match(page, /\/px\/mix\/records/, '取数走按**单据**分页的窄接口,不用平表 queryFormDataList')
  assert.match(page, /import \{ tt \} from '@\/i18n'/, '显示层文案一律 tt()')
  assert.doesNotMatch(page, /queryFormDataList/, '通用报表接口是按物料行分页的,会把一张单劈成两半')
})
