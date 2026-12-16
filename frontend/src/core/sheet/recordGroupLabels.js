import { SAMPLE_SHEET_GROUPS } from './sampleCols.js'

const PREFIX = '父表头：'

/** 固定组由面板配置声明，自定义组取明细元数据。仅改显示名，不改用于合并表头的原组名。 */
export function editableGroups(metadata, detailFields = []) {
  const names = new Set((metadata?.editableRowLabels || []).filter((k) => k.startsWith(PREFIX)))
  for (const f of detailFields) {
    const title = String(f.colGroup ?? '').trim()
    if (title) names.add(PREFIX + title)
  }
  return Array.from(names, (key) => {
    const original = metadata?.rowLabels?.[key] || ''
    return { key, title: key.slice(PREFIX.length), original, name: original }
  })
}

export function changedGroups(groups) {
  return groups.filter((g) => g.name.trim() !== g.original).map((g) => ({ key: g.key, name: g.name.trim() }))
}

export function groupTitle(metadata, title, translate) {
  return metadata?.rowLabels?.[PREFIX + title] || (title ? translate(title) : '')
}

/** Excel 通用导出使用一行表头。保留全部列和原始数据键，分组名放在各自子列名前。 */
export function recordExportHeaders(panel, tables, fields, metadata, translate) {
  const names = new Map()
  if (panel === 'RD_FILTER_EFF') {
    for (const g of SAMPLE_SHEET_GROUPS) {
      for (const f of fields) {
        const key = f.dataName || f.code
        if (key.startsWith(g.prefix) || (g.name === '压力' && key.startsWith('流速（L/min)样品'))) names.set(key, g.label)
      }
    }
  }
  for (const table of tables || []) {
    // 矿化的四个表段共用相同数据键，分组名在明细的“指标”列中逐行取值。
    if (table.metric) continue
    let i = 0
    for (const group of table.subHeads || []) {
      for (const c of table.cols.slice(i, i + group.span)) names.set(c.key, group.label)
      i += group.span
    }
    for (const c of table.cols || []) if (c.group) names.set(c.key, c.group)
  }
  return fields.map((f) => {
    const key = f.dataName || f.code
    const group = names.get(key) || f.colGroup
    const name = f.displayName || key
    return group ? groupTitle(metadata, group, translate) + ' · ' + name : name
  })
}
