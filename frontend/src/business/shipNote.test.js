import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  shipNoteRows, shipNoteTotal, shipNoteHtml, isGiftLine,
  SHIP_NOTE_HEAD, SHIP_NOTE_SIGNERS, SHIP_NOTE_PAGE, PLACEHOLDER_BATCHES,
} from './shipNote.js'

/**
 * 出货单取数口径守卫(2026-11-28)。
 * 用户口径:「分批次号的明细,根据同一物料成一行来打印」⇒ 同一物料合成一行、批号进备注。
 * 这些断言钉住的都是**印错了就会被客户看见**的点:
 *   合并键、批号去重/占位过滤、订单编号按行取、合计、空行跳过。
 */

const line = (o) => ({ 存货编码: '', 存货名称: '', 规格型号: '', 计量单位: '', 数量: 0, 批次号: '', 源单编号: '', ...o })

test('同一物料(同单位)合成一行:数量求和、批号按出现顺序去重进备注', () => {
  const rows = shipNoteRows([
    line({ 存货编码: 'B-47-13', 存货名称: 'X+级烧结炭棒/滤芯', 规格型号: 'L: 275±0.5mm', 计量单位: '支', 数量: 300, 批次号: '20261114-BST-001', 源单编号: 'LZW-20261116-05' }),
    line({ 存货编码: 'B-47-13', 存货名称: 'X+级烧结炭棒/滤芯', 规格型号: 'L: 275±0.5mm', 计量单位: '支', 数量: 200, 批次号: '104-015-010', 源单编号: 'LZW-20261116-05' }),
  ])
  assert.equal(rows.length, 1)
  assert.equal(rows[0]['产品编码'], 'B-47-13')
  assert.equal(rows[0]['数量'], 500)
  assert.equal(rows[0]['单位'], '支')
  assert.equal(rows[0]['备注'], '20261114-BST-001, 104-015-010')
  assert.equal(rows[0]['订单编号'], 'LZW-20261116-05')
})

test('不同物料各成一行,保持首次出现顺序(不排序)', () => {
  const rows = shipNoteRows([
    line({ 存货编码: 'T228', 存货名称: 'X烧结阻垢炭棒/滤芯', 数量: 50, 单位: '支', 计量单位: '支' }),
    line({ 存货编码: 'B-47-13', 存货名称: 'X+级烧结炭棒/滤芯', 数量: 500, 计量单位: '支' }),
  ])
  assert.deepEqual(rows.map((r) => r['产品编码']), ['T228', 'B-47-13'])
})

test('同一编码但计量单位不同 ⇒ 分成两行(数量不能跨单位相加)', () => {
  const rows = shipNoteRows([
    line({ 存货编码: 'A-1', 存货名称: '炭棒', 计量单位: '支', 数量: 10 }),
    line({ 存货编码: 'A-1', 存货名称: '炭棒', 计量单位: '件', 数量: 2 }),
  ])
  assert.equal(rows.length, 2)
  assert.deepEqual(rows.map((r) => `${r['单位']}:${r['数量']}`), ['支:10', '件:2'])
})

test('占位批号 PC0000 与空批号不进备注;真实批号保留', () => {
  const rows = shipNoteRows([
    line({ 存货编码: 'A-1', 数量: 1, 批次号: PLACEHOLDER_BATCHES[0] }),
    line({ 存货编码: 'A-1', 数量: 1, 批次号: '' }),
    line({ 存货编码: 'A-1', 数量: 1, 批次号: '101-015-009' }),
    line({ 存货编码: 'A-1', 数量: 1, 批次号: '101-015-009' }),
  ])
  assert.equal(rows[0]['备注'], '101-015-009')
})

test('批号列两种键都认(在线数据列名是「批次号」,探针/物理列叫「批号」)', () => {
  const rows = shipNoteRows([
    line({ 存货编码: 'A-1', 数量: 1, 批次号: '', 批号: '20261114-BST-001' }),
  ])
  assert.equal(rows[0]['备注'], '20261114-BST-001')
})

