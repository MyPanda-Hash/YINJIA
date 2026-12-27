// 产品信息表第 2、3 节独立审批。与纸面数据键对齐，忽略序号、行 id、占位行和其他章节。
const dimensions = ['整体外径', '整体内径', '整体长度', '炭棒外径', '炭棒内径', '炭棒长度']
const materials = ['物料编号', '物料名称', '尺寸规格', '数量']
const pick = (row, keys) => Object.fromEntries(keys.map(k => [k, String(row?.[k] ?? '')]))

// 产品信息表和产品进度查询共用同一套状态文案。未取到状态时不能误报待审批。
export function productBomStateLabel(state) {
  switch (state) {
    case 'PENDING': return '待审批'
    case 'APPROVED': return '已审批'
    case 'CHANGED': return '需重审'
    case 'DIRTY': return '未保存'
    case 'EMPTY': return '待填写'
    case 'STALE': return '需刷新'
    case 'LOADING': return '加载中…'
    default: return '加载失败'
  }
}

export function productBomSheet(docNo, head) {
  const rows = head?.detail?.items || []
  return {
    docNo,
    head: pick(head, dimensions),
    items: rows.map(row => pick(row, materials)).filter(row => Object.values(row).some(v => v.trim())),
  }
}

// 签名仅使用此单有效的专项审批人，不代填整单审核人，也不写入可编辑表头。
export function productBomSignature(docNo, state, status) {
  const name = String(status?.operator || '').trim()
  return docNo && state === 'APPROVED' && name ? { docNo, name } : null
}

export function canApproveProductBom(allowed, state) {
  return allowed && ['PENDING', 'CHANGED'].includes(state)
}

// 旧后端没有返回签认版本，不显示弃审入口。原审批人身份由服务端按登录账号核对。
export function canRevokeProductBom(allowed, state, status) {
  return allowed && state === 'APPROVED' && status?.canRevoke === true
    && typeof status.approvalId === 'string' && status.approvalId.length > 0
}
