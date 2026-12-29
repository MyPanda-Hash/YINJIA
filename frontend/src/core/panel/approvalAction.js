import { sameAccount } from '../auth/accountIdentity.js'
import { canPanelDo } from '../auth/panelAccess.js'
import { docNoOf } from './docFocus.js'

// 只认本轮提交账号。制单人、纸面姓名、管理员身份和自审权都不能代替提交账号。
export function canWithdrawApproval(user, panel, doc) {
  if (!docNoOf(doc) || doc.单据状态 !== '审批中' || user?.supplierCode) return false
  // 前端热更新可能先于后端。旧服务未提供这个字段，也无法处理「撤回审批」。
  if (typeof doc.审批版本 !== 'string') return false
  if (panel === 'RD_CHANGE' && doc.需会签 === '是') return false
  const me = String(user?.userName || user?.account || '').trim()
  return sameAccount(me, String(doc.提交人 || '').trim())
    && (canPanelDo(user, panel, 'add') || canPanelDo(user, panel, 'modify'))
}

export function isApprovalDecision(action) {
  return ['审批通过', '审批驳回', '撤回审批'].includes(action)
}

// 打开确认框时冻结身份，防止确认期间切单或同号撤回重提。版本是服务端给的原串。
export function approvalTarget(panel, doc) {
  return { panel, no: docNoOf(doc), status: doc?.单据状态, version: doc?.审批版本 }
}

export function isCurrentApproval(target, panel, doc) {
  return !!target?.no && target.panel === panel && target.no === docNoOf(doc)
    && target.status === doc?.单据状态 && target.version === doc?.审批版本
}

export function approvalIdentity(target, panel, doc) {
  if (!isCurrentApproval(target, panel, doc)) throw new Error('单据状态已变化，请刷新后重试')
  return { 编号: target.no, ...(target.version ? { 审批版本: target.version } : {}) }
}

// 只翻译固定提示，勿将含有姓名、单号等业务信息的错误送入翻译字典。
export function approvalError(message, tt, action, code) {
  if (action === '撤回删除申请' && code === 403) return tt('你没有权限撤回此删除申请，请联系删除申请人或审批人。')
  return [
    '仅本次提交人可以撤回审批', '仅首审通过前的审批中单据可撤回',
    '单据状态已变化，请刷新后重试', '本次提交记录异常，无法撤回审批',
  ].includes(message) ? tt(message) : message
}
