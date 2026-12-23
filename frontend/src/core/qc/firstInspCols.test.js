/**
 * firstInspCols.test.js — 首件检验「测试项目 = 一列」列模型的单测。
 *
 * 钉住四条用户口径(2026-10-15「测试项目需要可新增,也就是新增列即可」):
 *   ① 加一列 = 1 行标准 + 8 行样品(1#..8#),行键与后端 FirstInspItems 完全一致;
 *   ② 减一列 = 整列(标准行+8 样品行)一起删,别的列一行不动;
 *   ③ 改列名/分组/标准 = 只改显示与标准行,**key 不动**(改 key 等于换列,历史数据会丢);
 *   ④ 列清单从明细折出来:同名 key 只认一次、分组的先后按纸张上的先后。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  SAMPLE_COUNT, GROUP_ORDER, ROW_STANDARD, ROW_SAMPLE,
  columnsOf, groupsOf, unitOfLabel, nextColumnKey, nextColumnLabel,
  rowsForColumn, addColumn, removeColumn, updateColumn, columnHasContent, ensureItems,
  seedDefaultColumns, DEFAULT_TEST_ITEMS, mergeFetchedColumns, ensureColumnRows,
  isFillableCell, isFillableSample, isCheckColumn, columnHeadText, sampleRowsOf,
  PAPER_SAMPLE_PAIRS, GROUP_SAMPLE_PAIRS,
} from './firstInspCols.js'

const headOf = (items = []) => ({ 单据编号: 'SJ-T-1', detail: { items } })

test('加一列 = 1 行标准 + 8 行样品,行键与后端一致', () => {
  const head = headOf()
  const col = addColumn(head, { label: '炭棒外径mm', group: '尺寸及重量', standard: '外径:34.5±0.5' })
  assert.equal(col.key, '炭棒外径mm')
  assert.equal(col.label, '炭棒外径mm')
  assert.equal(col.rows, SAMPLE_COUNT + 1)
  const items = head.detail.items
  assert.equal(items.length, 9)
  const std = items.find((r) => r['行类型'] === ROW_STANDARD)
  assert.equal(std['标准'], '外径:34.5±0.5')
  assert.equal(std['检验列'], '炭棒外径mm')
  assert.equal(std['项目分组'], '尺寸及重量')
  const samples = items.filter((r) => r['行类型'] === ROW_SAMPLE)
  assert.deepEqual(samples.map((r) => r['样品序号']), ['1#', '2#', '3#', '4#', '5#', '6#', '7#', '8#'])
  // 样品行的「标准」恒空(标准只在标准行上)
  assert.ok(samples.every((r) => r['标准'] === ''))
  // 与后端 FirstInspItems.row(...) 的键集一字不差
  assert.deepEqual(Object.keys(std).sort(), [
    '标准', '备注', '实测数值', '结果判断', '检验列', '检验项目',
    '样品序号', '行号', '行类型', '表区', '项目分组',
  ].sort())
  assert.equal(std['表区'], '首件检验')
})

test('加第二列接在明细末尾,行号不撞', () => {
  const head = headOf()
  addColumn(head, { label: 'A' })
  addColumn(head, { label: 'B' })
  const items = head.detail.items
  assert.equal(items.length, 18)
  const nos = items.map((r) => Number(r['行号']))
  assert.equal(new Set(nos).size, 18, '行号必须唯一')
  assert.deepEqual(columnsOf(items).map((c) => c.key), ['A', 'B'])
})

test('同名再加一列 → key 自动补 -2,不覆盖已有列', () => {
  const head = headOf()
  addColumn(head, { label: '炭棒长度mm' })
  const second = addColumn(head, { label: '炭棒长度mm' })
  assert.equal(second.key, '炭棒长度mm-2')
  assert.deepEqual(columnsOf(head.detail.items).map((c) => c.label), ['炭棒长度mm', '炭棒长度mm'])
})

test('空列名给占位,可改名', () => {
  const head = headOf()
  const c = addColumn(head, { label: '   ' })
  assert.equal(c.label, '测试项目1')
  const c2 = addColumn(head, {})
  assert.equal(c2.label, '测试项目2')
})

test('减一列:整列 9 行一起走,别的列一行不动', () => {
  const head = headOf()
  addColumn(head, { label: 'A' })
  addColumn(head, { label: 'B' })
  // B 填两个格
  const b1 = head.detail.items.find((r) => r['检验列'] === 'B' && r['样品序号'] === '1#')
  b1['实测数值'] = '11.1'
  assert.equal(columnHasContent(head.detail.items, 'B'), true)
  assert.equal(columnHasContent(head.detail.items, 'A'), false)
  assert.equal(removeColumn(head, 'B'), 9)
  assert.equal(head.detail.items.length, 9)
  assert.ok(head.detail.items.every((r) => r['检验列'] === 'A'))
})

test('改列名/分组/标准:明细该列全行同改,key 不动(历史数据不丢)', () => {
  const head = headOf()
  addColumn(head, { label: 'A', group: '强度', standard: '旧标准' })
  const n = updateColumn(head, 'A', { label: '挤压强度', group: '强度', standard: '新标准' })
  assert.equal(n, 9)
  const items = head.detail.items
  assert.ok(items.every((r) => r['检验项目'] === '挤压强度'))
  assert.ok(items.every((r) => r['检验列'] === 'A'), 'key 必须不动')
  assert.equal(items.find((r) => r['行类型'] === ROW_STANDARD)['标准'], '新标准')
  // 样品行的标准不被 patch 写脏
  assert.ok(items.filter((r) => r['行类型'] === ROW_SAMPLE).every((r) => r['标准'] === ''))
})

test('列清单从明细折出:同 key 只认一次,分组按纸张先后', () => {
  const items = [
    { 检验列: 'b', 检验项目: '压降kPa', 项目分组: '压降', 标准: '/' },
    { 检验列: 'a', 检验项目: '炭棒外径mm', 项目分组: '尺寸及重量', 标准: '外径:1' },
    { 检验列: 'a', 检验项目: '炭棒外径mm', 项目分组: '尺寸及重量' },
  ]
  const cols = columnsOf(items)
  assert.equal(cols.length, 2, '同 key 只能出一列')
  assert.deepEqual(cols.map((c) => c.key), ['b', 'a'], '列序 = 明细里首次出现的先后')
  assert.deepEqual(groupsOf(cols), ['尺寸及重量', '压降'], '组的先后按纸张上的先后(不是录入先后)')
})

test('未知分组排在最后,不丢列', () => {
  const cols = columnsOf([
    { 检验列: 'x', 检验项目: '自定义项', 项目分组: '我的分组' },
    { 检验列: 'y', 检验项目: '跌落', 项目分组: '强度' },
  ])
  assert.deepEqual(groupsOf(cols), ['强度', '我的分组'])
})

test('列头单位:能从列名看出来的才写,不从 key 猜', () => {
  assert.equal(unitOfLabel('炭棒外径mm'), 'mm')
  assert.equal(unitOfLabel('跌落高度cm'), 'cm')
  assert.equal(unitOfLabel('炭棒重量g'), 'g')
  assert.equal(unitOfLabel('浊度NTU'), 'NTU')
  assert.equal(unitOfLabel('压降kPa'), 'kPa')
  assert.equal(unitOfLabel('挤压强度kgf'), 'kgf')
  assert.equal(unitOfLabel('跌落'), '')
})

test('rowsForColumn 的行号从给定起点之后连续(不与传入的已有最大号撞)', () => {
  const rows = rowsForColumn({ key: 'k', label: 'k', group: '强度' }, 100)
  assert.equal(rows.length, 9)
  assert.deepEqual(rows.map((r) => r['行号']), [101, 102, 103, 104, 105, 106, 107, 108, 109])
})

test('ensureItems:head.detail 缺失/不是数组都能补出来', () => {
  const h1 = {}
  assert.equal(ensureItems(h1).length, 0)
  const h2 = { detail: {} }
  assert.equal(ensureItems(h2).length, 0)
  const h3 = { detail: { items: 'oops' } }
  assert.equal(ensureItems(h3).length, 0)
})

test('未分组按纸张先后:表头 colspan 与表体列序必须一致(截图实测踩过)', () => {
  // 表头第一级 = 分组(colspan = 本组列数),表体 = 一格一列。
  // 若表体按"录入先后"平铺、表头按"分组先后"归并,两行列就对不上(第二列的分组名并进第一组、格子整体右移)。
  // ⇒ 统一的列序 = groupsOf × 组内列序;这里钉住"表头展开后的列序 === 表体列序"。
  const cols = columnsOf([
    // 录入先后故意与纸张分组先后相反:压降(第4组)先录,炭棒表观(第1组)后录
    { 检验列: 'pressure', 检验项目: '压降kPa', 项目分组: '压降' },
    { 检验列: 'appearance', 检验项目: '炭棒表观状态', 项目分组: '表观及脱粉' },
  ])
  const ordered = groupsOf(cols).flatMap((g) => cols.filter((c) => c.group === g))
  // 表头:按 groupsOf 依次列出每组、组内列出该组的列
  const headerFlat = groupsOf(cols).flatMap((g) => ordered.filter((c) => c.group === g))
  assert.deepEqual(headerFlat.map((c) => c.key), ordered.map((c) => c.key),
    '表头展开的列序必须等于表体列序')
  assert.deepEqual(ordered.map((c) => c.key), ['appearance', 'pressure'],
    '纸张分组先后 = 表观及脱粉 → 压降(不是录入先后)')
  // 每组 colspan 之和 = 列数(表头两行宽度必须对得上表体)
  const span = groupsOf(cols).reduce((n, g) => n + ordered.filter((c) => c.group === g).length, 0)
  assert.equal(span, ordered.length, 'colspan 合计必须等于列数')
})

test('新建草稿兜底:一打开就带图片上的 9 个测试项目', () => {
  const head = headOf()
  const n = seedDefaultColumns(head)
  assert.equal(n, 9)
  const items = head.detail.items
  // 9 列 × (1 标准 + 8 样品) = 81 行
  assert.equal(items.length, 81)
  const cols = columnsOf(items)
  assert.deepEqual(cols.map((c) => c.label), [
    '炭棒表观状态', '炭棒脱粉情况', '炭棒外径', '炭棒内径', '炭棒长度',
    '炭棒重量', '跌落', '挤压强度', '压降kPa',
  ])
  // 四个分组都出现,且顺序与纸张一致
  assert.deepEqual(groupsOf(cols), ['表观及脱粉', '尺寸及重量', '强度', '压降'])
  // 每列都是 1 标准 + 8 样品,行号唯一
  assert.equal(items.filter((r) => r['行类型'] === ROW_STANDARD).length, 9)
  assert.equal(items.filter((r) => r['行类型'] === ROW_SAMPLE).length, 72)
  assert.equal(new Set(items.map((r) => Number(r['行号']))).size, 81, '行号必须唯一')
  // 表观/脱粉图纸上就是「/」,其余留白等工艺清单带
  const stdOf = (k) => items.find((r) => r['检验列'] === k && r['行类型'] === ROW_STANDARD)['标准']
  assert.equal(stdOf('appearance'), '/')
  assert.equal(stdOf('depowder'), '/')
  assert.equal(stdOf('outer'), '')
  // 单位能从列名看出来
  assert.equal(cols.find((c) => c.key === 'outer').unit, 'mm')
  assert.equal(cols.find((c) => c.key === 'pressure').unit, 'kPa')
})

test('兜底铺列幂等:已有列一行不动', () => {
  const head = headOf()
  addColumn(head, { label: '自定义项' })
  const before = head.detail.items.length
  assert.equal(seedDefaultColumns(head), 0, '已有列时不得再灌默认列')
  assert.equal(head.detail.items.length, before)
})

test('兜底铺列后仍可正常加列/删列(行号不与默认列相撞)', () => {
  const head = headOf()
  seedDefaultColumns(head)
  const c = addColumn(head, { label: '追加项' })
  assert.equal(c.key, '追加项')
  const nos = head.detail.items.map((r) => Number(r['行号']))
  assert.equal(new Set(nos).size, nos.length, '兜底 + 新增后行号仍必须唯一')
  assert.equal(removeColumn(head, 'appearance'), 9)
})

test('DEFAULT_TEST_ITEMS 与后端 FirstInspItems.DEFS 对齐(键/顺序/分组/单位)', () => {
  // 后端那份是 Java 常量,不能直接 import ⇒ 把契约钉在测试里:改动任一侧都会红。
  // 依据 = 后端 FirstInspItems.DEFS(9 项,顺序 appearance..pressure)。
  assert.deepEqual(DEFAULT_TEST_ITEMS.map((d) => d.key), [
    'appearance', 'depowder', 'outer', 'inner', 'length',
    'weight', 'drop', 'compress', 'pressure',
  ])
  assert.deepEqual(DEFAULT_TEST_ITEMS.map((d) => d.group), [
    '表观及脱粉', '表观及脱粉', '尺寸及重量', '尺寸及重量', '尺寸及重量',
    '尺寸及重量', '强度', '强度', '压降',
  ])
  assert.deepEqual(DEFAULT_TEST_ITEMS.map((d) => d.unit), ['', '', 'mm', 'mm', 'mm', 'g', '', 'kgf', 'kPa'])
})

test('nextColumnKey / nextColumnLabel 只在冲突时让号', () => {
  const cols = [{ key: 'X', label: 'X' }]
  assert.equal(nextColumnKey(cols, 'Y'), 'Y')
  assert.equal(nextColumnKey(cols, 'X'), 'X-2')
  assert.equal(nextColumnLabel([{ label: '测试项目1' }]), '测试项目2')
  assert.equal(GROUP_ORDER.length, 4)
})

/* ── 「取成型工艺清单」按列合并(2026-10-16 第三轮用户口径:带入要保留列内已填的数据) ────────── */

