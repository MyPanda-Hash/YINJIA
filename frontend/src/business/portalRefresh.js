// 广播的只有变化类型和登录范围。每个窗口仍以自己的当前权限重新读取。
const signal = 'mes_portal_changed'
const listeners = new Set()
const approvals = new Set([
  '提交审批', '审批通过', '审批驳回', '撤回审批', '弃审', '申请删除', '申请修改',
  '删除审批通过', '删除审批驳回', '撤回删除申请', '修改审批通过', '修改审批驳回',
  '撤回修改申请', '会签通过', '会签驳回', '产品开发',
])
let currentScope = () => ''

export function affectsPortal(action, response) {
  return response?.code === 200 && (approvals.has(action)
    || (action === '提交' && response.data?.单据状态 === '审批中'))
}

export function subscribePortalRefresh(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function publish(reason) {
  // 刷新失败由展示组件处理，不得把已经提交的操作误报成失败。
  for (const receive of listeners) {
    try { Promise.resolve(receive(reason)).catch(() => {}) } catch {}
  }
}

export function installPortalRefresh(scope) {
  currentScope = scope
  function onStorage(event) {
    if (event.key !== signal || !event.newValue) return
    try {
      const change = JSON.parse(event.newValue)
      if (change.scope && change.scope === scope() && ['message', 'approval'].includes(change.reason)) {
        publish(change.reason)
      }
    } catch { /* 无效通知由前台定时核对兜底 */ }
  }
  window.addEventListener('storage', onStorage)
  return () => {
    window.removeEventListener('storage', onStorage)
    if (currentScope === scope) currentScope = () => ''
  }
}

export function notifyPortalRefresh(reason = 'approval') {
  publish(reason)
  try {
    const scope = currentScope()
    if (!scope) return
    localStorage.setItem(signal, JSON.stringify({ scope, reason, id: Math.random() }))
    localStorage.removeItem(signal)
  } catch { /* 禁用本地存储时仅更新当前窗口 */ }
}
