/** 请领按工单行管理。整单计数来自服务端，不能用当前筛选结果或第一张申请推断。 */
export function requestStopped(row) {
  return row?.已停请 === true || ['待仓库处理', '领料完成', '已结案', '生产完工', '已完工', '完工'].includes(row?.请领状态)
}

export function canRequest(row) {
  return !!row && !row.异常 && row.请领状态 !== '未排产' && !requestStopped(row)
}

// 扫码只给工单号时，单行工单才能唯一匹配。
export function inRequestScope(row, target) {
  if (!row?.工单号 || !target?.woNo) return false
  return String(row.工单号).trim().toUpperCase() === String(target.woNo).trim().toUpperCase()
    && (Number(row.工单行号) === Number(target.line)
      || (Number(target.line) === 0 && Number(row.整单总行数) === 1))
}
