import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  blockedByPending, occupiedDocPanel, occupiedDocsOf, occupiedQtyOf, occupiedQtyText, occupiedTip, pendingOf,
} from './orderPending.js'

/**
 * 2026-12-12:「金蝶未入库 − 已生单未转ERP 的在途量」的判定。
 * 现场事故 PI-2026-12-0082:金蝶行 2 在 12-07 13:20 被 3000 顶到 50500/50000,
 * 而 MES 在 13:34 又生了一张 3000 —— 这种「余量已被在途单吃光还继续收」必须拦住。
 */
test('已完成(金蝶收满)与占用满(被在途单吃光)是两回事', () => {
  const doneByKingdee = { 已完成: true, '金蝶未入库数量': 0, 在途占用数量: 0 }
  const doneByPending = { 已完成: true, 占用满: true, '金蝶未入库数量': 5500, 在途占用数量: 6000 }
  assert.equal(pendingOf(doneByKingdee).occupied, false)
  assert.equal(pendingOf(doneByPending).occupied, true)
  assert.equal(blockedByPending(doneByKingdee), true)
  assert.equal(blockedByPending(doneByPending), true)
})

test('还欠 5500、在途 3000 ⇒ 没占满,仍可生单(但可送量只能到 2500)', () => {
  const row = {
    已完成: false, '金蝶未入库数量': 5500, 在途占用数量: 3000, 可用数量: 2500,
  }
  assert.equal(pendingOf(row).occupied, false)
  assert.equal(blockedByPending(row), false)
  assert.equal(pendingOf(row).avail, 2500)
})

test('兼容选单弹窗的 row.__line 包装', () => {
  const row = { __line: { 已完成: true, 占用满: true, '金蝶未入库数量': 3000, 在途占用数量: 3000, 占用单据: 'PI-2026-12-0082' } }
  assert.equal(pendingOf(row).occupied, true)
  assert.equal(pendingOf(row).docs, 'PI-2026-12-0082')
})

test('可选行的占用提示不应显示不能再收', () => {
  for (const q of [0, 100]) {
    const tip = occupiedTip({ 金蝶未入库数量: 1400, 在途占用数量: q, 占用满: false }, s => s)
    assert.doesNotMatch(tip, /不能再收/)
  }
})

test('悬浮说明带上 金蝶未入库 / 在途占用 / 占用单据', () => {
  const tt = (s) => s
  const tip = occupiedTip({ '金蝶未入库数量': 3000, 在途占用数量: 3000, 占用满: true, 占用单据: 'PI-1,PI-2' }, tt)
  assert.match(tip, /不能再收/)
  assert.match(tip, /3000/)
  assert.match(tip, /PI-1,PI-2/)
  assert.match(tip, /占用单据/)
})

/* ── 2026-12-12 客户口径:生单界面要加「占用数量」列 + 双击看是哪几张单 ── */

test('占用数量:取 在途占用数量,0 显示成「-」', () => {
  assert.equal(occupiedQtyOf({ 在途占用数量: 6000 }), 6000)
  assert.equal(occupiedQtyOf({ 在途占用数量: 0 }), 0)
  assert.equal(occupiedQtyOf({ 在途占用数量: null }), 0)
  assert.equal(occupiedQtyOf({ 在途占用数量: 'abc' }), 0)
  assert.equal(occupiedQtyOf({}), 0)
  // 显示层:没有占用不写 0(一屏的 0 看不出重点),要显示「-」
  assert.equal(occupiedQtyText({ 在途占用数量: 0 }), '-')
  assert.equal(occupiedQtyText({}), '-')
  assert.equal(occupiedQtyText({ 在途占用数量: 6000 }), '6000')
})

test('占用单据:后端是逗号分隔的串,拆成数组并容错中文标点/空白', () => {
  assert.deepEqual(occupiedDocsOf({ 占用单据: 'PI-2026-12-0082,SL-2026-11-0175' }),
    ['PI-2026-12-0082', 'SL-2026-11-0175'])
  assert.deepEqual(occupiedDocsOf({ 占用单据: 'PI-1，PI-2、PI-3；PI-4' }), ['PI-1', 'PI-2', 'PI-3', 'PI-4'])
  assert.deepEqual(occupiedDocsOf({ 占用单据: '  ' }), [])
  assert.deepEqual(occupiedDocsOf({}), [])
  // 选单弹窗的 row.__line 包装同样能取到
  assert.deepEqual(occupiedDocsOf({ __line: { 占用单据: 'PI-9' } }), ['PI-9'])
})

test('占用单据 → 面板:PI 跳采购入库单、SL 跳送料暂收单,认不出就不跳', () => {
  assert.equal(occupiedDocPanel('PI-2026-12-0082'), 'PURCHASE_IN')
  assert.equal(occupiedDocPanel('PI-2026-11-0183'), 'PURCHASE_IN')
  assert.equal(occupiedDocPanel('SL-2026-11-0175'), 'QC_RECV')
  assert.equal(occupiedDocPanel('sl-2026-11-0175'), 'QC_RECV', '小写单号也要认')
  // 认不出 ⇒ 空串(调用方只提示不跳,绝不猜面板把用户送到错页面)
  assert.equal(occupiedDocPanel('XX-1'), '')
  assert.equal(occupiedDocPanel(''), '')
  assert.equal(occupiedDocPanel(null), '')
})
