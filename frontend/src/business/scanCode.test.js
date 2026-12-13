import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  splitScan, parseWorkOrderCode, parseMaterialCode,
  makeBatchRows, autoAllocateFifo, isNonFifo, selectedBatchRows, selectedTotal, checkSelection,
} from './scanCode.js'

/**
 * scanCode.test.js — 现场标签码解析 + 批次勾选/先进先出(2026-10-21)
 *
 * 用用户给的真实码型钉边界:
 *   工单 `0@GD-2026-10-0221@1001`(1001 = 1000 固定前缀 + 行号 1)
 *   商品 `0@YJ-ZZ-001`
 *   采购 `0@YJ-ZZ-001@20261021`
 */

test('切段:工单码 → 去掉占位,剩工单号 + 行号段', () => {
  assert.deepEqual(splitScan('0@GD-2026-10-0221@1001'), ['GD-2026-10-0221', '1001'])
})

test('切段:商品码 → 只有物料编码', () => {
  assert.deepEqual(splitScan('0@YJ-ZZ-001'), ['YJ-ZZ-001'])
})

test('切段:采购标识码 → 物料编码 + 批次', () => {
  assert.deepEqual(splitScan('0@YJ-ZZ-001@20261021'), ['YJ-ZZ-001', '20261021'])
})

test('切段:无分隔符的老标签原样一段', () => {
  assert.deepEqual(splitScan('S062'), ['S062'])
})

test('切段:兼容历史 | 分隔符', () => {
  assert.deepEqual(splitScan('0|C5191H-0D20|20260826'), ['C5191H-0D20', '20260826'])
})

test('切段:空串 → 空数组', () => {
  assert.deepEqual(splitScan(''), [])
  assert.deepEqual(splitScan('   '), [])
})

test('工单码:1001 → 行号 1(减掉固定的 1000)', () => {
  assert.deepEqual(parseWorkOrderCode('0@GD-2026-10-0221@1001'),
    { ok: true, wo: 'GD-2026-10-0221', line: 1, kind: '', docNo: '' })
})

test('工单码:1007 → 行号 7', () => {
  assert.equal(parseWorkOrderCode('0@GD-2026-10-0221@1007').line, 7)
})

test('工单码:只有工单号(手输) → 行号 0 表示未指定', () => {
  assert.deepEqual(parseWorkOrderCode('GD-2026-10-0221'),
    { ok: true, wo: 'GD-2026-10-0221', line: 0, kind: '', docNo: '' })
})

// 2026-11-18 用户口径:「混料和组装的二维码是一样的,需要在二维码上多一位作为
//   混料领料还是组装领料的标记」⇒ 领料单纸面二维码第 4 段 A=组装 / M=混料。
test('工单码:第 4 段领料标记 A/M → kind=组装/混料(老的三段码 kind 为空)', () => {
  assert.deepEqual(parseWorkOrderCode('0@GD-2026-10-0221@1001@A'),
    { ok: true, wo: 'GD-2026-10-0221', line: 1, kind: '组装', docNo: '' })
  assert.equal(parseWorkOrderCode('0@GD-2026-10-0221@1001@M').kind, '混料')
  assert.equal(parseWorkOrderCode('0@GD-2026-10-0221@1001@m').kind, '混料', '小写也认')
  assert.equal(parseWorkOrderCode('0@GD-2026-10-0221@1001@混料').kind, '混料', '写中文也认')
  assert.equal(parseWorkOrderCode('0@GD-2026-10-0221@1001').kind, '', '没有第 4 段 ⇒ 空(老码不变)')
  assert.equal(parseWorkOrderCode('0@GD-2026-10-0221@1001@X').kind, '', '认不出的标记 ⇒ 空')
})

// 2026-12-11(方案 §4.1 第 4 条):混料每轮一张材料出库单 ⇒ 二维码**第 5 段 = 本轮单号**。
//   扫出来要能定位到具体那一轮,所以解析要把它带出来。
test('工单码:第 5 段本轮单号 → docNo(老的四段码 docNo 为空)', () => {
  assert.deepEqual(parseWorkOrderCode('0@GD-2026-10-0221@1001@M@LL-2026-12-0007'),
    { ok: true, wo: 'GD-2026-10-0221', line: 1, kind: '混料', docNo: 'LL-2026-12-0007' })
  assert.equal(parseWorkOrderCode('0@GD-2026-10-0221@1001@M').docNo, '', '没有第 5 段 ⇒ 空(老码不变)')
  assert.equal(parseWorkOrderCode('0@GD-2026-10-0221@1001@M@20261211').docNo, '',
    '纯数字段不当单号(防把别的位置的数字误认成单号)')
  assert.equal(parseWorkOrderCode('0@GD-2026-10-0221@1001@A@LL-2026-12-0003').docNo, 'LL-2026-12-0003',
    '组装批次码带单号也认')
})

