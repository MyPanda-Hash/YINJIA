import test from 'node:test'
import assert from 'node:assert/strict'
import { previewSearchConfig, useApprovalPreview } from './useApprovalPreview.js'

const sample = {
  panelCode: 'RD_SPEC_DOC',
  fields: ['单据编号', '产品编号', '单据日期', '编写人'],
  ownerKey: '编写人', me: '张伟',
  baseQuery: { condition: { 客户: 'A' }, keyword: 'test' },
}
const result = {
  scope: 'all', totalSize: 450, list: [{ 单据编号: 'IP1' }],
  scopeCounts: { 全部: 450, 我的: 0 }, statusCounts: { 全部: 450, 已归档: 400, 草稿: 50 },
}

test('出货检验计划按完成情况分页，重置和重新打开默认未完成，零数量分组仍能切换', async () => {
  const calls = []
  const page = useApprovalPreview({ ...sample, panelCode: 'RD_INSP_PLAN', queryPreview: async req => {
    calls.push(req.preview)
    return { ...result, statusCounts: { 全部: 42, 已完成: 40, 已作废: 2 } }
  } }, assert.fail)
  await page.open()
  assert.deepEqual(page.treeNodes.value.map(n => [n.label, n.count]), [['未完成', 0], ['已完成', 40], ['全部', 42]])
  await page.pickTree('已完成')
  await page.pickTree('')
  await page.resetFilter()
  page.close()
  await page.open()
  assert.deepEqual(calls.map(c => c.status), ['未完成', '已完成', '', '未完成', '未完成'])
  assert.ok(calls.every(c => c.statusGroup === 'completion'))
})

test('旧版接口同样按计划完成情况筛选，保留真实状态，作废仅全部可查', async () => {
  const page = useApprovalPreview({ ...sample, panelCode: 'RD_INSP_PLAN', baseQuery: {},
    queryPreview: async req => req.preview ? result :
      { list: ['草稿', '审批中', '已归档', '已作废'].map(单据状态 => ({ 单据状态 })) },
  }, assert.fail)
  await page.open()
  assert.deepEqual(page.result.value.list.map(r => r.单据状态), ['草稿', '审批中'])
  await page.pickTree('已完成')
  assert.deepEqual(page.result.value.list, [{ 单据状态: '已归档' }])
  await page.pickTree('')
  assert.equal(page.result.value.totalSize, 4)
})

test('综合搜索兼容立项日期、项目等级及缺日期面板', () => {
  const approval = previewSearchConfig('RD_APPROVAL', [
    { dataName: '申请立项日期' }, '单据日期', '申请立项人', '项目名称',
    { label: '项目等级', options: [{ value: 1 }, '二级'] },
  ])
  assert.deepEqual(approval, {
    dateField: '申请立项日期', gradeOptions: ['1', '二级'],
  })
  assert.deepEqual(previewSearchConfig('RD_X_SINTER', ['表单管理人', '产品编号']), {
    dateField: '', gradeOptions: [],
  })
})

test('跨过 200 条后仍查后端，按全量统计，未提交输入不随翻页发送，条件及每页条数变化回到首页', async () => {
  const calls = []
  const page = useApprovalPreview({ ...sample, queryPreview: async req => {
    calls.push(req)
    return { ...result, scope: req.preview.scope === 'auto' ? 'all' : req.preview.scope }
  } }, assert.fail)
  await page.open()
  assert.equal(calls[0].preview.scope, 'auto')
  assert.equal(calls[0].pageSize, 20)
  assert.deepEqual(page.treeNodes.value.map(n => n.count), [450, 50, 400])
  page.draft.value.keyword = ' A-32 '
  page.draft.value.dateRange = ['2026-11-17', '2026-11-24']
  await page.load(12)
  assert.equal(calls.at(-1).pageNo, 12)
  assert.equal(calls.at(-1).keyword, 'test')
  await page.search()
  assert.equal(page.pageNo.value, 1)
  assert.equal(calls.at(-1).keyword, 'A-32')
  assert.deepEqual(calls.at(-1).preview, {
    scope: 'all', status: '', ownerKey: '编写人',
    dateField: '单据日期', dateFrom: '2026-11-17', dateTo: '2026-11-24',
  })
  await page.setScope('mine')
  await page.pickTree('草稿')
  await page.load(2)
  await page.setSize(100)
  assert.equal(calls.at(-1).preview.scope, 'mine')
  assert.equal(calls.at(-1).preview.status, '草稿')
  assert.equal(calls.at(-1).pageNo, 1)
  assert.equal(calls.at(-1).pageSize, 100)
  await page.resetFilter()
  assert.equal(calls.at(-1).keyword, '')
  assert.equal(calls.at(-1).preview.status, '')
  assert.equal(calls.at(-1).preview.dateTo, '')
  assert.deepEqual(calls.at(-1).condition, { 客户: 'A' })
})

