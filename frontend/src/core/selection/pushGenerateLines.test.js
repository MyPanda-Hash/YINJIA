import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildDocsPayload,
  capOf,
  defaultPickKeys,
  docSummary,
  hasKingdeeQty,
  isPrintedRow,
  kingdeeShort,
  kingdeeUnrecvOf,
  pickedCount,
  picksOf,
  rowSelectable,
  sumPicked,
} from './pushGenerateLines.js'

/**
 * pushGenerateLines.test.js — 统一生单对话框(勾选行 + 本次数量)的纯函数单测
 *
 * 覆盖用户口径(2026-10-31):
 *   ① 生单要能**勾选**、能**选数量**(未勾选/数量 0 的行不进新单);
 *   ② 批量生单 = 多张来源单一起挑行 → 每张单各自生成一条提交体;
 *   ③ 已打印隔离行必须显式勾;2026-12-15 起号在明细行 ⇒ 一张单可以带多个号,**不再按号拆单**;
 *   ④ 可生单上限与后端同公式(超送比例),隔离行按服务端上限(不可超)。
 */

const orderRow = (key, qty, sent = 0, returned = 0, extra = {}) => ({
  lineKey: key, rowKind: 'order', 数量: qty, 已送数量: sent, 已退回数量: returned, 剩余数量: qty - sent + returned, ...extra,
})
const printedRow = (key, qty, sent, batch) => ({
  lineKey: key, rowKind: 'printed', 数量: qty, 已送数量: sent, 剩余数量: qty - sent, 可送上限: qty - sent, 批次号: batch,
})

test('capOf:订单行按「数量×(1+比例)−已送+已退回」,隔离行按服务端上限', () => {
  assert.equal(capOf(orderRow('A#1', 100, 40), 0), 60)
  assert.equal(capOf(orderRow('A#1', 100, 40), 10), 70)
  assert.equal(capOf(orderRow('A#1', 100, 40, 5), 0), 65)
  // 隔离行:即使比例 50% 也不能超过未生单量(印在标签上的量是定死的)
  assert.equal(capOf(printedRow('A#1@9', 50, 10, '20261031'), 50), 40)
  assert.equal(capOf(null), 0)
})

test('打印分单只分配数量，不减少原订单行超送额度', () => {
  const free = orderRow('DEMO#1', 50, 0, 0, { 订单数量: 1000, 已打印数量: 950, 小数位数: 0 })
  const labels = [printedRow('DEMO#1@1', 600, 0, 'LOT-A'), printedRow('DEMO#1@2', 350, 0, 'LOT-B')]
  assert.equal(capOf(free, 20), 250)
  assert.equal(capOf(free, 50), 1000 * 1.5 - 950)
  for (const ratio of [0, 20, 50]) {
    const total = [free, ...labels].reduce((sum, row) => sum + capOf(row, ratio), 0)
    assert.equal(total, capOf(orderRow('DEMO#1', 1000), ratio))
  }
  const partial = printedRow('DEMO#1@2', 350, 70, 'LOT-B')
  assert.equal(capOf(partial, 20), 280)
  assert.equal(capOf({ ...free, 已送数量: '60', 已退回数量: '10' }, 20), 200)
  assert.equal(capOf({ ...free, 已完成: true }, 20), 0)
})

test('已打印达到或超过原量时，超送额度扣除已超打量，不能从零剩余量反推', () => {
  const row = orderRow('DEMO#2', 0, 0, 0, { 订单数量: 125, 已打印数量: 125, 小数位数: 0 })
  assert.equal(capOf(row, 10), 12)
  assert.equal(capOf({ ...row, 已打印数量: 130 }, 10), 7)
  assert.equal(capOf({ ...row, 已打印数量: 140 }, 10), 0)
  assert.equal(capOf({ ...row, 订单数量: 3.125, 已打印数量: 3.125, 小数位数: 3 }, 20), 0.625)
  assert.equal(capOf(orderRow('OTHER#1', 1.75, 0, 0, { 小数位数: 0 }), 0), 1.75)
})

/**
 * 2026-12-05:金蝶「已收满」的行(标签「已完成」= 金蝶未入库 ≤ 0)前端**不许再自己算一遍上限**。
 *
 * 病根:后端已把该行 剩余/可送上限 归 0,但订单行走的是 `overAllowance(数量, 已送, 已退回, 比例)` 现算
 * ⇒ 又算出 48000 这种虚数,界面上照样能勾、能填,送出去后转ERP 才被金蝶拒。
 *
 * ⚠ **只按「已完成」拦**,不再看「行关闭状态」:实测金蝶 `close_state` 与「是否收满」100% 共线
 * (收满 ⇒ 0、未收满 ⇒ 1),分不出「关闭」和「没收到货」,拿它拦会把正常待收货行全干掉
 * (现场 2026-12-05「怎么所有单都可补 0」)。见 docs/development/生单带入金蝶行关闭状态-20261205.md §七。
 */
