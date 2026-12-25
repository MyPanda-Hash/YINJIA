// 维持原有「一个原料 + 一个替代料」对应一条档案的结构。范围说明只用于展示。
const codeOf = value => String(value ?? '').trim()
const keyOf = value => codeOf(value).toUpperCase()
// 与后台 SubstituteCatalog.productKey 同源。历史白名单仍以原编码显示。
const productKey = code => keyOf(code).replace(/(?:-TB)?(?:\*{1,2}|-)?TB$/, '').trim()

export function productCodes(value) {
  const values = Array.isArray(value) ? value : String(value ?? '').split(/[,，、;；\r\n]+/)
  const unique = new Map()
  for (const value of values) {
    const code = codeOf(value)
    if (code && !unique.has(keyOf(code))) unique.set(keyOf(code), code)
  }
  return [...unique.values()]
}

export function productScope(codes) {
  return { 可替代产品: '', 不可替代产品: productCodes(codes).join(',') }
}

export function scopeText(included, excluded, tt) {
  const allow = productCodes(included)
  const deny = productCodes(excluded)
  // 老规则可能有白名单。保留其原始语义，不能因查看、改备注或批量选料而扩大适用范围。
  if (allow.length) {
    const blocked = new Set(deny.map(productKey))
    const usable = allow.filter(code => !blocked.has(productKey(code)))
    return usable.length ? tt('仅限 {codes}（原规则）').replace('{codes}', usable.join('、')) : tt('无可用产品')
  }
  return deny.length ? tt('除 {codes} 以外的全部产品').replace('{codes}', deny.join('、')) : tt('全部产品')
}

/** 只排除同方向的重复组合。按不同原料维护的相同替代料仍可选择。 */
export function materialFilter(target, rows) {
  const original = keyOf(target.原物料编号)
  const blocked = new Set([original])
  for (const row of rows) {
    if (row !== target && keyOf(row.原物料编号) === original) blocked.add(keyOf(row.替代物料编号))
  }
  return code => {
    const key = keyOf(code)
    return !!key && !key.endsWith('TB') && !key.includes('**TB') && !blocked.has(key)
  }
}

/** 整批验证通过后才动活行。替换首条保留原 id，新增行使用与「新增数据」相同的默认值。 */
export function importSubstitutes({ rows, target, selected, scope, canAdd, blank }) {
  const index = rows.indexOf(target)
  if (index < 0) throw new Error('请重新选择明细行')
  if (!codeOf(target.原物料编号)) throw new Error('请先选择原物料')
  if (selected.length > 1 && !canAdd) throw new Error('没有新增权限')
  const selectable = materialFilter(target, rows)
  const seen = new Set()
  const patches = selected.map(item => {
    const code = codeOf(item.存货编码)
    if (!selectable(code) || seen.has(keyOf(code))) throw new Error('所选替代物料无效或已有相同规则')
    seen.add(keyOf(code))
    return {
      原物料编号: target.原物料编号, 原物料名: target.原物料名,
      替代物料编号: code, 替代物料名: item.存货名称,
      可替代产品: scope.可替代产品 ?? '', 不可替代产品: scope.不可替代产品 ?? '',
      是否启用替代规则: target.是否启用替代规则,
    }
  })
  if (!patches.length) return
  const extra = patches.slice(1).map(patch => Object.assign(blank(), patch))
  Object.assign(target, patches[0])
  if (extra.length) rows.splice(index + 1, 0, ...extra)
}
