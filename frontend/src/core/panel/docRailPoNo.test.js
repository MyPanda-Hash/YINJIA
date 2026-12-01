/**
 * docRailPoNo 单测 —— 左栏「采购订单号」只显示一个号(2026-12-02 用户口径)。
 *
 * 守什么:
 *   ① 合单生单的多单串(「、」连接)只显示第一个 + `...`,左栏那一格不再被撑爆;
 *   ② 单号原样显示(绝大多数单据),不画蛇添足加 `...`;
 *   ③ 分隔符口径与后端 addDocNos 一致(、 , ， ; ； / 空白);
 *   ④ 空值/null 不炸也不显示占位;
 *   ⑤ PanelxList 接线:QC_RECV / QC_INSP 左栏都走 poRailColumn(),而不是裸字符串列
 *      (裸字符串列 = 原值直出 = 多单串又被撑宽,等于没修)。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { firstPoNo, poRailColumn } from './docRailPoNo.js'

test('单个采购订单号:原样显示,不加 ...', () => {
  assert.equal(firstPoNo('YJ-20261126-05'), 'YJ-20261126-05')
  assert.equal(firstPoNo('  PO-2026-11-0015  '), 'PO-2026-11-0015')
})

test('多个采购订单号:只留第一个 + ...', () => {
  assert.equal(firstPoNo('YJ-20261110-03、YJ-20261109-03'), 'YJ-20261110-03...')
  assert.equal(firstPoNo('PO-2026-11-0015、PO-2026-11-0016'), 'PO-2026-11-0015...')
})

test('分隔符与后端 addDocNos 一致(、 , ， ; ； / 空白都算多单)', () => {
  const want = 'YJ-20261120-08...'
  for (const sep of ['、', ',', '，', ';', '；', '/', ' ']) {
    assert.equal(firstPoNo('YJ-20261120-08' + sep + 'YJ-20260923-01'), want, `分隔符 ${sep} 未识别`)
  }
})

test('空值 / null / 纯分隔符 ⇒ 空串(留空,不显示占位)', () => {
  assert.equal(firstPoNo(''), '')
  assert.equal(firstPoNo('   '), '')
  assert.equal(firstPoNo(null), '')
  assert.equal(firstPoNo(undefined), '')
  assert.equal(firstPoNo('、、'), '')
})

test('poRailColumn 产出标准列对象(derive 供 DocSelectRail 取值)', () => {
  const col = poRailColumn()
  assert.equal(col.label, '采购订单号')
  assert.equal(col.align, 'left')
  assert.equal(typeof col.derive, 'function')
  assert.equal(col.derive({ 采购订单号: 'A-1、B-2' }), 'A-1...')
  assert.equal(col.derive({ 采购订单号: 'A-1' }), 'A-1')
  assert.equal(col.derive(null), '')
  // 列名可换(如特采单的「采购单号」),取值键跟着换
  assert.equal(poRailColumn('采购单号').derive({ 采购单号: 'A-1、B-2' }), 'A-1...')
})

test('poRailColumn.titleFor:格子里省掉的号,悬停提示仍是全量(不丢信息)', () => {
  const col = poRailColumn()
  assert.equal(col.titleFor({ 采购订单号: 'A-1、B-2' }), 'A-1、B-2')
  assert.equal(col.titleFor({ 采购订单号: ' A-1 ' }), 'A-1')
  assert.equal(col.titleFor(null), '')
  // DocSelectRail 必须认这个钩子,否则 title 还是被截断的格子文字(hover 也只看得到第一个号)
  const rail = readFileSync(new URL('../views/DocSelectRail.vue', import.meta.url), 'utf8')
  assert.match(rail, /titles: cols\.value\.map\(\(c\) => \(typeof c\.titleFor === 'function'/, 'viewRows 要认 titleFor')
  assert.match(rail, /:title="r\.titles\[ci\] \|\| r\.cells\[ci\]"/, '单元格 title 要优先用 titleFor 的全量值')
})

test('PanelxList 接线:送料暂收单 / 来料检验单的左栏都用 poRailColumn()', () => {
  const src = readFileSync(new URL('../views/PanelxList.vue', import.meta.url), 'utf8')
  const start = src.indexOf('const DOC_RAIL_PANELS = {')
  assert.notEqual(start, -1, 'PanelxList 里找不到 DOC_RAIL_PANELS')
  const end = src.indexOf('\n}', start)
  const block = src.slice(start, end)
  const lineOf = (code) => {
    const m = block.match(new RegExp('^ {2}' + code + ':[\\s\\S]*?\\n {2}[A-Z][A-Z0-9_]*:', 'm'))
    assert.ok(m, `DOC_RAIL_PANELS 里找不到 ${code} 的配置`)
    return m[0]
  }
  assert.match(lineOf('QC_RECV'), /poRailColumn\(\)/, '送料暂收单左栏的采购订单号要收敛成一个号')
  assert.match(lineOf('QC_INSP'), /poRailColumn\(\)/, '来料检验单左栏的采购订单号要收敛成一个号')
  // 反例守卫:裸字符串 '采购订单号' 会原值直出(多单串照样撑宽)= 等于没修
  assert.ok(!/'采购订单号'/.test(lineOf('QC_RECV')), '送料暂收单左栏不能再写裸字符串 采购订单号')
  assert.ok(!/'采购订单号'/.test(lineOf('QC_INSP')), '来料检验单左栏不能再写裸字符串 采购订单号')
})

test('DocSelectRail:不再有「展开大窗」(2026-12-02 第三轮用户口径「把展开删除掉」)', () => {
  const rail = readFileSync(new URL('../views/DocSelectRail.vue', import.meta.url), 'utf8')
  // 列表已经按内容自动宽到"把所有列显示完" ⇒ 展开按钮/teleport/遮罩整套撤掉
  assert.ok(!/expandable/.test(rail), 'expandable prop 已删除')
  assert.ok(!/setExpanded|dsr-expand|dsr-backdrop|<Teleport/.test(rail), '展开的模板/状态/样式已删除')
  assert.ok(!/\.expanded\b/.test(rail), '展开态样式已删除')
  const list = readFileSync(new URL('../views/PanelxList.vue', import.meta.url), 'utf8')
  assert.ok(!/RAIL_EXPAND_PANELS|expandable/.test(list), 'PanelxList 不再下发 expandable')
})
