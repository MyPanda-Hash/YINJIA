import test from 'node:test'
import assert from 'node:assert/strict'
import {
  SLOT_GROUPS, groupOfMaterialType, parseRatio, parseDensityRange, moisturePercent, moistureText,
  slotsFromRows, paramsFromHead, buildPatch, applyArchiveMoisture,
  parseLengthRange, sinterRowsFromQuery, sinterRowsForWorkshop, sinterParams, sinterPatch, sinterLengthWarning,
  matchSinterModel,
} from './recipeSheet.js'
import { compute } from './recipeEngine.js'

/**
 * 弹窗侧纯逻辑:单据页 2「配方表」的行 ⇄ 引擎的 10 料位、单据头字段 → 引擎入参、引擎结果 → 回填补丁。
 * 这三段都必须是纯函数(可测),弹窗只负责把它们接起来 —— 否则"算错了"永远只能靠肉眼在界面上看。
 */

/** 造一行配方表(照单据里真实的数据键) */
const row = (kind, code, design) => ({ 表区: '配方表', 序号: '', 物料种类: kind, 物料编号: code, 物料名称: code, 设计添加量: design })

/** 记 14(exe 2026-09-17 算过的真实单)的配方:粉料 0.62 / 胶粉 0.33+0.05 / 折算料 0 */
const rows14 = [
  row('炭粉', 'YJ-XH-001', '0.62'),
  row('炭粉', 'YJ-XH-001', '0'),
  row('炭粉', 'YJ-XH-001', '0'),
  row('炭粉', 'YJ-XH-001', '0'),
  row('炭粉', 'YJ-XH-001', '0'),
  row('胶粉', 'YJ-ZX-003', '0.33'),
  row('胶粉', 'YJ-SLD-009', '0.05'),
  row('功能料-颗粒', '颗粒料-A', ''),
  row('功能料-颗粒', '颗粒料-A', ''),
  row('功能料-颗粒', '颗粒料-A', ''),
]

test('物料种类 → 料位分组:炭粉/功能料-粉末=粉料、胶粉=胶粉、功能料-颗粒=折算料', () => {
  assert.equal(SLOT_GROUPS.POWDER, '粉料')
  assert.equal(SLOT_GROUPS.GLUE, '胶粉')
  assert.equal(SLOT_GROUPS.CONVERTED, '折算料')
  assert.equal(groupOfMaterialType('炭粉'), '粉料')
  assert.equal(groupOfMaterialType('功能料-粉末'), '粉料')
  assert.equal(groupOfMaterialType('胶粉'), '胶粉')
  assert.equal(groupOfMaterialType('功能料-颗粒'), '折算料')
  assert.equal(groupOfMaterialType('折算物料'), '折算料')
  assert.equal(groupOfMaterialType(''), '')
  assert.equal(groupOfMaterialType(undefined), '')
})

test('设计添加量:小数直接当比例,"62"/"62%" 按百分数解释并标记', () => {
  assert.deepEqual(parseRatio('0.62'), { value: 0.62, percentAssumed: false })
  assert.deepEqual(parseRatio('0.62'), { value: 0.62, percentAssumed: false })
  assert.deepEqual(parseRatio('62'), { value: 0.62, percentAssumed: true })
  assert.deepEqual(parseRatio('62%'), { value: 0.62, percentAssumed: false })
  assert.deepEqual(parseRatio('1'), { value: 1, percentAssumed: false })
  assert.deepEqual(parseRatio('0'), { value: 0, percentAssumed: false })
  assert.equal(parseRatio(''), null)
  assert.equal(parseRatio(null), null)
  assert.equal(parseRatio('abc'), null)
})

