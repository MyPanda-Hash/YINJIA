import { canPanelDo } from '../auth/panelAccess.js'

const sources = new Set(['RD_SAMPLE_EXT', 'RD_SAMPLE_ND'])
const actions = [
  { name: '生成产成品入库单', grant: 'samplein', target: 'FINISH_IN' },
  { name: '生成销售出库单', grant: 'sampleout', target: 'SALE_OUT' },
]

// 样品生单在源面板行下单独展示，仍参与该行的全选、清空和保存。
export function isSampleStockGrant(code) {
  return actions.some(a => a.grant === code)
}

export function sampleStockRoleActions(row) {
  if (!sources.has(row.panelCode)) return []
  return (row.actions || []).filter(([code]) => isSampleStockGrant(code))
}

export function sampleStockActions(user, panel) {
  if (!sources.has(panel) || !canPanelDo(user, panel, 'view')) return []
  return actions.filter(({ grant, target }) => canPanelDo(user, panel, grant)
    && canPanelDo(user, target, 'view') && canPanelDo(user, target, 'add'))
}

export function sampleStockReady(no, status, dirty) {
  return !!no?.trim() && !dirty && (status === '已审核' || status === '已归档')
}
