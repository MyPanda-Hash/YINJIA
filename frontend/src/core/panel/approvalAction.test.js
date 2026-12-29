import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { approvalError, approvalIdentity, approvalTarget, canWithdrawApproval, isApprovalDecision } from './approvalAction.js'
import en from '../../i18n/locales/en.js'
import ja from '../../i18n/locales/ja.js'
import { errMsg, unwrapStrict } from '../panel-engine.js'

test('撤回删除申请按业务码拒绝，显示权限提示且不覆盖其他错误', () => {
  const action = '撤回删除申请'
  assert.match(read('../../business/engine.js'), /apiName === '撤回删除申请' \|\| isApprovalDecision\(apiName\) \? unwrapStrict\(response\)/)
  for (const view of ['PanelxList', 'PanelxForm']) {
    assert.ok(read(`../views/${view}.vue`).includes('approvalError(engine.errMsg(e), tt, action, e?.code)'))
  }
  const denied = { code: 403, message: '仅申请人本人或审批人可撤回该申请' }
  assert.throws(() => unwrapStrict(denied), e => {
    for (const translate of [key => key, key => en.biz[key], key => ja.biz[key]]) {
      const message = approvalError(errMsg(e), translate, action, e.code)
      assert.match(message, /没有权限|do not have permission|権限がありません/)
    }
    return true
  })
  assert.equal(approvalError('状态已变化', String, action, 400), '状态已变化')
  assert.equal(approvalError('原提示', String, '保存', 403), '原提示')
  assert.deepEqual(unwrapStrict({ code: 200, data: { status: '审批中' } }), { status: '审批中' })
})

const doc = { 编号: 'LXA-1', 单据状态: '审批中', 提交人: 'writer', 审批版本: '2026-12-17T10:11:12.123/1' }
const user = { account: 'writer', panelPerms: { RD_APPROVAL: 'view,add' } }
const panel = 'RD_APPROVAL'
test('历史提交账号大小写不一致仍认本人，不能跨账号、越权或在二审撤回', () => {
  const old = { ...doc, 提交人: 'Writer' }
  assert.ok(canWithdrawApproval(user, panel, old))
  assert.equal(canWithdrawApproval({ ...user, account: 'writer2' }, panel, old), false)
  assert.equal(canWithdrawApproval({ ...user, panelPerms: {} }, panel, old), false)
  assert.equal(canWithdrawApproval(user, panel, { ...old, 单据状态: '待二级审批' }), false)
})
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')

test('本轮提交人有新增或修改即可撤回，不要求审批权，自审用户和管理员仍只撤自己的', () => {
  for (const actor of [
    user, { account: 'writer', panelPerms: { RD_APPROVAL: 'modify' } },
    { ...user, selfAuditPanels: ['*'] }, { isAdmin: true, userName: 'writer' },
  ]) {
    assert.ok(canWithdrawApproval(actor, panel, doc))
    assert.equal(canWithdrawApproval(actor, panel, { ...doc, 提交人: 'other', 制单人: 'writer', 发起人账号: 'writer' }), false)
  }
  assert.equal(canWithdrawApproval({ ...user, panelPerms: { RD_APPROVAL: 'view,audit' } }, panel, doc), false)
  assert.equal(canWithdrawApproval({ ...user, supplierCode: 'S1' }, panel, doc), false)
  assert.equal(canWithdrawApproval({ isAdmin: true }, panel, { ...doc, 提交人: '' }), false)
  assert.equal(canWithdrawApproval(user, panel, { ...doc, 编号: '' }), false)
  assert.equal(canWithdrawApproval(user, panel, { ...doc, 审批版本: undefined }), false)
})

test('只允许首审中的普通送审，排除会签、已审批和其他在途操作', () => {
  for (const status of ['草稿', '修改中', '会签中', '待批准', '待二级审批', '已审核', '已归档', '已作废', '修改申请中', '删除申请中']) {
    assert.equal(canWithdrawApproval(user, panel, { ...doc, 单据状态: status }), false, status)
  }
  const admin = { ...user, isAdmin: true }
  assert.ok(canWithdrawApproval(admin, 'RD_CHANGE', { ...doc, 需会签: '否' }))
  assert.equal(canWithdrawApproval(admin, 'RD_CHANGE', { ...doc, 需会签: '是' }), false)
})