test('订单编号按行取「源单编号」;行上没有才退回表头「销售订单号」;多张订单逗号拼接', () => {
  const rows = shipNoteRows([
    line({ 存货编码: 'A-1', 数量: 1, 源单编号: 'LZW-20261127-02' }),
    line({ 存货编码: 'A-1', 数量: 1, 源单编号: 'LZW-20261116-05' }),
    line({ 存货编码: 'A-1', 数量: 1, 源单编号: 'LZW-20261127-02' }),
  ], { 销售订单号: 'HEAD-ORDER' })
  assert.equal(rows[0]['订单编号'], 'LZW-20261127-02, LZW-20261116-05')

  const fallback = shipNoteRows([line({ 存货编码: 'A-2', 数量: 1, 源单编号: '' })], { 销售订单号: 'HEAD-ORDER' })
  assert.equal(fallback[0]['订单编号'], 'HEAD-ORDER')
})

test('表头多单合并口径「首个订单…」印到纸上不带省略号(2026-11-30)', () => {
  // 同步把表头销售订单号写成「首个订单 + …」(多单合并),纸上应只印首个订单号,不能带省略号
  const rows = shipNoteRows([line({ 存货编码: 'A-3', 数量: 1, 源单编号: '' })], { 销售订单号: 'LZW-20261116-05…' })
  assert.equal(rows[0]['订单编号'], 'LZW-20261116-05')
  const ascii = shipNoteRows([line({ 存货编码: 'A-4', 数量: 1 })], { 销售订单号: 'LZW-20261116-05...' })
  assert.equal(ascii[0]['订单编号'], 'LZW-20261116-05')
})

test('空行(无编码无名称)跳过;只有名称没有编码仍出一行', () => {
  const rows = shipNoteRows([
    line({}),
    null,
    line({ 存货名称: '临时物料', 数量: 3 }),
  ])
  assert.equal(rows.length, 1)
  assert.equal(rows[0]['产品编码'], '临时物料')
  assert.equal(rows[0]['数量'], 3)
})

test('合计 = 各行数量之和(含小数,保留原始小数位)', () => {
  const rows = shipNoteRows([
    line({ 存货编码: 'A-1', 数量: 0.5, 计量单位: 'kg' }),
    line({ 存货编码: 'A-2', 数量: 2, 计量单位: 'kg' }),
    line({ 存货编码: 'A-2', 数量: 1.25, 计量单位: 'kg' }),
  ])
  assert.equal(shipNoteTotal(rows), 3.75)
})

test('HTML:抬头/标题/8 列/合计/说明/签字行/五联 齐全,且按物料合并后的行数渲染', () => {
  const html = shipNoteHtml(
    { 单据编号: 'XSCK-20261128-00016', 单据日期: '2026-11-28', 客户: '南京倍斯特环保科技有限公司', 客户编码: 'B-47' },
    [
      line({ 存货编码: 'B-47-13', 存货名称: 'X+级烧结炭棒/滤芯', 规格型号: 'L: 275±0.5mm', 计量单位: '支', 数量: 500, 批次号: '104-015-010', 源单编号: 'LZW-20261116-05' }),
      line({ 存货编码: 'T228', 存货名称: 'X烧结阻垢炭棒/滤芯', 规格型号: 'L: 284.5±0.5', 计量单位: '支', 数量: 50, 批次号: '101-015-009', 源单编号: 'LZW-20261127-02' }),
    ],
  )
  assert.ok(html.includes(SHIP_NOTE_HEAD.name), '公司抬头')
  assert.ok(html.includes('出货单'), '标题')
  assert.ok(html.includes('B-47') && html.includes('南京倍斯特环保科技有限公司') && html.includes('2026-11-28'), '表头三项')
  for (const th of ['序号', '订单编号', '产品编码', '产品种类', '产品整体规格', '数量', '单位', '备注']) {
    assert.ok(html.includes(`>${th}<`), `列头 ${th}`)
  }
  // 两行物料(合计 550) + 合计行
  assert.ok(html.includes('LZW-20261116-05') && html.includes('LZW-20261127-02'), '两行订单编号')
  assert.ok(html.includes('合计'), '合计行')
  assert.ok(html.includes('>550<'), '合计数量 550')
  assert.ok(html.includes('有关质量问题交货三日内提出'), '说明条款')
  for (const s of SHIP_NOTE_SIGNERS) assert.ok(html.includes(`${s.label}：`), `签字行 ${s.label}`)
  assert.ok(html.includes('第五联'), '五联说明')
})

