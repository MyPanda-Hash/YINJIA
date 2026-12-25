// 空白纸面不进入查询结果，不给临时单据分配编号。
export const isRdEditPanel = code => code === 'RD_APPROVAL' || code === 'RD_PROD_INFO'
export const isDraftState = status => status === '草稿' || status === '修改中'
export const editConflict = '编辑权已失效或单据已更新，请保留当前填写内容'

export function localRdDraft(today, tabs = []) {
  return {
    编号: '', 单据编号: '', 单据日期: today, 单据状态: '草稿',
    detail: Object.fromEntries(['items', ...tabs.map(tab => tab.key)].map(key => [key, []])),
  }
}

export function editTarget(panelCode, row) {
  const docNo = String(row?.编号 || row?.单据编号 || '').trim()
  if (!isRdEditPanel(panelCode) || !docNo || !isDraftState(row?.单据状态)) return null
  return { panelCode, docNo, revision: row.__editRevision, status: row.单据状态 }
}

export function ownsEdit(target, lock) {
  return !!(target && lock?.leaseId && lock.panelCode === target.panelCode && lock.docNo === target.docNo
    && Number.isSafeInteger(target.revision) && lock.revision === target.revision && lock.status === target.status)
}

// 只保留业务输入。附件、签名、立项编号和原单明细主键不能随冲突副本提交。
export function copyRdInputs(row, blank, attachmentKeys) {
  const copy = { ...row, ...blank }
  for (const key of ['id', 'saved', '__editRevision', '创建时间', '更新时间', '发起人账号', '申请立项人',
    '文档编号', '审核', '批准', '审批人', '二级审核人', '审核人', '审核时间', '申请立项日期',
    '审核人（一级审批人）', '审核人（二级审批人）', '一级审核人', '批准签字', '批准日期',
    '对接人', '项目责任人', '责任人确认', '确认收到时间', '项目等级', ...attachmentKeys]) delete copy[key]
  for (const [key, rows] of Object.entries(row.detail || {})) {
    if (!Array.isArray(rows)) continue
    copy.detail[key] = rows.map(item => {
      const line = { ...item }
      for (const name of ['id', '行id', '单据编号', '编号', '_id', '__id', '__no', ...attachmentKeys]) delete line[name]
      return line
    })
  }
  return copy
}
