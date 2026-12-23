/** 工序始终按原始名称匹配，保留所有人的逐笔记录、顺序和本人撤回凭据。 */
export function reportsForSelection(rows, wo, pickedOp) {
  if (!wo) return rows
  const no = String(wo.工单号).trim()
  const line = Number(wo.工单行号)
  const op = String(pickedOp || '').trim()
  return rows.filter(row => String(row.工单号).trim() === no
    && Number(row.工单行号) === line
    && (!op || String(row.工序 || '').trim() === op))
}

/** 保留逐笔报工人和单号。同一工单不同明细行、不同工序和单位均不合并数量。 */
export function groupReports(rows) {
  const groups = new Map()
  for (const row of rows) {
    const wo = String(row.工单号 || '').trim()
    const line = Number(row.工单行号) || 0
    const key = JSON.stringify([wo, line])
    if (!groups.has(key)) groups.set(key, { key, wo, line, rows: [], totals: new Map() })
    const group = groups.get(key)
    group.rows.push(row)
    if (row.完工状态 !== 'Y') continue
    const op = String(row.工序 || '').trim()
    const unit = String(row.计量单位 || '').trim()
    const itemKey = JSON.stringify([op, unit])
    if (!group.totals.has(itemKey)) group.totals.set(itemKey, { key: itemKey, op, unit, qty: 0 })
    const item = group.totals.get(itemKey)
    item.qty = Math.round((item.qty + Number(row.报工数量 || 0)) * 10000) / 10000
  }
  return Array.from(groups.values(), group => ({ ...group, totals: [...group.totals.values()] }))
}