test('签字行:五格都有线 —— 具名格「名字带下划线」,空格留空白手签线', () => {
  const html = shipNoteHtml({ 单据编号: 'XSCK-1' }, [line({ 存货编码: 'A-1', 数量: 1 })])
  let underlines = 0
  for (const s of SHIP_NOTE_SIGNERS) {
    if (s.name) {
      // 具名格:线在**名字下面** ⇒ <span class="nm" style="min-width:NNpx">蒋小刚</span>
      const re = new RegExp(`${s.label}：<span class="nm" style="min-width:\\d+px">${s.name}</span>`)
      assert.ok(re.test(html), `${s.label} 的名字要压在下划线上(线在名字下面),不能是名字后面接线段`)
      assert.ok(s.nw > 0, `${s.label} 的下划线最小宽度 nw 必须 > 0(否则线不可见)`)
      underlines++
    } else {
      // 空格:标签后一条空白手签线
      const re = new RegExp(`${s.label}：<i class="line" style="width:\\d+px">`)
      assert.ok(re.test(html), `${s.label} 要有空白手签线`)
      assert.ok(s.w > 0, `${s.label} 的空白线长度 w 必须 > 0`)
      underlines++
    }
  }
  assert.equal(underlines, SHIP_NOTE_SIGNERS.length, '五个签字格都要有线')
  // .nm 的样式必须在(下划线跟着名字走),不能被别的规则覆盖掉
  assert.ok(html.includes('.sign .nm{') && html.includes('border-bottom:1px solid #333}'), '.nm 下划线样式缺失')
})

test('HTML:没有明细时仍出纸(只有表头 + 合计 0),不抛错', () => {
  const html = shipNoteHtml({ 单据编号: 'XSCK-EMPTY' }, [])
  assert.ok(html.includes('出货单'))
  assert.ok(html.includes('合计'))
})

test('HTML:值里的 < > & 被转义(客户名带 & 不能撕坏版面)', () => {
  const html = shipNoteHtml({ 客户: 'A&B <x>', 客户编码: 'C-1' }, [line({ 存货编码: 'A-1', 数量: 1 })])
  assert.ok(html.includes('A&amp;B &lt;x&gt;'))
  assert.ok(!html.includes('A&B <x>'))
})

/* ────────────────────────────────────────────────────────────────────────────
 * 2026-12-03 用户口径:
 *   「9.5*5.5英寸,/ 订单行号为0算赠品,金额为0,打印到货单不与销售品合并.」
 * 两条都是**印错了客户就会当场问**的点:纸型(打出来是不是那张联单纸)
 * 与赠品行(有没有被并进卖的数量里)。
 * ──────────────────────────────────────────────────────────────────────────── */

test('赠品判定:行号 0 / 是否赠品 true 都算;空行号、非 0 行号不算', () => {
  assert.equal(isGiftLine(line({ 销售订单行号: '0' })), true, '行号 0 = 赠品')
  assert.equal(isGiftLine(line({ 销售订单行号: 0 })), true, '数字 0 也认')
  assert.equal(isGiftLine(line({ 源单行号: '0' })), true, '物理列名(源单行号)也认')
  assert.equal(isGiftLine(line({ 是否赠品: 'true' })), true, '金蝶 is_free=true')
  assert.equal(isGiftLine(line({ 是否赠品: '是' })), true, '中文「是」也认')
  assert.equal(isGiftLine(line({ 是否赠品: 'false' })), false, 'is_free=false 不是赠品')
  assert.equal(isGiftLine(line({ 销售订单行号: '3' })), false, '正常行号不是赠品')
  assert.equal(isGiftLine(line({ 销售订单行号: '' })), false, '空行号**不能**当 0(空串 Number 也是 0)')
  assert.equal(isGiftLine(line({ 销售订单行号: null })), false, 'null 不是赠品')
  assert.equal(isGiftLine(null), false)
})

