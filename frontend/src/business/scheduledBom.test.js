import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as xlsx from 'xlsx'
import en from '../i18n/locales/en.js'
import ja from '../i18n/locales/ja.js'
import {
  canQueryScheduled, canExportScheduled, scheduledFilters, scheduledOrders, filterBomOrders,
  materialTables, issueFields, scheduledWorkbook, stockLabel,
} from './scheduledBom.js'

test('库存按原编码显示全仓数量和库存单位，不扣需求或占用，未知与零分开', () => {
  const stock = {
    '0001': { 当前库存: 0, 库存单位: '支' },
    'A**TB': { 当前库存: -2.5001, 库存单位: '个' },
    'KG-1': { 当前库存: 1200, 库存单位: 'g' },
  }
  assert.equal(stockLabel(stock, { 物料编码: '0001' }), '0 支')
  assert.equal(stockLabel(stock, { 物料编码: '1' }), '—')
  assert.equal(stockLabel(stock, { 半成品编码: 'A**TB' }), '-2.5001 个')
  assert.equal(stockLabel(stock, { 物料编码: ' KG-1 ', 单位: 'kg', 占用: 3, 行需求: 22 }), '1200 g')
})

test('工单列表按行去重，保留同单多行和只有异常的行，不带入子件规格', () => {
  const a = { 行id: 1, 工单号: 'GD01', 工单行号: 2, 规格型号: '子件', 类别: '组装子件' }
  const b = { ...a, 行id: 2, 工单行号: 1 }
  const c = { ...b, 行id: 3, 工单号: 'GD02' }
  const mix = { ...a, 类别: '混料原料', 行需求: 2 }
  const asm = { ...a, 类别: '组装子件', 行需求: 8 }
  const rows = scheduledOrders({ 汇总: [{ 明细: [mix, b, asm] }], 异常: [b, c].map(row => ({...row, 异常原因: '无清单'})) })
  assert.deepEqual(rows.map(row => row.行id), [3, 2, 1])
  assert.equal(rows[0].规格型号, undefined)
  assert.deepEqual(rows[2].明细.组装子件, [asm])
  assert.deepEqual(rows[2].明细.混料原料, [mix])
  assert.deepEqual(rows[1].明细, { 组装子件: [b], 混料原料: [] })
  assert.deepEqual(rows[0].明细, { 组装子件: [], 混料原料: [] })
  assert.equal(rows[0].异常.length, 1)
})

test('权限分离，能查看原单不自动获得浏览全部工单和导出权限', () => {
  const user = { visiblePanels: ['WO_BOM_SHEET'], pagePerms: { WO_BOM_SHEET: 'view,print' } }
  assert.equal(canQueryScheduled(user), false)
  user.pagePerms.WO_BOM_SHEET = 'view,query,print'
  assert.equal(canQueryScheduled(user), true)
  assert.equal(canExportScheduled(user), false)
  user.pagePerms.WO_BOM_SHEET += ',export'
  assert.equal(canExportScheduled(user), true)
  assert.equal(canExportScheduled({ ...user, visiblePanels: [] }), false)
  assert.equal(canExportScheduled({ isAdmin: true }), true)
})

const planSource = name => readFileSync(new URL(`../views/modules/plan/${name}.vue`, import.meta.url), 'utf8')
test('工单物料表和快速排产入口不再切换到汇总页', () => {
  assert.doesNotMatch(planSource('WoBomSheet'), /wbs-tabs|<ScheduledBom|query\.summary|已排产汇总/)
  assert.doesNotMatch(planSource('ScheduleBoard'), /summary:\s*'1'|已排产汇总/)
  assert.match(planSource('WoBomSheet'), /<OrderBomDetails /)
})

test('快速排产筛选仅传入关键字、线、状态；默认不限日期和车间', () => {
  const initial = scheduledFilters({summary:'1',keyword:'GD-乙 B2',line:'L2',status:'完工',workshop:'越权'})
  assert.deepEqual(initial,{关键字:'GD-乙 B2',生产线:'L2',生产状态:'完工',生产车间:'',开始日期:'',结束日期:''})
  assert.ok(Object.values(scheduledFilters()).every(value => value === ''))
})

test('工单物料表按生产线精确多选，与关键词取交集，清空后保留关键词', () => {
  const a = { 工单号: 'GD01', 生产线: '1号车间', 产品编码: 'A-01' }
  const b = { 工单号: 'GD01', 生产线: '11号车间', 产品编码: 'A-01' }
  const c = { 工单号: 'GD02', 生产线: '组装装箱(新厂)', 批次号: 'B2' }
  const d = { 工单号: 'GD03', 生产线: null, 产品名称: '滤芯' }
  const rows = [a, b, c, d]
  const lines = [c.生产线, a.生产线]
  assert.deepEqual(filterBomOrders(rows, '', lines), [a, c])
  assert.deepEqual(filterBomOrders(rows, ' a-01 ', lines), [a])
  assert.deepEqual(filterBomOrders(rows, 'B2', lines), [c])
  assert.deepEqual(filterBomOrders(rows, '滤芯', lines), [])
  assert.deepEqual(filterBomOrders(rows, '滤芯', ['']), [d])
  assert.deepEqual(filterBomOrders(rows, 'gd01', []), [a, b])
  assert.equal(filterBomOrders(rows, '', []), rows)
})