/** 造一份后端 FirstInspItems 形状的取回行(2 列 × (1 标准 + 8 样品)) */
const fetchedOf = (specs) => specs.flatMap((s, i) => [
  { 表区: '首件检验', 行类型: ROW_STANDARD, 样品序号: '标准', 检验列: s.key, 检验项目: s.label, 项目分组: s.group, 标准: s.standard, 实测数值: '', 结果判断: '', 行号: i * 9 + 1, 备注: '' },
  ...Array.from({ length: SAMPLE_COUNT }, (_, k) => ({
    表区: '首件检验', 行类型: ROW_SAMPLE, 样品序号: `${k + 1}#`, 检验列: s.key, 检验项目: s.label,
    项目分组: s.group, 标准: '', 实测数值: '', 结果判断: '', 行号: i * 9 + k + 2, 备注: '',
  })),
])

test('合并带入:已有列只刷新标准,已填的实测数值/结果判断/列名一律保留', () => {
  const head = headOf()
  addColumn(head, { label: '炭棒外径', group: '尺寸及重量', standard: '外径:34.0±0.5' })
  // 品质已经量了两支样品,还改了列名(列名是人家定的,不该被带入冲掉)
  const items = head.detail.items
  items.find((r) => r['检验列'] === '炭棒外径' && r['样品序号'] === '1#')['实测数值'] = '34.2'
  items.find((r) => r['检验列'] === '炭棒外径' && r['样品序号'] === '2#')['实测数值'] = '34.4'
  items.find((r) => r['检验列'] === '炭棒外径' && r['样品序号'] === '2#')['结果判断'] = '合格'
  updateColumn(head, '炭棒外径', { label: '外径(品质改过名)' })

  const r = mergeFetchedColumns(head, fetchedOf([
    { key: '炭棒外径', label: '炭棒外径', group: '尺寸及重量', standard: '外径:34.5±0.1（新）' },
    { key: '炭棒内径', label: '炭棒内径', group: '尺寸及重量', standard: '内径:12.5±0.5' },
  ]))

  assert.deepEqual([r.added, r.updated, r.total], [1, 1, 2])
  assert.equal(items.find((x) => x['行类型'] === ROW_STANDARD && x['检验列'] === '炭棒外径')['标准'],
    '外径:34.5±0.1（新）', '已有列的标准要被工艺清单刷新')
  assert.equal(items.find((x) => x['检验列'] === '炭棒外径' && x['样品序号'] === '1#')['实测数值'], '34.2')
  assert.equal(items.find((x) => x['检验列'] === '炭棒外径' && x['样品序号'] === '2#')['实测数值'], '34.4')
  assert.equal(items.find((x) => x['检验列'] === '炭棒外径' && x['样品序号'] === '2#')['结果判断'], '合格')
  assert.equal(items.find((x) => x['检验列'] === '炭棒外径' && x['行类型'] === ROW_STANDARD)['检验项目'],
    '外径(品质改过名)', '列名是品质定的,带入不覆盖')
  assert.equal(r.kept, 3, '保留已填格数应如实统计(2 个实测 + 1 个判定)')
  // 新列整列进来:1 标准 + 8 样品
  assert.equal(items.filter((x) => x['检验列'] === '炭棒内径').length, SAMPLE_COUNT + 1)
  assert.equal(items.find((x) => x['检验列'] === '炭棒内径' && x['行类型'] === ROW_STANDARD)['标准'], '内径:12.5±0.5')
  // 列的先后:已有的在前,新加的接在后面
  assert.deepEqual(columnsOf(items).map((c) => c.key), ['炭棒外径', '炭棒内径'])
})

