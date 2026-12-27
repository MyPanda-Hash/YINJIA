import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { filterSpikeRows, loadSpikeDocs, spikeColumns, spikeExportTables, spikeGroups, spikeRows, spikeStats } from './spikeWaterSummary.js'
import { rangeOf, selectedApplications } from './labSummary.js'
import { DEFAULT_PAGE_SIZE } from '../../../business/pagedQuery.js'
import { recordSheetConfigs } from '../../../core/views/recordSheetConfigs.js'
import en from '../../../i18n/locales/en.js'
import ja from '../../../i18n/locales/ja.js'

const docs = [
  {
    编号: 'SW-1', 单据日期: '2026-11-05', 单据状态: '已审核', 测试项目: 'A',
    detail: { items: [
      { id: 1, 测试日期: '2026/10/21 11:17:34', 负责人: 'Amy', '配水量\\n（L）': '1500' },
      { id: 2, 项目归属: 'B', 测试日期: '2026-10-26', 负责人: 'Amy', '配水量\n（L）': '0.1L', 自定义: '12' },
      { id: 3, 项目归属: 'A' },
    ] },
  },
  {
    单据编号: 'SW-2', 单据日期: '2026/10/8', 单据状态: '草稿', 测试项目: 'B', 备注: '补录',
    detail: { items: [
      { id: 4, 配水量: '0.2 升', 测试工位: 'R-1', 负责人: 'Ben', 手机照片: 'photo.png' },
      { id: 5, 配水量: '5mL', 测试工位: 'R-2' },
    ] },
  },
  {
    编号: 'SW-3', 单据日期: '2026-10-26', 单据状态: '已中止', 测试项目: 'C',
    detail: { items: [{ id: 6, 配水量: 1 }] },
  },
]
const templates = [{ item: 'B', enabled: 0, content: JSON.stringify({ cols: [
  { key: '自定义', label: '余氯', group: '水质' },
] }) }]
const rows = spikeRows(docs, templates)
const october = filterSpikeRows(rows, { range: ['2026-10-01', '2026-10-31'] })

test('加标水汇总能按关联单号查找；面板码用于导航，不混入试验指标或导出列', () => {
  const linked = spikeRows([{ 编号: 'SW-A', 测试项目: '除铅', detail: { items: [
    { id: 1, 数据记录单号: 'FE-1', 数据记录面板: 'RD_FILTER_EFF', 自定义: '指标1' },
    { id: 2, 数据记录单号: 'SK-2', 数据记录面板: 'RD_SOAK', 项目归属: '除汞' },
  ] } }])
  const found = filterSpikeRows(linked, { keyword: 'fe-1' })
  assert.equal(found.length, 1)
  assert.equal(found[0].数据记录面板, 'RD_FILTER_EFF')
  assert.deepEqual(Object.keys(found[0].指标), ['自定义'])
  const [[, records]] = spikeExportTables(found, key => key)
  assert.equal(records[1][records[0].indexOf('数据记录单号')], 'FE-1')
  assert.equal(records[0].includes('数据记录面板'), false)
  assert.equal(spikeColumns(october).some(c => c.key === '数据记录单号'), false)
})

test('多项目共用一张单，优先明细归属；历史单回退表头；跳过空行；测试日期可跨单据月份', () => {
  assert.deepEqual(october.map((r) => [r.单据编号, r.测试项目, r.测试日期]), [
    ['SW-1', 'B', '2026-10-26'], ['SW-1', 'A', '2026-10-21'],
    ['SW-2', 'B', undefined], ['SW-2', 'B', undefined],
  ])
  assert.equal(filterSpikeRows(rows, { range: ['2026-10-08', '2026-10-08'] }).length, 2)
  assert.equal(filterSpikeRows(rows, { status: '已中止' })[0].单据编号, 'SW-3')
  assert.equal(filterSpikeRows(rows, { owner: 'ben', keyword: 'r-1', project: 'B' })[0].手机照片, 'photo.png')
  assert.equal(filterSpikeRows(rows, { keyword: '补录' }).length, 2)
})

