import test from 'node:test'
import assert from 'node:assert/strict'
import XLSX from 'xlsx'
import JSZip from 'jszip'
import { dailyExcel } from './assemblyDailyExcel.js'
import { assemblyReport, dailyFields, dailyView, emptyCriteria, loadAssemblyRows } from './assemblyDaily.js'

const oldLine = '组装1(A)'
const newLine = '组装2(B)'
const recent = '2001-01-26'
const prior = '2001-01-25'
const row = (id, fields = {}) => ({
  id, 单据日期: recent, 生产线: oldLine, 工序: '组装', 完工状态: 'Y',
  工单号: 'GD' + id, 工单行号: 1, 批次号: 'B' + id, 报工人: '甲', 产品编码: 'P2', 报工数量: 1,
  ...fields,
})

async function views(data, criteria = emptyCriteria(), filters = {}) {
  const rows = await loadAssemblyRows(({ pageNo, pageSize }) => ({
    list: data.slice((pageNo - 1) * pageSize, pageNo * pageSize), totalSize: data.length,
  }), {}, filters)
  const report = assemblyReport(rows, criteria)
  const view = (order, byProduct = false) => dailyView(report, criteria, '', 'DEMO_SITE', key => key,
    order ? { order, byProduct } : undefined)
  return { report, view }
}

const fixture = [
  row(1), row(2, { 报工数量: 2 }), row(3, { 生产线: newLine, 报工数量: 4 }),
  row(4, { 单据日期: prior, 报工数量: 8 }), row(5, { 单据日期: prior, 生产线: newLine, 报工数量: 16 }),
  row(6, { 产品编码: 'P10', 报工数量: 32 }),
]
const entries = (view, kind) => view.entries.filter(entry => entry.kind === kind)
const products = view => entries(view, 'product').map(({ values, rows }) => {
  assert.equal(values.length, view.fields.length)
  assert.deepEqual(view.fields.slice(-2), ['记录数', '报工数量'])
  return [[...new Set(rows.map(row => row.生产线))].join(', '), values[view.fields.indexOf('产品编码')], ...values.slice(-2)]
})

test('三种排列均只展示 8 列明细，保留原分组和原始记录', async () => {
  const { report, view } = await views(fixture)
  const before = structuredClone(report)
  const original = view()
  assert.deepEqual(original, view('date'))
  assert.deepEqual(entries(original, 'detail').map(r => r.values[0]), [recent, recent, recent, recent, prior, prior])
  const byLine = view('line')
  assert.deepEqual(entries(byLine, 'detail').map(r => r.id), [1, 2, 6, 4, 3, 5])
  assert.deepEqual(entries(byLine, 'line').map(r => [r.count, r.total]), [[4, 43], [2, 20]])
  const byCode = view('product')
  assert.deepEqual(entries(byCode, 'detail').map(r => r.values[3]), ['P2', 'P2', 'P2', 'P2', 'P2', 'P10'])
  assert.deepEqual(dailyFields, ['单据日期', '工序', '工单号', '产品编码', '产品名称', '产品规格', '报工人', '报工数量'])
  for (const current of [original, byLine, byCode]) {
    assert.deepEqual(current.fields, dailyFields)
    assert.deepEqual(entries(current, 'detail').map(r => r.id).sort(), [1, 2, 3, 4, 5, 6])
  }
  for (const order of ['date', 'line', 'product']) view(order, true)
  assert.deepEqual(report, before)
  assert.deepEqual(view(), original)
})

test('按编码汇总随排列范围变化，原始记录数和总量不重复累计', async () => {
  const { view } = await views(fixture)
  const daily = view('date', true)
  const lines = view('line', true)
  const all = view('product', true)
  assert.deepEqual([daily.summaryCount, lines.summaryCount, all.summaryCount], [5, 3, 2])
  for (const current of [daily, lines, all]) {
    assert.deepEqual([current.count, current.total], [6, 63])
    assert.deepEqual(entries(current, 'range').map(r => [r.count, r.total]), [[6, 63]])
  }
  assert.deepEqual(products(daily), [
    [oldLine, 'P2', 2, 3], [oldLine, 'P10', 1, 32], [newLine, 'P2', 1, 4],
    [oldLine, 'P2', 1, 8], [newLine, 'P2', 1, 16],
  ])
  assert.deepEqual(products(lines), [
    [oldLine, 'P2', 3, 11], [oldLine, 'P10', 1, 32], [newLine, 'P2', 2, 20],
  ])
  const combined = products(all)
  assert.deepEqual(combined.map(r => r.slice(1)), [['P2', 5, 31], ['P10', 1, 32]])
  for (const line of [oldLine, newLine]) assert.ok(combined[0][0].includes(line))
})