test('合并带入:不删列;已有列缺的样品行补齐', () => {
  const head = headOf()
  addColumn(head, { label: '炭棒长度', group: '尺寸及重量', standard: '长度:120' })
  // 手工删掉 7#/8# 两行(模拟老单/手删)
  const items = head.detail.items
  for (let i = items.length - 1; i >= 0; i--) {
    if (items[i]['检验列'] === '炭棒长度' && ['7#', '8#'].includes(items[i]['样品序号'])) items.splice(i, 1)
  }
  assert.equal(items.length, 7)

  const r = mergeFetchedColumns(head, fetchedOf([
    { key: '炭棒长度', label: '炭棒长度', group: '尺寸及重量', standard: '长度:121' },
  ]))
  assert.equal(r.added, 0)
  assert.equal(r.updated, 1)
  assert.equal(items.length, 9, '缺的样品行要补齐,已有的不重复')
  assert.equal(new Set(items.map((x) => Number(x['行号']))).size, items.length, '补行后行号仍唯一')
})

test('ensureColumnRows 幂等:补齐过的列再补一次不长行', () => {
  const head = headOf()
  addColumn(head, { label: 'X' })
  const items = head.detail.items
  assert.equal(ensureColumnRows(items, { key: 'X' }), 0)
  items.splice(items.findIndex((x) => x['样品序号'] === '3#'), 1)
  assert.equal(ensureColumnRows(items, { key: 'X' }), 1)
  assert.equal(items.length, 9)
})

