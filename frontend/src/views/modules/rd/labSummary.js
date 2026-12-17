import { presetRange } from '../../../core/dashboard/dateRange.js'

/** 实验室汇总使用本地日历，快捷区间与看板一致。 */
export function rangeOf(kind, now) {
  if (kind === 'all') return []
  const { from, to } = presetRange(kind, now)
  return [from, to]
}

/** 只给服务端已经判定的单据状态上色。 */
export function statusTag(status) {
  if (['已审核', '已归档'].includes(status)) return 'success'
  if (status === '审批中') return 'warning'
  if (['已作废', '已中止'].includes(status)) return 'info'
  return 'primary'
}

/** 按人勾选对应一组单据，按单勾选直接取原单；未勾选时导出当前查询结果。 */
export function selectedApplications(tab, picked, docs) {
  if (!picked.length) return docs
  return tab === 'applicant' ? picked.flatMap((r) => r.单据明细 || []) : picked
}
