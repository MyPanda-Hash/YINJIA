import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { QC_SELF_REC_DETAIL_PANEL, QC_SELF_REC_DETAIL_LINKS, isSelfPurchaseSource, blockInspectionAction } from './qcSelfRecDetail.js'
import { QC_REC_DETAIL_LINKS } from './qcInspRecDetail.js'

const list = readFileSync(new URL('../views/PanelxList.vue', import.meta.url), 'utf8')
const router = readFileSync(new URL('../../router/index.js', import.meta.url), 'utf8')

test('自制汇总按检验单号打开原 IJ，保留原有权限检查和自制报告跳转', () => {
  assert.equal(QC_SELF_REC_DETAIL_PANEL, 'QC_SELF_INSP_REC_DETAIL')
  assert.deepEqual(QC_SELF_REC_DETAIL_LINKS, {
    检验单号: QC_REC_DETAIL_LINKS.来料检验单号, 检验数据记录单号: 'QC_SELF_INSP_REC',
  })
  assert.match(list, /panelCode.value === QC_SELF_REC_DETAIL_PANEL \? QC_SELF_REC_DETAIL_LINKS/)
  assert.ok(list.includes("params.condition._inspectionScope = routeProps.selfInspection ? 'self' : 'external'"))
  assert.ok(list.includes("panelCode.value === QC_SELF_REC_DETAIL_PANEL && targetPanel === 'QC_INSP'"))
  assert.ok(list.includes("await router.replace({ path: SELF_PURCHASE_PATH, query: { docNo: no } })"))
  assert.match(list, /catalogPanel: 'QC_SELF_CATALOG'/)
  assert.ok(router.includes("path: 'panelx/list/QC_SELF_INSP', component: PanelxList"))
  assert.ok(router.includes("panelCode: 'QC_INSP', selfInspection: true"))
})

test('自制新增和选单只选自制暂收，跳检与外购共用审核权限，禁止重复入库', () => {
  for (const action of ['新增', '选单', '选送料暂收单', '审核', '跳检审核']) {
    assert.equal(blockInspectionAction('QC_INSP', null, action, true), false)
    assert.equal(blockInspectionAction('QC_INSP', { 自制采购: true }, action), false)
  }
  assert.ok(list.includes("selectConfigFor(addSelf ? '选单' : action)"))
  assert.ok(list.includes("sourceCondition: { ...sc.sourceCondition, _inspectionScope: 'self' }"))
  assert.equal(blockInspectionAction('QC_INSP', null, '生成采购入库单', true), true)
  assert.equal(blockInspectionAction('QC_INSP', { 自制采购: true }, '生成采购入库单'), true)
  assert.equal(blockInspectionAction('QC_INSP', { 自制采购: false }, '生成采购入库单'), false)
  assert.equal(blockInspectionAction('QC_INSP_REC', { 来源单号: 'ZL-1' }, '保存'), false)
})

test('旧制程在历史页签查阅，不能从报告发起新记录或入库', () => {
  assert.equal(isSelfPurchaseSource(' IJ-2026-12-0001 '), true)
  assert.equal(isSelfPurchaseSource('ZL-0001'), false)
  assert.equal(isSelfPurchaseSource('IJX-0001'), false)
  const panel = 'QC_SELF_INSP_REC'
  assert.match(list, /const sideReadonly = computed\([^\n]*blockedSelfAction\('保存'\)/)
  assert.ok(list.includes("=== 'QC_SELF_INSP_REC' && !blockedSelfAction('审核')"))
  const old = { 来源单号: 'ZL-0013' }
  const current = { 来源单号: 'IJ-0065' }
  for (const action of ['保存','提交审批','审批通过','审核','删除单据']) {
    assert.ok(blockInspectionAction(panel, old, action))
    assert.ok(!blockInspectionAction(panel, current, action))
  }
  for (const action of ['查询','打印','修改记录']) assert.ok(!blockInspectionAction(panel, old, action))
  for (const row of [old,current,null]) assert.ok(blockInspectionAction(panel, row, '新增'))
})

test('自制汇总、历史页签及检验单标题可切换英日文', async () => {
  for (const lang of ['en','ja']) {
    const { biz } = (await import('../../i18n/locales/' + lang + '.js')).default
    for (const key of ['检验数据汇总表（自制）','历史制程','来料检验单','检验单号']) assert.ok(biz[key], key)
  }
})