test('工单码:空串 → empty', () => {
  assert.equal(parseWorkOrderCode('').reason, 'empty')
})

// 2026-12-05:`parseMaterialCode` 自 2026-12-02 起**恒定**返回 boxQty(没有就是 0),
// 这两条老断言还是"没有 boxQty 键"的旧口径 ⇒ 期望补上 0(实现没变,是期望过期了)。
test('物料码:商品码不带批次', () => {
  assert.deepEqual(parseMaterialCode('0@YJ-ZZ-001'), { ok: true, code: 'YJ-ZZ-001', batch: '', boxQty: 0 })
})

test('物料码:采购标识码带批次', () => {
  assert.deepEqual(parseMaterialCode('0@YJ-ZZ-001@20261021'),
    { ok: true, code: 'YJ-ZZ-001', batch: '20261021', boxQty: 0 })
})

// 🔴 2026-12-05 用户口径(三种标签码都要能扫):| 形式第 3 段(数量或重量)也要能读出来。
//    半成品标识卡出的码就是这一种(物料编码|批次号|重量,见 business/semiLabel.js)。
test('物料码:三种现场标签码(编码 / 编码|批次|数量 / 编码|批次|重量)', () => {
  assert.deepEqual(parseMaterialCode('YJ-ZZ-001'),
    { ok: true, code: 'YJ-ZZ-001', batch: '', boxQty: 0 })
  assert.deepEqual(parseMaterialCode('YJ-ZZ-001|20261202|3000'),
    { ok: true, code: 'YJ-ZZ-001', batch: '20261202', boxQty: 3000 })
  assert.deepEqual(parseMaterialCode('S031-1|SX-20261205|1.5'),
    { ok: true, code: 'S031-1', batch: 'SX-20261205', boxQty: 1.5 })
})

test('物料码:空串 → empty', () => {
  assert.equal(parseMaterialCode('').reason, 'empty')
})

/** 三个批次的库存行:批次日期 0901 / 0915 / 1001(故意乱序传入) */
const ROWS = [
  { 存货编码: 'M1', 存货名称: '料一', 计量单位: 'KG', 批号: 'TL-20261001', 仓库: '原料仓', 仓库编码: 'CK01', 现存量: 30, 结存单价: 2 },
  { 存货编码: 'M1', 存货名称: '料一', 计量单位: 'KG', 批号: 'TL-20260901', 仓库: '原料仓', 仓库编码: 'CK01', 现存量: 10, 结存单价: 2 },
  { 存货编码: 'M1', 存货名称: '料一', 计量单位: 'KG', 批号: 'TL-20260915', 仓库: '原料仓', 仓库编码: 'CK01', 现存量: 20, 结存单价: 2 },
]

test('批次行:按批号日期先进先出排序', () => {
  const rows = makeBatchRows(ROWS)
  assert.deepEqual(rows.map((b) => b.lot), ['TL-20260901', 'TL-20260915', 'TL-20261001'])
  assert.deepEqual(rows.map((b) => b.avail), [10, 20, 30])
})

test('批次行:扫到的批次被标记 scanned', () => {
  const rows = makeBatchRows(ROWS, 'TL-20260915')
  assert.deepEqual(rows.map((b) => b.scanned), [false, true, false])
})

test('批次行:默认不勾选、数量为 0', () => {
  const rows = makeBatchRows(ROWS)
  assert.equal(rows.every((b) => b.qty === 0 && b.checked === false), true)
})

