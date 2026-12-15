// 显示文案与传给引擎的按钮动作分离，其他单据继续走原审批流程。
export function actionCaption(panel, action) {
  return panel === 'WO_REPORT' && action === '提交审批' ? '提交报工' : action
}
