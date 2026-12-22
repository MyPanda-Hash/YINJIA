// 产品信息表第 2、3 节独立审批。与纸面数据键对齐，忽略序号、行 id、占位行和其他章节。
const dimensions = ['整体外径', '整体内径', '整体长度', '炭棒外径', '炭棒内径', '炭棒长度']
const materials = ['物料编号', '物料名称', '尺寸规格', '数量']
const pick = (row, keys) => Object.fromEntries(keys.map(k => [k, String(row?.[k] ?? '')]))

export function productBomSheet(docNo, head) {
  const rows = head?.detail?.items || []
  return {
    docNo,
    head: pick(head, dimensions),
    items: rows.map(row => pick(row, materials)).filter(row => Object.values(row).some(v => v.trim())),
  }
}

export function canApproveProductBom(allowed, state) {
  return allowed && ['PENDING', 'CHANGED'].includes(state)
}
