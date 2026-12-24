import { parseWorkOrderCode } from '../../business/scanCode.js'

// 先看完整码。框标里的纯数字物料编码不能被通用工单解析器当成占位符丢弃。
export function reportScan(raw) {
  const text = String(raw ?? '').trim()
  if (!text) return null
  // 旧工单码可附领料种类、轮次单号。其余含竖线的码必须经框标核验，不能只取第一段报工。
  if (text.includes('|') && !/^(?:\d{1,3}\|)?[^|]+\|\d+(?:\|[AM](?:\|[^|]+)?)?$/.test(text)) {
    return { frameQr: text }
  }
  const code = parseWorkOrderCode(text)
  return code.ok ? { woNo: code.wo, line: code.line } : null
}

// 只有服务端核实的关联才能用于报工。连续报工、刷新、撤回后还须命中原行。
export function reportSelection(target, data) {
  const woNo = String(data.工单?.工单号 ?? '').trim()
  const line = Number(data.工单?.工单行号) || 0
  if (!woNo || (target.line > 0 && Number(target.line) !== line)) return null
  const frameQr = target.frameQr
  if (!frameQr) return { woNo, line }
  const { 碳棒批次, 配料批次号, 框标码 } = data
  if ((target.woNo && target.woNo !== woNo) || line <= 0 || !碳棒批次 || !配料批次号
      || frameQr !== 框标码 || 框标码 !== String(data.工单.物料编码 || '').trim() + '|' + 碳棒批次) return null
  return { woNo, line, frameQr, 碳棒批次, 配料批次号 }
}

export function needsBatchChange(selection, row) {
  return (selection?.碳棒批次 || '') !== (row?.碳棒批次 || '')
}
