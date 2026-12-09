import { test } from 'node:test'
import assert from 'node:assert/strict'
import { inspQtyDiffs, inspQtyText, hasInspQtyGrid, INSP_QTY_ACTIONS, INSP_QTY_CONFIRM_KEY } from './inspQtyCheck.js'

/**
 * 来料检验单「合格+不合格 ≠ 送检数量」软确认的判定口径（2026-12-04）。
 * 用户口径：「合格数量与不合格数量总和不等于来料检验单送料数量（在提交审核的时候要弹窗提示，
 * 点确认才可以提交，审核也是一样。）」
 *
 * 这些断言钉住的是**弹不弹**：多弹一次是骚扰、少弹一次就是差额没人认账，
 * 而差额会直接变成入库少收（下游按「合格数量」分流入库、按「不合格数量」分流退料）。
 */

const row = (o) => ({ 送检数量: 0, 合格数量: 0, 不合格数量: 0, 物料编码: '', ...o })

test('合格+不合格 = 送检 ⇒ 不弹', () => {
  assert.equal(inspQtyDiffs([row({ 送检数量: 1000, 合格数量: 1000 })]).length, 0)
  assert.equal(inspQtyDiffs([row({ 送检数量: 1000, 合格数量: 900, 不合格数量: 100 })]).length, 0)
})

test('少了(有差额) ⇒ 弹,并报出差多少、差在第几行', () => {
  const diffs = inspQtyDiffs([row({ 送检数量: 1100, 合格数量: 800, 物料编码: 'YJ-XYH-002' })])
  assert.equal(diffs.length, 1)
  assert.equal(diffs[0].行, 1)
  assert.equal(diffs[0].物料, 'YJ-XYH-002')
  assert.equal(diffs[0].差, 300)
})

test('合格+不合格 超过送检 ⇒ **不在这里弹**(那是录入错误,后端直接拒,不该给"仍然提交"的出口)', () => {
  assert.equal(inspQtyDiffs([row({ 送检数量: 100, 合格数量: 90, 不合格数量: 20 })]).length, 0)
})

test('送检数量 ≤ 0 / 合格数量为空 ⇒ 不弹(交给后端那两道硬闸门,免得被后一句覆盖)', () => {
  assert.equal(inspQtyDiffs([row({ 送检数量: 0, 合格数量: 0 })]).length, 0)
  assert.equal(inspQtyDiffs([row({ 送检数量: 100, 合格数量: '' })]).length, 0)
  assert.equal(inspQtyDiffs([row({ 送检数量: 100, 合格数量: null })]).length, 0)
})

test('多行:只报有差额的那几行,行号按明细顺序(1 基)', () => {
  const diffs = inspQtyDiffs([
    row({ 送检数量: 100, 合格数量: 100, 物料编码: 'A' }),
    row({ 送检数量: 200, 合格数量: 150, 物料编码: 'B' }),
    row({ 送检数量: 300, 合格数量: 300, 物料编码: 'C' }),
  ])
  assert.deepEqual(diffs.map((d) => d.行), [2])
  assert.equal(diffs[0].差, 50)
})

test('小数不因浮点误差误报(0.1 + 0.2 类)', () => {
  const diffs = inspQtyDiffs([row({ 送检数量: 0.3, 合格数量: 0.1, 不合格数量: 0.2 })])
  assert.equal(diffs.length, 0)
})

test('提示文案:一行一条 + 写明"确认记录会写进备注、纸面不打印"', () => {
  const diffs = inspQtyDiffs([
    row({ 送检数量: 1100, 合格数量: 800, 物料编码: 'YJ-XYH-002' }),
    row({ 送检数量: 2000, 合格数量: 2000, 物料编码: 'YJ-XYH-005' }),
  ])
  const text = inspQtyText(diffs)
  assert.ok(text.includes('第1行 YJ-XYH-002：送检 1100，合格+不合格 800，差 300 未判定'), text)
  assert.ok(!text.includes('第2行'), '合格的行不该出现在提示里')
  assert.ok(text.includes('备注'), '要提前说明会写进备注')
  assert.ok(text.includes('纸面不打印'), '要说明不上纸')
})

test('界面还没载入明细(行里没有送检数量键)时不弹 —— 避免误报', () => {
  assert.equal(hasInspQtyGrid([{ 物料编码: 'A' }]), false)
  assert.equal(hasInspQtyGrid([row({ 送检数量: 10 })]), true)
})

test('三个状态推进点与后端同口径;确认标志键与后端 optionalText 的键一致', () => {
  assert.deepEqual(INSP_QTY_ACTIONS, ['提交审批', '审核', '审批通过'])
  assert.equal(INSP_QTY_CONFIRM_KEY, '确认数量差异')
})

test('「是否全部入库=是」的行不弹(2026-12-09:该行按送检数量全量入库,没有"未判定差额")', () => {
  assert.equal(inspQtyDiffs([row({ 送检数量: 100, 合格数量: 80, 是否全部入库: '是' })]).length, 0)
  // 同一条数据,选「否」时照旧要弹 —— 证明上面不是把规则整体关掉
  assert.equal(inspQtyDiffs([row({ 送检数量: 100, 合格数量: 80, 是否全部入库: '否' })]).length, 1)
  assert.equal(inspQtyDiffs([row({ 送检数量: 100, 合格数量: 80 })]).length, 1)
})
