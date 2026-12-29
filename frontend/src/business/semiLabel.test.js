/**
 * semiLabel.test.js — 半成品标签的口径单测(2026-12-05;同日第二轮按用户样张重做)
 *
 * 钉住四件事(这四项错了现场就是贴错码 / 印错重量 / 扫不动):
 *  ① 标签二维码 = `物料编码|批次号|重量`,且**必须能被扫码端 parseBarcode 解析回来**
 *     (现场三种码:编码 / 编码|批次|数量 / 编码|批次|重量,三种都要能扫);
 *  ② 件汇总:件数 / 件重合计 / 未打印件数(判据只认件上的 打印次数);
 *  ③ 标签数据:六行 = 订单编号/物料编码/物料规格/重量/批次/生产日期,**没有供应商行**;
 *  ④ 打印 HTML:一件一页、二维码右下、六行带下划线、`<`/`&` 转义。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  qrTextOf, fmtWeight, pieceSummary, buildLabel, labelMixNo, semiLabelHtml, LABEL_TITLE, LABEL_SIZE,
} from './semiLabel.js'
import { parseBarcode } from './scanPick.js'

test('同锅逐袋标签按实重出纸，同重也分袋，旧批号 B123 不显示为袋号', () => {
  const doc = { 混料单号: 'PL1', 产品编码: 'CB', 件数: 3, 件重合计: 46.8428 }
  const labels = [15, 15, 16.8428].map((重量, i) => buildLabel({
    序号: i + 1, 重量, 批次号: 'B123', 二维码内容: ['CB', 'B123', 重量, 'B' + (11 + i)].join('|'),
  }, doc))
  assert.notEqual(labels[0].二维码内容, labels[1].二维码内容)
  assert.deepEqual(labels.map(labelMixNo), ['PL1  [1/3]', 'PL1  [2/3]', 'PL1  [3/3]'])
  const html = semiLabelHtml(labels)
  assert.equal(html.match(/class="rows"/g).length, 3)
  assert.match(html, /16\.8428/)
  assert.doesNotMatch(html, /46\.8428/)
  for (const 二维码内容 of ['CB|B123', 'CB|B123|15']) {
    assert.equal(labelMixNo(buildLabel({ 序号: 1, 重量: 15, 二维码内容 }, doc)), 'PL1')
  }
})

test('标签码 = 编码|批次|重量,且能被扫码端原样解析回来', () => {
  assert.equal(qrTextOf('CB-001', 'SX-20261205', 1.5), 'CB-001|SX-20261205|1.5')
  assert.equal(qrTextOf('CB-001', 'SX-20261205', 2.25), 'CB-001|SX-20261205|2.25')
  // 批次为空 ⇒ 中间段留空,仍要拆得出重量
  assert.equal(qrTextOf('CB-001', '', 3), 'CB-001||3')
  // 没有重量(异常数据)⇒ 退化成两段,别产出一个扫不动的码
  assert.equal(qrTextOf('CB-001', 'B1', 0), 'CB-001|B1')
  assert.equal(qrTextOf('', 'B1', 1), '', '没有编码就出不了码')

  // 🔴 最关键:三种码都要能被 parseBarcode 认(否则"半成品领料"扫不动)
  const p = parseBarcode(qrTextOf('CB-001', 'SX-20261205', 1.5))
  assert.equal(p.ok, true)
  assert.equal(p.code, 'CB-001')
  assert.equal(p.batch, 'SX-20261205')
  assert.equal(p.qty, 1.5, '第 3 段 = 重量')
  const p2 = parseBarcode(qrTextOf('CB-001', '', 2.25))
  assert.equal(p2.ok, true)
  assert.equal(p2.batch, '')
  assert.equal(p2.qty, 2.25)
  const p3 = parseBarcode(qrTextOf('CB-001', 'B1', 0))   // 老式两段码仍然能扫
  assert.equal(p3.ok, true)
  assert.equal(p3.code, 'CB-001')
  assert.equal(p3.qty, undefined, '两段码不带数值')
})

test('重量文案:去尾随 0,不出现 1.000', () => {
  assert.equal(fmtWeight(1), '1')
  assert.equal(fmtWeight(1.5), '1.5')
  assert.equal(fmtWeight(0.25), '0.25')
  assert.equal(fmtWeight(86.1723), '86.1723')
  assert.equal(parseBarcode(qrTextOf('A', 'B', 34.8428)).qty, 34.8428)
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

test('标签数据:六行与用户样张对应,没有供应商', () => {
  const doc = {
    混料单号: 'PL2612050001', 工单号: 'GD-2026-10-0221', 工单行号: 2,
    产品编码: 'CB-001', 产品名称: '炭棒半成品', 规格型号: 'Φ8', 计量单位: 'kg', 批次号: 'SX-20261205',
  }
  const l = buildLabel({ 序号: 3, 重量: 1.25 }, doc, { qrImage: 'data:image/png;base64,AA', at: '2026-12-05 09:30' })
  assert.equal(l.标题, LABEL_TITLE)
  // 2026-12-06 用户口径:「订单编号应该是工单号+工单行号」(与纸面其他单据同一拼法 工单号#行号)
  assert.equal(l.订单编号, 'GD-2026-10-0221#2', '订单编号 = 工单号#工单行号')
  assert.equal(l.物料编码, 'CB-001')
  assert.equal(l.物料规格, 'Φ8')
  assert.equal(l.重量, 1.25)
  assert.equal(l.批次, 'SX-20261205')
  assert.equal(l.生产日期, '2026-12-05', '生产日期取打印当天(老件兜底口径)')
  assert.equal(l.二维码内容, 'CB-001|SX-20261205|1.25', '件上没给码时按抬头+本件重量现算')
  assert.equal(l.二维码图, 'data:image/png;base64,AA')
  assert.equal('供应商名称' in l, false, '用户口径:不用供应商')

  // 工单没有行号(整单码)⇒ 只印工单号;工单号也没有 ⇒ 退回混料单号,这一行不许空着
  assert.equal(buildLabel({ 重量: 1 }, { 工单号: 'GD-1', 工单行号: 0, 混料单号: 'PL1' }).订单编号, 'GD-1')
  assert.equal(buildLabel({ 重量: 1 }, { 产品编码: 'C', 单据编号: 'PL1' }).订单编号, 'PL1')

  // 件上已带码(称重时服务端写好的)→ 以件为准
  const l2 = buildLabel({ 重量: 1, 二维码内容: 'CB-001|AAA|1' }, doc)
  assert.equal(l2.二维码内容, 'CB-001|AAA|1')
})

test('补打印:批次/生产日期/重量都取第一次称重那一件,不跟打印当天变', () => {
  const doc = {
    混料单号: 'PL2612050001', 产品编码: 'CB-001', 产品名称: '炭棒半成品',
    规格型号: 'Φ8', 计量单位: 'kg', 批次号: '',   // 抬头批次为空(工单没批号)
  }
  // 这件是 12-04 称的、重 1.5;12-20 才补打印
  const piece = { 序号: 1, 重量: 1.5, 批次号: '20261204', 生产日期: '2026-12-04', 二维码内容: 'CB-001|20261204|1.5' }
  const l = buildLabel(piece, doc, { at: '2026-12-20 10:30' })
  assert.equal(l.批次, '20261204', '批次 = 称重那天生成的,不是空抬头批次')
  assert.equal(l.生产日期, '2026-12-04', '生产日期 = 称重那天,不是补打印当天')
  assert.equal(l.重量, 1.5, '补打印永远是第一次生成的重量')
  assert.equal(l.二维码内容, 'CB-001|20261204|1.5')

  // 件上没有码/批次(升级前的老件)⇒ 用件上的批次+重量现算,日期退回打印当天
  const old = buildLabel({ 序号: 2, 重量: 2.25 }, doc, { at: '2026-12-20 10:30' })
  assert.equal(old.生产日期, '2026-12-20', '没称重日期才退回打印当天')
  assert.equal(old.二维码内容, 'CB-001||2.25', '老件按件重量现算三段码')
})

test('打印 HTML:一件一页 + 七行(混料编号在前) + 二维码右下 + 转义', () => {
  const html = semiLabelHtml([
    buildLabel({ 序号: 1, 重量: 1.5 }, {
      混料单号: 'PL1', 工单号: 'WO1', 产品编码: 'CB<1>', 产品名称: 'A&B',
      规格型号: 'A&B-Φ8', 批次号: 'B1', 计量单位: 'kg',
    }, { qrImage: 'data:image/png;base64,AA', at: '2026-12-05 10:00' }),
    buildLabel({ 序号: 2, 重量: 2.25 }, {
      混料单号: 'PL1', 产品编码: 'CB2', 产品名称: 'n2', 批次号: 'B1',
    }),
  ])
  assert.match(html, /@page\{size:75mm 100mm;margin:0\}/, '默认竖版单张贴纸(改 LABEL_SIZE 一行即可换纸)')
  assert.deepEqual(LABEL_SIZE, { w: 75, h: 100 })
  assert.equal((html.match(/class="lbl"/g) || []).length, 1, '两件 = 两张标签(第一张无 is-last 后缀)')
  assert.equal((html.match(/class="lbl is-last"/g) || []).length, 1, '两件 = 两张标签(第二张带 is-last)')
  // 🔴 2026-12-08 用户报障「偶数页出现空页」的回归闸:
  //   ① 分页只在「后面还有标签」时发生(`:not(:last-child)`),最后一张不许再分页;
  //   ② 盒高仍是**毫米写死**(不许换成 height:100% —— 实测标签会被压成 189px);
  //   ③ 一张标签不许被劈成两页(`break-inside:avoid`)。
  assert.match(html, /\.lbl:not\(:last-child\)\{break-after:page/, '只在还有下一张时分页')
  assert.ok(!/\.lbl\{[^}]*break-after:\s*always/.test(html), '分页不许无条件加在每张上(偶数页空页的根源)')
  assert.match(html, /\.lbl\{[^}]*height:99\.6mm/, '盒高按毫米写死(height:100% 会把标签压扁)')
  assert.ok(!/\.lbl\{[^}]*height:100%/.test(html), '不许用 height:100%(父级无高度,标签会被压扁)')
  assert.match(html, /\.lbl\{[^}]*max-height:99\.6mm/, 'max-height 兜底,物理上不超出一页')
  assert.match(html, /break-inside:avoid/, '一张标签不许被劈成两页')
  assert.match(html, /\*\s*\{box-sizing:border-box\}/, 'border-box 让边框/内边距算在纸高里面')
  // 七行齐、且没有供应商行;2026-12-07 用户口径:第一行混料编号、第二行工单号#行号
  for (const k of ['混料编号', '工 单 号', '物料编码', '物料规格', '重　　量', '批　　次', '生产日期']) {
    assert.ok(html.includes(k), `缺这一行:${k}`)
  }
  assert.ok(html.indexOf('混料编号') < html.indexOf('工 单 号'), '混料编号必须排在工单号之前')
  assert.ok(html.includes('PL1'), '混料编号印的是混料单号')
  assert.ok(html.includes('WO1'), '第二行印工单号#行号')
  assert.ok(!html.includes('供应商'), '用户口径:标签上不印供应商')
  assert.ok(!html.includes('数　　量'), '「数量」已改为「重量」')
  // 值带下划线(border-bottom)才算"样张那种填空线"
  assert.match(html, /border-bottom:\s*0\.3mm solid #000/)
  assert.match(html, /<img src="data:image\/png;base64,AA"/, '有码图就贴')
  assert.match(html, /A&amp;B/, '规格里的 & 要转义')
  assert.match(html, /CB&lt;1&gt;/, '编码里的尖括号要转义')
  assert.equal((html.match(/<img /g) || []).length, 1, '第二张没给码图就不画 img')
  assert.match(semiLabelHtml([]), /class="lbl"/, '空数组也要给一个空标签壳')
})

test('横版称重标与框标按 100 × 75 mm 排版，文字区避开右侧二维码', () => {
  const html = semiLabelHtml([{ 物料编码: 'A' }, { 物料编码: 'B' }], { w: 100, h: 75 })
  assert.match(html, /@page\{size:100mm 75mm;margin:0\}/)
  assert.match(html, /height:74\.6mm/)
  assert.match(html, /margin-right:26mm/)
  assert.equal(html.match(/class="rows"/g).length, 2)
})