test('已完成(已收满)的行:上限 0、不可勾、不进默认勾选;未收满且带关闭状态的行照旧可送', () => {
  const done = orderRow('B#7', 40000, 40000, 0, { 已完成: true, 可送上限: 0, 剩余数量: 0 })
  const ok = orderRow('B#8', 1000, 0, 0, { 已完成: false })
  // 关键回归:金蝶未收满的行即使 close_state=1(行关闭状态),也**必须**保持可送
  const notDone = orderRow('C#6', 40000, 6000, 0, { 已完成: false, 行关闭状态: '1', 金蝶未入库数量: 34000 })

  assert.equal(capOf(done, 50), 0, '已收满的行即使 50% 超送也不许有可送量')
  assert.equal(rowSelectable(done, 50), false)
  assert.deepEqual(defaultPickKeys([done, ok, notDone]), ['B#8', 'C#6'])

  assert.equal(capOf(ok, 50), 1500, '正常行口径不变(1000×(1+50%))')
  assert.equal(rowSelectable(notDone, 0), true, '未收满的行必须仍可送(不能被"关闭状态"误杀)')
  assert.equal(capOf(notDone, 0), 34000, '未收满的行上限 = 剩余量')
})

test('rowSelectable:没剩余/没额度 → 不可勾', () => {
  assert.equal(rowSelectable(orderRow('A#1', 100, 100)), false)
  assert.equal(rowSelectable(orderRow('A#1', 100, 90)), true)
  assert.equal(rowSelectable(printedRow('A#1@9', 50, 50, 'B1')), false)
})

test('defaultPickKeys:只默认勾有剩余的订单行,隔离行必须显式勾', () => {
  const rows = [orderRow('A#1', 100), orderRow('A#2', 0), printedRow('A#1@9', 50, 0, 'B1')]
  assert.deepEqual(defaultPickKeys(rows), ['A#1'])
})

test('buildDocsPayload:未勾选的行不进提交体(只勾一行不会全送)', () => {
  const docs = [{ sourceNo: 'A', batchFlow: false, lines: [orderRow('A#1', 100), orderRow('A#2', 200)] }]
  const payload = buildDocsPayload(docs, { A: new Set(['A#1']) }, { 'A#1': 30, 'A#2': 200 })
  assert.equal(payload.length, 1)
  assert.deepEqual(payload[0], { sourceNo: 'A', lines: [{ lineKey: 'A#1', qty: 30 }] })
})

test('buildDocsPayload:勾了但数量填 0 视为不送', () => {
  const docs = [{ sourceNo: 'A', lines: [orderRow('A#1', 100)] }]
  assert.deepEqual(buildDocsPayload(docs, { A: ['A#1'] }, { 'A#1': 0 }), [])
})

test('buildDocsPayload:批量生单 = 每张来源单一条(多张单各自生成)', () => {
  const docs = [
    { sourceNo: 'A', lines: [orderRow('A#1', 100)] },
    { sourceNo: 'B', lines: [orderRow('B#1', 50)] },
    { sourceNo: 'C', lines: [orderRow('C#1', 10)] },
  ]
  const payload = buildDocsPayload(docs, { A: ['A#1'], B: ['B#1'] }, { 'A#1': 100, 'B#1': 20, 'C#1': 10 })
  assert.deepEqual(payload, [
    { sourceNo: 'A', lines: [{ lineKey: 'A#1', qty: 100 }] },
    { sourceNo: 'B', lines: [{ lineKey: 'B#1', qty: 20 }] },
  ])
})

test('buildDocsPayload:分批链路也**不再按批次号拆单**(2026-12-15 号在明细行)', () => {
  const docs = [{
    sourceNo: 'PO1', batchFlow: true,
    lines: [
      orderRow('PO1#1', 100),
      printedRow('PO1#1@7', 40, 0, '20261215-01'),
      printedRow('PO1#1@8', 30, 0, '20261215-02'),
    ],
  }]
  const payload = buildDocsPayload(docs, { PO1: ['PO1#1', 'PO1#1@7', 'PO1#1@8'] }, { 'PO1#1': 10, 'PO1#1@7': 40, 'PO1#1@8': 30 })
  // 一张来源单 → **一条**提交体:单里可以带多个批次号(号由服务端按物料逐行取/沿用标签号)
  assert.equal(payload.length, 1)
  assert.equal(payload[0].batchNo, undefined, '不再往请求里塞整单 batchNo')
  assert.deepEqual(payload[0].lines.map((l) => l.lineKey), ['PO1#1', 'PO1#1@7', 'PO1#1@8'])
})

