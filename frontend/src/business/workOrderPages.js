// 结案由后端 PlangClose 按工单行判定，完工、未排产等生产状态不能代替它。
const isClosed = row => row.结案 === 'Y'

export function workOrderPageRows(rows, closedOnly) {
  return rows.filter(row => isClosed(row) === closedOnly)
}

// 看板、检验明细和桌面仍使用原入口。优先定位行，只有单号时保留仍有在办行的原页。
// 仅处理路由传来的目标，用户在本页手动查找时始终留在本页。
export function targetsClosedOrder(rows, { focus, keyword }) {
  if (focus) return rows.some(row => String(row.行id) === focus && isClosed(row))
  if (!keyword) return false
  const matches = rows.filter(row => String(row.工单号).trim() === keyword)
  return matches.length > 0 && matches.every(isClosed)
}
