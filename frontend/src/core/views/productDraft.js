// 以服务端分配的账号为准。编辑人是显示姓名，可能重名，也会被纸面自动填写。
export function productDraftBlocked(panel, row, account) {
  if (panel !== 'RD_PROD_INFO' || !['草稿', '修改中'].includes(row?.单据状态)) return false
  const owner = String(row.__draftOwner ?? '').trim()
  return !owner || owner.toLowerCase() !== String(account ?? '').trim().toLowerCase()
}

export function canReuseDraft(panel, row, account) {
  if (panel !== 'RD_PROD_INFO') return true
  return row?.单据状态 === '草稿' && !!row.编号 && !productDraftBlocked(panel, row, account)
}

export const productDraftErrors = [
  '产品信息表草稿仅允许本人编辑',
  '产品信息表状态已变化，请保留当前填写内容',
  '产品信息表单据不存在或已作废',
]
