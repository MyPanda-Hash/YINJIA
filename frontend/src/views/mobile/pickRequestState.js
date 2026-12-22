/** 请领按工单行管理。整单计数来自服务端，不能用当前筛选结果或第一张申请推断。 */
export function requestStopped(row) {
  return row?.已停请 === true || ['待仓库处理', '领料完成', '已结案'].includes(row?.请领状态)
}

export function canRequest(row) {
  return !!row && !row.异常 && row.请领状态 !== '未排产' && !requestStopped(row)
}

export function canStopOrder(row) {
  return row?.请领可变更 === true && canRequest(row)
    && Number(row.整单可停请行数) > 1
    && Number(row.整单总行数) === Number(row.整单可停请行数) + Number(row.整单已停请行数)
}

export function requestChange(row, whole = false) {
  const woNo = String(row?.工单号 ?? '').trim()
  const line = Number(row?.工单行号)
  if (!woNo || !Number.isInteger(line) || line <= 0 || !row.请领版本 || row.请领可变更 !== true) return null
  if (whole && !canStopOrder(row)) return null
  return { woNo, line, 停止: !requestStopped(row), 整单: whole, 请领版本: row.请领版本 }
}

/** 队列使用扫码值。没扫行号时只有整单操作或单行工单能确定范围。 */
export function inRequestScope(row, target, whole = false) {
  if (!row?.工单号 || !target?.woNo) return false
  return String(row.工单号).trim().toUpperCase() === String(target.woNo).trim().toUpperCase()
    && (whole || Number(row.工单行号) === Number(target.line)
      || (Number(target.line) === 0 && Number(row.整单总行数) === 1))
}
