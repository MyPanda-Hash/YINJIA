export const patrolPanel = 'QC_LINE_PATROL'

// 每次动作独享回执。保存后列表会重读，不能用刷新出来的新版本替换操作人刚核对过的版本。
export function patrolSubmission(panel, action, no) {
  if (panel !== patrolPanel || !['提交审批', '审核'].includes(action)) return null
  let version
  return {
    capture(saved) {
      if (saved?.编号 === no) version = saved.巡线版本
    },
    fields(currentPanel, currentNo) {
      if (!no || currentPanel !== panel || currentNo !== no || !version)
        throw new Error('巡线单已更新，请刷新并核对全部记录后重新提交')
      return { 巡线版本: version }
    },
  }
}
