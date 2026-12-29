/**
 * semiPick.test.js — 半成品领料的口径单测(2026-12-05;同日第二轮:标签码带上重量)
 *
 * 钉住四件事:
 *  ① 三种现场标签码都能解析(只有物料编码 / 编码+批次+数量 / 编码+批次+重量),
 *     第 3 段的数值原样交给服务端当"码内重量";
 *  ② 同一件不能进两次(有件 id 按 id;没有件 id 按「编码|批次|重量」兜底 —— 带上重量才分得开两件);
 *  ③ 提交载荷只带后端要的键,未匹配打印记录的件会写备注;
 *  ④ 码写错了要能说清是哪一种错。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { parseSemiCode, keyOfPiece, addSemiPiece, pickTotals, buildPickBody } from './semiPick.js'
import { parseBarcode } from './scanPick.js'

test('袋码只在半成品页解析，原码和打印记录 id 分别提交，同批同重仍按件去重', () => {
  const raw = 'A|L|1.25|B123'
  assert.equal(parseBarcode(raw).ok, false)
  assert.deepEqual(parseSemiCode(raw), { ok: true, code: 'A', batch: 'L', qty: 1.25, boxQty: 1.25 })
  const bag = { 半成品编码: 'A', 批次号: 'L', 重量: 1.25, 打印记录id: 7, 二维码内容: raw }
  const next = { ...bag, 打印记录id: 8, 二维码内容: 'A|L|1.25|B124' }
  const { list } = addSemiPiece([bag], next)
  assert.equal(addSemiPiece(list, bag).added, false)
  assert.deepEqual(buildPickBody(list).明细.map(p => [p.打印记录id, p.二维码内容]),
    [[7, raw], [8, next.二维码内容]])
})

test('缺段、非法袋号、异常重量和多余段不退回旧标签解析', () => {
  for (const raw of ['|L|1|B1', 'A||1|B1', 'A|L|0|B1', 'A|L|-1|B1', 'A|L|1e1|B1',
    'A|L|1|', 'A|L|1|B0', 'A|L|1|B01', 'A|L|1|b1', 'A|L|1|123', 'A|L|1|B1|B2']) {
    assert.equal(parseSemiCode(raw).ok, false, raw)
  }
  assert.equal(parseSemiCode('外部##L#10').qty, 10)
})

test('扫码解析:三种标签码都认,第 3 段数值当"码内重量"', () => {
  // ① 直接物料编码(不带批次、不带数值)
  assert.deepEqual(parseSemiCode('YJ-TXS-002'),
    { ok: true, code: 'YJ-TXS-002', batch: '', qty: 0, boxQty: 0 })
  // ② 物料编码 + 批次号 + 数量
  assert.deepEqual(parseSemiCode('YJ-TXS-002|20261202|3000'),
    { ok: true, code: 'YJ-TXS-002', batch: '20261202', qty: 3000, boxQty: 3000 })
  // ③ 物料编码 + 批次号 + 重量(半成品标签出的这种)
  assert.deepEqual(parseSemiCode('S031-1|SX-20261205|1.5'),
    { ok: true, code: 'S031-1', batch: 'SX-20261205', qty: 1.5, boxQty: 1.5 })
  // 批次为空但带重量
  const p = parseSemiCode('S031-1||2.25')
  assert.equal(p.ok, true)
  assert.equal(p.batch, '')
  assert.equal(p.qty, 2.25)
  // 材料仓那种 @ 形态(首段必须是公司代码 '0')
  const c = parseSemiCode('0@CB-001@SX-01')
  assert.equal(c.ok, true)
  assert.equal(c.code, 'CB-001')
  assert.equal(c.batch, 'SX-01')
  assert.equal(c.qty, 0)
  // 解析不出来要说原因:段太多(带非数字第 3 段)/ 空 / 没编码
  assert.equal(parseSemiCode('a|b|c').ok, false)
  assert.equal(parseSemiCode('a|b|c').reason, 'too-many')
  assert.equal(parseSemiCode('').ok, false)
})

test('件身份:有打印记录 id 用 id,否则编码|批次|重量', () => {
  assert.equal(keyOfPiece({ 打印记录id: 12, 半成品编码: 'A', 批次号: 'B', 重量: 1 }), 'id:12')
  assert.equal(keyOfPiece({ 打印记录id: 0, 半成品编码: 'A', 批次号: 'B', 重量: 1.5 }), 'cb:A|B|1.5')
  assert.equal(keyOfPiece({ 打印记录id: 0, 半成品编码: 'A', 批次号: 'B' }), 'cb:A|B|')
})

test('同一件扫两次只进一条;同批次不同重量算两件', () => {
  const first = addSemiPiece([], { 打印记录id: 7, 半成品编码: 'A', 批次号: 'B', 重量: 1 })
  assert.equal(first.added, true)
  assert.equal(first.list.length, 1)

  const dup = addSemiPiece(first.list, { 打印记录id: 7, 半成品编码: 'A', 批次号: 'B', 重量: 1 })
  assert.equal(dup.added, false)
  assert.equal(dup.reason, 'dup')
  assert.equal(dup.list.length, 1, '原清单不被改动')

  // 没有件 id 时按「编码|批次|重量」去重:同批次两件(1.5 / 2.25)都要能进
  const a = addSemiPiece([], { 半成品编码: 'A', 批次号: 'B', 重量: 1.5 })
  const b = addSemiPiece(a.list, { 半成品编码: 'A', 批次号: 'B', 重量: 1.5 })
  assert.equal(b.added, false, '同一张标签扫两次 ⇒ 挡下')
  const c = addSemiPiece(a.list, { 半成品编码: 'A', 批次号: 'B', 重量: 2.25 })
  assert.equal(c.added, true, '同批次但重量不同 = 另一件')

  // 没有编码的扫码结果直接拒
  assert.equal(addSemiPiece([], { 批次号: 'B' }).reason, 'nocode')
})

test('清单汇总与提交载荷', () => {
  const list = [
    { 打印记录id: 1, 半成品编码: 'A', 批次号: 'B', 重量: 1.5, 匹配: true },
    { 打印记录id: 0, 半成品编码: 'C', 批次号: '', 重量: 2.25, 匹配: false },
  ]
  const t = pickTotals(list)
  assert.equal(t.件数, 2)
  assert.equal(t.件重合计, 3.75)
  assert.equal(t.未匹配件数, 1)

  const body = buildPickBody([
    ...list,
    { 半成品编码: '', 重量: 3 },   // 空编码的行不提交
  ])
  assert.equal(body.明细.length, 2)
  assert.equal(body.明细[0].打印记录id, 1)
  assert.equal(body.明细[0].重量, 1.5)
  assert.equal(body.明细[0].备注, '')
  assert.equal(body.明细[1].备注, '未匹配半成品打印记录', '没匹配到打印记录的件要留痕')
  // 本地字段不进载荷
  assert.equal('匹配' in body.明细[0], false)
  assert.equal('提示' in body.明细[0], false)
})
