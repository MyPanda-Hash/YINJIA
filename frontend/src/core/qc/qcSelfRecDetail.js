export const SELF_PURCHASE_PATH = '/panelx/list/QC_SELF_INSP'

/** 自制汇总与来料汇总共用跳转、权限检查和取消完成操作。 */
export const QC_SELF_REC_DETAIL_PANEL = 'QC_SELF_INSP_REC_DETAIL'
export const QC_SELF_REC_DETAIL_LINKS = Object.freeze({
  检验单号: 'QC_INSP',
  检验数据记录单号: 'QC_SELF_INSP_REC',
})

export function isSelfPurchaseSource(no) {
  return String(no ?? '').trim().startsWith('IJ-')
}

/** 自制报告随检验单建立。制程来源保留查阅、打印和原审批记录。 */
export function blockInspectionAction(panel, row, action, selfEntry = false) {
  if (panel === 'QC_INSP') {
    if (selfEntry && ['保存新增', '复制单据'].includes(action)) return true
    return (selfEntry || !!row?.自制采购) && action === '生成采购入库单'
  }
  if (panel !== 'QC_SELF_INSP_REC') return false
  if (['新增', '新建', '新增流程', '保存新增', '复制单据'].includes(action) || String(action).startsWith('选')) return true
  if (isSelfPurchaseSource(row?.来源单号)) return false
  return !['查询', '查找', '刷新', '打印', '打印预览', '导出', '导出报表', '审批情况', '修改记录', '退出'].includes(action)
}
