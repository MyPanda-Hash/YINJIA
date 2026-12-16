const text = v => String(v ?? '').trim()

/** 组装清单一行一个子件。按单据编号归并版本，绝不按相同子件编码去重。 */
export function assemblyVersions(data) {
  const versions = new Map()
  for (const row of data?.明细 || []) {
    const doc = text(row.单据编号)
    if (!doc || !text(row.子件编码)) continue
    if (!versions.has(doc)) versions.set(doc, {
      doc, version: text(row.版本号), name: '', primary: false, items: [],
    })
    const entry = versions.get(doc)
    entry.primary ||= text(row.默认BOM) === '是'
    entry.name ||= text(row.产品名称)
    entry.items.push({
      序号: String(entry.items.length + 1),
      物料编号: text(row.子件编码),
      物料名称: text(row.子件名称),
      尺寸规格: text(row.子件规格),
      数量: text(row.标准用量),
    })
  }
  return [...versions.values()]
}

export function automaticVersion(versions) {
  if (versions.length === 1) return versions[0]
  const defaults = versions.filter(v => v.primary)
  return defaults.length === 1 ? defaults[0] : null
}

// 序号与 id 并非用户录入的内容。空白预置行可直接覆盖，内容相同则保留现有行的主键。
const fields = ['物料编号', '物料名称', '尺寸规格', '数量']
export function assemblyPatch(head, version, fallbackName) {
  const current = head?.detail?.items || []
  const next = version?.items || []
  const name = text(version?.name) || text(fallbackName)
  const changeName = !!name && text(head.产品名称) !== name
  const changeRows = !!next.length && (current.length !== next.length ||
    next.some((row, i) => fields.some(key => text(row[key]) !== text(current[i][key]))))
  const replaceName = changeName && !!text(head.产品名称)
  const replaceRows = changeRows && current.some(row => fields.some(key => text(row[key])))
  return {
    name: changeName ? name : null, items: changeRows ? next : null,
    confirm: replaceName || replaceRows,
  }
}