test('审批动作原样回传点击时的单号和版本，切单、切面板、重提或变更节点均阻止发出旧请求', () => {
  for (const action of ['审批通过', '审批驳回', '撤回审批']) assert.ok(isApprovalDecision(action))
  for (const action of ['提交审批', '弃审', '撤回会签', '保存']) assert.equal(isApprovalDecision(action), false)
  const row = { ...doc }
  const target = approvalTarget(panel, row)
  assert.deepEqual(approvalIdentity(target, panel, row), { 编号: doc.编号, 审批版本: doc.审批版本 })
  assert.throws(() => approvalIdentity(target, 'RD_PLAN', row), /单据状态已变化/)
  assert.throws(() => approvalIdentity(target, panel, { ...row, 编号: 'LXA-2' }), /单据状态已变化/)
  assert.throws(() => approvalIdentity(target, panel, { ...row, 单据状态: '待二级审批' }), /单据状态已变化/)
  row.审批版本 = '2026-12-17T10:11:12.127/1'
  assert.throws(() => approvalIdentity(target, panel, row), /单据状态已变化/)
  for (const legacy of [{ 单据编号: 'LXA-1' }, { 编号: 'LXA-1', 审批版本: '' }]) {
    assert.deepEqual(approvalIdentity(approvalTarget(panel, legacy), panel, legacy), { 编号: 'LXA-1' })
  }
})

test('纸面、普通工具栏和独立表单共用撤回并回读当前单，审批弹窗也核验版本', () => {
  const list = read('../views/PanelxList.vue')
  const form = read('../views/PanelxForm.vue')
  assert.equal(list.match(/data-action="withdraw-approval"/g)?.length, 2)
  assert.equal(form.match(/data-action="withdraw-approval"/g)?.length, 1)
  for (const source of [list, form]) assert.match(source, /if \(action === '撤回审批'\) return withdrawApproval\(\)/)
  for (const dialog of ['sampleL1', 'l2Pick', 'domApv', 'chgApv', 'apv']) {
    assert.ok(list.includes('...checkedApproval(' + dialog + 'Target.value)'), dialog)
  }
  assert.match(list, /target \? checkedApproval\(target\)/)
  assert.match(form, /approvalIdentity\(target, panelCode.value, form\)/)
  assert.match(read('../../business/engine.js'), /isApprovalDecision\(apiName\) \? unwrapStrict\(response\)/)
  const action = read('../views/useApprovalWithdrawal.js')
  assert.match(action, /if \(!confirmed\) return[\s\S]*?approvalIdentity\([\s\S]*?buttonName: '撤回审批'[\s\S]*?await refresh\(target.no\)/)
})

test('审批历史独立展示撤回，英日词条齐全，业务数据不送去翻译', () => {
  const history = read('../views/ApprovalHistoryDialog.vue')
  assert.match(history, /WITHDRAW: tt\('撤回审批'\)/)
  assert.match(history, /WITHDRAWN: tt\('已撤回'\)/)
  for (const { biz } of [en, ja]) {
    for (const key of ['撤回审批', '确认撤回', '已撤回', '已撤回审批，可继续修改单据',
      '确认撤回单据 {no} 的审批申请？撤回后可修改，修改后需重新送审。']) assert.ok(biz[key], key)
    for (const msg of ['仅本次提交人可以撤回审批', '仅首审通过前的审批中单据可撤回',
      '单据状态已变化，请刷新后重试', '本次提交记录异常，无法撤回审批']) {
      assert.ok(biz[msg])
      assert.equal(approvalError(msg, (key) => biz[key]), biz[msg])
    }
  }
  assert.equal(approvalError('单据 LXA-1', () => assert.fail()), '单据 LXA-1')
})