test('含水率输入是百分数:弹窗里填 6 表示 6%,交给引擎的必须是 0.06', () => {
  // 弹窗那一格标签是「含水率%」(与 exe 前端一致:它把物料的 0.06 显示成 6.0),
  // 而引擎的 moisture 是小数 —— 少这一步换算,填 6 会被当成 600%,灌料湿重直接算飞。
  assert.equal(moisturePercent('6'), 0.06)
  assert.equal(moisturePercent('6.5'), 0.065)
  assert.equal(moisturePercent('0.06'), 0.0006)   // 照百分数解释:0.06% 就是 0.0006
  assert.equal(moisturePercent('0'), 0)
  assert.equal(moisturePercent(''), null)
  assert.equal(moisturePercent(null), null)
  assert.equal(moisturePercent('abc'), null)
})

test('含水率从物料档案带出:只填粉料位里"没被用户改过"的空格,档案没有的记下来让人手填', () => {
  const { slots } = slotsFromRows([
    row('炭粉', 'M-A', '0.5'), row('炭粉', 'M-B', '0'), row('炭粉', 'M-C', '0'), row('炭粉', 'M-D', '0'), row('炭粉', 'M-E', '0'),
    row('胶粉', 'M-F', '0.5'), row('胶粉', 'M-G', ''),
    row('功能料-颗粒', 'M-H', '1'), row('功能料-颗粒', 'M-I', ''), row('功能料-颗粒', 'M-J', ''),
  ])
  const archive = { 'M-A': 0.06, 'M-B': 0.055, 'M-C': null, 'M-D': null, 'M-E': null, 'M-F': 0.1 }
  const r1 = applyArchiveMoisture(slots, Array(10).fill(''), [], archive)
  assert.equal(r1.values[0], '6')                       // 0.06 → 6(%)
  assert.equal(r1.values[1], '5.5')                     // 0.055 → 5.5(%)
  assert.equal(r1.values[2], '')                        // 档案没值 ⇒ 留空
  assert.deepEqual(r1.filledSlots, [1, 2])
  assert.deepEqual(r1.missingCodes, ['M-C', 'M-D', 'M-E'])   // 只有粉料位要报缺
  assert.equal(r1.values[5], '')                        // 胶粉位不参与(它的含水率不进公式)

  // 用户改过的格不许被档案覆盖
  const touched = [0]
  const r2 = applyArchiveMoisture(slots, ['7', '', '', '', '', '', '', '', '', ''], touched, archive)
  assert.equal(r2.values[0], '7')
  assert.deepEqual(r2.filledSlots, [2])

  // 空料位(没有物料编号)不报缺,也不填
  const { slots: sparse } = slotsFromRows([row('炭粉', 'M-A', '1')])
  const r3 = applyArchiveMoisture(sparse, Array(10).fill(''), [], archive)
  assert.equal(r3.values[0], '6')
  assert.deepEqual(r3.missingCodes, [])
})

/* ── 烧结尺寸表(60 行模具↔炭棒内外径公差对照):弹窗按 车间+型号 带出尺寸 ── */

const sinterRow = (over = {}) => ({
  车间: '1', 型号: '57*30', 模具尺寸: '57', 中心杆尺寸: '30',
  炭棒外径: '56.5', 炭棒外径公差: '±0.5', 炭棒内径: '29.5', 炭棒内径公差: '±0.5', 长度范围: '10-300', ...over,
})

test('长度范围只解析前段数字(设计源有 3 行脏值:混车间备注/带精度说明)', () => {
  assert.deepEqual(parseLengthRange('10-120'), [10, 120])
  assert.deepEqual(parseLengthRange('10-300 （只可做低精度）'), [10, 300])
  // 设计源原样保留的那行:'1#车间不封底10-300 ⏎4#车间封底200-220' —— 取第一个 NNN-NNN
  assert.deepEqual(parseLengthRange('1#车间不封底10-300 \n4#车间封底200-220'), [10, 300])
  assert.equal(parseLengthRange(''), null)
  assert.equal(parseLengthRange('（只可做低精度）'), null)
})

