import { parseWorkOrderCode } from '../../business/scanCode.js'
import { columnsOf, isFillableCell } from '../../core/qc/firstInspCols.js'
import { patrolRow, patrolValues } from '../../core/qc/moldStandards.js'

// 只有明确的工单码才将尾段按行号解释，产品标签尾段可能是批次或数量。
export function moldKeyword(raw) {
  const text = String(raw ?? '').trim()
  if (!text) return ''
  if (/^GD-[^#]+#\d+$/i.test(text)) return text
  const scan = parseWorkOrderCode(text.replace(/^[^@|]+[@|](?=GD-)/i, ''))
  if (/^GD-/i.test(scan.wo) && scan.line) return scan.wo + '#' + scan.line
  return scan.wo.split('#')[0].trim()
}

export function firstSamples(items) {
  return columnsOf(items).map(c => {
    const rows = items.filter(r => String(r.检验列 || r.检验项目 || '').trim() === c.key)
    const entries = rows.filter(r => r.行类型 === '样品' && isFillableCell(parseInt(r.样品序号, 10), c))
    return { ...c, standardRow:rows.find(r => r.行类型 === '标准'), entries }
  })
}

export function newPatrol(order, day, inspector) {
  return { 单据日期:day, detail:{ items:[patrolRow(order, 1, inspector, day)] } }
}

export function hasReading(row) {
  return patrolValues.some(key => String(row?.[key] ?? '').trim())
}
