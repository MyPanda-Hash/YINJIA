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
    请领上限: round4(r.请领上限 ?? r.总需求数量),
    待发: round4(r.待发数量),
    待审核: round4(r.待审核数量),
    净已领: round4(r.净已领数量),
    剩余: Math.max(0, round4(r.剩余数量)),
    半成品: !!r.是否半成品,
    请领: 0,
  }))
}

/** 普通请领只展示原计划余额。超出它才解释追加额度，实际提交仍以服务端剩余数量为准。 */
export function planRemaining(r) {
  return Math.max(0, Math.min(r.剩余, round4(r.总需求 - r.待发 - r.待审核 - r.净已领)))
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

const orderNo = q => String(q.woNo).trim().toUpperCase()
const orderKey = q => orderNo(q) + '#' + Number(q.line || 0)

/** 组装、混料分开排队。组装逐张打开用料表，只有混料可以直接批量生成。 */
export function appendWorkOrders(queue, targets) {
  const result = [...queue]
  for (const t of targets) {
    if (!result.some(q => orderNo(q) === orderNo(t) && (Number(q.line || 0) === Number(t.line || 0)
      || (!t.line && q.defaultLine)))) {
      result.push({ woNo: t.woNo, line: t.line })
    }
  }
  return result
}

/** 只扫单号时接口取第一条有效行。与带行号的扫码合并，保留已填写数量。 */
export function resolveMixLine(queue, target, basis) {
  const line = Number(basis.工单行号)
  const resolvedKey = orderKey({ woNo: target.woNo, line })
  const other = queue.find(q => q !== target && orderKey(q) === resolvedKey)
  const draft = target.mix ?? other?.mix
  if (!target.line) target.defaultLine = true
  target.line = line
  target.mix = { ...basis, 请领生产数量: draft && !draft.已开单 ? draft.请领生产数量 : basis.排产数量 }
  return other ? queue.filter(q => q !== other) : queue
}

/** 混料每行只开一张单，按成品数量整单展开配方。默认请领量由服务端取最新排产量。 */
export function mixQuantityError(mix) {
  if (!mix || mix.已开单) return ''
  const qty = mix.请领生产数量
  if (!Number.isFinite(qty) || qty < mix.排产数量) return '混料请领生产数量不能低于排产数量'
  if (qty !== mix.排产数量 && Number(qty.toFixed(mix.小数位数)) !== qty)
    return '混料请领生产数量不符合计量单位精度'
  return ''
}

export function mixRequestItem(q) {
  const { woNo, line, mix } = q
  if (q.loading || q.error || mixQuantityError(mix)) return null
  const item = { woNo, line, kind: '混料' }
  if (mix && !mix.已开单 && mix.请领生产数量 > mix.排产数量) {
    if (mix.请领生产数量 > mix.请领上限) return null
    item.请领生产数量 = mix.请领生产数量
  }
  return item
}

/** 混扫时先确认省略的行号，避免默认单先生成而吞掉同一行手填的追加数量。 */
export function pendingMixLines(queue) {
  const adjusted = new Set(queue.filter(q => q.mix?.请领生产数量 > q.mix?.排产数量).map(orderNo))
  return queue.filter(q => !q.line && adjusted.has(orderNo(q)))
}

/** 新扫的一批优先，批内按扫码顺序。重扫时复用已有条目，保留切换前暂存的数量。 */
export function prioritizeWorkOrders(queue, targets) {
  const existing = new Map(queue.map(q => [orderKey(q), q]))
  const result = new Map()
  for (const q of [...targets, ...queue]) {
    const key = orderKey(q)
    if (!result.has(key)) result.set(key, existing.get(key) || { woNo: q.woNo, line: q.line })
  }
  return [...result.values()]
}

/** 数量仅留在本页对应队列项，跳过、提交或停请时随该项移除。 */
export function saveSheetDraft(queue, sheet, rows) {
  if (!sheet?.申请版本) return
  const key = orderKey({ woNo: sheet.工单.工单号, line: sheet.工单.工单行号 })
  const target = queue.find(q => orderKey(q) === key)
  if (!target) return
  const quantities = rows.filter(r => !r.半成品 && r.请领)
    .map(r => [r.行序, r.编码, r.请领])
  target.draft = quantities.length ? { version: sheet.申请版本, quantities } : null
}

/** 只扫单号时由后端解析真实行号。合并同一行，按最新用料表核对版本后才还原数量。 */
export function resolveAssemblySheet(queue, sheet) {
  const resolved = { woNo: sheet.工单.工单号, line: Number(sheet.工单.工单行号) }
  const sameLine = q => orderKey(q) === orderKey(resolved)
  const draft = queue.find(q => sameLine(q) && q.draft)?.draft
  const rows = toSheetRows(sheet)
  const stale = !!draft && draft.version !== sheet.申请版本
  if (draft && !stale) {
    const amounts = new Map(draft.quantities.map(([idx, code, qty]) => [idx + '#' + code, qty]))
    for (const r of rows) {
      if (!r.半成品) r.请领 = amounts.get(r.行序 + '#' + r.编码) ?? 0
    }
  }
  return { queue: [resolved, ...queue.slice(1).filter(q => !sameLine(q))], rows, stale }
}