/* ── 可填范围(第十一轮 2026-11-15 纸面口径 —— 唯一真源 docs/design/首件检验单-可填范围.md)──
      用户口径:「**没有黄色的格子就打上斜杠、不可填写**,对应的表格改成黄色」⇒ 纸面黄格才要填:
      · 表观/脱粉(勾选式)      → 1#、2#
      · 外径/内径/长度/重量      → 3#、4#
      · 跌落 + 挤压强度(抗压)   → 5#、6#   ← 2026-11-15 用户口径:挤压与跌落同一对样品
      · 压降            → 7#、8#
      · 认不出列名的新增列      → 按分组兜底(未知分组 7#/8#)
      合计 9 列 × 8 行 = 可填 18 格 / 打 `/` 54 格。 */

const DEFAULT_COLS = DEFAULT_TEST_ITEMS.map((d) => ({ key: d.key, label: d.label, group: d.group }))
const openRows = (col) => [1, 2, 3, 4, 5, 6, 7, 8].filter((s) => isFillableCell(s, col))

test('纸面矩阵:9 列各自的可填样品行(逐列钉死)', () => {
  // 期望值 = 契约 §一 那张表(逐格量色得来);改这里等于改契约,前后端三处必须同时动
  const expected = {
    appearance: [1, 2], // 炭棒表观状态(勾选式)
    depowder: [1, 2],   // 炭棒脱粉情况(勾选式)
    outer: [3, 4],      // 炭棒外径
    inner: [3, 4],      // 炭棒内径
    length: [3, 4],     // 炭棒长度
    weight: [3, 4],     // 炭棒重量
    drop: [5, 6],       // 跌落 —— 纸面在 5#/6#
    compress: [5, 6],   // 挤压强度 —— 2026-11-15 用户口径:与跌落**同一对**(强度组两支样品)
    pressure: [7, 8],   // 压降kPa
  }
  assert.equal(DEFAULT_COLS.length, 9)
  for (const c of DEFAULT_COLS) {
    assert.deepEqual(sampleRowsOf(c), expected[c.key], `${c.label} 的可填行`)
    assert.deepEqual(openRows(c), expected[c.key], `${c.label} 逐格判据必须与 sampleRowsOf 同源`)
  }
})

