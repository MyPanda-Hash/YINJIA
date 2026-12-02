/**
 * carbonFormulaLayout.test.js —— 「炭棒配方管控清单」打印版式（G8，2026-12-02 用户口径）
 *
 * 【需求来源·用户原话】
 *   「炭棒配方管控清单的打印需要调整一下，按图中的红字标注进行调整，可以参考第四张图」
 *   红字三点 + 追问确认后落成可验证的约束：
 *     ①「太大了」—— 追问确认：「因为生产车间的太宽了，导致前面的字段的内容分到的空间太少，
 *        出现炭棒编号折叠换行，规格参数被遮盖」⇒ 生产车间(span3)必须收窄，宽度让给 产品编号 / 炭棒规格；
 *     ②「%和g/支不要换行」—— 配方表「实际添加\n比例%」「单支\n物料含量g」下方的**数值**必须单行；
 *     ③「打印不要显示」——「＋ 新增数据记录行」那一行打印时不许出现。
 *   参照物 = 同面板「炭棒工艺管控清单」(RD_MOLD_PROC 页 0 的 11 列网格) —— 那一页用户已验收：
 *   炭棒编号 166px、炭棒规格 52+58+58px、生产车间 93px。
 *
 * 【为什么盯像素】
 *   本页是固定 780px 纸宽的 13 列网格(纸宽约束见 wideSheetNarrow.test.js ①)，
 *   格子内容可用宽 = 列宽 − 2×1px 边框 − 2×8px 内边距(.rs-td padding:4px 8px) = 列宽 − 18。
 *   文本宽度实测(PIL + HelveticaNeue.ttc / Hiragino Sans GB.ttc，与浏览器 system-ui 同族)：
 *     正文 14px：YJ-YKRS-001 = 87~93px、YJ-YKRS-001-01 = 108~116px、180.5 = 36~39px、
 *                烧结车间 = 56px、产品管控类型 = 78px；
 *     表头 12.5px(.rs-th)：物料含量g = 60px、比例% = 37px。
 *   ⇒ 产品编号内容宽 ≥ 116(15 字符编号)，炭棒规格每格内容宽 ≥ 39(180.5)，
 *     生产车间内容宽 ≥ 76(4 字车间名 56 + 下拉箭头)，但绝不能回到 190px。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { recordSheetConfigs } from './recordSheetConfigs.js'

const src = readFileSync(new URL('./recordSheetConfigs.js', import.meta.url), 'utf8')
const vue = readFileSync(new URL('./RecordSheetPanels.vue', import.meta.url), 'utf8')

/** RD_MOLD_PROC 页 1(索引 1) = 成型配方 = 纸面标题「炭棒配方管控清单」 */
const PAGE = 1
const mold = recordSheetConfigs.RD_MOLD_PROC
const pageGrid = () => (mold.pages && mold.pages[PAGE] && mold.pages[PAGE].grid) || []

/** 产品基本信息两行的 span 分组（顺序即纸面顺序） */
const GROUPS = [
  { name: '产品编号', span: 2 },
  { name: '产品名称', span: 2 },
  { name: '炭棒规格', span: 3 },
  { name: '产品管控类型', span: 1 },
  { name: '外观要求', span: 2 },
  { name: '生产车间', span: 3 },
]

function groupWidths(grid) {
  let i = 0
  return GROUPS.map((g) => {
    const ws = grid.slice(i, i + g.span)
    i += g.span
    return { ...g, ws, total: ws.reduce((a, b) => a + b, 0) }
  })
}

test('① 网格仍 13 列 / 合计 780，且 RD_MOLD_FORMULA.grid 与页 1 逐列一致', () => {
  const g = pageGrid()
  assert.equal(g.length, 13, '页 1 必须还是 13 列')
  assert.equal(g.reduce((a, b) => a + b, 0), 780, '合计必须仍是 780（否则纸宽跑偏）')
  // RD_MOLD_FORMULA.grid 是同一张表的常量来源；页配置覆盖它 ⇒ 两处必须同一份，否则改一处等于没改
  const at = src.indexOf('const RD_MOLD_FORMULA = {')
  assert.ok(at > 0, '找不到 RD_MOLD_FORMULA 常量')
  const m = src.slice(at).match(/grid:\s*\[([^\]]+)\]/)
  assert.ok(m, 'RD_MOLD_FORMULA 必须声明 grid')
  const declared = m[1].split(',').map((x) => Number(x.trim()))
  assert.deepEqual(declared, g, 'RD_MOLD_FORMULA.grid 必须与 RD_MOLD_PROC 页 1 的 grid 逐列一致')
})