test('编码匹配保留前导零，缺失编码各自列出', async () => {
  const { view } = await views(['001', '1', '001', '', null].map((code, i) =>
    row(i + 1, { 产品编码: code, 报工数量: 2 ** i })))
  for (const order of ['date', 'line', 'product']) {
    const results = products(view(order, true))
    assert.equal(results.length, 4)
    assert.deepEqual(results.find(r => r[1] === '001'), [oldLine, '001', 2, 5])
    assert.deepEqual(results.find(r => r[1] === '1'), [oldLine, '1', 1, 2])
    assert.deepEqual(results.map(r => r[3]).sort((a, b) => a - b), [2, 5, 8, 16])
  }
})

test('先应用报工记录表头和日报查询条件，跨页汇总同人多单并保留六位精度', async () => {
  const data = Array.from({ length: 1000 }, (_, i) => row(i, { 报工数量: 0.000001 }))
  data.push(row(1000, { 报工数量: 0.000002 }), row(1001, { 单据日期: prior }),
    row(1002, { 生产线: newLine }), row(1003, { 报工人: '乙' }), row(1004, { 完工状态: '' }))
  const { view } = await views(data, { ...emptyCriteria(), range: [recent, recent], 报工人: '甲' }, { 生产线: [oldLine] })
  for (const order of ['date', 'line', 'product']) {
    const grouped = view(order, true)
    assert.deepEqual(products(grouped), [[oldLine, 'P2', 1001, 0.001002]])
    assert.deepEqual([grouped.count, grouped.total], [1001, 0.001002])
  }
})

test('同码同工序多种名称和规格均可追溯，按产线时显示该组实际报工日期范围', async () => {
  const { view } = await views([
    row(1, { 产品名称: '甲', 产品规格: 'S', 工序: '组装' }),
    row(2, { 产品名称: '乙', 产品规格: 'L', 工序: '组装', 单据日期: prior }),
  ])
  const summary = view('line', true)
  const [group] = entries(summary, 'product')
  assert.deepEqual(group.values, ['P2', '甲, 乙', 'S, L', '组装', prior + ' – ' + recent, 2, 2])
  assert.equal(summary.count, 2)
})

test('三种汇总与 Excel 逐行一致，汇总和明细均不含生产线、工单行号和批次号列，冻结表头', async () => {
  const { view } = await views([...fixture, row(7, { 产品编码: '001', 报工数量: 0.000001 })])
  for (const order of ['date', 'line', 'product']) {
    const summary = view(order, true)
    const { bytes, filename } = await dailyExcel(summary, '2001-01-27 08:00:01', key => key)
    const book = XLSX.read(bytes, { type: 'array', cellStyles: true })
    assert.deepEqual(book.SheetNames, ['报工汇总', '报工明细'])
    assert.ok(filename.includes(summary.layoutText))
    const zip = await JSZip.loadAsync(bytes)
    const layouts = [summary, view()]
    for (const [index, layout] of layouts.entries()) {
      const sheet = book.Sheets[book.SheetNames[index]]
      const values = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null })
      if (layout.byProduct) {
        assert.ok(sheet.B5.v.includes(layout.layoutText))
        assert.ok(sheet.B5.v.includes('汇总行数 ' + layout.summaryCount))
      } else {
        assert.equal(sheet.B5.v, layout.note)
      }
      assert.deepEqual(values[5], layout.fields)
      assert.equal(values[5].length, layout.byProduct ? 7 : 8)
      assert.equal(values[5].some(label => ['生产线', '工单行号', '批次号'].includes(label)), false)
      assert.equal(sheet['!cols'].length, layout.fields.length)
      assert.equal(values.length, layout.entries.length + 6)
      assert.equal(values[2].at(-3), 7)
      assert.equal(values[2].at(-1), 63.000001)
      for (const [i, entry] of layout.entries.entries()) {
        const row = values[i + 6]
        if (entry.values) assert.deepEqual(row, entry.values)
        else assert.deepEqual([row[0], ...row.slice(-2)], [entry.label, entry.count, entry.total])
      }
      const xml = await zip.file('xl/worksheets/sheet' + (index + 1) + '.xml').async('string')
      assert.match(xml, /<pane ySplit="6" topLeftCell="A7"[^>]*state="frozen"/)
    }
  }
})

test('同码不同工序分行，展开明细保留同人多笔和实际报工人，应用报工人筛选', async () => {
  const data = [row(1), row(2), row(3, { 报工人: '乙' }), row(4, { 工序: '成型' })]
  const { view } = await views(data)
  for (const order of ['date', 'line', 'product']) {
    const groups = entries(view(order, true), 'product')
    assert.equal(groups.length, 2)
    const group = groups.find(g => g.rows[0].工序 === '组装')
    assert.deepEqual(group.rows.map(r => r.报工人), ['甲', '甲', '乙'])
    assert.deepEqual(group.values.slice(-2), [3, 3])
  }
  const filtered = await views(data, { ...emptyCriteria(), 报工人: '乙' })
  assert.deepEqual(entries(filtered.view('date', true), 'product').flatMap(g => g.rows.map(r => r.id)), [3])
})