test('可填格 18 / 占位 54:9 列 × 8 行逐格与矩阵一致', () => {
  let fillable = 0
  for (const c of DEFAULT_COLS) {
    let perCol = 0
    for (let s = 1; s <= SAMPLE_COUNT; s++) if (isFillableCell(s, c)) perCol++
    assert.equal(perCol, 2, `${c.label} 纸面上恰好 2 个黄格`)
    fillable += perCol
  }
  assert.equal(fillable, 18, '可填格 = 9 列 × 2 行')
  assert.equal(DEFAULT_COLS.length * SAMPLE_COUNT - fillable, 54, '打 `/` 的占位格 = 54')
})

test('强度组两项同一对:跌落 / 挤压强度 都是 5#/6#(2026-11-15 用户口径)', () => {
  const byLabel = (label) => sampleRowsOf({ label })
  assert.deepEqual(byLabel('跌落'), [5, 6])
  assert.deepEqual(byLabel('跌落强度'), [5, 6])
  assert.deepEqual(byLabel('挤压强度'), [5, 6])
  assert.deepEqual(byLabel('抗压强度'), [5, 6])
  assert.deepEqual(byLabel('跌落'), byLabel('挤压强度'), '强度组两项同记 5#/6# 两支样品')
})

test('列名变体照契约认:压降/压缩kPa/浊度/外径/重量 都落到纸面那一对', () => {
  assert.deepEqual(sampleRowsOf({ label: '压降kPa' }), [7, 8])
  assert.deepEqual(sampleRowsOf({ label: '压缩kPa' }), [7, 8])
  assert.deepEqual(sampleRowsOf({ label: '浊度NTU' }), [7, 8])
  assert.deepEqual(sampleRowsOf({ label: '炭棒外径' }), [3, 4])
  assert.deepEqual(sampleRowsOf({ label: '炭棒重量' }), [3, 4])
})

