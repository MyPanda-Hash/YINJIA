import { carryProjectName, specDrift, specProjectName } from './specCarry.js'

const text = value => String(value ?? '').trim()

// 老计划可能删过项目、改过行序或频率。只认项目、要求、方法在两边都唯一的行，
// 不按序号、位置或“寿命”等关键词猜测。内部空白也参与匹配，避免误改手填内容。
export function planNameRepairs(specRows, planRows) {
  const sources = new Map()
  const targets = new Map()
  const key = (group, req, method) => JSON.stringify([group, text(req), text(method)])
  for (const spec of specRows) {
    const project = text(spec.检验项目)
    const group = project.split('·', 1)[0].trim()
    const k = key(group, spec.检验要求, spec.检验方法)
    const name = carryProjectName(specProjectName(project, spec.检验子项))
    // 连同未分子项的行一起判重，否则可能把同条件的整组项目错补成某个子项。
    sources.set(k, sources.has(k) ? null : name)
  }
  for (const row of planRows) {
    const project = text(row.控制项目)
    if (!project || !text(row.控制标准及要求) || !text(row.控制方法)) continue
    const k = key(project, row.控制标准及要求, row.控制方法)
    targets.set(k, targets.has(k) ? null : row)
  }
  const repairs = []
  for (const [k, row] of targets) {
    const name = sources.get(k)
    if (!row || !name || name === text(row.控制项目)) continue
    if (targets.has(key(name, row.控制标准及要求, row.控制方法))) continue
    repairs.push({ row, name })
  }
  return repairs
}

// 能补齐的名称单独提示，避免把同一个子项同时报成「规格书新增」和「规格书已删」。
// 模拟更名后仍有差异的行，继续走原有规格书变动提示。
export function planSpecReview(specRows, planRows) {
  const names = new Map(planNameRepairs(specRows, planRows).map(({ row, name }) => [row, name]))
  const compared = planRows.map(row => names.has(row) ? { ...row, 控制项目: names.get(row) } : row)
  return { ...specDrift(specRows, compared), repairable: names.size > 0 }
}

// 确认框打开后可能切单、编辑明细或换了规格书。仅应用预览过、重新核对后仍相同的整批更名。
export function applyReviewedNames(spec, payload, rows, reviewed) {
  if (!payload?.found || !spec.specNo || payload.单据编号 !== spec.specNo ||
      text(payload.产品编号) !== spec.code || !Array.isArray(payload.items)) return false
  const current = planNameRepairs(payload.items, rows)
  if (!current.length || current.length !== reviewed.length ||
      current.some(({ row, name }, i) => row !== reviewed[i].row || name !== reviewed[i].name)) return false
  for (const { row, name } of current) row.控制项目 = name
  return true
}
