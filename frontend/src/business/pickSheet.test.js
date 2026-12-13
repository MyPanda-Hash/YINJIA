/**
 * pickSheet.test.js — 「扫码领料 · 用料表」纯逻辑单测(2026-12-11)
 *
 * 钉住方案 v4.4 里用户明确给过的口径:
 *   ② 生单前能看到 BOM 并**改本批内容**(可改小、清零、改大);
 *   ④ 损耗量不参与;超需求**只提示不拦**;
 *   ⑤ 分批:每批一张台账,默认本批生产数量 = 排产数量 − 未作废批次;
 *   半成品只显示不领料(§2.2);没勾的行**不写台账**(不是删需求,§3.4)。
 *
 * 运行:`cd frontend && npm test`
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  toSheetRows, recalcNeed, sheetTotals, canGenerate, buildGeneratePayload,
  checkAllRows, bomChangedText,
} from './pickSheet.js'

/** 一份典型用料表后端返回 */
function sheet(over) {
  return {
    生产数量: 100,
    默认生产数量: 100,
    总计划生产数量: 1000,
    行: [
      { 行序: 1, 物料编码: 'YJ-A', 物料名称: '炭粉', 计量单位: 'kg', 单件用量: 1.2, 需求数量: 120, 总需求数量: 1200, 已领数量: 40, 可领数量: 80, 是否半成品: false },
      { 行序: 2, 物料编码: 'B-1**TB', 物料名称: '半成品', 计量单位: '支', 单件用量: 1, 需求数量: 100, 总需求数量: 1000, 已领数量: 0, 可领数量: 100, 是否半成品: true },
      { 行序: 3, 物料编码: 'YJ-B', 物料名称: 'OPP袋', 计量单位: '个', 单件用量: 0.05, 需求数量: 5, 总需求数量: 50, 已领数量: 0, 可领数量: 5, 是否半成品: false },
    ],
    ...(over || {}),
  }
}

test('toSheetRows:非半成品默认勾上、本次 = 可领(方案 §3.1「默认全勾,本次=可领」)', () => {
  const rows = toSheetRows(sheet())
  assert.equal(rows[0].勾, true)
  assert.equal(rows[0].本次, 80)
  assert.equal(rows[2].勾, true)
  assert.equal(rows[2].本次, 5)
})

test('toSheetRows:半成品只显示不领料 —— 不勾、数量 0(方案 §2.2)', () => {
  const rows = toSheetRows(sheet())
  const semi = rows.find((r) => r.编码 === 'B-1**TB')
  assert.equal(semi.半成品, true)
  assert.equal(semi.勾, false)
  assert.equal(semi.本次, 0)
})

test('toSheetRows:可领 ≤ 0 的行默认不勾(勾着 0 等于本批不发,反而误导)', () => {
  const rows = toSheetRows({
    行: [{ 行序: 1, 物料编码: 'X', 单件用量: 1, 需求数量: 10, 已领数量: 10, 可领数量: 0, 是否半成品: false }],
  })
  assert.equal(rows[0].勾, false)
  assert.equal(rows[0].本次, 0)
})

test('recalcNeed:改本批生产数量 → 本地按 单件用量 × Qb 重算需求(方案 §2.1)', () => {
  const rows = toSheetRows(sheet())
  const next = recalcNeed(rows, 20)
  assert.equal(next[0].需求, 24)          // 1.2 × 20
  assert.equal(next[0].可领, -16)          // 24 − 已领 40(可为负 = 超领)
  assert.equal(next[2].需求, 1)            // 0.05 × 20
})

test('recalcNeed:不冲掉现场已经填的「本次」数量', () => {
  const rows = toSheetRows(sheet()).map((r) => (r.编码 === 'YJ-A' ? { ...r, 本次: 33 } : r))
  assert.equal(recalcNeed(rows, 10)[0].本次, 33)
})

test('sheetTotals:只统计勾了且数量>0 的行;半成品不计入分母', () => {
  const rows = toSheetRows(sheet())
  const t = sheetTotals(rows)
  assert.equal(t.chosen, 2)
  assert.equal(t.qtySum, 85)               // 80 + 5
  assert.equal(t.needSum, 125)             // 120 + 5(半成品的 100 不算)
})

test('sheetTotals:超领只进 overRows(**不拦** —— 方案 §3.1 / §2.4.3)', () => {
  const rows = toSheetRows(sheet()).map((r) => (r.编码 === 'YJ-A' ? { ...r, 本次: 200 } : r))
  const t = sheetTotals(rows)
  assert.deepEqual(t.overRows, ['YJ-A'])
  assert.equal(canGenerate(rows, 100).ok, true)
})

test('canGenerate:本批生产数量必须 > 0(方案 §3.5)', () => {
  const rows = toSheetRows(sheet())
  assert.deepEqual(canGenerate(rows, 0), { ok: false, reason: 'no-prod' })
  assert.deepEqual(canGenerate(rows, -5), { ok: false, reason: 'no-prod' })
})

test('canGenerate:一行都没勾/都是 0 ⇒ 不能生单(不发空单)', () => {
  const rows = toSheetRows(sheet()).map((r) => ({ ...r, 勾: false, 本次: 0 }))
  assert.deepEqual(canGenerate(rows, 100), { ok: false, reason: 'no-qty' })
})

test('buildGeneratePayload:只带勾了且数量>0 的行;没传的行不写(方案 §3.2 / §3.4)', () => {
  const rows = toSheetRows(sheet()).map((r) => (r.编码 === 'YJ-B' ? { ...r, 勾: false, 本次: 0 } : r))
  const p = buildGeneratePayload(rows, { woNo: 'GD-2026-12-0001', line: 2, prodQty: 100 })
  assert.equal(p.woNo, 'GD-2026-12-0001')
  assert.equal(p.line, 2)
  assert.equal(p.生产数量, 100)
  assert.deepEqual(p.行, [{ 物料编码: 'YJ-A', 数量: 80, 行序: 1 }])
})

test('buildGeneratePayload:半成品永远不进生单入参', () => {
  const rows = toSheetRows(sheet()).map((r) => (r.半成品 ? { ...r, 勾: true, 本次: 10 } : r))
  const p = buildGeneratePayload(rows, { woNo: 'W', line: 1, prodQty: 10 })
  assert.equal(p.行.some((x) => x.物料编码.includes('**TB')), false)
})

test('checkAllRows:全选把「本次」填成可领(0 的才补),全不选清零', () => {
  const rows = checkAllRows(toSheetRows(sheet()), true)
  assert.equal(rows[0].本次, 80)
  const off = checkAllRows(rows, false)
  assert.equal(off[0].勾, false)
  assert.equal(off[0].本次, 0)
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
