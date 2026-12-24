import { finishRequestId } from './finishLabel.js'

// 提交成功但响应丢失时，本地还保留旧请求号。确认撤回后允许按原数量重新提交。
export function forgetWithdrawnReport(requestId, storage) {
  try {
    const store = storage ?? sessionStorage
    for (const key of Object.keys(store)) {
      if (key.startsWith('mes:report:') && store.getItem(key)?.toLowerCase() === requestId.toLowerCase())
        store.removeItem(key)
    }
  } catch { /* 浏览器禁用存储时仍按服务器撤回结果刷新 */ }
}

// 不落操作人姓名。每个账套、账号及本次业务内容独立计号，收到提交成功回执才释放。
// 使用会话存储跨路由和刷新保留，同一账号在另一标签页的独立报工不会被合并。
export function reportRetry(user, payload, storage = sessionStorage, makeId = finishRequestId) {
  const key = 'mes:report:' + JSON.stringify([
    user.factory?.code, user.account, payload.woNo, payload.工单行号, payload.工序,
    payload.数量, payload.批次号, payload.生产线,
    // 原工单报工键保持兼容。相同工单行和数量，另扫一批后必须独立取号。
    ...(payload.frameQr ? [payload.frameQr] : []),
  ])
  const requestId = storage.getItem(key) || makeId()
  storage.setItem(key, requestId)
  return { requestId, done() {
    if (storage.getItem(key) === requestId) storage.removeItem(key)
  } }
}
