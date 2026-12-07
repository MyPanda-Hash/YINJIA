import { test } from 'node:test'
import assert from 'node:assert/strict'
import { blockedByPending, occupiedTip, pendingOf } from './orderPending.js'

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

test('悬浮说明带上 金蝶未入库 / 在途占用 / 占用单据', () => {
  const tt = (s) => s
  const tip = occupiedTip({ '金蝶未入库数量': 3000, 在途占用数量: 3000, 占用单据: 'PI-1,PI-2' }, tt)
  assert.match(tip, /3000/)
  assert.match(tip, /PI-1,PI-2/)
  assert.match(tip, /占用单据/)
})