test('赠品行不与销售品合并:同物料同单位 ⇒ 卖的一行、送的一行,**纸上不印「赠品」字样**', () => {
  const rows = shipNoteRows([
    line({ 存货编码: 'B-58-07', 存货名称: 'A级烧结炭棒/滤芯', 计量单位: '支', 数量: 1035, 源单行号: '2' }),
    line({ 存货编码: 'B-58-07', 存货名称: 'A级烧结炭棒/滤芯', 计量单位: '支', 数量: 5, 源单行号: '0' }),
  ])
  assert.equal(rows.length, 2, '不能并成一行')
  assert.deepEqual(rows.map((r) => r['数量']), [1035, 5], '卖的数量里不能含赠送的 5 支')
  // 2026-12-03 第二轮用户口径:「不用备注赠品，让他自己写就行」⇒ 备注列只放批号,不印标记字
  assert.equal(rows[0]['备注'], '', '销售行备注为空')
  assert.equal(rows[1]['备注'], '', '赠品行备注也为空(现场手写)')
  const html = shipNoteHtml({ 单据编号: 'XSCK-G' }, [
    line({ 存货编码: 'B-58-07', 计量单位: '支', 数量: 1035, 源单行号: '2' }),
    line({ 存货编码: 'B-58-07', 计量单位: '支', 数量: 5, 源单行号: '0' }),
  ])
  assert.ok(!html.includes('赠品'), '纸面上不能出现「赠品」字样')
})

test('赠品行自己的多行/多批次仍合成一行,备注只有批号(不带「赠品」);占位批号照样滤掉', () => {
  const rows = shipNoteRows([
    line({ 存货编码: 'D-01-21', 计量单位: '支', 数量: 3, 批次号: '101-015-009', 源单行号: '0' }),
    line({ 存货编码: 'D-01-21', 计量单位: '支', 数量: 3, 批次号: PLACEHOLDER_BATCHES[0], 源单行号: '0' }),
  ])
  assert.equal(rows.length, 1)
  assert.equal(rows[0]['数量'], 6)
  assert.equal(rows[0]['备注'], '101-015-009')
})

test('合计 = 纸面所有行(含赠品)之和 —— 赠品也是要送出去的货', () => {
  const rows = shipNoteRows([
    line({ 存货编码: 'A-1', 计量单位: '支', 数量: 1035, 源单行号: '2' }),
    line({ 存货编码: 'A-1', 计量单位: '支', 数量: 5, 源单行号: '0' }),
  ])
  assert.equal(shipNoteTotal(rows), 1040)
})

test('纸型 = 241mm × 140mm 联单纸,左右各留 21mm 给针式机可打印区(内容 199mm)', () => {
  assert.equal(SHIP_NOTE_PAGE.size, '241mm 140mm')
  assert.equal(SHIP_NOTE_PAGE.margin, '5mm 21mm')
  const html = shipNoteHtml({ 单据编号: 'XSCK-1' }, [line({ 存货编码: 'A-1', 数量: 1 })])
  assert.ok(html.includes('@page{size:241mm 140mm;margin:5mm 21mm}'), '@page 必须按 241×140 + 左右 21mm 留边')
  assert.ok(!html.includes('A4 portrait'), '不能再留 A4 纵向')
  // 窄纸上订单编号/产品编码是代码,不能断成两行
  assert.ok(html.includes('td.nw{white-space:nowrap'), '代码列不断行')
})

