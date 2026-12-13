/**
 * unprintedBatchMerge.test.js —— 「未打印量:合并 还是 另取新号」的检测器回归闸(2026-12-16 用户口径)
 *
 * 用户原话:「未打印量不是自动生号提示与打印的不一样,而是**询问合并还是重新取号**」。
 * 本测试钉住四件事:
 *   ① 同一订单行「勾了 1 批已打印 + 未打印量」⇒ 进 single(可合并);
 *   ② 同一订单行「勾了多批已打印 + 未打印量」⇒ 进 multi(无处置信合并,只能另取新号);
 *   ③ 未勾 / 数量 0 / 没勾已打印行 ⇒ 一律不打扰用户;
 *   ④ 不同订单行互不串(一个订单行的号不能拿来合另一行的未打印量)。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { isIsolatedLine, orderKeyOf, unprintedMergeChoices } from './unprintedBatchMerge.js'

/** 一条订单行 YJ-1#2 + 它的三批已打印隔离行(与客户截图 BJ-20261120-08 第 2 行同形) */
const rows = [
  { lineKey: 'YJ-1#2', 行号: 2, 物料编码: 'YJ-CYCX-008' },                    // 原行(未打印量)
  { lineKey: 'YJ-1#2@901', 行号: 2, 物料编码: 'YJ-CYCX-008', 批次号: '20261211-01' },
  { lineKey: 'YJ-1#2@902', 行号: 2, 物料编码: 'YJ-CYCX-008', 批次号: '20261211-02' },
  { lineKey: 'YJ-1#3', 行号: 3, 物料编码: 'YJ-CYCX-009' },                    // 另一订单行
  { lineKey: 'YJ-1#3@905', 行号: 3, 物料编码: 'YJ-CYCX-009', 批次号: '20261211-07' },
]

test('行键判据与后端同口径(含 @ 才是隔离行)', () => {
  assert.equal(isIsolatedLine('YJ-1#2@901'), true)
  assert.equal(isIsolatedLine('YJ-1#2'), false)
  assert.equal(orderKeyOf('YJ-1#2@901'), 'YJ-1#2')
  assert.equal(orderKeyOf('YJ-1#2'), 'YJ-1#2')
})

test('① 一行只勾了 1 批已打印 + 未打印量 ⇒ 可以合并(single)', () => {
  const ch = unprintedMergeChoices(rows, ['YJ-1#2', 'YJ-1#2@901'], { 'YJ-1#2': 50, 'YJ-1#2@901': 350 })
  assert.equal(ch.multi.length, 0)
  assert.equal(ch.single.length, 1)
  assert.equal(ch.single[0].lineKey, 'YJ-1#2')
  assert.equal(ch.single[0].batch, '20261211-01')
  assert.equal(ch.single[0].qty, 50)
})

test('② 一行勾了多批已打印 + 未打印量 ⇒ 只能另取新号(multi,列出所有号)', () => {
  const ch = unprintedMergeChoices(rows,
    ['YJ-1#2', 'YJ-1#2@901', 'YJ-1#2@902'],
    { 'YJ-1#2': 50, 'YJ-1#2@901': 10000, 'YJ-1#2@902': 1000 })
  assert.equal(ch.single.length, 0)
  assert.equal(ch.multi.length, 1)
  assert.deepEqual(ch.multi[0].batches, ['20261211-01', '20261211-02'])
})

test('③ 未勾 / 数量 0 / 没勾已打印行 ⇒ 不打扰用户(不弹窗)', () => {
  // 未勾未打印行
  assert.deepEqual(unprintedMergeChoices(rows, ['YJ-1#2@901'], { 'YJ-1#2': 50, 'YJ-1#2@901': 350 }),
    { single: [], multi: [] })
  // 勾了但数量 0(= 本次不送)
  assert.deepEqual(unprintedMergeChoices(rows, ['YJ-1#2', 'YJ-1#2@901'], { 'YJ-1#2': 0, 'YJ-1#2@901': 350 }),
    { single: [], multi: [] })
  // 只有未打印量,没勾任何已打印行 ⇒ 跟自己没关系,直接按物料取新号即可
  assert.deepEqual(unprintedMergeChoices(rows, ['YJ-1#2'], { 'YJ-1#2': 50 }), { single: [], multi: [] })
})

test('④ 不同订单行互不串(3 行的号不能拿来合 2 行的未打印量)', () => {
  const ch = unprintedMergeChoices(rows, ['YJ-1#3', 'YJ-1#2@901'],
    { 'YJ-1#3': 20, 'YJ-1#2@901': 350 })
  assert.equal(ch.single.length, 0)
  assert.equal(ch.multi.length, 0)
})

test('⑤ 两行各自只有一批 ⇒ 各归各的号', () => {
  const ch = unprintedMergeChoices(rows, ['YJ-1#2', 'YJ-1#2@901', 'YJ-1#3', 'YJ-1#3@905'],
    { 'YJ-1#2': 50, 'YJ-1#2@901': 350, 'YJ-1#3': 20, 'YJ-1#3@905': 100 })
  assert.deepEqual(ch.single.map((c) => [c.行号, c.batch]), [[2, '20261211-01'], [3, '20261211-07']])
})

test('⑥ 已打印行没带批次号(未打码)时不算冲突,避免拿空号去合并', () => {
  const noBatch = [{ lineKey: 'YJ-1#2' }, { lineKey: 'YJ-1#2@901', 批次号: '' }]
  assert.deepEqual(unprintedMergeChoices(noBatch, ['YJ-1#2', 'YJ-1#2@901'], { 'YJ-1#2': 5, 'YJ-1#2@901': 5 }),
    { single: [], multi: [] })
})
