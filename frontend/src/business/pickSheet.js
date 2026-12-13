/** 组装申请只选择物料和数量。工单需求与申请占用由 /pickSheet 按工单行统一计算。 */
import { round4 } from './mobilePick.js'

export function toSheetRows(sheet) {
  const list = Array.isArray(sheet?.行) ? sheet.行 : []
  return list.map((r) => ({
    行序: Number(r.行序) || 0,
    编码: String(r.物料编码 ?? '').trim(),
    名称: String(r.物料名称 ?? '').trim(),
    规格: String(r.规格型号 ?? '').trim(),
    单位: String(r.计量单位 ?? '').trim(),
    单件用量: Number(r.单件用量) || 0,
    总需求: round4(r.总需求数量),
    待发: round4(r.待发数量),
    待审核: round4(r.待审核数量),
    净已领: round4(r.净已领数量),
    剩余: Math.max(0, round4(r.剩余数量)),
    半成品: !!r.是否半成品,
    请领: 0,
  }))
}

/** 清空或填 0 即跳过。超额或精度不符时整张申请不可提交，避免只提交部分已填写的物料。 */
export function sheetTotals(rows) {
  const overRows = []
  const invalidRows = []
  let chosen = 0
  for (const r of rows) {
    if (r.半成品 || r.请领 == null || r.请领 === '') continue
    const qty = Number(r.请领)
    if (!Number.isFinite(qty) || qty < 0 || round4(qty) !== qty) {
      invalidRows.push(r.行序)
    } else if (qty > 0) {
      chosen++
      if (qty > r.剩余) overRows.push(r.行序)
    }
  }
  return { chosen, overRows, invalidRows }
}

/** 按加载时的工单行、BOM 和申请版本提交，防止在已变更的用料表上重复申请。 */
export function buildGeneratePayload(rows, sheet) {
  const { chosen, overRows, invalidRows } = sheetTotals(rows)
  if (!chosen || overRows.length || invalidRows.length || !sheet?.申请版本) return null
  return {
    woNo: String(sheet.工单.工单号).trim(),
    line: Number(sheet.工单.工单行号),
    BOM单据编号: String(sheet.BOM?.单据编号 ?? ''),
    BOM版本号: String(sheet.BOM?.版本号 ?? ''),
    申请版本: sheet.申请版本,
    行: rows.filter((r) => !r.半成品 && Number(r.请领) > 0)
      .map((r) => ({ 物料编码: r.编码, 数量: Number(r.请领), 行序: r.行序 })),
  }
}

/** 组装、混料分开排队。组装逐张打开用料表，只有混料可以直接批量生成。 */
export function appendWorkOrders(queue, targets) {
  const result = [...queue]
  for (const t of targets) {
    if (!result.some((q) => q.woNo === t.woNo && q.line === t.line)) {
      result.push({ woNo: t.woNo, line: t.line })
    }
  }
  return result
}