test('纸型/方向可由 opts.paper 覆盖(后写者胜):auto 跟随打印机,联单可钉横/纵', () => {
  // 2026-12-17 用户报「竖着打印,设置打印机横向和纵向也还是不行」:
  // 模板写死的 @page 必须在用户选择之后能被覆盖;auto=size:auto 才是让打印机设置生效的那条。
  const lines = [line({ 存货编码: 'A-1', 数量: 1 })]
  const doc = { 单据编号: 'XSCK-1' }
  const base = shipNoteHtml(doc, lines)
  assert.ok(!base.includes('size:auto'), '不传纸型时保持默认联单纸')
  assert.ok(shipNoteHtml(doc, lines, { paper: 'auto' })
    .includes('@page{size:241mm 140mm;margin:5mm 21mm}@page{size:auto}'), 'auto 必须追加在后')
  assert.ok(shipNoteHtml(doc, lines, { paper: 'ROLL241' })
    .includes('@page{size:241mm 140mm;margin:4mm}'), '联单横向 241×140')
  assert.ok(shipNoteHtml(doc, lines, { paper: 'ROLL241P' })
    .includes('@page{size:140mm 241mm;margin:4mm}'), '联单纵向 140×241')
  assert.ok(shipNoteHtml(doc, lines, { paper: 'A4L' })
    .includes('@page{size:A4 landscape;margin:8mm}'), 'A4 横向')
})

test('合并只看 物料编码+单位+赠品:**批次号 / 仓位 / 仓库 不同也并成一行**', () => {
  // 「这个到货单合并打印主要是解决不同批次号和不同仓位的明细问题」
  // ⇒ 库里一条明细 = (物料, 仓库, 仓位, 批次) 的组合,一张单上同物料常被拆 3~6 行;纸上只要一行。
  const rows = shipNoteRows([
    line({ 存货编码: 'B-47-13', 存货名称: 'X+级烧结炭棒/滤芯', 计量单位: '支', 数量: 300, 批次号: '20261114-BST-001', 仓库: '成品A仓', 仓位名称: 'A-01-02' }),
    line({ 存货编码: 'B-47-13', 存货名称: 'X+级烧结炭棒/滤芯', 计量单位: '支', 数量: 200, 批次号: '104-015-010', 仓库: '成品B仓', 仓位名称: 'B-03-01' }),
    line({ 存货编码: 'B-47-13', 存货名称: 'X+级烧结炭棒/滤芯', 计量单位: '支', 数量: 50, 批次号: '20261114-BST-001', 仓库: '成品A仓', 仓位名称: 'A-01-02' }),
  ])
  assert.equal(rows.length, 1, '批次/仓位/仓库不同,也必须合成一行')
  assert.equal(rows[0]['数量'], 550, '数量按物料求和')
  assert.equal(rows[0]['备注'], '20261114-BST-001, 104-015-010', '批次去重进备注(保持出现顺序)')
  assert.ok(!rows[0]['备注'].includes('仓'), '仓位/仓库是内部拣货信息,不上客户联单')
})

test('**物料编码不同 ⇒ 必须两行**(名称规格单位相同也不能并;用户 2026-12-03 明确否掉)', () => {
  // 实测来源:正式库 XSCK-20261126-00009 —— A-32-31(3024)与 A-32-33(3100)名称规格单位全同,
  // 但编码不同 = 两款货;用户口径:「产品编码都不一样怎么可以划分到一起……只要物料编码是参与的」。
  const rows = shipNoteRows([
    line({ 存货编码: 'A-32-31', 存货名称: 'PP复合阻垢抑菌炭棒/滤芯', 规格型号: '40.5*16*80', 计量单位: '支', 数量: 3024, 批号: 'PC0000' }),
    line({ 存货编码: 'A-32-33', 存货名称: 'PP复合阻垢抑菌炭棒/滤芯', 规格型号: '40.5*16*80', 计量单位: '支', 数量: 3100, 批号: 'PC0000' }),
  ])
  assert.equal(rows.length, 2, '编码不同不许并')
  assert.deepEqual(rows.map((r) => [r['产品编码'], r['数量']]), [['A-32-31', 3024], ['A-32-33', 3100]])
})