const code = '000001'
const shared = { 类别:'组装子件',物料编码:code,物料名称:'完工',规格型号:'X1',单位:'kg' }
const payload = {
  汇总: [{ ...shared,总计划用量:40,来源工单行数:2,明细:[
    { ...shared,行id:1,工单号:'GD02',批次号:'0004',排产数量:100,单耗:0.2,行需求:20,清单来源:'临时工单' },
    { ...shared,行id:2,工单号:'GD01',批次号:'0005',排产数量:50,单耗:0.4,行需求:20,清单来源:'标准BOM',组装版本:'V2' },
  ] }],
  异常: [{ 行id:3,工单号:'GD03',异常原因:'混料清单缺失或失效',半成品编码:'X**TB',类别:'混料原料' }],
}
const readBook = (rows, dict = {}, selection = scheduledOrders(rows)) => {
  const book = scheduledWorkbook(rows, xlsx, text => dict[text] ?? text, selection)
  const copy = xlsx.read(xlsx.write(book, { type: 'buffer', bookType: 'xlsx' }),{type:'buffer'})
  return copy.SheetNames.map(name => xlsx.utils.sheet_to_json(copy.Sheets[name]))
}

test('只导出勾选行的物料和异常，同一工单另一行不混入，过期选择拒绝导出', () => {
  const [a, b] = payload.汇总[0].明细.map((row, i) => ({...row, 工单号:'GD', 行id:i+1, 工单行号:i+1}))
  const c = {...payload.异常[0], 行id:3, 工单行号:1}
  const data = {汇总:[{明细:[a,b]}], 异常:[c]}
  const [orders, details, mix, issues] = readBook(data, {}, [a,c])
  assert.equal(orders.length, 2)
  assert.deepEqual(details.map(row => row.行id), [1])
  assert.deepEqual(mix, [])
  assert.deepEqual(issues.map(row => row.行id), [3])
  assert.throws(() => readBook(data, {}, [a,{...b,行id:4}]), /重选/)
  assert.throws(() => readBook(data, {}, []), /重选/)
})

test('同工单两类用料独立显示和导出，按半成品及清单行序排列，保留重复物料各自行需求', () => {
  const [a, b] = payload.汇总[0].明细
  const mix = { ...a, 类别:'混料原料', 半成品编码:'A', 半成品单耗:2, 混料清单号:'M01', 组装行序:1, 清单行序:2 }
  const rows = [
    {...mix, 组装行序:2, 半成品编码:'B', 行需求:5}, {...mix, 行id:b.行id, 工单号:b.工单号},
    mix, {...a, 损耗量:1, 组装清单号:'A01'}, {...mix, 清单行序:1, 行需求:4},
  ]
  const data = { 汇总:[{明细:rows}], 异常:[] }
  const book = scheduledWorkbook(data, xlsx, key => key, [a])
  assert.deepEqual(book.SheetNames, ['按工单查看', '组装子件', '混料原料', '异常明细'])
  const [, parts, ingredients] = readBook(data, {}, [a])
  for (const row of [...parts, ...ingredients]) {
    assert.ok(!Object.hasOwn(row, '现存量') && !Object.hasOwn(row, '当前库存'))
  }
  assert.deepEqual(parts.map(row => row.损耗量), [1])
  assert.equal(parts[0].组装清单号, 'A01')
  assert.deepEqual(ingredients.map(row => [row.半成品编码,row.行需求]), [['A',4],['A',20],['B',5]])
  assert.equal(ingredients[0].混料清单号, 'M01')
  assert.ok(!materialTables[0].columns.includes('混料清单号'))
  assert.ok(!materialTables[1].columns.includes('损耗量'))
})

test('Excel 经实际读写仍保留数字、编码前导零、全部工单明细和异常来源', () => {
  const [orders, sources, , errors] = readBook(payload)
  assert.equal(orders.length,3)
  assert.equal(sources[0].物料编码,code)
  assert.equal(typeof sources[0].行需求,'number')
  assert.equal(payload.汇总[0].总计划用量,sources.reduce((n, r) => n + r.行需求,0))
  assert.equal(sources.length,2)
  assert.equal(sources[0].批次号,'0004')
  assert.equal(sources[1].组装版本,'V2')
  assert.equal(errors[0].半成品编码,'X**TB')
  assert.equal(errors[0].异常原因,'混料清单缺失或失效')
  assert.ok(!Object.hasOwn(errors[0], '行需求'))
})

test('同一工单跨多个物料组只列一次，只有异常时保留工单', () => {
  const many = { 汇总:Array.from({length:63}, (_, i) => ({ ...payload.汇总[0],物料编码:'M'+i })), 异常:[] }
  assert.deepEqual(readBook(many).map(a => a.length), [2,126,0,0])
  assert.deepEqual(readBook({ ...payload,汇总:[] }).map(a => a.length),[1,0,0,1])
})

for (const [lang, { biz: dict }] of Object.entries({ en, ja })) {
  test(lang + ' 界面、列头、异常和来源均翻译，物料名称不翻译', () => {
    const source = planSource('WoBomSheet') + planSource('OrderBomDetails')
    const detailFields = materialTables.flatMap(({ kind, columns, trace }) => [kind, ...columns, ...trace])
    for (const key of [...detailFields,...issueFields,...Array.from(source.matchAll(/tt\('([^']+)'\)/g),m=>m[1])]) {
      assert.ok(dict[key],key)
    }
    const [, sources, , errors] = readBook(payload,dict)
    assert.equal(sources[0][dict.物料名称],'完工')
    assert.equal(sources[0][dict.清单来源],dict.临时工单)
    assert.equal(errors[0][dict.异常原因],dict.混料清单缺失或失效)
  })
}