test('档案面板的主从响应要拍平,停用的行不参与(否则工艺员会选到停用模具)', () => {
  const raw = { totalSize: 3, list: [{ 编号: '烧结尺寸表', detail: { items: [
    sinterRow(), sinterRow({ 型号: '60*45', 炭棒外径: '59.5' }), sinterRow({ 型号: '旧模', 停用: true }),
  ] } }] }
  const rows = sinterRowsFromQuery(raw)
  assert.equal(rows.length, 2)
  assert.deepEqual(rows.map((r) => r.型号), ['57*30', '60*45'])
  // 明细键不写死 items:档案面板的键是 yj_panel.detail_key(RD_SINTER_TOL 恰为 items,
  // 但存在 INV→detail.inv / EMP→detail.emp 这类)⇒ 换个键名同样要认得出来
  const keyed = { totalSize: 1, list: [{ 编号: '烧结尺寸表', detail: { sinter: [sinterRow()] } }] }
  assert.equal(sinterRowsFromQuery(keyed).length, 1)
  // 也兼容"平铺数组"形状,避免换个接口就静默变空
  assert.equal(sinterRowsFromQuery([sinterRow()]).length, 1)
  assert.equal(sinterRowsFromQuery(null).length, 0)
  // 车间 `1/3` 表示两个车间共用该型号 ⇒ 按 '/' 拆开匹配,否则 1 号车间的人选不到 45*25
  const shared = [sinterRow({ 车间: '1/3', 型号: '45*25' }), sinterRow({ 车间: '2', 型号: '28*11' })]
  assert.deepEqual(sinterRowsForWorkshop(shared, '1').map((r) => r.型号), ['45*25'])
  assert.deepEqual(sinterRowsForWorkshop(shared, '3').map((r) => r.型号), ['45*25'])
  assert.deepEqual(sinterRowsForWorkshop(shared, '2').map((r) => r.型号), ['28*11'])
  assert.equal(sinterRowsForWorkshop(shared, '').length, 2)   // 没选车间 = 全部
})

test('选中型号 → 引擎尺寸与回填四格都来自这张表', () => {
  const r = sinterRow()
  assert.deepEqual(sinterParams(r), { od: 56.5, id: 29.5 })
  assert.deepEqual(sinterPatch(r), { 外径mm: '56.5', 外径公差: '±0.5', 内径mm: '29.5', 内径公差: '±0.5' })
})

test('选了模具后引擎尺寸以表为准(压过单据上的炭棒规格)', () => {
  const head = { 炭棒规格1: '59.5', 炭棒规格2: '39.5', 炭棒规格3: '120', 实际密度管控下限: '0.58', 实际密度管控上限: '0.60' }
  const plain = paramsFromHead(head, { cavities: 2, conversion_ratio: 0.5 })
  assert.equal(plain.params.od, 59.5)
  const picked = paramsFromHead(head, { cavities: 2, conversion_ratio: 0.5, od: 16, id: 9 })
  assert.equal(picked.params.od, 16)
  assert.equal(picked.params.id, 9)
  assert.equal(picked.missing.length, 0)
  // 只带 od 也要能用(id 仍回退单据)
  const half = paramsFromHead(head, { cavities: 2, conversion_ratio: 0.5, od: 16 })
  assert.equal(half.params.od, 16)
  assert.equal(half.params.id, 39.5)
})

test('选了模具后长度越界要提示(设计源的长度范围就是干这个的)', () => {
  assert.equal(sinterLengthWarning(sinterRow(), 120), null)
  assert.equal(sinterLengthWarning(sinterRow(), 300), null)
  assert.ok(sinterLengthWarning(sinterRow(), 301)?.includes('超过'))
  assert.ok(sinterLengthWarning(sinterRow(), 9)?.includes('小于'))
  assert.equal(sinterLengthWarning(sinterRow({ 长度范围: '（只可做低精度）' }), 999), null)  // 解析不出范围就不提示
})

/* ── 2026-11-03 用户报障:「烧结工艺清单导进来的炭棒规格带文字,导致后续计算有问题,还得手动删掉」──
   落格已改为裸数字(core/panel/carbonSpec.js),但**存量单据里仍有 `外：56.5` 这种值** ——
   这两条钉住"带前缀也要照常算",否则老单据又得手删。 */