for (const panelCode of ['RD_SPEC_DOC', 'RD_PROD_INFO', 'RD_APPROVAL']) {
  test(panelCode + ' 重开预览沿用已提交的条件、范围和分页，以新查询结果为准', async () => {
    const calls = []
    const props = { ...sample, panelCode, queryPreview: async req => {
      calls.push(req)
      return { ...result, scope: req.preview.scope === 'auto' ? 'all' : req.preview.scope }
    } }
    const page = useApprovalPreview(props, assert.fail)
    await page.open()
    page.draft.value.keyword = 'SD-11'
    page.draft.value.dateRange = ['2026-11-01', '2026-11-30']
    await page.search()
    await page.setScope('mine')
    await page.pickTree('已归档')
    await page.setSize(10)
    await page.load(3)
    const last = calls.at(-1)
    page.draft.value.keyword = '未提交'
    page.close()
    assert.equal(page.result.value.list.length, 0)
    props.baseQuery = structuredClone(sample.baseQuery)
    await page.open()
    assert.notEqual(calls.at(-1), last)
    assert.deepEqual(calls.at(-1), last)
    assert.equal(page.draft.value.keyword, 'SD-11')
    page.close()
    props.baseQuery = { condition: { _docNo: 'SD-12' } }
    await page.open()
    assert.equal(calls.at(-1).keyword, '')
    assert.equal(calls.at(-1).pageNo, 1)
    assert.equal(calls.at(-1).preview.scope, 'auto')
    page.draft.value.keyword = 'SD-12'
    await page.search()
    props.panelCode = ''
    page.close()
    props.panelCode = panelCode
    await page.open()
    assert.equal(calls.at(-1).keyword, '')
  })
}

test('过期请求不覆盖新结果，关闭后不再写入', async () => {
  const resolvers = []
  const page = useApprovalPreview({ ...sample, queryPreview: () => new Promise(r => resolvers.push(r)) }, assert.fail)
  const first = page.open()
  const second = page.pickTree('草稿')
  resolvers[1]({ ...result, totalSize: 50 })
  await second
  resolvers[0](result)
  await first
  assert.equal(page.result.value.totalSize, 50)
  const third = page.resetFilter()
  page.close()
  resolvers[2](result)
  await third
  assert.equal(page.result.value.totalSize, 0)
})

test('旧后端只回退一次，后续在已取的 200 条内按关键词、归属人和状态联动', async () => {
  const calls = []
  const page = useApprovalPreview({ ...sample, baseQuery: {}, queryPreview: async req => {
    calls.push(req)
    return { list: [
      { 编写人: '张伟明', 产品编号: 'A32', 单据状态: '草稿' },
      { 编写人: '张伟', 产品编号: 'B32', 单据状态: '已归档' },
    ] }
  } }, assert.fail)
  await page.open()
  assert.equal(page.scope.value, 'mine')
  assert.equal(page.result.value.totalSize, 1)
  assert.equal(page.result.value.list[0].产品编号, 'B32')
  await page.setScope('all')
  await page.pickTree('草稿')
  page.draft.value.keyword = 'B'
  await page.search()
  assert.equal(page.result.value.totalSize, 0)
  assert.deepEqual(page.treeNodes.value.map(n => n.count), [1, 0, 1])
  assert.deepEqual(calls.map(r => r.pageSize), [20, 200])
})

test('产品信息只保留综合搜索和日期，11 条可按 10 条翻页，旧接口分批取到第 201 条', async () => {
  const rows = Array.from({ length: 201 }, (_, i) => ({
    编号: String(i + 1), 产品名称: i >= 190 ? '滤芯' : '配件', 单据状态: '草稿',
  }))
  const page = useApprovalPreview({
    ...sample, panelCode: 'RD_PROD_INFO', ownerKey: '编辑人', baseQuery: {},
    fields: ['单据编号', '产品编号', '编辑人', '单据日期'],
    queryPreview: async ({ pageNo, pageSize }) => ({
      list: rows.slice((pageNo - 1) * pageSize, pageNo * pageSize), totalSize: rows.length,
    }),
  }, assert.fail)
  assert.equal('keys' in page.config.value, false)
  assert.equal(page.config.value.dateField, '单据日期')
  await page.open()
  page.draft.value.keyword = '滤芯'
  await page.search()
  assert.equal(page.result.value.totalSize, 11)
  await page.setSize(10)
  assert.equal(page.result.value.list.length, 10)
  await page.load(2)
  assert.deepEqual(page.result.value.list.map(r => r.编号), ['201'])
})
