import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { computed, effectScope, reactive, ref } from 'vue'
import XLSX from 'xlsx'
import JSZip from 'jszip'
import { dailyFields, textFilters, dailyView, assemblyReport, assemblyOptions, clearDailyScope,
  emptyCriteria, inheritedConditions, loadAssemblyRows } from './assemblyDaily.js'
import { dailyExcel } from './assemblyDailyExcel.js'
import { checkedWorkRows, useWorkReportRows } from './useWorkReportRows.js'
import { filterReportRows, reportFilterOptions } from './reportColumnSettings.js'
import en from '../../i18n/locales/en.js'
import ja from '../../i18n/locales/ja.js'

const row = (id, fields = {}) => ({
  id, 单据日期: '2001-01-26 23:59:59', 工序: '组装装箱', 生产线: '组装装箱(A)',
  工单号: 'GD01', 工单行号: 1, 产品编码: '001', 完工状态: 'Y', 报工数量: 1, 报工人: '甲', ...fields,
})
const pages = rows => ({ pageNo, pageSize }) => ({
  list: rows.slice((pageNo - 1) * pageSize, pageNo * pageSize), totalSize: rows.length,
})

test('报工记录只提供一个报工汇总入口，员工明细仅显示人员、日期、工序、工单和数量', () => {
  const read = file => readFileSync(new URL(file, import.meta.url), 'utf8')
  const panel = read('../views/PanelxList.vue')
  assert.equal(panel.match(/workSummary\.open\(/g)?.length, 1)
  assert.doesNotMatch(panel, /组装日报表/)
  assert.match(read('./AssemblyDailyTable.vue'), /const workerFields = \['报工人', '单据日期', '工序', '工单号', '报工数量'\]/)
})

test('按单据日、产线、工序、工单行、产品、批次和报工人汇总，排除草稿、弃审、无日期记录', async () => {
  const list = [
    row(1, { 报工数量: 0.1 }), row(2, { 报工数量: 0.2 }), row(3, { 工序: '组装' }),
    row(4, { 工序: '装箱', 生产线: '组装装箱(B)' }), row(5, { 工序: '工序乙' }),
    row(6, { 完工状态: '' }), row(7, { 完工状态: null }), row(8, { 单据日期: null }),
    row(9, { 单据日期: '2001-01-25' }), row(10, { 报工人: '乙' }), row(11, { 工单行号: 2 }),
    row(12, { 批次号: '01' }), row(13, { 工序: '组装/装箱', 生产线: '示例线C' }),
  ]
  const params = { condition: { 开始日期: '2001-01-25' }, advFilters: [{ field: '工单号', op: 'eq', value: 'GD01' }] }
  const rows = await loadAssemblyRows(p => {
    assert.deepEqual(p.condition, params.condition)
    assert.deepEqual(p.advFilters, [...params.advFilters, { field: '完工状态', op: 'eq', value: 'Y' }])
    return pages(list)(p)
  }, params)
  const { days } = assemblyReport(rows, emptyCriteria())
  assert.equal(params.advFilters.length, 1)
  assert.deepEqual(days.map(d => [d.date, d.count, d.total]), [['2001-01-26', 9, 7.3], ['2001-01-25', 1, 1]])
  const old = days[0].lines.find(g => g.line.endsWith('(A)'))
  assert.equal(old.total, 5.3)
  assert.equal(old.rows.length, 7)
  assert.deepEqual(old.rows.slice(0, 2).map(r => r.报工数量), [0.1, 0.2])
  assert.deepEqual((await loadAssemblyRows(pages(list), {}, { 工序: ['工序乙'] })).map(r => r.id), [5])
})

test('跨页合并同一日报，按当前勾选产线统计，刷新后反映弃审，跨页变化时拒绝出表', async () => {
  const rows = Array.from({ length: 1001 }, (_, i) => row(i, { 生产线: i % 2 ? 'B' : 'A' }))
  const read = async () => assemblyReport(await loadAssemblyRows(pages(rows), {}, { 生产线: ['A'] }), emptyCriteria())
  assert.equal((await read()).days[0].lines[0].rows.length, 501)
  rows[1000].完工状态 = null
  assert.equal((await read()).total, 500)
  rows[1000].id = 0
  await assert.rejects(read(), /pagination/)
  assert.equal(await loadAssemblyRows(pages(rows), {}, {}, () => true), null)
  await assert.rejects(loadAssemblyRows(() => Promise.reject(new Error('offline')), {}), /offline/)
})

test('表头筛选从全部页取候选，多选、合计、翻页、刷新及切面板相互一致', async () => {
  const scope = effectScope()
  const data = Array.from({ length: 1001 }, (_, i) => row(i, { 生产线: i === 1000 ? 'B' : 'A' }))
  const pager = reactive({ pageNo: 2, pageSize: 50 })
  const panel = ref('WO_REPORT_LIST')
  const filters = reactive({})
  const { work, display } = scope.run(() => {
    const work = useWorkReportRows(pages(data), ref([]), pager, panel)
    const sortedRows = computed(() => filterReportRows(work.rows.value, filters))
    return { work, display: work.paginate({ sortedRows, headerFilters: filters }, ref(1001)) }
  })
  await work.load({ ...pager }, false)
  const exported = await work.exportRows({ headerFilters: filters, sort: { prop: 'id', order: 'desc' } })
  assert.equal(exported.length, 1001)
  assert.equal(exported[0].id, 1000)
  assert.equal(work.all.value, null)
  await work.prepare()
  assert.deepEqual(reportFilterOptions(work.rows.value, filters, '生产线'), ['A', 'B'])
  filters.生产线 = ['B']
  assert.equal(pager.pageNo, 1)
  assert.equal(display.page.value[0].id, 1000)
  assert.equal(display.quantity.value, 1)
  const checked = ref([display.page.value[0]])
  assert.deepEqual(checkedWorkRows(display.page.value, checked.value).map(r => r.id), [1000])
  assert.deepEqual(checkedWorkRows([row(1000)], checked.value), [])
  filters.生产线 = ['A', 'B']
  assert.deepEqual(checkedWorkRows(display.page.value, checked.value), [])
  pager.pageNo = 21
  assert.equal(display.page.value.length, 1)
  assert.equal(display.count.value, 1001)
  data.pop()
  await work.load({ ...pager }, display.filtered.value)
  assert.equal(display.quantity.value, 1000)
  panel.value = 'OTHER'
  await Promise.resolve()
  assert.equal(work.snapshot.value, null)
  assert.equal(work.all.value, null)
  scope.stop()
})

test('日报标题、列名、提示和导出词条都有英日译名', () => {
  const vue = ['AssemblyDailyTable.vue', 'assemblyDaily.js', 'assemblyDailyLayout.js', 'assemblyDailyExcel.js'].map(file =>
    readFileSync(new URL(file, import.meta.url), 'utf8')).join('\n')
  const keys = [...dailyFields, ...textFilters, ...Array.from(vue.matchAll(/tt\('([^']+)'\)/g), m => m[1]), '筛选失败，请重试']
  for (const key of keys) for (const dict of [en.biz, ja.biz]) assert.ok(dict[key] && dict[key] !== key, key)
})

test('日期含首尾日，单日及产线工序多选与四组文本为交集，编码和名称都可匹配', async () => {
  const base = { 工单号: 'GD-DEMO', 产品编码: 'P-001', 产品名称: '滤芯', 批次号: 'BA001', 报工人: '操作员甲' }
  const data = [row(1, base), row(2, { ...base, 单据日期: '2001-01-25', 生产线: 'B', 工序: '组装' }),
    row(3, { ...base, 单据日期: '2001-01-24' }), row(4, { ...base, 生产线: '其他' }),
    row(5, { ...base, 工序: '装箱' }), row(6, { ...base, 批次号: 'BA002' }),
    row(7, { ...base, 报工人: '乙' }), row(8, { ...base, 工单号: 'ABC' })]
  const rows = await loadAssemblyRows(pages(data), {})
  assert.equal(assemblyOptions(rows).dates[0], '2001-01-26')
  const criteria = { range: ['2001-01-26','2001-01-25'], 生产线: ['B', '组装装箱(A)'],
    工序: ['组装', '组装装箱'], 工单号: ' gd-', '产品编码/名称': '滤', 批次号: 'ba001', 报工人: '甲' }
  const read = () => assemblyReport(rows, criteria)
  assert.equal(read().count, 2)
  criteria['产品编码/名称'] = 'p-00'
  assert.equal(read().count, 2)
  criteria.range = ['2001-01-26','2001-01-26']
  assert.equal(read().total, 1)
  criteria['产品编码/名称'] = '不存在'
  assert.equal(read().count, 0)
  assert.equal(assemblyReport(rows, emptyCriteria()).count, data.length)
})

test('列出继承自报工记录的条件，清空时保留权限且不更改列表', () => {
  const params = { panelCode: 'WO_REPORT_LIST', keyword: 'X', condition: {
    _supplier: 'S', _fuzzy: ['产品编码'], 产品编码: ['P1','P2'] }, advFilters: [{ field: '工单号', op: 'eq', value: 'G1' }] }
  const text = inheritedConditions(params, { 工序: ['组装'], 生产线: [] }, key => key)
  assert.equal(text, '产品编码 P1, P2 · 工序 组装 · 模糊搜索 X · 工单号 = G1')
  assert.deepEqual(clearDailyScope(params), { panelCode: 'WO_REPORT_LIST', keyword: '', condition: { _supplier: 'S' }, advFilters: [] })
  assert.equal(params.condition.产品编码.length, 2)
})

test('Excel 实际读回跨页明细、日期、条件、数值类型、各层合计及冻结视图', async () => {
  const data = Array.from({ length: 1001 }, (_, i) => row(i, { 报工数量: 0.000001 }))
  data[1000] = row(1000, { 单据日期: '2001-01-25', 报工数量: 2, 生产线: 'B' })
  const rows = await loadAssemblyRows(pages(data), {})
  const criteria = { ...emptyCriteria(), 工单号: 'gd', range: ['2001-01-25', '2001-01-26'] }
  const report = assemblyReport(rows, criteria)
  const tt = key => en.biz[key]
  const view = dailyView(report, criteria, 'Batch 03', 'DEMO_SITE', tt)
  const stamp = '2001-01-27 08:00:01'
  const { bytes, filename } = await dailyExcel(view, stamp, tt)
  assert.equal(filename, 'Work report summary_2001-01-25_2001-01-26.xlsx')
  const workbook = XLSX.read(bytes, { type: 'array', cellStyles: true })
  assert.deepEqual(workbook.SheetNames, [view.title])
  const sheet = workbook.Sheets[view.title]
  const values = XLSX.utils.sheet_to_json(sheet, { header: 1 })
  assert.equal(sheet.A1.v, view.title)
  assert.equal(sheet.B2.v, '2001-01-25 – 2001-01-26')
  assert.equal(sheet.E2.v, 'DEMO_SITE')
  assert.equal(sheet.H2.v, stamp)
  assert.equal(sheet.F3.v, 1001)
  assert.equal(sheet.H3.v, 2.001)
  assert.match(sheet.B4.v, /Batch 03.*Work Order No\. gd/)
  assert.deepEqual(values[5], dailyFields.map(tt))
  assert.equal(values.length, 6 + 1001 + 2 + 2 + 1)
  assert.equal(sheet.D7.v, '001')
  assert.equal(sheet.H7.t, 'n')
  assert.equal(sheet.H7.v, 0.000001)
  assert.deepEqual(values.slice(-6).map(r => r.at(-1)), [0.001, 0.001, 2, 2, 2, 2.001])
  assert.equal(values.at(-1).at(-2), 1001)
  const zip = await JSZip.loadAsync(bytes)
  const xml = await zip.file('xl/worksheets/sheet1.xml').async('string')
  assert.match(xml, /<pane ySplit="6" topLeftCell="A7"[^>]*state="frozen"/)
  assert.match(await zip.file('xl/styles.xml').async('string'), /wrapText="(?:1|true)"/)
})