test('带纸面前缀的炭棒规格:长度越界照常提示(不许静默消失)', () => {
  assert.ok(sinterLengthWarning(sinterRow(), '长：301')?.includes('超过'), '带前缀的 301 应判超过')
  assert.ok(sinterLengthWarning(sinterRow(), '长: 9')?.includes('小于'), '半角冒号前缀同样要认')
  assert.equal(sinterLengthWarning(sinterRow(), '长：'), null, '只有前缀没有数字 ⇒ 不提示、也不报 NaN')
})

test('带纸面前缀的炭棒规格:烧结型号仍能按外径/内径自动匹配', () => {
  assert.equal(matchSinterModel([sinterRow()], '1', '外：56.5', '内：29.5'), sinterRow()['型号'])
  assert.equal(matchSinterModel([sinterRow()], '1', '56.5', '29.5'), sinterRow()['型号'], '裸数字同样要能匹配')
  assert.equal(matchSinterModel([sinterRow()], '1', '外：999', '内：29.5'), '', '不匹配就是空,不许瞎选')
})

test('回填补丁可以带上烧结尺寸四格(与引擎算出的项合并,不互相覆盖)', () => {
  const { slots } = slotsFromRows(rows14)
  const result = compute(
    { od: 45, id: 30, length: 200, cavities: 1, density_low: 1.2, density_high: 1.4, conversion_ratio: 0.5 },
    slots.map((s) => ({ design_ratio: s.designRatio, amount_g: s.amountG, moisture: 0.05 })))
  const patch = buildPatch(result, slots, sinterPatch(sinterRow()))
  assert.equal(patch.head.外径mm, '56.5')
  assert.equal(patch.head.内径公差, '±0.5')
  assert.equal(patch.head.理论灌料中间值g, result.pour_weights.std.toFixed(1))
})

test('密度范围文本可解析:密度范围：0.56~0.58', () => {
  assert.deepEqual(parseDensityRange('密度范围：0.56~0.58'), [0.56, 0.58])
  assert.deepEqual(parseDensityRange('0.56-0.58'), [0.56, 0.58])
  assert.deepEqual(parseDensityRange('0.56～0.58'), [0.56, 0.58])
  assert.equal(parseDensityRange(''), null)
  assert.equal(parseDensityRange('密度范围：~'), null)
})