test('认不出列名的新增列:按分组兜底(未知分组落最后 7#/8#)', () => {
  const custom = (group) => ({ key: '测试项目1', label: '测试项目1', group })
  assert.deepEqual(sampleRowsOf(custom('表观及脱粉')), [1, 2])
  assert.deepEqual(sampleRowsOf(custom('尺寸及重量')), [3, 4])
  assert.deepEqual(sampleRowsOf(custom('强度')), [5, 6])
  assert.deepEqual(sampleRowsOf(custom('压降')), [7, 8])
  assert.deepEqual(sampleRowsOf(custom('我的分组')), [7, 8], '未知分组落最后一对')
  assert.deepEqual(sampleRowsOf({ label: '测试项目X' }), [7, 8], '连分组都没有也不抛,落最后一对')
  // 兜底表与纸张分组先后一致(组件/导出/服务端三方都按这张表对)
  assert.deepEqual(Object.keys(GROUP_SAMPLE_PAIRS), GROUP_ORDER)
  assert.deepEqual(GROUP_SAMPLE_PAIRS['表观及脱粉'], [1, 2])
})

test('勾选式列的识别口径:按列名认(改名后仍认得出),key 兜底,普通列不误判', () => {
  assert.equal(isCheckColumn({ label: '炭棒表观状态' }), true)
  assert.equal(isCheckColumn({ label: '外观粘模情况' }), true)
  assert.equal(isCheckColumn({ label: '脱粉' }), true)
  assert.equal(isCheckColumn({ label: '炭粉情况' }), true)
  assert.equal(isCheckColumn({ key: 'depowder', label: '（空）' }), true)
  assert.equal(isCheckColumn({ label: '炭棒外径' }), false)
  assert.equal(isCheckColumn({ label: '新测试项目' }), false)
  assert.equal(isCheckColumn(null), false)
})

