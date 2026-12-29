// 登录代次只用于隔离前端请求。身份和账套仍由服务器核验令牌，跨页消息不携带令牌。
export const SESSION_KEY = 'mes_login_generation'
export const PERMISSIONS_KEY = 'mes_permissions_changed'

export function newGeneration() {
  const words = new Uint32Array(4)
  globalThis.crypto.getRandomValues(words)
  return Array.from(words, n => n.toString(16).padStart(8, '0')).join('')
}

export function isCurrentSession(user) {
  return !!user?.token && user.token === localStorage.getItem('mes_token')
    && (user.sessionGeneration || '') === (localStorage.getItem(SESSION_KEY) || '')
}

export function sessionScope(user, apiBase) {
  const factory = user?.userInfo?.factory || user?.factory?.code
  const account = user?.account || user?.userInfo?.userName
  if (!isCurrentSession(user) || !factory || !account) return ''
  return JSON.stringify([apiBase, factory, account, user.sessionGeneration || 'legacy'])
}

// 请求返回、弹窗确认和错误处理都须核对。权限变更可以作废展示数据，但不应吞掉已提交写入的结果。
export function captureSession(user, withPermissions = true) {
  const token = user?.token
  const generation = user?.sessionGeneration
  const permissions = user?.permissionVersion
  return () => isCurrentSession(user) && user.token === token && user.sessionGeneration === generation
    && (!withPermissions || user.permissionVersion === permissions)
}

// 兼容从旧版登录页进入，没有登录代次的会话也要核对 token。
export function captureStoredLogin() {
  const token = localStorage.getItem('mes_token')
  const generation = localStorage.getItem(SESSION_KEY)
  return () => token === localStorage.getItem('mes_token') && generation === localStorage.getItem(SESSION_KEY)
}
