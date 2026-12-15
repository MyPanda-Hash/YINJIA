import { finishRequestId } from './finishLabel.js'

// 不落操作人姓名。每个账套、账号及本次业务内容独立计号，收到提交成功回执才释放。
// 使用会话存储跨路由和刷新保留，同一账号在另一标签页的独立报工不会被合并。
export function reportRetry(user, payload, storage = sessionStorage, makeId = finishRequestId) {
  const key = 'mes:report:' + JSON.stringify([
    user.factory?.code, user.account, payload.woNo, payload.工单行号, payload.工序,
    payload.数量, payload.批次号, payload.生产线,
  ])
  const requestId = storage.getItem(key) || makeId()
  storage.setItem(key, requestId)
  return { requestId, done() {
    if (storage.getItem(key) === requestId) storage.removeItem(key)
  } }
}
