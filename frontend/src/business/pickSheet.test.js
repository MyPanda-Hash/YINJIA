/**
 * pickSheet.test.js — 「扫码领料 · 用料表」纯逻辑单测(2026-12-11)
 *
 * 钉住方案 v4.4 里用户明确给过的口径:
 *   ② 生单前能看到 BOM 并**改本批内容**(可改小、清零、改大);
 *   ④ 损耗量不参与;超需求**只提示不拦**;
 *   ⑤ 分批:每批一张台账,默认本批计划数量 = 排产数量 − 未作废批次;
 *   半成品只显示不领料(§2.2);没勾的行**不写台账**(不是删需求,§3.4)。
 *
 * 2026-12-11 三期(user 口径「各行的需求数量…扣减当前原先的总需求数量。没达到总需求数量就要能
 * 一直扣减」)追加:
 *   行上填的是**请领(需求)数量**;已请领一开单就扣总需求 ⇒ 剩余 = 总需求 − max(已请领, 已领);
 *   默认值 = min(本批计划对应的参考用量, 剩余),剩余为 0 时默认不勾。
 *
 * 运行:`cd frontend && npm test`
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  toSheetRows, recalcNeed, sheetTotals, canGenerate, buildGeneratePayload,
  checkAllRows, bomChangedText,
} from './pickSheet.js'

/**
 * 一份典型用料表后端返回(2026-12-11 三期形状:总需求 / 已请领 / 已领 / 剩余 / 建议数量)。
 *
 * YJ-A:总需求 1200、已请领 0、已领 40 ⇒ 剩余 1160;本批计划 100 件 ⇒ 参考用量 120 ⇒ 建议 120。
 * B-1**TB:半成品,全部 0。
 * YJ-B:总需求 50、剩余 50;参考用量 5 ⇒ 建议 5。
 */
function sheet(over) {
  return {
    生产数量: 100,
    默认生产数量: 100,
    总计划生产数量: 1000,
    总需求合计: 1250,
    已请领合计: 0,
    已领合计: 40,
    剩余总需求: 1210,
    行: [
      { 行序: 1, 物料编码: 'YJ-A', 物料名称: '炭粉', 计量单位: 'kg', 单件用量: 1.2, 需求数量: 120, 总需求数量: 1200, 已请领数量: 0, 已领数量: 40, 剩余数量: 1160, 建议数量: 120, 是否半成品: false },
      { 行序: 2, 物料编码: 'B-1**TB', 物料名称: '半成品', 计量单位: '支', 单件用量: 1, 需求数量: 0, 总需求数量: 0, 已请领数量: 0, 已领数量: 0, 剩余数量: 0, 建议数量: 0, 是否半成品: true },
      { 行序: 3, 物料编码: 'YJ-B', 物料名称: 'OPP袋', 计量单位: '个', 单件用量: 0.05, 需求数量: 5, 总需求数量: 50, 已请领数量: 0, 已领数量: 0, 剩余数量: 50, 建议数量: 5, 是否半成品: false },
    ],
    ...(over || {}),
  }
}

test('toSheetRows:非半成品按「建议值」默认勾上(= min(参考用量, 剩余))', () => {
  const rows = toSheetRows(sheet())
  assert.equal(rows[0].勾, true)
  assert.equal(rows[0].请领, 120)
  assert.equal(rows[0].剩余, 1160)
  assert.equal(rows[2].勾, true)
  assert.equal(rows[2].请领, 5)
})

test('toSheetRows:半成品只显示不领料 —— 不勾、数量 0(方案 §2.2)', () => {
  const rows = toSheetRows(sheet())
  const semi = rows.find((r) => r.编码 === 'B-1**TB')
  assert.equal(semi.半成品, true)
  assert.equal(semi.勾, false)
  assert.equal(semi.请领, 0)
})

test('toSheetRows:剩余 ≤ 0(总需求已请满)默认不勾 —— 勾着 0 等于本批不领,反而误导', () => {
  const rows = toSheetRows({
    行: [{ 行序: 1, 物料编码: 'X', 单件用量: 1, 需求数量: 10, 总需求数量: 10, 已请领数量: 10, 已领数量: 0, 剩余数量: 0, 建议数量: 0, 是否半成品: false }],
  })
  assert.equal(rows[0].勾, false)
  assert.equal(rows[0].请领, 0)
})

test('recalcNeed:改本批计划数量 → 参考用量本地重算,且默认请领跟着 min(参考, 剩余) 走', () => {
  const rows = toSheetRows(sheet())
  const next = recalcNeed(rows, 20)
  assert.equal(next[0].需求, 24)      // 1.2 × 20
  assert.equal(next[0].建议, 24)      // min(24, 剩余 1160)
  assert.equal(next[0].请领, 24)      // 原本是默认值 ⇒ 跟着走
  assert.equal(next[2].需求, 1)       // 0.05 × 20
  assert.equal(next[2].请领, 1)
})

