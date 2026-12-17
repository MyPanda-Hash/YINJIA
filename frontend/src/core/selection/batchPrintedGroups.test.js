/**
 * batchPrintedGroups.test.js —— 「已打印相同行号先汇总、点开看明细」的回归闸（2026-12-17）。
 *
 * 用口径原文当测试名，出问题时一眼对得上用户诉求。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import {
  PRINTED_GROUP_PREFIX, buildPrintedViewRows, groupPrintedRows,
  printedGroupKeyOf, roundTo, sumRowsField, sumRowsMap,
} from './batchPrintedGroups.js'

const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8')

const printedRow = (labelId, over = {}) => ({
  lineKey: `PO-1#7@${labelId}`,
  行号: '1.00',
  物料编码: 'YJ-AJ-003',
  物料名称: 'PP棉',
  规格型号: '63.1*69*',
  计量单位: '套',
  小数位数: 0,
  数量: 10,
  已送数量: 0,
  已退回数量: 0,
  剩余数量: 10,
  可送上限: 10,
  金蝶未入库数量: 80,
  在途占用数量: 0,
  占用单据: '',
  批次号: `20261216-0${labelId}`,
  打印单号: `MQ-${labelId}`,
  打印时间: `2026-12-16 08:00:0${labelId}`,
  rowKind: 'printed',
  ...over,
})

test('相同行号的已打印批次按「订单行」归到一组；行号/物料取首行，数量类求和', () => {
  const rows = [
    printedRow(1, { 数量: 30, 已送数量: 5, 剩余数量: 25, 可送上限: 25 }),
    printedRow(2, { 数量: 20, 已送数量: 0, 剩余数量: 20, 可送上限: 20 }),
    printedRow(3, { lineKey: 'PO-1#8@3', 行号: '2.00', 物料编码: 'YJ-AJ-004', 数量: 7, 剩余数量: 7 }),
  ]
  const groups = groupPrintedRows(rows)
  assert.equal(groups.length, 2)
  assert.equal(groups[0].key, 'PO-1#7')
  assert.equal(groups[0].count, 2)
  assert.equal(groups[0].rows.length, 2)
  const s = groups[0].summary
  assert.equal(s.__group, true)
  assert.equal(s.lineKey, PRINTED_GROUP_PREFIX + 'PO-1#7')
  assert.equal(s.行号, '1.00')
  assert.equal(s.物料编码, 'YJ-AJ-003')
  assert.equal(s.数量, 50)
  assert.equal(s.已送数量, 5)
  assert.equal(s.剩余数量, 45)
  assert.equal(s.可送上限, 45)
  // 订单行级字段（组内一样）取首行而不是求和
  assert.equal(s.金蝶未入库数量, 80)
  assert.equal(s.在途占用数量, 0)
  assert.deepEqual(s.__batchNos, ['20261216-01', '20261216-02'])
  assert.deepEqual(s.__printDocs, ['MQ-1', 'MQ-2'])
  assert.equal(s.__latestPrintTime, '2026-12-16 08:00:02')
  // 第二组是单行（第 3 个打印记录，行号 2.00 / 另一个订单行）
  assert.equal(groups[1].key, 'PO-1#8')
  assert.equal(groups[1].count, 1)
  assert.equal(groups[1].rows[0].lineKey, 'PO-1#8@3')
})

test('默认折叠：同组多行只出一行汇总；展开后汇总行 + 全部明细都在，单行组不套汇总', () => {
  const rows = [
    printedRow(1),
    printedRow(2),
    printedRow(3, { lineKey: 'PO-1#8@3', 行号: '2.00' }),
  ]
  const groups = groupPrintedRows(rows)
  const collapsed = buildPrintedViewRows(groups, new Set())
  assert.equal(collapsed.length, 2, '2 行组折叠成 1 行 + 单行组 1 行')
  assert.equal(collapsed[0].__group, true)
  assert.equal(collapsed[1].lineKey, 'PO-1#8@3')
  const expanded = buildPrintedViewRows(groups, new Set(['PO-1#7']))
  assert.equal(expanded.length, 4)
  assert.equal(expanded[0].__group, true)
  assert.deepEqual(expanded.slice(1, 3).map((r) => r.lineKey), ['PO-1#7@1', 'PO-1#7@2'])
  assert.equal(expanded[3].lineKey, 'PO-1#8@3')
  // Set / 数组两种展开态入参等价
  assert.deepEqual(
    expanded.map((r) => r.lineKey),
    buildPrintedViewRows(groups, ['PO-1#7']).map((r) => r.lineKey),
  )
})

test('展开态按分组 key 独立：展开一组不影响另一组', () => {
  const rows = [
    printedRow(1), printedRow(2),
    printedRow(3, { lineKey: 'PO-1#8@3', 行号: '2.00' }),
    printedRow(4, { lineKey: 'PO-1#8@4', 行号: '2.00' }),
  ]
  const groups = groupPrintedRows(rows)
  const view = buildPrintedViewRows(groups, new Set(['PO-1#8']))
  assert.equal(view[0].__group, true)
  assert.equal(view[1].__group, true)
  assert.equal(view[2].lineKey, 'PO-1#8@3')
  assert.equal(view[3].lineKey, 'PO-1#8@4')
})

test('状态汇总：全部已完成才算已完成；全部占用才算占用满', () => {
  const oneDone = groupPrintedRows([
    printedRow(1, { 已完成: true }), printedRow(2, { 已完成: false }),
  ])[0].summary
  assert.equal(oneDone.已完成, false)
  const allDone = groupPrintedRows([
    printedRow(1, { 已完成: true }), printedRow(2, { 已完成: true }),
  ])[0].summary
  assert.equal(allDone.已完成, true)
  const allOcc = groupPrintedRows([
    printedRow(1, { 占用满: true }), printedRow(2, { 占用满: true }),
  ])[0].summary
  assert.equal(allOcc.占用满, true)
  const someOcc = groupPrintedRows([
    printedRow(1, { 占用满: true }), printedRow(2, { 占用满: false }),
  ])[0].summary
  assert.equal(someOcc.占用满, false)
})

test('兜底：没有 lineKey 时按「行号 + 物料编码」分组；小数求和去浮点尾数', () => {
  assert.equal(printedGroupKeyOf({ 行号: '1.00', 物料编码: 'A' }), '1.00|A')
  const g = groupPrintedRows([
    printedRow(1, { 数量: 0.1, 小数位数: 2 }),
    printedRow(2, { 数量: 0.2, 小数位数: 2 }),
  ])[0]
  assert.equal(g.summary.数量, 0.3)
  assert.equal(roundTo(0.30000000000000004, 2), 0.3)
  assert.equal(sumRowsField([{ a: 1 }, { a: 2 }], 'a', 0), 3)
  assert.equal(sumRowsMap([{ lineKey: 'a' }, { lineKey: 'b' }], { a: 1.25, b: 2.25 }, 2), 3.5)
})

/* ── 接线 + 多语言守卫（组件改了却没接上 / 新词条漏语言包，这里直接红） ── */
test('@分批送料 已打印层接上分组汇总与展开态', () => {
  const comp = read('../views/BatchSendDialog.vue')
  assert.match(comp, /groupPrintedRows\(printedRows\.value\)/, '已打印行没走分组')
  assert.match(comp, /buildPrintedViewRows\(/, '显示行没走折叠/展开拍平')
  assert.match(comp, /:data="printedViewRows"/, '已打印表没绑汇总后的显示行')
  assert.match(comp, /togglePrintedGroup\(row\)/, '缺展开/收起点击')
  assert.match(comp, /expandedPrintedKeys/, '缺已展开分组的状态')
  assert.match(comp, /row\.__group/, '汇总行需要单独渲染')
})

test('@多语言 新增 5 条词条在 10 个语言包都有且不是中文原文', () => {
  const keys = ['展开批次明细', '收起批次明细', '个批次', '同一行号已打印的批次已汇总，点击行号展开看明细', '多个']
  const locales = ['en', 'zh-TW', 'ja', 'ko', 'es', 'fr', 'de', 'ru', 'vi', 'th']
  for (const l of locales) {
    const text = read(`../../i18n/locales/${l}.js`)
    for (const key of keys) {
      const hit = new RegExp(`'${key}':\\s*'([^']+)'`).exec(text)
      assert.ok(hit, `${l}.js 缺词条「${key}」`)
      assert.notEqual(hit[1].trim(), key, `${l}.js 的「${key}」还是中文原文`)
    }
  }
})