test('统计按实际明细计数，同一人或单号跨组去重，配水量只合计升，非标准单位保留在明细', () => {
  const stat = spikeStats(october)
  assert.deepEqual([stat.记录条数, stat.单据数, stat.测试项目数, stat.负责人数], [4, 2, 2, 2])
  assert.equal(stat['配水量合计（L）'], 1500.3)
  assert.equal(stat.未计入配水量, 1)
  const groups = spikeGroups(october)
  assert.equal(groups[0].测试项目, 'B')
  assert.equal(groups[0].最近测试日期, '2026-10-26')
  assert.equal(groups[0]['配水量合计（L）'], 0.3)
  assert.equal(groups[0].负责人, 'Amy、Ben')
  assert.equal(groups[1]['配水量合计（L）'], 1500)
  assert.equal(spikeStats([{ '配水量（L）': 0 }])['配水量合计（L）'], 0)
})

test('导出两张工作表只反映勾选行，停用模板仍用原列名，译名只在显示层生效', () => {
  const [, detail] = spikeExportTables([october[0]], (key) => key)[0]
  assert.equal(detail[1][detail[0].indexOf('水质 / 余氯')], '12')
  assert.equal(detail[1][detail[0].indexOf('配水量（L）')], '0.1L')
  const [[, records], [, projects]] = spikeExportTables([october[0]], (key) => en.biz[key] || key)
  assert.equal(records.length, 2)
  assert.equal(projects.length, 2)
  assert.equal(records[1][2], en.biz.已审核)
  assert.equal(projects[1][0], 'B')
  assert.equal(projects[1][4], 0.1)
  assert.equal(october[0].单据状态, '已审核')
})

test('读取所有分页，原单权限与查询接口一致，缺页或重复单号不能给出错误合计', async () => {
  const data = Array.from({ length: DEFAULT_PAGE_SIZE + 1 }, (_, i) => ({ 编号: 'SW-' + i }))
  const loaded = await loadSpikeDocs(async ({ panelCode, pageNo, pageSize }) => {
    assert.equal(panelCode, 'RD_SPIKE_WATER')
    return { list: data.slice((pageNo - 1) * pageSize, pageNo * pageSize), totalSize: data.length }
  })
  assert.deepEqual(loaded, data)
  assert.equal(await loadSpikeDocs(async () => ({ list: [docs[0]], totalSize: 10 })), null)
  assert.equal(await loadSpikeDocs(async () => ({ list: [docs[0], docs[0]], totalSize: 2 })), null)
})

test('日期快捷选项沿用本地周一和完整上月；测试申请按申请人或单据选择导出', () => {
  assert.deepEqual(rangeOf('week', new Date(2026, 11, 17)), ['2026-12-14', '2026-12-17'])
  assert.deepEqual(rangeOf('lastMonth', new Date(2026, 0, 1)), ['2025-12-01', '2025-12-31'])
  assert.deepEqual(rangeOf('all'), [])
  assert.deepEqual(selectedApplications('doc', [docs[0]], docs), [docs[0]])
  assert.equal(selectedApplications('applicant', [], docs), docs)
  assert.deepEqual(selectedApplications('applicant', [{ 单据明细: docs.slice(1) }], docs), docs.slice(1))
})

test('加标水与测试申请汇总共享原单权限、路由与英日词条', () => {
  const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
  const page = read('./SpikeWaterSummary.vue')
  const apply = read('../qc/TestApplySummary.vue')
  assert.equal(recordSheetConfigs.RD_SPIKE_WATER.summaryPath, '/rd/spikeWaterSummary')
  assert.equal(recordSheetConfigs.RD_DOM_TEST.summaryPath, '/qc/testApplySummary')
  assert.match(read('../../../core/views/PanelxList.vue'), /v-if="summaryPath"[^>]+router\.push\(summaryPath\)/)
  assert.match(read('../../../router/index.js'), /path: 'rd\/spikeWaterSummary'.*SpikeWaterSummary\.vue.*panelCode: 'RD_SPIKE_WATER'/)
  assert.match(page, /canPanelDo\(user, SPIKE_WATER_CODE, 'export'\)/)
  assert.match(page, /query: \{ docNo: row.单据编号 \}/)
  assert.match(page, /type="selection"[^>]*reserve-selection/)
  assert.match(apply, /selectedApplications\(tab.value, picked.value, docs.value\)/)
  const keys = ['汇总表', '使用记录汇总表', '负责人数', '测试项目数', '配水量合计（L）',
    ...spikeColumns([]).map((c) => c.label),
    ...[...(page + apply).matchAll(/\btt\('([^']+)'\)/g)].flatMap((x) => x[1].split(' / ')),
  ]
  for (const { biz } of [en, ja]) {
    for (const key of keys) assert.ok(biz[key], '缺少词条 ' + key)
  }
})