test('② 标签行 6 格 / 值行 8 格：两者的**列边界**必须完全对齐（错位会让格子互相盖住）', () => {
  const sec = (mold.sections || []).find((s) => s.bar === '产品基本信息' && s.page === PAGE)
  assert.ok(sec, '页 1 必须有「产品基本信息」区块')
  // 累计列边界：标签行「炭棒规格」是一格跨 3 列，值行是 3 个单格 —— 格数不同，但**列归属**必须一致
  const boundsOf = (row) => {
    const out = []
    let i = 0
    for (const c of row.grid || []) { i += c.span || 1; out.push(i) }
    return out
  }
  const labelBounds = boundsOf(sec.rows[0])
  const valueBounds = boundsOf(sec.rows[1])
  assert.deepEqual(labelBounds, [2, 4, 7, 8, 10, 13], '标签行分组的列边界变了')
  assert.deepEqual(valueBounds, [2, 4, 5, 6, 7, 8, 10, 13], '值行的列边界变了')
  // 6 个分组的终点必须同时出现在两行里（这就是"标签行与值行的分组继续对齐"的可执行判据）
  for (const end of [2, 4, 7, 8, 10, 13]) {
    assert.ok(labelBounds.includes(end), '标签行缺分组边界 ' + end)
    assert.ok(valueBounds.includes(end), '值行缺分组边界 ' + end + '（炭棒规格的 3 个单格与标签格不再对齐）')
  }
  const keys = (sec.rows[1].grid || []).map((c) => c.key)
  assert.deepEqual(keys, ['产品编号', '产品名称', '炭棒规格1', '炭棒规格2', '炭棒规格3', '产品管控类型', '外观要求', '生产车间'],
    '值行键序不许变（变序会让值落到别的格）')
})

test('③ 宽度重分配：生产车间收窄，产品编号 / 炭棒规格拿到空间（实测像素判据）', () => {
  const by = Object.fromEntries(groupWidths(pageGrid()).map((g) => [g.name, g]))
  // 产品编号：内容宽 = 列宽 − 18。15 字符编号实测 108~116px ⇒ 列宽需 ≥ 134，留余量到 150
  assert.ok(by['产品编号'].total >= 150,
    '产品编号 ' + by['产品编号'].total + 'px 太窄：内容宽只剩 ' + (by['产品编号'].total - 18) + 'px，编号会折行')
  // 炭棒规格三格：每格内容宽 ≥ 40（180.5 实测 39px）
  for (const [i, w] of by['炭棒规格'].ws.entries()) {
    assert.ok(w >= 58, '炭棒规格' + (i + 1) + ' ' + w + 'px 太窄（内容 ' + (w - 18) + 'px < 39px，180.5 会折行）')
  }
  // 产品管控类型：标签「产品管控类型」14px 实测 78px ⇒ 列宽 ≥ 78 + 18 = 96
  assert.ok(by['产品管控类型'].total >= 96,
    '产品管控类型 ' + by['产品管控类型'].total + 'px 会让标签折行（内容 ' + (by['产品管控类型'].total - 18) + 'px < 78px）')
  // 外观要求：4 字下拉值 56 + 箭头 ≈ 20 ⇒ 内容宽 ≥ 76（列宽 ≥ 94）
  assert.ok(by['外观要求'].total >= 94,
    '外观要求 ' + by['外观要求'].total + 'px 太窄（内容 ' + (by['外观要求'].total - 18) + 'px < 76px）')
  // 生产车间：够放 4 字车间名 + 下拉箭头，但必须明显收窄（元凶是原来的 190px）
  assert.ok(by['生产车间'].total >= 90,
    '生产车间 ' + by['生产车间'].total + 'px 太窄（内容 ' + (by['生产车间'].total - 18) + 'px < 76px，车间名会压行）')
  assert.ok(by['生产车间'].total <= 100,
    '生产车间 ' + by['生产车间'].total + 'px 仍然过宽（原来 190px 正是本次要收窄的元凶，参照页只有 93px）')
})

