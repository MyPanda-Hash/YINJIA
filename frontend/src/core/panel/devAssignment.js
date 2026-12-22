// 顺序与 DevTaskService.DEV_PANELS 一致。X 烧结与烧结工艺清单共用同一项分工。
const files = [
  { panel: 'RD_SPEC_DOC', label: '规格书' },
  { panel: 'RD_MOLD_PROC', label: '烧结工艺清单', account: 'liulei' },
  { panel: 'RD_ASM_PROC', label: '组装工艺清单', account: 'chaishanyin' },
  { panel: 'RD_INSP_PLAN', label: '出货检验计划表', account: 'cxy' },
]

/** 以账号提交，已有分工优先。每次打开弹窗都重新取值，避免带入上次未提交的选择。 */
export function devAssignmentRows(assigns, supervisor) {
  return files.map(({ panel, label, account }) => ({
    panel, label, owner: assigns?.[panel] || account || supervisor || '',
  }))
}