// 2026-11-28 用户口径:「并且把 PC0000 放在最上面」——
// 金蝶对不分批商品统一填默认批号 PC0000,它取不到批号日期,按 FIFO 会被排到最后。
test('批次行:PC0000 排最上面,其余仍按批号日期先进先出', () => {
  const rows = makeBatchRows([
    ...ROWS,
    { 存货编码: 'M1', 存货名称: '料一', 计量单位: 'KG', 批号: 'PC0000', 仓库: '原料仓', 仓库编码: 'CK01', 现存量: 99 },
  ])
  assert.deepEqual(rows.map((b) => b.lot), ['PC0000', 'TL-20260901', 'TL-20260915', 'TL-20261001'])
})

test('先进先出判定:默认批号 PC0000 优先扣不算跳批', () => {
  // PC0000 先扣 5,再扣 0901 的 2 —— 按批号日期看是"跳过了 PC0000 的一部分",
  // 但 PC0000 本来就是默认批、用户口径要求先扣它,不该报「不是先进先出」。
  const rows = makeBatchRows([
    { 存货编码: 'M1', 批号: 'PC0000', 仓库: '原料仓', 现存量: 99 },
    { 存货编码: 'M1', 批号: 'TL-20260901', 仓库: '原料仓', 现存量: 10 },
  ]).map((b) => (b.lot === 'PC0000' ? { ...b, qty: 5, checked: true } : { ...b, qty: 2, checked: true }))
  assert.equal(isNonFifo(rows), false)
})

test('默认分配:领 15 → 先扣 0901 的 10,再扣 0915 的 5', () => {
  const rows = autoAllocateFifo(makeBatchRows(ROWS), 15)
  assert.deepEqual(rows.map((b) => b.qty), [10, 5, 0])
  assert.deepEqual(rows.map((b) => b.checked), [true, true, false])
})

test('默认分配:领 50 → 三批全扣满', () => {
  const rows = autoAllocateFifo(makeBatchRows(ROWS), 50)
  assert.deepEqual(rows.map((b) => b.qty), [10, 20, 20])
})

test('默认分配:不改入参(纯函数)', () => {
  const base = makeBatchRows(ROWS)
  autoAllocateFifo(base, 15)
  assert.equal(base.every((b) => b.qty === 0), true)
})

test('先进先出判定:按 FIFO 领 → 合规', () => {
  assert.equal(isNonFifo(autoAllocateFifo(makeBatchRows(ROWS), 15)), false)
})

test('先进先出判定:只领最早一批的一部分 → 合规', () => {
  const rows = makeBatchRows(ROWS).map((b) => (b.lot === 'TL-20260901' ? { ...b, qty: 3 } : b))
  assert.equal(isNonFifo(rows), false)
})

test('先进先出判定:跳过最早的批次去领后面的 → 违反', () => {
  const rows = makeBatchRows(ROWS).map((b) => (b.lot === 'TL-20261001' ? { ...b, qty: 5 } : b))
  assert.equal(isNonFifo(rows), true)
})

test('先进先出判定:先领满 0901、跳过 0915 去领 1001 → 违反', () => {
  const rows = makeBatchRows(ROWS).map((b) => {
    if (b.lot === 'TL-20260901') return { ...b, qty: 10 }
    if (b.lot === 'TL-20261001') return { ...b, qty: 5 }
    return b
  })
  assert.equal(isNonFifo(rows), true)
})

test('已选行合计', () => {
  const rows = autoAllocateFifo(makeBatchRows(ROWS), 15)
  assert.equal(selectedTotal(rows), 15)
  assert.equal(selectedBatchRows(rows).length, 2)
})

test('超领校验:勾选超过总可用量 → 不通过并给出超出量', () => {
  // 手工把每批都勾成 999(模拟用户乱填),总可用 = 10+20+30 = 60
  const rows = makeBatchRows(ROWS).map((b) => ({ ...b, qty: 999, checked: true }))
  const r = checkSelection(rows, 999)
  assert.equal(r.ok, false)
  assert.equal(r.over, 999 * 3 - 60)
})

test('超领校验:勾选超过需求 → 不通过并给出超出量', () => {
  const rows = autoAllocateFifo(makeBatchRows(ROWS), 15)
  const r = checkSelection(rows, 10)
  assert.equal(r.ok, false)
  assert.equal(r.over, 5)
})

test('超领校验:正常勾选 → 通过', () => {
  const rows = autoAllocateFifo(makeBatchRows(ROWS), 15)
  assert.deepEqual(checkSelection(rows, 15), { ok: true, over: 0 })
})
