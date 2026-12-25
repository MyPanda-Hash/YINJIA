import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { editTarget, ownsEdit } from './productDraft.js'

test('文书侧栏的删除、扫描和 BOM 审批入口遵守草稿归属', () => {
  const view = readFileSync(new URL('./PanelxList.vue', import.meta.url), 'utf8')
  assert.match(view, /const sideReadonly = computed\([^\n]*productDraftReadOnly\.value/)
  assert.match(view, /class="as-side-del danger" v-if="isApprovalDoc && !sideReadonly"/)
  assert.match(view, /v-if="!sideReadonly"[^>]*onSideAction\('扫描填单'\)/)
  assert.match(view, /:allowed="!productDraftReadOnly && canPanelDo\(user, panelCode, 'bomapprove'\)"/)
})

for (const code of ['RD_PROD_INFO', 'RD_APPROVAL']) {
  test(code + ' 仅有效令牌、单号、版本和编辑状态完全一致才可写，不依赖创建者', () => {
    const row = { 编号: '1', 单据状态: '草稿', __editRevision: 0, 编辑人: 'a', 发起人账号: 'a' }
    const t = editTarget(code, row)
    const lock = { ...t, leaseId: 'L', editor: 'b' }
    assert.ok(ownsEdit(t, lock))
    for (const change of [{ leaseId: '' }, { panelCode: 'RD_PLAN' }, { revision: 1 }, { docNo: '2' }, { status: '修改中' }]) {
      assert.equal(ownsEdit(t, { ...lock, ...change }), false)
    }
    assert.equal(ownsEdit(t, null), false)
    assert.equal(editTarget(code, { ...row, 单据状态: '审批中' }), null)
    assert.equal(editTarget(code, { ...row, 单据状态: '修改中' }).status, '修改中')
  })
}
