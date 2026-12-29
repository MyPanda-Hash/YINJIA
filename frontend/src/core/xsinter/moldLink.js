import { workshopMatches } from '../mold/workshopNo.js'
import { sinterRowsFromQuery } from '../mold/recipeSheet.js'

export const toleranceLibs = Object.freeze({
  炭棒外径公差: 'xsinter.od.tol',
  炭棒内径公差: 'xsinter.id.tol',
})
export const toleranceKeys = Object.keys(toleranceLibs)
export const toleranceName = lib => toleranceKeys.find(k => toleranceLibs[k] === lib)
const text = v => String(v ?? '').trim()
const same = (a, b) => text(a) && text(b) && (text(a) === text(b) || Number(a) === Number(b))
const moldKeys = { 模具出料口内径: '模具尺寸', 中心杆外径: '中心杆尺寸' }

// 不按单独的直径、型号去重。同一外径可对应不同内径、出料口或中心杆。
export function availableMolds(response) {
  return sinterRowsFromQuery(response).filter(r => text(r.炭棒外径) && text(r.炭棒内径))
}

export function workshopMolds(rows, workshop) {
  if (!text(workshop)) return []
  return rows.filter(row => workshopMatches(row.车间, workshop) ||
    text(row.车间).split('/').some(w => text(w) === text(workshop)))
}

export function matchMold(rows, head) {
  const pairs = rows.filter(r => same(r.炭棒外径, head.炭棒外径) && same(r.炭棒内径, head.炭棒内径))
  if (pairs.length === 1) return pairs[0]
  const exact = pairs.filter(r => Object.entries(moldKeys).every(([k, src]) => same(head[k], r[src])))
  return exact.length === 1 ? exact[0] : null
}

export function toleranceOptions(rows) {
  const choices = rows.filter(r => r.enabled !== false && Number(r.enabled) !== 0 && text(r.content))
  return choices.map(row => ({ value: text(row.content), isDefault: row.seq === 0 }))
}

export function toleranceDefault(options) {
  return options?.find(o => o.isDefault)?.value || ''
}

// 明确选择模具才整组换值。两库默认值分别优先，否则采用该套模具登记的公差。
export function moldPatch(row, libraries) {
  const patch = { 炭棒外径: text(row.炭棒外径), 炭棒内径: text(row.炭棒内径) }
  for (const [k, src] of Object.entries(moldKeys)) patch[k] = text(row[src])
  for (const k of toleranceKeys) patch[k] = toleranceDefault(libraries[k]) || text(row[k])
  return patch
}

// 切换车间只移除可确认来自上次联动的值，保留产品规格、历史/手输值。
// 两径恰好匹配一套时补空，不在多型号中默认挑第一行。
export function workshopPatch(head, rows, libraries, previous = {}, fromCalculator = false) {
  const patch = {}
  const paired = matchMold(rows, head)
  const next = paired ? moldPatch(paired, libraries) : {}
  for (const k of [...Object.keys(moldKeys), ...toleranceKeys]) {
    if (fromCalculator && k in moldKeys && text(head[k])) continue
    if (text(head[k]) && text(head[k]) !== previous[k]) continue
    const value = next[k] || toleranceDefault(libraries[k])
    if (text(head[k]) !== value) patch[k] = value
  }
  return patch
}
