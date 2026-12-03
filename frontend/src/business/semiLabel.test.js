/**
 * semiLabel.test.js — 半成品标签的口径单测(2026-12-05)
 *
 * 钉住四件事(这四项错了现场就是贴错码 / 印错重量):
 *  ① 标签二维码 = `存货编码|批次号`,**与现役半成品条码同构**(多一段会被 parseBarcode 判 too-many);
 *  ② 件汇总:件数 / 件重合计 / 未打印件数(判据只认件上的 打印次数);
 *  ③ 标签数据:重量取件、批次/工单/混料单取抬头,`单位` 缺省 kg;
 *  ④ 打印 HTML:一件一页(page-break)、二维码图有就贴、名称里的 `<`/`&` 要转义。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  qrTextOf, fmtWeight, pieceSummary, buildLabel, semiLabelHtml, LABEL_TITLE,
} from './semiLabel.js'
import { parseBarcode } from './scanPick.js'

test('标签码 = 编码|批次,且能被扫码端原样解析回来', () => {
  assert.equal(qrTextOf('CB-001', 'SX-20261205'), 'CB-001|SX-20261205')
  // 批号为空 ⇒ 只有一段(现役半成品条码也允许只有编码)
  assert.equal(qrTextOf('CB-001', ''), 'CB-001')
  assert.equal(qrTextOf('', 'X'), '', '没有编码就出不了码')

  // 🔴 最关键的一条:标签码必须能被 parseBarcode 认成两段(否则"半成品领料"扫不动)
  const p = parseBarcode(qrTextOf('CB-001', 'SX-20261205'))
  assert.equal(p.ok, true)
  assert.equal(p.code, 'CB-001')
  assert.equal(p.batch, 'SX-20261205')
  const p2 = parseBarcode(qrTextOf('CB-001', ''))
  assert.equal(p2.ok, true, '空批次的老式码也要认')
  assert.equal(p2.code, 'CB-001')
  assert.equal(p2.batch, '')
})

test('重量文案:去尾随 0,不出现 1.000', () => {
  assert.equal(fmtWeight(1), '1')
  assert.equal(fmtWeight(1.5), '1.5')
  assert.equal(fmtWeight(0.25), '0.25')
  assert.equal(fmtWeight(86.1723), '86.172')
  assert.equal(fmtWeight(''), '0')
  assert.equal(fmtWeight(null), '0')
})

test('件汇总:件数/件重合计/未打印件数', () => {
  const sum = pieceSummary([
    { 重量: 1.5, 打印次数: 1 },
    { 重量: 2.25, 打印次数: 0 },
    { 重量: 0.25, 打印次数: 2 },
  ])
  assert.equal(sum.件数, 3)
  assert.equal(sum.件重合计, 4)
  assert.equal(sum.未打印件数, 1, '只看件上的打印次数(混料单的 asp_print 不算)')
  assert.deepEqual(pieceSummary(null), { 件数: 0, 件重合计: 0, 未打印件数: 0 })
})

test('标签数据:件给重量,抬头给产品/批次/单据身份', () => {
  const doc = {
    混料单号: 'PL2612050001', 工单号: 'WO260001', 工单行号: 2,
    产品编码: 'CB-001', 产品名称: '炭棒半成品', 规格型号: 'Φ8', 计量单位: 'kg', 批次号: 'SX-20261205',
  }
  const l = buildLabel({ 序号: 3, 重量: 1.25 }, doc, { qrImage: 'data:image/png;base64,AA' })
  assert.equal(l.标题, LABEL_TITLE)
  assert.equal(l.序号, 3)
  assert.equal(l.重量, 1.25)
  assert.equal(l.批次号, 'SX-20261205')
  assert.equal(l.混料单号, 'PL2612050001')
  assert.equal(l.工单行号, 2)
  assert.equal(l.二维码内容, 'CB-001|SX-20261205', '件上没给码时按抬头现算')
  assert.equal(l.二维码图, 'data:image/png;base64,AA')

  // 件上已经带了码(称重时服务端就写好)→ 以件为准,不再现算
  const l2 = buildLabel({ 序号: 1, 重量: 1, 二维码内容: 'CB-001|AAA' }, doc)
  assert.equal(l2.二维码内容, 'CB-001|AAA')

  // 单据抬头只给了 单据编号(部分接口口径)→ 混料单号回落到它
  assert.equal(buildLabel({ 重量: 1 }, { 产品编码: 'C', 单据编号: 'PL1' }).混料单号, 'PL1')
})

test('打印 HTML:一件一页 + 码图 + 转义', () => {
  const html = semiLabelHtml([
    buildLabel({ 序号: 1, 重量: 1 }, {
      混料单号: 'PL1', 工单号: 'WO1', 产品编码: 'CB<1>', 产品名称: 'A&B', 批次号: 'B1', 计量单位: 'kg',
    }, { qrImage: 'data:image/png;base64,AA' }),
    buildLabel({ 序号: 2, 重量: 2 }, {
      混料单号: 'PL1', 工单号: 'WO1', 产品编码: 'CB2', 产品名称: 'n2', 批次号: 'B1',
    }),
  ])
  assert.match(html, /@page\{size:70mm 45mm/, '默认热敏标签纸 70×45')
  assert.equal((html.match(/class="lbl"/g) || []).length, 2, '两件 = 两个标签块')
  assert.match(html, /page-break-after:\s*always/, '一件一页')
  assert.match(html, /<img src="data:image\/png;base64,AA"/, '有码图就贴')
  assert.match(html, /A&amp;B/, '名称里的 & 要转义')
  assert.match(html, /CB&lt;1&gt;/, '编码里的尖括号要转义')
  assert.equal((html.match(/<img /g) || []).length, 1, '第二张没给码图就不画 img')
  // 空数组也要给一个空标签壳(页面提示"先称一件"时不会打出 undefined)
  assert.match(semiLabelHtml([]), /class="lbl"/)
})
