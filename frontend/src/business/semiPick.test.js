/**
 * semiPick.test.js — 半成品领料的口径单测(2026-12-05)
 *
 * 钉住三件事:
 *  ① 扫码解析复用 parseBarcode(标签码 `编码|批次` 与公司码 `公司代码@编码@批次` 都认);
 *  ② 同一件不能进两次(有件 id 按 id,没有件 id 按「编码|批次」兜底);
 *  ③ 提交载荷只带后端要的键,未匹配打印记录的件会写备注。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { parseSemiCode, keyOfPiece, addSemiPiece, pickTotals, buildPickBody } from './semiPick.js'

test('扫码解析:两种现役码形都认,解析不出来要给原因', () => {
  const a = parseSemiCode('CB-001|SX-20261205')
  assert.deepEqual(a, { ok: true, code: 'CB-001', batch: 'SX-20261205' })
  // 空批次(只有编码一段)
  assert.deepEqual(parseSemiCode('CB-001'), { ok: true, code: 'CB-001', batch: '' })
  // 材料仓那种 @ 形态(首段必须是公司代码 '0',见 core/panel/companyCode.js)
  const c = parseSemiCode('0@CB-001@SX-01')
  assert.equal(c.ok, true)
  assert.equal(c.code, 'CB-001')
  assert.equal(c.batch, 'SX-01')
  // 五段(乱码)⇒ 不收
  assert.equal(parseSemiCode('a|b|c').ok, false)
  assert.equal(parseSemiCode('a|b|c').reason, 'too-many')
  assert.equal(parseSemiCode('').ok, false)
})

test('件身份:有打印记录 id 用 id,否则编码|批次', () => {
  assert.equal(keyOfPiece({ 打印记录id: 12, 半成品编码: 'A', 批次号: 'B' }), 'id:12')
  assert.equal(keyOfPiece({ 打印记录id: 0, 半成品编码: 'A', 批次号: 'B' }), 'cb:A|B')
  assert.equal(keyOfPiece({ 半成品编码: 'A' }), 'cb:A|')
})

test('同一件扫两次只进一条', () => {
  const first = addSemiPiece([], { 打印记录id: 7, 半成品编码: 'A', 批次号: 'B', 重量: 1 })
  assert.equal(first.added, true)
  assert.equal(first.list.length, 1)

  const dup = addSemiPiece(first.list, { 打印记录id: 7, 半成品编码: 'A', 批次号: 'B', 重量: 1 })
  assert.equal(dup.added, false)
  assert.equal(dup.reason, 'dup')
  assert.equal(dup.list.length, 1, '原清单不被改动')

  // 没有件 id 时按编码|批次去重
  const a = addSemiPiece([], { 半成品编码: 'A', 批次号: 'B' })
  const b = addSemiPiece(a.list, { 半成品编码: 'A', 批次号: 'B' })
  assert.equal(b.added, false)
  // 同编码不同批次 = 另一件,要能进
  const c = addSemiPiece(a.list, { 半成品编码: 'A', 批次号: 'C' })
  assert.equal(c.added, true)

  // 没有编码的扫码结果直接拒
  assert.equal(addSemiPiece([], { 批次号: 'B' }).reason, 'nocode')
})

test('清单汇总与提交载荷', () => {
  const list = [
    { 打印记录id: 1, 半成品编码: 'A', 批次号: 'B', 重量: 1.5, 匹配: true },
    { 打印记录id: 0, 半成品编码: 'C', 批次号: '', 重量: 0, 匹配: false },
  ]
  const t = pickTotals(list)
  assert.equal(t.件数, 2)
  assert.equal(t.件重合计, 1.5)
  assert.equal(t.未匹配件数, 1)

  const body = buildPickBody([
    ...list,
    { 半成品编码: '', 重量: 3 },   // 空编码的行不提交
  ])
  assert.equal(body.明细.length, 2)
  assert.equal(body.明细[0].打印记录id, 1)
  assert.equal(body.明细[0].备注, '')
  assert.equal(body.明细[1].备注, '未匹配半成品打印记录', '没匹配到打印记录的件要留痕')
  // 本地字段不进载荷
  assert.equal('匹配' in body.明细[0], false)
  assert.equal('提示' in body.明细[0], false)
})
