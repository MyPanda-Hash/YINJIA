import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { flatMenus, filterMenuTree, menuTree } from './menus.js'
import { qcSheetCfgs } from '../core/views/docSheetConfigs.js'
import { qcInspReqTabs } from '../core/views/qcInspReqConfig.js'
import { carryPlan } from '../core/qc/qcInspReqCarry.js'
import { en, ja } from '../i18n/qualityFieldReview.js'

const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8')
const signatures = (code) => qcSheetCfgs[code].rows.filter((r) => r.kind === 'section' && r.sign)

test('品质汇总和研发组装清单先检查响应业务码，汇总失败时不显示全零统计', () => {
  const summary = read('../views/modules/qc/QcMaterialSummary.vue')
  assert.match(summary, /unwrapStrict\(await request\.get\('\/qc\/materialSummary'/)
  assert.match(summary, /v-if="!error && !loading" class="totals"/)
  assert.match(read('../core/rd/useProductAssembly.js'), /unwrapStrict\(await request\.get\('\/rd\/product\/assemblyBom'/)
})

test('质量报告各段日期独立，紧急放行原因仍用系统日期', () => {
  let manual = 0
  for (const code of ['QC_BHG', 'QC_BHC', 'QC_BHZ', 'QC_BHCP', 'QC_SCY', 'QC_LYB', 'QC_SCP']) {
    const rows = signatures(code)
    assert.equal(new Set(rows.map((r) => r.dateKey)).size, rows.length)
    for (const row of rows) assert.equal(row.dateKey, row.key + '日期')
    manual += rows.length
  }
  assert.equal(manual, 29)
  assert.deepEqual(signatures('QC_JJF').map((r) => r.dateKey), ['单据日期'])
  for (const code of ['QC_BHG', 'QC_SCY']) {
    const rows = signatures(code)
    assert.deepEqual(rows.map((r) => r.label), ['异常描述', '原因分析', '改善对策', '效果跟踪', '品质部意见'])
    for (const row of rows) assert.equal(row.signKey, row.key + '签名')
  }
})

test('生产异常的工单行选择在异常描述前，产品栏使用实际物料字段名', () => {
  const rows = qcSheetCfgs.QC_SCY.rows
  const keys = rows.slice(0, 2).flatMap((r) => r.cells.map((c) => c.key))
  assert.deepEqual(keys, ['产品/物料名称', '产品/物料批次', '产品/物料编码', '生产量'])
  const work = rows[rows.findIndex((r) => r.key === '异常描述') - 1]
  assert.deepEqual(work.cells.map((c) => c.key), ['工单号', '工单行号'])
  assert.ok(work.cells.every((c) => c.kind === 'workOrderLine'))
})

test('超滤沿用 PP管 的历史键，T筒用独立页签，两者均能按物料带入', () => {
  assert.equal(qcInspReqTabs[4].displayName, '超滤')
  assert.equal(qcInspReqTabs[4].key, 'PP管')
  assert.equal(qcInspReqTabs[7].key, 'T筒')
  const fields = ['PP管', 'T筒'].map((tab, i) => ({
    tab, parent: '尺寸', label: '检验标准', col: i ? '备用141' : '备用81',
  }))
  const rows = fields.map(({ tab }, i) => ({ 物料编号: 'M' + i, 物料类别: tab, 检验标准: tab + '标准' }))
  for (const [i, row] of rows.entries()) {
    const { entries } = carryPlan(rows, row.物料编号, [], fields, qcInspReqTabs)
    assert.equal(entries.length, 1)
    assert.equal(entries[0].检测标准, fields[i].tab + '标准')
  }
})

test('菜单:外部来料和自制各自的检验记录、待检验目录成对排列', () => {
  const qc = menuTree.find((n) => n.code === 'qc')
  assert.ok(qc, '应有品质管理一级目录')
  const incoming = (qc.children || []).find((c) => c.code === 'incoming')
  assert.ok(incoming, '应有检验数据分组')
  const codes = (incoming.children || []).map((c) => c.code)
  const at = codes.indexOf('qcInspRec')
  assert.ok(at >= 0, '检验数据组里应有 检验数据记录')
  assert.equal(incoming.title, '检验数据')
  assert.deepEqual(codes, ['qcInsp', 'qcInspRec', 'qcCatalog', 'qcSelfInspRec', 'qcSelfCatalog'])

  const leaf = (incoming.children || []).find((c) => c.panelCode === 'QC_SELF_INSP_REC')
  assert.ok(leaf, '检验数据组里应有 QC_SELF_INSP_REC 入口')
  assert.equal(leaf.title, '检验数据记录（自制）')
  assert.equal(leaf.path, '/panelx/list/QC_SELF_INSP_REC')
  assert.equal(leaf.icon, 'Document', '与来料记录同一个图标(同一张纸)')
  assert.equal(leaf.operationName, '新增流程', 'operationName 走新增流程')
  // 全树只有一个入口
  const hits = JSON.stringify(menuTree).split('"QC_SELF_INSP_REC"').length - 1
  assert.equal(hits, 1, 'QC_SELF_INSP_REC 只能挂一个入口')
})

test('检验规范只保留两个原面板，组装、材料各自沿用原有权限和页签', () => {
  const standards = menuTree.find((n) => n.code === 'qc').children.find((n) => n.code === 'qcStandards')
  const entries = [
    ['qcInspReq', '来料检验规范（组装）', 'QC_INSP_REQ'],
    ['qcInspReqSeries', '来料检验规范（材料）', 'QC_INSP_REQ_SERIES'],
  ]
  assert.deepEqual(standards.children.map(({ code, title, panelCode }) => [code, title, panelCode]), entries)
  const visible = (panel) => flatMenus(filterMenuTree([standards], [panel], false)).map((n) => n.path)
  for (const [, title, panel] of entries) {
    assert.deepEqual(visible(panel), ['/panelx/list/' + panel])
    assert.ok(en[title] && ja[title])
  }
  assert.deepEqual(visible('RD_SHARE_FILE'), [])
  assert.doesNotMatch(read('../router/index.js'), /qc\/(assembly|material)Spec/)
  assert.ok(flatMenus(menuTree).some((n) => n.path === '/rd/shareFile'))
})

test('流程监控及数据汇总保留五个入口，来料和自制汇总分别沿用明细权限', () => {
  const group = menuTree.find((n) => n.code === 'qc').children.find((n) => n.code === 'qcMonitoring')
  assert.deepEqual(group.children.map((n) => n.path), [
    '/qc/flowMonitor', '/panelx/list/QC_INSP_REC_DETAIL', '/panelx/list/QC_SELF_INSP_REC_DETAIL',
    '/qc/incomingSummary', '/qc/selfSummary',
  ])
  const visible = (panel) => flatMenus(filterMenuTree(menuTree, [panel], false)).map((n) => n.code)
  const router = read('../router/index.js')
  for (const [code, panel] of [
    ['qcIncomingSummary', 'QC_INSP_REC_DETAIL'], ['qcSelfSummary', 'QC_SELF_INSP_REC_DETAIL'],
  ]) {
    const menu = flatMenus(menuTree).find((n) => n.code === code)
    assert.ok(visible(panel).includes(code))
    assert.ok(!visible('QC_INSP_REQ').includes(code))
    assert.ok(en[menu.title] && ja[menu.title])
    const route = router.split('\n').find((line) => line.includes("path: '" + menu.path.slice(1) + "'"))
    assert.ok(route?.includes("panelCode: '" + panel + "'"))
  }
})
