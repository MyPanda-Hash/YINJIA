import { patrolPanel, patrolSubmission } from '../../core/qc/patrolDay.js'
import { canPanelDo } from '../../core/auth/panelAccess.js'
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

export function canSubmitPatrol(user, page, head) {
  const canWrite = code => canPanelDo(user, code, 'add') || canPanelDo(user, code, 'modify')
  return !!head?.单据编号 && head.单据状态 === '草稿' && canWrite(page) && canWrite(patrolPanel)
}

// 只提交核对过的整单版本。不要再追加录入行，也不要在提交前悄悄重取新版。
export function patrolSubmitBody(head) {
  const no = head.单据编号
  const action = patrolSubmission(patrolPanel, '提交审批', no)
  action.capture({编号:no, 巡线版本:head.巡线版本})
  return {panelCode:patrolPanel, buttonName:'提交审批', formData:{编号:no, ...action.fields(patrolPanel,no)}}
}
