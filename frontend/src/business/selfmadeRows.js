/** 当前筛选可能只显示单据的一部分。整单作废必须用服务端返回的有效明细数判断。 */
export function deletionTargets(rows) {
  const counts = new Map()
  const ids = new Set()
  for (const row of rows) {
    const id = Number(row.明细id)
    if (!row.单据编号 || !Number.isSafeInteger(id) || id <= 0 || ids.has(id)
      || !Number.isInteger(row.单据行数) || row.单据行数 < 1) return []
    ids.add(id)
    counts.set(row.单据编号, (counts.get(row.单据编号) || 0) + 1)
  }
  return rows.map(({ 单据编号, 明细id, 材料名, 主批次, 子批次, 单据行数 }) => ({
    单据编号, 明细id: Number(明细id), 材料名, 主批次, 子批次, 单据行数,
    作废整单: counts.get(单据编号) === 单据行数,
  }))
}

/** 删除后保留已存子批次的序号，避免重新打开时把原来的第 3 批变成第 2 批。 */
export function numberSubBatches(rows, batch) {
  const base = String(batch || '').trim()
  let last = Math.max(0, ...rows.map((r) => r.id ? Number(r.序号) || 0 : 0))
  for (const row of rows) {
    const seq = (row.id && Number(row.序号)) || ++last
    row.序号 = String(seq)
    row.子批次 = base ? `${base}-${seq}` : row.序号
  }
}