test('同一编码的明细,规格写得不一致(脏数据)仍并一行 —— 规格取首次出现的那行', () => {
  const rows = shipNoteRows([
    line({ 存货编码: 'B-47-13', 存货名称: 'X+级烧结炭棒/滤芯', 规格型号: '45*25*264.5', 计量单位: '支', 数量: 10 }),
    line({ 存货编码: 'B-47-13', 存货名称: 'X+级烧结炭棒/滤芯', 规格型号: '48*30*264.5', 计量单位: '支', 数量: 20 }),
  ])
  assert.equal(rows.length, 1, '同编码就是同一款货(纸面不能因为脏规格拆成两行)')
  assert.equal(rows[0]['产品整体规格'], '45*25*264.5')
})

test('编码不同的两款货,各自的赠品也只跟在各自后面(赠品按编码分档)', () => {
  const rows = shipNoteRows([
    line({ 存货编码: 'A-32-31', 存货名称: 'PP复合阻垢抑菌炭棒/滤芯', 规格型号: '40.5*16*80', 计量单位: '支', 数量: 3024 }),
    line({ 存货编码: 'A-32-33', 存货名称: 'PP复合阻垢抑菌炭棒/滤芯', 规格型号: '40.5*16*80', 计量单位: '支', 数量: 3100 }),
    line({ 存货编码: 'A-32-33', 存货名称: 'PP复合阻垢抑菌炭棒/滤芯', 规格型号: '40.5*16*80', 计量单位: '支', 数量: 2, 源单行号: '0' }),
  ])
  assert.deepEqual(rows.map((r) => [r['产品编码'], r['数量']]), [
    ['A-32-31', 3024],
    ['A-32-33', 3100],
    ['A-32-33', 2],
  ])
})
test('赠品分档只在「是否赠品」上:赠品行跨批次/跨仓位仍是一个赠品行', () => {
  const rows = shipNoteRows([
    line({ 存货编码: 'B-58-07', 计量单位: '支', 数量: 1035, 批次号: '20261114-BST-001', 仓库: '成品A仓', 仓位名称: 'A-01' }),
    line({ 存货编码: 'B-58-07', 计量单位: '支', 数量: 3, 批次号: '20261114-BST-001', 仓库: '成品A仓', 仓位名称: 'A-01', 源单行号: '0' }),
    line({ 存货编码: 'B-58-07', 计量单位: '支', 数量: 2, 批次号: '104-015-010', 仓库: '成品B仓', 仓位名称: 'B-07', 源单行号: '0' }),
  ])
  assert.deepEqual(rows.map((r) => [r['数量'], r['备注']]), [
    [1035, '20261114-BST-001'],
    [5, '20261114-BST-001, 104-015-010'],
  ])
})
test('赠品行没有源单号 ⇒ 订单编号取**同物料的销售行**,不拿表头「首个订单」充数', () => {
  // 实测来源:正式库 XSCK-20270901-00001(A-48-01/12/17 各有卖+赠),赠品行 源单编号 为空、
  // 行号 0;若按表头兜底会把它印成表头那张单(XQ-20260715-01),与实际出库单不是一张。
  const rows = shipNoteRows([
    line({ 存货编码: 'A-1', 数量: 1049, 源单编号: 'XQ-20260715-01' }),
    line({ 存货编码: 'A-1', 数量: 1, 源单行号: '0', 是否赠品: 'true' }),
    line({ 存货编码: 'A-2', 数量: 535, 源单编号: 'XQ-20260807-01' }),
    line({ 存货编码: 'A-2', 数量: 1, 源单行号: '0', 是否赠品: 'true' }),
  ], { 销售订单号: 'XQ-20260715-01…' })
  assert.deepEqual(rows.map((r) => r['订单编号']), [
    'XQ-20260715-01', 'XQ-20260715-01', 'XQ-20260807-01', 'XQ-20260807-01',
  ])
  assert.equal(rows[3]['数量'], 1, '第二张单的赠品行仍是独立一行')
  assert.equal(rows[3]['备注'], '', '赠品行不再印「赠品」(现场手写)')
})
