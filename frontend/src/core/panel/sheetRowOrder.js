// 只有显式声明首列 seq 的明细表使用持久化顺序。旧单缺行号时保留原相对顺序。
export function orderedSheetRows(table, rows) {
  const first = table.cols?.[0]
  if (first?.seq !== true) return rows
  const order = row => Number(row[first.key]) || Number.MAX_SAFE_INTEGER
  return [...rows].sort((a, b) => order(a) - order(b))
}

export function numberSheetRows(table, ordered, row, after) {
  const at = after ? ordered.indexOf(after) : -1
  if (row) ordered.splice(at < 0 ? ordered.length : at + 1, 0, row)
  ordered.forEach((item, i) => { item[table.cols[0].key] = i + 1 })
}