test('④ 配方表「实际添加比例 / 单支物料含量」数值单行不换行（列标 nowrap）', () => {
  const dt = (mold.dataTables || []).find((d) => d.filterVal === '配方表')
  assert.ok(dt, '缺配方表')
  const byKey = Object.fromEntries((dt.cols || []).map((c) => [c.key, c]))
  // 2026-12-02 复测补充：编辑态是 autosize textarea（内容宽 = 列宽 − 17），只给 nowrap 不够，
  //   列宽也必须真的放得下，否则 white-space:pre 下超出的部分被裁掉。设计添加量同样显示 `100.00%`。
  for (const k of ['实际添加比例', '单支物料含量', '设计添加量']) {
    assert.equal(byKey[k] && byKey[k].nowrap, true,
      k + ' 必须标 nowrap:true（否则 100.00% / 145.55 会被折成两行）')
  }
  assert.ok(byKey['实际添加比例'].w >= 100, '实际添加比例要 ≥100px：textarea 内容宽 = w−17，`100.00%`≈58px 才不被裁')
  assert.ok(byKey['单支物料含量'].w >= 78, '单支物料含量要 ≥78px：`145.55`≈48px + 内边距')
  assert.ok(byKey['设计添加量'].w >= 95, '设计添加量要 ≥95px：同样显示 `100.00%`')
  // 表头第二行「物料含量g」12.5px 实测 60px，+ 2×4px 表头内边距 = 68
  assert.ok(byKey['单支物料含量'].w >= 68,
    '单支物料含量 ' + byKey['单支物料含量'].w + 'px：表头的 g 会掉到第二行（实测需 ≥ 68px）')
  const sum = (dt.cols || []).filter((c) => !c.hiddenCol).reduce((s, c) => s + (c.w || 0), 0)
  assert.equal(sum, 780, '配方表可见列 w 合计 ' + sum + '，应为 780（colgroup 不能比章节宽/窄）')
})

test('⑤ 只读值格支持 nowrap，且两条打印路径都把它钉回 nowrap', () => {
  assert.match(vue, /:class="\{ 'rsp-nowrap': c\.nowrap \}"/,
    '只读值格的 span 要按列 nowrap 绑定 class（否则 nowrap 只写在配置里、渲染层不认）')
  assert.match(vue, /\n\.rsp-nowrap \{/, '要有 .rsp-nowrap 的基线 CSS 规则')
  // 打印规则会把 .rsp-sheet .rs-td 改成 white-space: normal !important ⇒ 必须单独反向钉回
  for (const sel of ['.rsp-sheet .rsp-nowrap', 'body.approval-printing .rsp-sheet .rsp-nowrap']) {
    const at = vue.indexOf(sel)
    assert.ok(at > 0, '缺打印覆盖规则：' + sel)
    assert.match(vue.slice(at, at + 160), /white-space:\s*nowrap !important/,
      sel + ' 必须是 white-space:nowrap !important（否则打印时又被折行）')
  }
})

test('⑦ 编辑态数值格（autosize textarea）也钉死单行', () => {
  // 只读 span 走 .rsp-nowrap；编辑态是 el-input(type=textarea)，默认 white-space:pre-wrap，
  // 实测 87px 列宽下 `100.00%` 会被断成 `100.00` / `%` 两行 ⇒ 必须同时挂 rsp-nowrap-area。
  assert.match(vue, /'rsp-nowrap-area': c\.nowrap/,
    '明细文本格的 el-input 也要按列 nowrap 绑定 class（只改只读 span 等于没修编辑态）')
  const at = vue.indexOf('.rsp-sheet .rs-td .rsp-nowrap-area .el-textarea__inner')
  assert.ok(at > 0, '缺编辑态 nowrap 的 CSS 规则（类挂在 el-input 根节点，内层 textarea 才是排字元素）')
  assert.match(vue.slice(at, at + 120), /white-space:\s*pre/, '编辑态要 white-space:pre 才不折行')
})

test('⑥ 「＋ 新增数据记录行」在 Ctrl+P 打印态不出现', () => {
  // 侧栏「打印」按钮那条路径(body.approval-printing)早就藏了，缺的是 @media print
  const at = vue.indexOf('@media print { .no-print')
  assert.ok(at > 0, '找不到已有的 @media print 隐藏规则')
  const rule = vue.slice(at, at + 200)
  assert.match(rule, /\.rs-add/, '@media print 的隐藏规则必须包含 .rs-add（新增数据记录行）')
  assert.match(rule, /display: none !important/, '必须是 display:none')
  assert.match(vue, /body\.approval-printing \.rs-add/, '侧栏打印路径的 .rs-add 隐藏规则不能丢')
})