test('勾选式列改名成「脱粉/炭粉情况」也照纸面 1#/2#(标准行只读走的也是这个判据)', () => {
  for (const label of ['炭棒表观状态', '炭棒脱粉情况', '炭粉情况', '外观粘模情况']) {
    const col = { label, group: '表观及脱粉' }
    assert.equal(isCheckColumn(col), true, label)
    assert.deepEqual(sampleRowsOf(col), [1, 2], label)
  }
})

test('样品序号按数字比:字符串「3」也算 3#(明细里的样品序号有字符串来源)', () => {
  assert.equal(isFillableCell('3', { label: '炭棒外径' }), true)
  assert.equal(isFillableCell('4', { label: '炭棒外径' }), true)
  assert.equal(isFillableCell('5', { label: '炭棒外径' }), false, '外径只记 3#/4#')
  assert.equal(isFillableCell('3', { label: '炭棒表观状态' }), false)
  assert.equal(isFillableCell(5, { label: '跌落' }), true)
  assert.equal(isFillableCell(2, { label: '跌落' }), false)
  // 越界序号一律不可填(不抛)
  assert.equal(isFillableCell(0, { label: '炭棒外径' }), false)
  assert.equal(isFillableCell(9, { label: '炭棒外径' }), false)
  assert.equal(isFillableCell('', { label: '炭棒外径' }), false)
  assert.equal(isFillableCell(null, { label: '炭棒外径' }), false)
})

test('契约里的名字 isFillableSample 与 isFillableCell 是同一个判据(组件/导出共用)', () => {
  assert.equal(isFillableSample, isFillableCell)
  assert.deepEqual(PAPER_SAMPLE_PAIRS, { check: [1, 2], size: [3, 4], drop: [5, 6], last: [7, 8] })
})

/* ── 列头显示文字(2026-10-17:单位不重复) ───────────────────────────── */

test('列头文字:列名里已含单位的不再后缀括号(浊度NTU 不写成 浊度NTU(NTU))', () => {
  assert.equal(columnHeadText({ label: '炭棒外径', unit: 'mm' }), '炭棒外径(mm)')
  assert.equal(columnHeadText({ label: '浊度NTU', unit: 'NTU' }), '浊度NTU')
  assert.equal(columnHeadText({ label: '压降kPa', unit: 'kPa' }), '压降kPa')
  assert.equal(columnHeadText({ label: '跌落', unit: '' }), '跌落')
  assert.equal(columnHeadText(null), '')
})

test('历史首件单隐藏浊度且不改动存量测值', () => {
  const items = [
    { 检验列: 'turbidity', 检验项目: '浊度NTU', 项目分组: '浊度及压降', 实测数值: '1.1' },
    { 检验列: 'pressure', 检验项目: '压降kPa', 项目分组: '浊度及压降' },
  ]
  assert.deepEqual(columnsOf(items).map(c => [c.key, c.group]), [['pressure', '压降']])
  assert.equal(items[0].实测数值, '1.1')
  assert.equal(items[1].项目分组, '浊度及压降')
})
