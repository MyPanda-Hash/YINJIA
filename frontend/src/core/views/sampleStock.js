import { canPanelDo } from '../auth/panelAccess.js'

const sources = new Set(['RD_SAMPLE_EXT', 'RD_SAMPLE_ND'])
const actions = [
  { name: '生成产成品入库单', grant: 'samplein', target: 'FINISH_IN' },
  { name: '生成销售出库单', grant: 'sampleout', target: 'SALE_OUT' },
]

// 生单按方向共用，申请单的可见范围和原有权限存储仍按面板独立。
export function isSampleStockGrant(code) {
  return actions.some(a => a.grant === code)
}

export function sampleStockRoleActions(row) {
  if (!sources.has(row.panelCode)) return []
  return (row.actions || []).filter(([code]) => isSampleStockGrant(code))
}

// 筛选仅控制显示位置，授权始终覆盖全部可见来源。旧授权不一致时保留原值，等待明确选择。
export function sharedSampleGrants(rows) {
  const samples = rows.filter(r => r.sampleActions?.length)
  return actions.flatMap(({ grant }) => {
    const supported = samples.filter(r => r.sampleActions.some(([code]) => code === grant))
    if (!supported.length) return []
    const visible = supported.filter(r => r.permsSet.has('view'))
    const count = visible.filter(r => r.permsSet.has(grant)).length
    return [{
      code: grant, label: supported[0].sampleActions.find(([code]) => code === grant)[1],
      disabled: !visible.length, checked: count > 0 && count === visible.length,
      mixed: count > 0 && count < visible.length,
      set(value) {
        for (const row of supported) {
          if (value && row.permsSet.has('view')) row.permsSet.add(grant)
          else row.permsSet.delete(grant)
        }
      },
    }]
  })
}

export function sampleStockActions(user, panel) {
  if (!sources.has(panel) || !canPanelDo(user, panel, 'view')) return []
  return actions.filter(({ grant, target }) => canPanelDo(user, panel, grant)
    && canPanelDo(user, target, 'view') && canPanelDo(user, target, 'add'))
}

export function sampleStockReady(no, status, dirty) {
  return !!no?.trim() && !dirty && (status === '已审核' || status === '已归档')
}
