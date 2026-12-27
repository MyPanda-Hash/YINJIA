import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { canPanelDo } from '../auth/panelAccess.js'
import { recordSheetConfigs } from './recordSheetConfigs.js'
import { canApproveProductBom, canRevokeProductBom, productBomSheet, productBomSignature } from './productBomApproval.js'
import english from '../../i18n/locales/en.js'
import japanese from '../../i18n/locales/ja.js'

const panel = 'RD_PROD_INFO'
const sheet = recordSheetConfigs[panel]
const action = perms => canPanelDo({ panelPerms: { [panel]: perms } }, panel, 'bomapprove')
const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')

test('审批范围严格对应产品信息表二、三节可见格，其他章节不提交', () => {
  const dimensions = sheet.sections[1].rows.flatMap(row => row.pairs.flatMap(pair => pair.cells.map(c => c.key)))
  const materials = sheet.dataTables[0].cols.filter(c => !c.hiddenCol).map(c => c.key)
  const head = { 备注: '备注', 整体外径: '36±1', detail: { items: [{ 序号: 1 }, { 物料编号: 'A', 数量: 0 }] } }
  const obj = productBomSheet('PI1', head)
  assert.deepEqual(Object.keys(obj.head), dimensions)
  assert.deepEqual(Object.keys(obj.items[0]), materials)
  assert.equal(obj.items.length, 1)
  assert.equal(obj.items[0].数量, '0')
  head.备注 = '备注更新'
  assert.deepEqual(obj, productBomSheet('PI1', head))
  head.整体外径 = '36±0.1'
  assert.notDeepEqual(obj, productBomSheet('PI1', head))
  head.整体外径 = '36±1'
  head.detail.items[1].数量 = 1
  assert.notDeepEqual(obj, productBomSheet('PI1', head))
})

test('签署区显示本单有效的 BOM 审核人，变更、弃审和未保存时不留旧签名', () => {
  const stamp = { operator: '专项审核人' }
  assert.deepEqual(productBomSignature('PI-12', 'APPROVED', stamp), { docNo: 'PI-12', name: '专项审核人' })
  for (const state of ['CHANGED', 'PENDING', 'LOADING', 'DIRTY', 'ERROR', 'EMPTY', 'STALE']) {
    assert.equal(productBomSignature('PI-12', state, stamp), null)
  }
  assert.equal(productBomSignature('PI-12', 'APPROVED', {}), null)
  assert.equal(productBomSignature('', 'APPROVED', stamp), null)
  assert.equal(sheet.sections.find(s => s.bar === '五、文件与签署').showBomApprover, true)
  assert.match(read('./PanelxList.vue'), /bomApprovalRef\?\.signature\?\.docNo === curDocNo/)
  assert.match(read('./RecordSheetPanels.vue'), /v-if="sec.showBomApprover"[\s\S]{1,250}{{ bomApprover }}/)
  for (const lang of [english, japanese]) assert.ok(lang.biz['BOM审核人'])
})

test('只有独立审批权限和管理员可确认，未保存、过期、空单、已确认均不可操作', () => {
  assert.equal(action('view,audit,selfaudit,specapprove'), false)
  assert.equal(action('view,bomapprove'), true)
  assert.equal(canPanelDo({ isAdmin: true }, panel, 'bomapprove'), true)
  for (const state of ['PENDING', 'CHANGED']) {
    assert.equal(canApproveProductBom(true, state), true)
    assert.equal(canApproveProductBom(false, state), false)
  }
  for (const state of ['STALE', 'DIRTY', 'EMPTY', 'ERROR', 'APPROVED', 'LOADING']) {
    assert.equal(canApproveProductBom(true, state), false)
  }
})

