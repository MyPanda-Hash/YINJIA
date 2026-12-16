import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as xlsx from 'xlsx'
import { en, ja } from '../i18n/scheduledBom.js'
import {
  canQueryScheduled, canExportScheduled, scheduledFilters, scheduledOrders,
  summaryFields, detailFields, issueFields, scheduledWorkbook,
} from './scheduledBom.js'

test('工单列表按行去重，保留同单多行和只有异常的行，不带入子件规格', () => {
  const a = { 行id: 1, 工单号: 'GD01', 工单行号: 2, 规格型号: '子件' }
  const b = { ...a, 行id: 2, 工单行号: 1 }
  const c = { ...b, 行id: 3, 工单号: 'GD02' }
  const mix = { ...a, 类别: '混料原料', 行需求: 2 }
  const asm = { ...a, 类别: '组装子件', 行需求: 8 }
  const rows = scheduledOrders({ 汇总: [{ 明细: [mix, b, asm] }], 异常: [b, c].map(row => ({...row, 异常原因: '无清单'})) })
  assert.deepEqual(rows.map(row => row.行id), [3, 2, 1])
  assert.equal(rows[0].规格型号, undefined)
  assert.deepEqual(rows[2].明细.map(row => row.行需求), [8, 2])
  assert.equal(rows[1].明细.length, 1)
  assert.equal(rows[0].明细.length, 0)
  assert.equal(rows[0].异常.length, 1)
})

test('权限分离，能查看原单不自动获得汇总、导出权限', () => {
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

test('快速排产筛选仅传入关键字、线、状态；默认不限日期和车间', () => {
  const initial = scheduledFilters({keyword:'GD-乙 B2',line:'L2',status:'完工',workshop:'越权'})
  assert.deepEqual(initial,{关键字:'GD-乙 B2',生产线:'L2',生产状态:'完工',生产车间:'',开始日期:'',结束日期:''})
  assert.ok(Object.values(scheduledFilters()).every(value => value === ''))
})

const code = '000001'
const shared = { 类别:'组装子件',物料编码:code,物料名称:'完工',规格型号:'X1',单位:'kg' }
const payload = {
  汇总: [{ ...shared,总计划用量:40,来源工单行数:2,明细:[
    { ...shared,工单号:'甲',批次号:'0004',排产数量:100,单耗:0.2,行需求:20,清单来源:'临时工单' },
    { ...shared,工单号:'乙',批次号:'0005',排产数量:50,单耗:0.4,行需求:20,清单来源:'标准BOM',组装版本:'V2' },
  ] }],
  异常: [{ 工单号:'丙',异常原因:'混料清单缺失或失效',半成品编码:'X**TB',类别:'混料原料' }],
}
const readBook = (rows, dict = {}, selection = null) => {
  const book = scheduledWorkbook(rows, xlsx, text => dict[text] ?? text, selection)
  const copy = xlsx.read(xlsx.write(book, { type: 'buffer', bookType: 'xlsx' }),{type:'buffer'})
  return copy.SheetNames.map(name => xlsx.utils.sheet_to_json(copy.Sheets[name]))
}

test('只导出勾选行的物料和异常，同一工单另一行不混入，过期选择拒绝导出', () => {
  const [a, b] = payload.汇总[0].明细.map((row, i) => ({...row, 工单号:'GD', 行id:i+1, 工单行号:i+1}))
  const c = {...payload.异常[0], 行id:3, 工单行号:1}
  const data = {汇总:[{明细:[a,b]}], 异常:[c]}
  const [orders, details, issues] = readBook(data, {}, [a,c])
  assert.equal(orders.length, 2)
  assert.deepEqual(details.map(row => row.行id), [1])
  assert.deepEqual(issues.map(row => row.行id), [3])
  assert.throws(() => readBook(data, {}, [a,{...b,行id:4}]), /重选/)
})

test('Excel 经实际读写仍保留数字、编码前导零、全部工单明细和异常来源', () => {
  const [summary, sources, errors] = readBook(payload)
  assert.equal(summary[0].物料编码,code)
  assert.equal(typeof summary[0].总计划用量,'number')
  assert.equal(summary[0].总计划用量,sources.reduce((n, r) => n + r.行需求,0))
  assert.equal(sources.length,2)
  assert.equal(sources[0].批次号,'0004')
  assert.equal(sources[1].组装版本,'V2')
  assert.equal(errors[0].半成品编码,'X**TB')
  assert.equal(errors[0].异常原因,'混料清单缺失或失效')
  assert.ok(!Object.hasOwn(errors[0], '行需求'))
})

test('导出跨页完整结果且只有异常时仍可生成三张工作表', () => {
  const many = { 汇总:Array.from({length:63}, (_, i) => ({ ...payload.汇总[0],物料编码:'M'+i })), 异常:[] }
  assert.deepEqual(readBook(many).map(a => a.length), [63,126,0])
  assert.deepEqual(readBook({ ...payload,汇总:[] }).map(a => a.length),[0,0,1])
})

for (const [lang, dict] of Object.entries({ en, ja })) {
  test(lang + ' 界面、列头、异常和来源均翻译，物料名称不翻译', () => {
    const source = readFileSync(new URL('../views/modules/plan/ScheduledBom.vue',import.meta.url),'utf8')
    for (const key of [...summaryFields,...detailFields,...issueFields,...Array.from(source.matchAll(/tt\('([^']+)'\)/g),m=>m[1])]) {
      assert.ok(dict[key],key)
    }
    const [summary, sources, errors] = readBook(payload,dict)
    assert.equal(summary[0][dict.物料名称],'完工')
    assert.equal(sources[0][dict.清单来源],dict.临时工单)
    assert.equal(errors[0][dict.异常原因],dict.混料清单缺失或失效)
  })
}
