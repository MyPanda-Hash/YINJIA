import { allocateScannedFirst, issueParts, makeBatchRows, reallocate, round4 } from '../../business/mobilePick.js'
import { matchPickRows, parseBarcode } from '../../business/scanPick.js'
import { requestMaterialCode, validQuantity } from './otherPickRequest.js'

// 按申请明细匹配，码上的批号只决定推荐顺序，箱量不能替代仓库的实发数量。
export function locateIssueLine(lines, raw) {
  const code = requestMaterialCode(raw)
  if (!code) return null
  const line = lines.find(item => item.物料编码.toUpperCase() === code.toUpperCase() && item.待发数量 > 0)
  return line ? { line, batch: parseBarcode(raw).batch } : null
}

// 查询中途可能有其他仓管发料。只有明确返回零条时才能跳过提示，不能把失效的结果当成无人申请。
export function scanMatches(result, raw) {
  const list = result?.列表
  if (!Array.isArray(list) || !Number.isSafeInteger(result.总数) || result.总数 < list.length ||
      (result.总数 > 0 && !list.length)) return null
  const matches = []
  for (const doc of list) {
    if (!doc?.id || doc.版本 == null || !Array.isArray(doc.明细)) return null
    const hit = locateIssueLine(doc.明细, raw)
    if (!hit) return null
    matches.push({ doc, line: hit.line })
  }
  return matches
}

export function pendingLines(doc) {
  return doc.明细.filter(line => line.待发数量 > 0).length
}

// 只有全部发完才自动回到直接扫码。缺少有效回执时保留申请及重试标识，不能当作直接出库。
export function issueReceipt(request, result) {
  const updated = result?.申请
  if (!result?.出库单号 || updated?.id !== request.id || !updated?.版本 ||
      !Array.isArray(updated.明细) || !updated.明细.length) return null
  return { no: result.出库单号, remaining: pendingLines(updated) ? updated : null }
}

export function issueQuantityError(line, quantity) {
  if (!validQuantity(quantity)) return '请输入大于零的数量，最多保留四位小数。'
  if (Number(quantity) > Number(line.待发数量)) return '本轮数量不能超过待发数量'
  return ''
}

const batchKey = (warehouseCode, lot) => JSON.stringify([warehouseCode, lot])

// 重新编辑时库存可能已同步。按仓库编码和批号恢复原分配，不能用库存行号或新扫码批号覆盖它。
export function issueSelection(stock, warehouses, code, batch, previous) {
  const saved = previous?.parts || []
  const firstLot = previous ? previous.firstLot || '' : batch
  const matches = matchPickRows(stock, { code, batch: firstLot })
  const rows = makeBatchRows(matches, firstLot).filter(r => r.warehouseCode)
  const selection = { rows, manual: !rows.length, warehouse: '', lot: batch, checked: null }
  if (!saved.length) return selection

  const amounts = new Map(saved.map(p => [batchKey(p.仓库编码, p.批号), p.数量]))
  const quantities = rows.map(r => amounts.get(batchKey(r.warehouseCode, r.lot)) || 0)
  const missing = quantities.filter(q => q > 0).length !== saved.length
  const single = saved[0]
  if (saved.length === 1 && (previous.manual || missing) && warehouses.some(w => w.仓库编码 === single.仓库编码)) {
    return { ...selection, manual: true, warehouse: single.仓库编码, lot: single.批号 }
  }
  // 多个原批次未全部匹配时必须明确重选，避免把缺失批次的数量无声转移到其他仓库。
  if (missing || previous.manual) return { ...selection, checked: [], missing: true }
  return { ...selection, checked: quantities.map(q => q > 0), quantities }
}

export function allocateSelection(rows, need, checked, savedQuantities) {
  if (!checked) return allocateScannedFirst(rows, need)
  const marked = rows.map((row, i) => ({ ...row, checked: !!checked[i] }))
  if (savedQuantities) {
    return { rows: marked.map((r, i) => ({ ...r, qty: savedQuantities[i] })), shortage: 0 }
  }
  return reallocate(marked, need, { firstLot: rows.find(r => r.scanned)?.lot })
}

// 【上线前改写】见 docs/development/上线前必验-库存批次追溯.md。
// 现存量不足只提示。issueParts 将确认后的差额追加到选定批次，提交前合并同仓同批。
export function issueAllocation(line, quantity, rows, manual) {
  if (issueQuantityError(line, quantity)) return null
  const parts = issueParts(manual ? [] : rows, Number(quantity), manual)
  if (!parts?.length || parts.some(p => !p.仓库编码)) return null
  const merged = new Map()
  for (const part of parts) {
    const lot = manual ? manual.批号.trim() : part.批号
    const key = batchKey(part.仓库编码, lot)
    const current = merged.get(key)
    if (current) current.数量 = round4(current.数量 + part.数量)
    else merged.set(key, { ...part, 批号: lot })
  }
  return {
    quantity: Number(quantity), parts: [...merged.values()], manual: !!manual,
    firstLot: manual ? '' : rows.find(r => r.scanned && r.checked)?.lot || '',
  }
}

export function issueDraft(doc, staged) {
  if (!doc?.id || doc.版本 == null || doc.版本 === '') return null
  const items = []
  for (const line of doc.明细) {
    const draft = staged[line.id]
    if (!draft) continue
    const sum = round4(draft.parts.reduce((n, part) => n + part.数量, 0))
    if (sum !== draft.quantity || issueQuantityError(line, sum)) return null
    for (const { 数量, 仓库编码, 批号 } of draft.parts) {
      if (!仓库编码 || !validQuantity(数量)) return null
      items.push({ 明细id: line.id, 数量, 仓库编码, 批号 })
    }
  }
  return items.length ? { id: doc.id, 版本: doc.版本, 明细: items } : null
}
