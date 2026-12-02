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
  mixedBatchBlocked,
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
 *   ③ 分批链路:批次号**只认该单顶部输入框**(生单自由填);
 *   ④ 可生单上限与后端同公式(超送比例),隔离行按服务端上限(不可超)。
 *
 * 2026-12-02 口径修订(用户原话「生单里面就不要打印的占位了批次号了。可以自由生单」):
 *   已打印隔离行的老批次号**不再**参与生单 —— 不锁输入框、不按号拆单、也不再拦"多批次混送"
 *   (原 ③ 的"按号拆分/混送拦截"两条断言随之改成"一张单一条")。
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

test('buildDocsPayload:分批链路 = 一张单一条,批次号只取该单输入框(打印记录的老号不再拆单)', () => {
  const docs = [{
    sourceNo: 'PO1', batchFlow: true, batchNo: '20261031',
    lines: [
      orderRow('PO1#1', 100),
      printedRow('PO1#1@7', 40, 0, '20261020'),
      printedRow('PO1#1@8', 30, 0, '20261021'),
    ],
  }]
  const payload = buildDocsPayload(docs, { PO1: ['PO1#1', 'PO1#1@7', 'PO1#1@8'] }, { 'PO1#1': 10, 'PO1#1@7': 40, 'PO1#1@8': 30 })
  // 2026-12-02:不再按已打印批次号拆成 3 条 —— 一张单一个号,号来自顶部输入框
  assert.equal(payload.length, 1)
  assert.equal(payload[0].batchNo, '20261031')
  assert.deepEqual(payload[0].lines.map((l) => l.lineKey), ['PO1#1', 'PO1#1@7', 'PO1#1@8'])
})

test('buildDocsPayload:顶部批次号清空 ⇒ 不传 batchNo(后端按当天日期取号)', () => {
  const docs = [{
    sourceNo: 'PO1', batchFlow: true, batchNo: '   ',
    lines: [orderRow('PO1#1', 100), printedRow('PO1#1@7', 40, 0, '20261020')],
  }]
  const payload = buildDocsPayload(docs, { PO1: ['PO1#1', 'PO1#1@7'] }, { 'PO1#1': 10, 'PO1#1@7': 40 })
  assert.equal(payload.length, 1)
  assert.equal('batchNo' in payload[0], false, '空号不落 batchNo 键(交给后端取号)')
})

test('mixedBatchBlocked:2026-12-02 起恒放行(打印记录不再占位批次号,可以自由生单)', () => {
  const doc = {
    sourceNo: 'PO1', batchFlow: true, batchNo: '20261031',
    lines: [orderRow('PO1#1', 100), printedRow('PO1#1@7', 40, 0, 'B1'), printedRow('PO1#1@8', 30, 0, 'B2')],
  }
  const all = ['PO1#1', 'PO1#1@7', 'PO1#1@8']
  // 旧口径会在这里拦一句"勾选了多个已打印批次号时不能同时送未打印量";现在必须放行
  assert.equal(mixedBatchBlocked([doc], { PO1: all }, { 'PO1#1': 1, 'PO1#1@7': 40, 'PO1#1@8': 30 }), '')
  assert.equal(mixedBatchBlocked([doc], { PO1: ['PO1#1@7', 'PO1#1@8'] }, { 'PO1#1@7': 40, 'PO1#1@8': 30 }), '')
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
