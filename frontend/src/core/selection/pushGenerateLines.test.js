import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildDocsPayload,
  capOf,
  defaultPickKeys,
  docSummary,
  hasKingdeeQty,
  isPrintedRow,
  kdBlockReason,
  kdBlocked,
  kingdeeShort,
  kingdeeUnrecvOf,
  mixedBatchBlocked,
  pickedCount,
  picksOf,
  printedBatchesOf,
  rowSelectable,
  sumPicked,
} from './pushGenerateLines.js'

/**
 * pushGenerateLines.test.js — 统一生单对话框(勾选行 + 本次数量)的纯函数单测
 *
 * 覆盖用户口径(2026-10-31):
 *   ① 生单要能**勾选**、能**选数量**(未勾选/数量 0 的行不进新单);
 *   ② 批量生单 = 多张来源单一起挑行 → 每张单各自生成一条提交体;
 *   ③ 分批链路按批次号拆分;已打印隔离行必须显式勾、且不能与未打印量混在多个批次号里;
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

/**
 * 2026-12-05 客户口径:「为什么金蝶系统上已关闭,我这里还能正常生单,需要把这个状态也带入生单进来」。
 *
 * 现场实例 `YJ-20261123-06` 第6行:订单量 40000、已入库 6000、**未入库 34000**(看着还有量),
 * 但该行在金蝶**已被关闭**(行关闭状态=1)⇒ 转ERP 被金蝶以「部分数据已经构建了关联关系」拒。
 * 只按「金蝶未入库 > 0」判可送会放行它;前端还必须**不许自己再算一遍上限**
 * (原来 order 行走 overAllowance 会算出 48000,把后端的 0 覆盖掉)。
 */
test('金蝶已关闭 / 已收满的行:可送上限 0、不可勾、不进默认勾选', () => {
  const closed = orderRow('B#6', 40000, 12000, 0, { 已完成: true, 金蝶已关闭: true, 可送上限: 0, 剩余数量: 0 })
  const done = orderRow('B#7', 40000, 40000, 0, { 已完成: true, 金蝶已关闭: false, 可送上限: 0, 剩余数量: 0 })
  const ok = orderRow('B#8', 1000, 0, 0, { 已完成: false, 金蝶已关闭: false })

  // ① 上限:关闭/收满一律 0 —— 不许前端按 overAllowance 再算出 48000
  assert.equal(capOf(closed, 50), 0, '已关闭行即使超送比例 50% 也不许有可送量')
  assert.equal(capOf(done, 50), 0, '已收满行同样为 0')
  assert.equal(capOf(ok, 50), 1500, '正常行口径不变(1000×(1+50%))')

  // ② 勾选:不可勾
  assert.equal(rowSelectable(closed, 50), false)
  assert.equal(rowSelectable(done, 50), false)
  assert.equal(rowSelectable(ok, 50), true)

  // ③ 默认勾选:关闭/收满的行不能被默认勾上(否则用户点确定就送出去了)
  assert.deepEqual(defaultPickKeys([closed, done, ok]), ['B#8'])

  // ④ 原因:关闭优先于收满(处置完全不同:关闭要去金蝶反关闭,收满要加量/加行)
  assert.equal(kdBlocked(closed), true)
  assert.equal(kdBlockReason(closed), '金蝶已关闭')
  assert.equal(kdBlockReason(done), '已完成')
  assert.equal(kdBlockReason(ok), '')
  assert.equal(kdBlocked(ok), false)

  // ⑤ 旧数据(后端还没下发这两个键)口径不变,不能把老单据焊死
  const legacy = orderRow('C#1', 100, 0)
  assert.equal(capOf(legacy, 0), 100)
  assert.equal(rowSelectable(legacy, 0), true)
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

test('buildDocsPayload:分批链路带批次号;多个已打印批次号按号拆成多张单', () => {
  const docs = [{
    sourceNo: 'PO1', batchFlow: true, batchNo: '20261031',
    lines: [
      orderRow('PO1#1', 100),
      printedRow('PO1#1@7', 40, 0, '20261020'),
      printedRow('PO1#1@8', 30, 0, '20261021'),
    ],
  }]
  const payload = buildDocsPayload(docs, { PO1: ['PO1#1', 'PO1#1@7', 'PO1#1@8'] }, { 'PO1#1': 10, 'PO1#1@7': 40, 'PO1#1@8': 30 })
  assert.equal(payload.length, 3)
  assert.deepEqual(payload.map((p) => p.batchNo).sort(), ['20261020', '20261021', '20261031'])
  assert.deepEqual(payload.find((p) => p.batchNo === '20261031').lines, [{ lineKey: 'PO1#1', qty: 10 }])
})

test('printedBatchesOf / mixedBatchBlocked:多批次 + 未打印量必须拦下', () => {
  const doc = {
    sourceNo: 'PO1', batchFlow: true, batchNo: '20261031',
    lines: [orderRow('PO1#1', 100), printedRow('PO1#1@7', 40, 0, 'B1'), printedRow('PO1#1@8', 30, 0, 'B2')],
  }
  const all = ['PO1#1', 'PO1#1@7', 'PO1#1@8']
  assert.deepEqual(printedBatchesOf(doc, all.map((k) => ({ lineKey: k }))), ['B1', 'B2'])
  assert.match(mixedBatchBlocked([doc], { PO1: all }, { 'PO1#1': 1, 'PO1#1@7': 40, 'PO1#1@8': 30 }), /多个已打印批次号/)
  // 只勾已有打印行(不含未打印量):放行,由 buildDocsPayload 拆单
  assert.equal(mixedBatchBlocked([doc], { PO1: ['PO1#1@7', 'PO1#1@8'] }, { 'PO1#1@7': 40, 'PO1#1@8': 30 }), '')
  // 普通链路不受这条限制
  assert.equal(mixedBatchBlocked([{ sourceNo: 'A', lines: [orderRow('A#1', 1)] }], { A: ['A#1'] }, { 'A#1': 1 }), '')
})

test('sumPicked / pickedCount:合计只算已勾选并填了量的行', () => {
  const docs = [{ sourceNo: 'A', lines: [orderRow('A#1', 100), orderRow('A#2', 200)] }]
  const picked = { A: new Set(['A#1', 'A#2']) }
  assert.equal(sumPicked(docs, picked, { 'A#1': 30, 'A#2': 0 }), 30)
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