test('recalcNeed:剩余不足时默认请领被剩余卡住(不会一点就超总需求)', () => {
  const rows = toSheetRows({
    行: [{ 行序: 1, 物料编码: 'X', 单件用量: 1, 需求数量: 100, 总需求数量: 100, 已请领数量: 60, 已领数量: 0, 剩余数量: 40, 建议数量: 40, 是否半成品: false }],
  })
  const next = recalcNeed(rows, 200)   // 计划 200 件 ⇒ 参考 200,但只剩 40
  assert.equal(next[0].需求, 200)
  assert.equal(next[0].建议, 40)
  assert.equal(next[0].请领, 40)
})

test('recalcNeed:不冲掉现场已经填的「请领」数量', () => {
  const rows = toSheetRows(sheet()).map((r) => (r.编码 === 'YJ-A' ? { ...r, 请领: 33 } : r))
  assert.equal(recalcNeed(rows, 10)[0].请领, 33)
})

test('sheetTotals:只统计勾了且数量>0 的行;半成品不计入分母', () => {
  const rows = toSheetRows(sheet())
  const t = sheetTotals(rows)
  assert.equal(t.chosen, 2)
  assert.equal(t.qtySum, 125)          // 120 + 5
  assert.equal(t.needSum, 125)         // 120 + 5(半成品的 0 不算)
})

test('sheetTotals:超过**剩余**只进 overRows(**不拦** —— 方案 §3.1 / §2.4.3)', () => {
  const rows = toSheetRows(sheet()).map((r) => (r.编码 === 'YJ-A' ? { ...r, 请领: 1200 } : r))
  const t = sheetTotals(rows)
  assert.deepEqual(t.overRows, ['YJ-A'])   // 1200 > 剩余 1160
  assert.equal(canGenerate(rows, 100).ok, true)
})

test('canGenerate:未排满时计划数必须为正', () => {
  const rows = toSheetRows(sheet())
  assert.deepEqual(canGenerate(rows, 0), { ok: false, reason: 'no-prod' })
  assert.deepEqual(canGenerate(rows, -5), { ok: false, reason: 'no-prod' })
})

test('canGenerate:一行都没勾/都是 0 ⇒ 不能生单(不发空单)', () => {
  const rows = toSheetRows(sheet()).map((r) => ({ ...r, 勾: false, 请领: 0 }))
  assert.deepEqual(canGenerate(rows, 100), { ok: false, reason: 'no-qty' })
})

test('buildGeneratePayload:只带勾了且数量>0 的行;没传的行不写(方案 §3.2 / §3.4)', () => {
  const rows = toSheetRows(sheet()).map((r) => (r.编码 === 'YJ-B' ? { ...r, 勾: false, 请领: 0 } : r))
  const p = buildGeneratePayload(rows, { woNo: 'GD-2026-12-0001', line: 2, prodQty: 100 })
  assert.equal(p.woNo, 'GD-2026-12-0001')
  assert.equal(p.line, 2)
  assert.equal(p.生产数量, 100)
  // 入参的 数量 = **本批请领(需求)数量** —— 服务端落 wo_pick_line.需求数量,实领由单据页扫批次填
  assert.deepEqual(p.行, [{ 物料编码: 'YJ-A', 数量: 120, 行序: 1 }])
})

test('buildGeneratePayload:半成品永远不进生单入参', () => {
  const rows = toSheetRows(sheet()).map((r) => (r.半成品 ? { ...r, 勾: true, 请领: 10 } : r))
  const p = buildGeneratePayload(rows, { woNo: 'W', line: 1, prodQty: 10 })
  assert.equal(p.行.some((x) => x.物料编码.includes('**TB')), false)
})

test('checkAllRows:全选给没数量的行补「建议值」,全不选清零', () => {
  const rows = checkAllRows(toSheetRows(sheet()), true)
  assert.equal(rows[0].请领, 120)
  const off = checkAllRows(rows, false)
  assert.equal(off[0].勾, false)
  assert.equal(off[0].请领, 0)
  assert.equal(off[1].半成品, true)     // 半成品不被全选打开
  assert.equal(off[1].勾, false)
})

test('bomChangedText:首批与当前不同才提示;没变返回空串', () => {
  assert.equal(bomChangedText(sheet()), '')
  const t = bomChangedText({
    BOM已变更: { 首批单据编号: 'AP-1', 首批版本号: '3', 当前单据编号: 'AP-2', 当前版本号: '4' },
  })
  assert.match(t, /AP-1 v3/)
  assert.match(t, /AP-2 v4/)
})

test('排满时可以不增加计划，只请领有剩余的物料', () => {
  const rows = toSheetRows({行:[{物料编码:'A',需求数量:0,剩余数量:40}]})
  assert.equal(canGenerate(rows,0,true).ok,true)
  assert.equal(canGenerate(rows,0,false).ok,false)
  rows[0].剩余=0
  assert.equal(canGenerate(rows,0,true).ok,false)
})
