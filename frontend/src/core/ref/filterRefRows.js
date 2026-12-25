// 在展平及关键字搜索后、弹窗分页前筛选。大量候选编码只建一次索引，不逐行扫描候选数组。
export function filterRefRows(rows, filter) {
  const tests = Object.entries(filter).map(([key, value]) => {
    const values = new Set((Array.isArray(value) ? value : [value]).map(String))
    return row => values.has(String(row[key]))
  })
  return tests.length ? rows.filter(row => tests.every(test => test(row))) : rows
}
