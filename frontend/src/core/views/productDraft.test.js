import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { canReuseDraft, productDraftBlocked } from './productDraft.js'

const panel = 'RD_PROD_INFO'
const blank = { 编号: 'PI-1', 单据状态: '草稿', __draftOwner: 'a', 编辑人: 'b' }

test('文书侧栏的删除、扫描和 BOM 审批入口遵守草稿归属', () => {
  const view = readFileSync(new URL('./PanelxList.vue', import.meta.url), 'utf8')
  assert.match(view, /const sideReadonly = computed\([^\n]*productDraftReadOnly\.value/)
  assert.match(view, /class="as-side-del danger" v-if="isApprovalDoc && !sideReadonly"/)
  assert.match(view, /v-if="!sideReadonly"[^>]*onSideAction\('扫描填单'\)/)
  assert.match(view, /:allowed="!productDraftReadOnly && canPanelDo\(user, panelCode, 'bomapprove'\)"/)
})

test('产品信息表只允许草稿负责人编辑及复用，纸面编辑人和管理员不能替代负责人', () => {
  for (const account of ['b', 'admin', undefined]) {
    assert.equal(productDraftBlocked(panel, blank, account), true)
    assert.equal(canReuseDraft(panel, blank, account), false)
  }
  assert.equal(canReuseDraft(panel, blank, 'a'), true)
  assert.equal(canReuseDraft(panel, blank, 'A'), true)
  assert.equal(productDraftBlocked(panel, blank, 'a'), false)
  assert.equal(productDraftBlocked(panel, { ...blank, __draftOwner: null }, 'a'), true)
  assert.equal(productDraftBlocked('RD_APPROVAL', blank, 'b'), false)
})

test('修改中只允许指定账号编辑，修改中、状态缺失和审批中均不能复用', () => {
  const editing = { ...blank, 单据状态: '修改中' }
  assert.equal(productDraftBlocked(panel, editing, 'a'), false)
  assert.equal(productDraftBlocked(panel, editing, 'b'), true)
  for (const 单据状态 of ['修改中', '', undefined, '审批中']) {
    assert.equal(canReuseDraft(panel, { ...blank, 单据状态 }, 'a'), false)
  }
})