test('只有可操作且持有当前专项签认版本时才能弃审，旧版服务与编辑中页面不显示入口', () => {
  const stamp = { canRevoke: true, approvalId: '42' }
  assert.equal(canRevokeProductBom(true, 'APPROVED', stamp), true)
  assert.equal(canRevokeProductBom(false, 'APPROVED', stamp), false)
  for (const invalid of [null, {}, { canRevoke: true }, { ...stamp, canRevoke: false }, { ...stamp, approvalId: '' }]) {
    assert.equal(canRevokeProductBom(true, 'APPROVED', invalid), false)
  }
  for (const state of ['PENDING', 'CHANGED', 'STALE', 'DIRTY', 'EMPTY', 'ERROR', 'LOADING']) {
    assert.equal(canRevokeProductBom(true, state, stamp), false)
  }
})

test('角色矩阵只给产品信息表增加动作，服务端独立鉴权，保存时使过期审批失效', () => {
  const base = '../../../../backend/src/main/java/com/yinjia/mes/'
  const sys = read(base + 'controller/SysAdminController.java')
  assert.match(sys, /case "RD_PROD_INFO" -> PROD_INFO_ACTIONS/)
  assert.equal(sys.match(/"bomapprove"/g)?.length, 1)
  const service = read(base + 'service/ProductBomApprovalService.java')
  assert.match(service, /perm.requireAnyPerm\(PANEL, "规格与BOM审批", "bomapprove"\)/)
  assert.doesNotMatch(service, /UPDATE yj_doc_status|DELETE FROM yj_form_approval/i)
  assert.match(read(base + 'service/ButtonService.java'), /productBomApprovals.expireIfChanged\(def, no, user\)/)
})

test('产品信息表只显示一行专项状态，审批与弃审互斥，整单弃审仍沿用原动作', () => {
  const component = read('./ProductBomApproval.vue')
  const details = component.match(/<details\b([^>]*)>\s*<summary>([\s\S]*?)<\/summary>([\s\S]*?)<\/details>/)
  assert.ok(details)
  assert.doesNotMatch(details[1], /\bopen\b/)
  assert.match(details[2], /tt\('规格与BOM'\).*stateLabel/s)
  assert.doesNotMatch(details[2], /@click|decide\(|status\.operator|<el-button/)
  assert.match(details[3], /v-if="canApprove".*v-else-if="canRevoke"/s)
  assert.match(component, /await send\(action, revoke.*disclosure\.value\.open = false/s)
  const list = read('./PanelxList.vue')
  assert.match(list, /<ProductBomApproval [^>]*:key="curDocNo"/)
  assert.match(list, /<ProductBomApproval [^>]*\/>\s*<div class="as-side-btn sub" @click="onSideAction\('审批情况'\)"/)
  assert.match(list, /onSideAction\('修改单据'\)"[^\n]*\s*<div class="as-side-btn" v-if="isModLogPanel" @click="openModifyLog"/)
  assert.match(list, /@click="onSideAction\('弃审'\)"\s*>\{\{ panelCode === 'RD_PROD_INFO' \? tt\('整单弃审'\)/)
  for (const lang of [english, japanese]) assert.ok(lang.biz['整单弃审'])
})

test('仅右栏挂载且打印隐藏，新增词条具备英文和日文显示', () => {
  const list = read('./PanelxList.vue')
  assert.match(list, /<ProductBomApproval v-if="panelCode === 'RD_PROD_INFO'"[^>]+canPanelDo\(user, panelCode, 'bomapprove'\)/)
  const component = read('./ProductBomApproval.vue')
  assert.match(component, /@media print\s*\{\s*\.prod-bom-approval\s*\{\s*display: none !important/)
  for (const label of ['规格与BOM审批记录已变化，请刷新后核对', '弃审失败', '审批失败', '已弃审']) {
    for (const lang of [english, japanese]) assert.ok(lang.biz[label], '缺少翻译 ' + label)
  }
  for (const [, label] of component.matchAll(/tt\('([^']+)'\)/g)) {
    for (const lang of [english, japanese]) assert.ok(lang.biz[label], '缺少翻译 ' + label)
  }
})
