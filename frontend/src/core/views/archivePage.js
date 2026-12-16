export const ARCH_SIZE_OPTS = [10, 20, 50, 100, 200, 500]

// 纯表格主档案始终提供分页。占位行保留供点击新增，不计入条数和页码。
export function archivePage(rows, requested, size, gridOnly) {
  const data = rows.filter(row => !row._placeholder)
  const total = data.length
  const page = Math.max(1, Math.min(requested, Math.ceil(total / size)))
  const offset = (page - 1) * size
  return {
    total, page, offset,
    visible: gridOnly || total > ARCH_SIZE_OPTS[0],
    rows: total <= size ? rows : data.slice(offset, offset + size),
  }
}