test('sumPicked / pickedCount:合计只算已勾选并填了量的行', () => {
  const docs = [{ sourceNo: 'A', lines: [orderRow('A#1', 100), orderRow('A#2', 200)] }]
  const picked = { A: new Set(['A#1', 'A#2']) }
  assert.equal(sumPicked(docs, picked, { 'A#1': 30, 'A#2': 0 }), 30)
  assert.equal(sumPicked(docs, picked, { 'A#1': 3.125, 'A#2': 0 }, 4), 3.125)
  assert.equal(pickedCount(docs, picked), 2)
})

test('docSummary:日期 + 往来单位(缺字段时自动跳过)', () => {
  assert.equal(docSummary({ 单据日期: '2026-10-31 08:00:00', 供应商: 'YJ-WR' }), '2026-10-31 · YJ-WR')
  assert.equal(docSummary({ 日期: '2026-10-30', 客户: 'C1' }), '2026-10-30 · C1')
  assert.equal(docSummary({}), '')
})

test('isPrintedRow:只有 rowKind=printed 才算隔离行', () => {
  assert.equal(isPrintedRow({ rowKind: 'printed' }), true)
  assert.equal(isPrintedRow({ rowKind: 'order' }), false)
  assert.equal(isPrintedRow(null), false)
})

test('picksOf:数组/Set 都归一成 Set(组件里存数组,纯函数收哪样都行)', () => {
  assert.deepEqual([...picksOf(['A#1', 'A#2'])], ['A#1', 'A#2'])
  assert.deepEqual([...picksOf(new Set(['A#1']))], ['A#1'])
  assert.equal(picksOf(undefined).size, 0)
})

/* ── 金蝶行级执行量(2026-11-27 客户口径)─────────────────────────────
   客户报障实例:采购订单行 数量 5000 / 金蝶未入库 4000(别人在金蝶手工收过 1000),
   MES「剩余」还是 5000 ⇒ 现场照剩余生单 5000,转ERP 超收 1000。
   界面要把「金蝶未入库」并排显示,并把"剩余 > 金蝶未入库"标黄。 */

test('hasKingdeeQty:只有带回传值才算有(空/缺键 = 没这列)', () => {
  assert.equal(hasKingdeeQty(orderRow('A#1', 5000, 0, 0, { 金蝶未入库数量: 4000 })), true)
  assert.equal(hasKingdeeQty(orderRow('A#1', 5000, 0, 0, { 金蝶未入库数量: 0 })), true, '0 是有效值(已收满)')
  assert.equal(hasKingdeeQty(orderRow('A#1', 5000)), false, '销售订单/工单链路没有这两个键')
  assert.equal(hasKingdeeQty(orderRow('A#1', 5000, 0, 0, { 金蝶未入库数量: '' })), false)
  assert.equal(hasKingdeeQty(null), false)
})

test('kingdeeUnrecvOf:取不到给 null(界面显示「-」,不冒充 0)', () => {
  assert.equal(kingdeeUnrecvOf({ 金蝶未入库数量: 4000 }), 4000)
  assert.equal(kingdeeUnrecvOf({ 金蝶未入库数量: '0' }), 0)
  assert.equal(kingdeeUnrecvOf({}), null)
  assert.equal(kingdeeUnrecvOf({ 金蝶未入库数量: 'abc' }), null)
})

test('kingdeeShort:剩余 > 金蝶未入库 才是坑(剩余 ≤ 未入库 属于正常:生单了还没收)', () => {
  // 客户实例:能送 5000,金蝶只欠 4000 ⇒ 标黄
  assert.equal(kingdeeShort(orderRow('A#1', 5000, 0, 0, { 金蝶未入库数量: 4000 })), true)
  // 已经生单 3000 还没收:剩余 2000 ≤ 未入库 4000 ⇒ 不该告警
  assert.equal(kingdeeShort(orderRow('A#1', 5000, 3000, 0, { 金蝶未入库数量: 4000 })), false)
  // 收满了(未入库 0)但 MES 还没生单 ⇒ 提示别再生
  assert.equal(kingdeeShort(orderRow('A#1', 5000, 0, 0, { 金蝶未入库数量: 0 })), true)
  // 没有回传值 ⇒ 不告警(其它链路)
  assert.equal(kingdeeShort(orderRow('A#1', 5000)), false)
})