test('配方表 → 10 料位:分组占位、料位1 是补差位(= 1 − Σ料位2~7)', () => {
  const { slots, warnings } = slotsFromRows(rows14)
  assert.equal(slots.length, 10)
  assert.deepEqual(slots.map((s) => s.group), ['粉料', '粉料', '粉料', '粉料', '粉料', '胶粉', '胶粉', '折算料', '折算料', '折算料'])
  assert.deepEqual(slots.map((s) => s.slot), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
  // 料位1 补差:1 − (0+0+0+0 + 0.33 + 0.05) = 0.62,与单据上填的值一致
  assert.equal(slots[0].designRatio, 1 - (0.33 + 0.05))
  assert.equal(slots[0].derived, true)
  assert.equal(slots[5].designRatio, 0.33)
  assert.equal(slots[6].designRatio, 0.05)
  assert.deepEqual(warnings, [])
})

test('折算料行按"克/支"读,不折算成比例', () => {
  const { slots } = slotsFromRows([
    row('炭粉', 'A', '0.5'), row('炭粉', 'A', ''), row('炭粉', 'A', ''), row('炭粉', 'A', ''), row('炭粉', 'A', ''),
    row('胶粉', 'B', '0.5'), row('胶粉', 'B', ''),
    row('功能料-颗粒', 'C', '2.5'), row('功能料-颗粒', 'C', '1'), row('功能料-颗粒', 'C', ''),
  ])
  assert.equal(slots[7].amountG, 2.5)
  assert.equal(slots[8].amountG, 1)
  assert.equal(slots[9].amountG, 0)
  assert.equal(slots[7].designRatio, null)
})

test('分组超容量:第 6 个粉料行被忽略并告警(不静默算错)', () => {
  const rows = [
    ...Array.from({ length: 6 }, (_, i) => row('炭粉', 'P' + i, '0.1')),
    row('胶粉', 'G', '0.4'),
  ]
  const { slots, warnings } = slotsFromRows(rows)
  assert.equal(slots.filter((s) => s.group === '粉料').length, 5)
  assert.equal(slots[0].rowIndex, 0)
  assert.equal(slots[4].rowIndex, 4)
  assert.ok(warnings.some((w) => w.includes('粉料') && w.includes('最多')), warnings.join('|'))
})

test('物料种类认不出来时按粉料占位并告警', () => {
  const { slots, warnings } = slotsFromRows([row('莫名其妙', 'X', '1'), row('胶粉', 'G', '0')])
  assert.equal(slots[0].group, '粉料')
  assert.ok(warnings.some((w) => w.includes('莫名其妙')), warnings.join('|'))
})

test('行数不足 10 时补空料位(折叠料位不参与计算)', () => {
  const { slots } = slotsFromRows([row('炭粉', 'A', '1'), row('胶粉', 'B', '0')])
  assert.equal(slots.length, 10)
  assert.equal(slots[2].code, '')
  assert.equal(slots[2].designRatio, null)
  assert.equal(slots[9].group, '折算料')
})

test('折算料行不该报"按百分数解释"的假告警(它的设计值本来就是克/支,>1 很正常)', () => {
  // 界面探针实测到过这条假告警:「料位 8 的『设计添加量』填的是 2,已按百分数解释为 2.00%」——
  // 数值本身没错(折算料就是按 2 克/支算的),但这条提示会让工艺员去改一个本来就对的格。
  const { slots, warnings } = slotsFromRows([
    row('炭粉', 'A', '1'), row('炭粉', 'A', ''), row('炭粉', 'A', ''), row('炭粉', 'A', ''), row('炭粉', 'A', ''),
    row('胶粉', 'B', '0'), row('胶粉', 'B', ''),
    row('功能料-颗粒', 'C', '2'), row('功能料-颗粒', 'C', '10'), row('功能料-颗粒', 'C', ''),
  ])
  assert.equal(slots[7].amountG, 2)
  assert.equal(slots[8].amountG, 10)
  assert.deepEqual(warnings, [])
})

test('已知局限:把「功能料-粉末」的物料填进折算料位会被分到粉料位(超容量即告警,不会静默算错)', () => {
  // 这不是假设:exe 的历史记录里就出现过「功能料-粉末」的物料坐在折算料位(料位由**位置**决定,
  // 不由物料种类决定)。单据的配方表没有料位号列,只能按物料种类分组,故这种填法会被分错 ——
  // 这里把行为钉死:粉料超容量时**明确告警**,而不是悄悄少算一行。
  const rows = [
    ...Array.from({ length: 5 }, (_, i) => row('炭粉', 'P' + i, '0.2')),
    row('胶粉', 'G', '0'),
    row('功能料-粉末', 'YJ-HKB-001', '2'),
  ]
  const { slots, warnings } = slotsFromRows(rows)
  assert.ok(warnings.some((w) => w.includes('粉料料位最多 5 个')), warnings.join('|'))
  assert.equal(slots[7].rowIndex, -1)
  assert.equal(slots[7].amountG, 0)
})

test('单据头 → 引擎入参:尺寸取炭棒规格 1/2/3,密度取实际管控上下限', () => {
  const { params, missing } = paramsFromHead(
    { 炭棒规格1: '59.5', 炭棒规格2: '39.5', 炭棒规格3: '120', 实际密度管控下限: '0.58', 实际密度管控上限: '0.60' },
    { cavities: 2, conversion_ratio: 0.5 })
  assert.deepEqual(missing, [])
  assert.equal(params.od, 59.5)
  assert.equal(params.id, 39.5)
  assert.equal(params.length, 120)
  assert.equal(params.density_low, 0.58)
  assert.equal(params.density_high, 0.6)
  assert.equal(params.cavities, 2)
  assert.equal(params.conversion_ratio, 0.5)
  assert.equal(params.length_tol_low, 2.5)
  assert.equal(params.demold_low_factor, 1)
})

test('密度上下限为空时回退解析「密度管控要求」文本,仍缺则记入 missing', () => {
  const back = paramsFromHead({ 炭棒规格1: '45', 炭棒规格2: '30', 炭棒规格3: '200', 密度管控要求: '密度范围：0.56~0.58' },
    { cavities: 1, conversion_ratio: 0.5 })
  assert.equal(back.params.density_low, 0.56)
  assert.equal(back.params.density_high, 0.58)
  const empty = paramsFromHead({}, { cavities: 1, conversion_ratio: 0.5 })
  assert.deepEqual(empty.missing, ['外径', '内径', '长度', '密度下限', '密度上限'])
})

test('尺寸回退:炭棒规格空时用检验要求的 外径mm/内径mm', () => {
  const { params } = paramsFromHead(
    { 外径mm: '45', 内径mm: '30', 炭棒规格3: '200', 实际密度管控下限: '1.2', 实际密度管控上限: '1.4' },
    { cavities: 1, conversion_ratio: 0.5 })
  assert.equal(params.od, 45)
  assert.equal(params.id, 30)
  assert.equal(params.length, 200)
})

test('引擎结果 → 回填补丁:页 1 十一个格 + 配方表三列,位数与百分号照设计文档', () => {
  const { slots } = slotsFromRows(rows14)
  slots.forEach((s) => { s.moisture = s.group === '折算料' ? 0.08 : 0.06 })
  const { params } = paramsFromHead(
    { 炭棒规格1: '59.5', 炭棒规格2: '39.5', 炭棒规格3: '120', 实际密度管控下限: '0.58', 实际密度管控上限: '0.60' },
    { cavities: 2, conversion_ratio: 0.5 })
  const result = compute(params, slots.map((s) => ({ design_ratio: s.designRatio, amount_g: s.amountG, moisture: s.moisture })))
  const patch = buildPatch(result, slots)

  // 这些期望值来自 exe 当年算的同一条记录(calc_history #14),不是照实现反填的
  // 例外:「理论水分」= **实际水分**(1 − 脱模中值/灌料标准湿,2026-11-03 用户口径),
  //       exe 那条记录里该格存的是物料平均水分 3.72;powder_avg 仍是灌料湿重的分母,
  //       只是不再落这一格 ⇒ 这里按 actual_moisture 取 3.74。
  assert.deepEqual(patch.head, {
    理论最低灌料重量g: '242.0',
    理论灌料中间值g: '243.8',
    理论最高灌料重量g: '245.5',
    理论水分: '3.74%',
    最短长度mm: '253.5',
    中间值mm: '256.0',
    最长长度mm: '258.5',
    最低重量g: '233.0',
    中间值g: '234.7',
    最高重量g: '236.4',
    实际密度管控下限: '0.58',
    实际密度管控上限: '0.60',
  })
  assert.equal(patch.rows.length, 10)
  // 第三列「设计添加量」是 2026-11-11 加进来的:纸面/导出件都带单位(用户口径),
  // 而且**补差位那一行**(料位 1 = 1 − Σ料位2~7)只有引擎算得出来 —— 那正是用户报的
  // 「物料1第一行无带出的设计添加量数据」。料位 1 的补差值 = 62.00%(总比例恒为 100%)。
  assert.deepEqual(patch.rows[0],
    { rowIndex: 0, code: 'YJ-XH-001', 实际添加比例: '62.00%', 单支物料含量: '145.55', 设计添加量: '62.00%' })
  assert.equal(patch.rows[5].实际添加比例, '33.00%')
  assert.equal(patch.rows[5].单支物料含量, '77.47')
  assert.equal(patch.rows[5].设计添加量, '33.00%', '胶粉位按比例落格,带 %')
  assert.equal(patch.rows[6].实际添加比例, '5.00%')
  assert.equal(patch.rows[6].单支物料含量, '11.74')
  // 折算料位(第 8~10 个料位)落的是**克/支**,不是百分数
  assert.match(patch.rows.find((r) => r.设计添加量.includes('g/支')).设计添加量, /^[\d.]+ g\/支$/)
})

test('回填补丁只针对有行或有值的料位,空料位不产生行补丁', () => {
  const { slots } = slotsFromRows([row('炭粉', 'A', '1'), row('胶粉', 'B', '0')])
  const result = compute(
    { od: 45, id: 30, length: 200, cavities: 1, density_low: 1.2, density_high: 1.4, conversion_ratio: 0.5 },
    slots.map((s) => ({ design_ratio: s.designRatio, amount_g: s.amountG, moisture: 0.05 })))
  const patch = buildPatch(result, slots)
  assert.deepEqual(patch.rows.map((r) => r.rowIndex), [0, 1])
})

/**
 * 2026-11-03 用户口径:「理论水分」这一格 = **实际水分**(1 − 脱模中值/灌料标准湿),
 * 不是物料平均水分 powder_avg。理由是纸面只有一个水分格,而「实际灌料重量计算公式」
 * `(1-理论水分%)/(1-实际水分%)` 要的就是它 —— 填 powder_avg 会让公式分母取不到数。
 * 这条钉子防的是"以后有人觉得 powder_avg 更像个'理论'值又改回去"。
 */
test('「理论水分」格落的是实际水分(不是物料平均水分),且能被公式用上', () => {
  const { slots } = slotsFromRows(rows14)
  slots.forEach((s) => { s.moisture = s.group === '折算料' ? 0.08 : 0.06 })
  const { params } = paramsFromHead(
    { 炭棒规格1: '59.5', 炭棒规格2: '39.5', 炭棒规格3: '120', 实际密度管控下限: '0.58', 实际密度管控上限: '0.60' },
    { cavities: 2, conversion_ratio: 0.5 })
  const result = compute(params, slots.map((s) => ({ design_ratio: s.designRatio, amount_g: s.amountG, moisture: s.moisture })))
  const patch = buildPatch(result, slots)

  const actualPct = (result.actual_moisture * 100).toFixed(2)
  const powderPct = (result.moisture.powder_avg * 100).toFixed(2)
  // 两者在这一单里恰好接近(3.74 vs 3.72)⇒ 必须断言"等于哪个",不能只断言"是个数"
  assert.notEqual(actualPct, powderPct, '这单两个水分不同源,断言才有区分力')
  assert.equal(patch.head.理论水分, actualPct + '%')
  assert.notEqual(patch.head.理论水分, powderPct + '%')
  // 公式闭环:回填进「理论水分」的值就是 (1-理论水分%)/(1-实际水分%) 里的分母,
  // 用它和灌料中间值能反推出实际水分 ⇒ 说明这一格确实承担了公式里的角色
  const pourMid = Number(patch.head.理论灌料中间值g)
  const back = (1 - moisturePercent(patch.head.理论水分))
  assert.ok(Math.abs(pourMid * back - result.demold.mid) < 0.06,
    `灌料中间值 ${pourMid} × (1-理论水分%) = ${(pourMid * back).toFixed(2)} 应约等于脱模中间值 ${result.demold.mid.toFixed(2)}`)
})

test('理论水分补单位，保留小数位、零和非数字备注，重复格式化不重复加单位', () => {
  for (const [input, expected] of [[0, '0%'], ['0.06', '0.06%'], ['3.40 ％%', '3.40%'],
    ['3.74%', '3.74%'], ['/', '/'], ['   ', ''], [null, ''], ['%', '']]) {
    assert.equal(moistureText(input), expected)
    assert.equal(moistureText(expected), expected)
  }
})
