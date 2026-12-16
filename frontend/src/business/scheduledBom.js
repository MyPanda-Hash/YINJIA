import { canDo, canViewPanel } from '../core/auth/panelAccess.js'

const panel = 'WO_BOM_SHEET'
export const canQueryScheduled = user => canViewPanel(user, panel) && canDo(user, panel, 'query')
export const canExportScheduled = user => canQueryScheduled(user) && canDo(user, panel, 'export')

export function scheduledFilters(query = {}) {
  return { 关键字: query.keyword || '', 生产线: query.line || '', 生产状态: query.status || '',
    生产车间: '', 开始日期: '', 结束日期: '' }
}

export const summaryFields = ['物料编码', '物料名称', '规格型号', '单位', '总计划用量', '来源工单行数']
const orderFields = ['工单号', '工单行号', '批次号', '产品编码', '产品名称', '排产数量']
const sourceFields = ['清单来源', '组装清单号', '组装版本', '组装行序', '混料清单号', '混料版本', '清单行序']
const otherFields = ['生产车间', '生产线', '预开工日', '生产状态', '行id']
// 同一工单行可能同时出现在多条用料和异常中。只投影工单字段，避免把子件规格当成成品规格。
export function scheduledOrders(payload) {
  const orders = new Map()
  function collect(row) {
    if (!orders.has(row.行id)) {
      const order = Object.fromEntries([...orderFields, ...otherFields].map(key => [key, row[key]]))
      orders.set(row.行id, { ...order, 明细: [], 异常: [] })
    }
    orders.get(row.行id)[row.异常原因 ? '异常' : '明细'].push(row)
  }
  for (const group of payload.汇总) group.明细.forEach(collect)
  payload.异常.forEach(collect)
  for (const order of orders.values()) {
    order.明细.sort((a, b) => (a.类别 !== b.类别 ? (a.类别 === '组装子件' ? -1 : 1)
      : (a.组装行序 ?? 0) - (b.组装行序 ?? 0) || a.清单行序 - b.清单行序))
  }
  return [...orders.values()].sort((a, b) => b.工单号.localeCompare(a.工单号) || a.工单行号 - b.工单行号)
}
export const detailFields = [...orderFields, '半成品编码', '半成品单耗', '单耗', '原单位',
  '行需求', '单位', '损耗量', ...sourceFields, ...otherFields]
export const issueFields = ['异常原因', '类别', ...orderFields, '半成品编码', '物料编码', '物料名称',
  '单耗', '原单位', ...sourceFields, ...otherFields]

const translatable = new Set(['清单来源', '类别', '生产状态', '异常原因'])
export function displayField(row, key, tt) {
  const value = row[key] ?? ''
  return translatable.has(key) && value ? tt(value) : value
}

// 三张工作表始终从同一份完整结果生成，数字保留为数值，编码、批号、版本保留原文。
export function scheduledWorkbook({ 汇总, 异常 }, xlsx, tt, selection = null) {
  const { utils } = xlsx
  const book = utils.book_new()
  function sheet(title, fields, rows) {
    const cells = [fields.map(key => tt(key)), ...rows.map(r => fields.map(key => displayField(r, key, tt)))]
    const ws = utils.aoa_to_sheet(cells)
    ws['!cols'] = fields.map(key => ({ wch: Math.max(18, tt(key).length + 4,
      ['物料名称', '产品名称', '规格型号', '异常原因'].includes(key) ? 40 : 22) }))
    ws['!autofilter'] = { ref: ws['!ref'] }
    utils.book_append_sheet(book, ws, tt(title))
  }
  if (selection) {
    const keys = new Set(selection.map(row => JSON.stringify([row.行id, row.工单号, row.工单行号])))
    const orders = scheduledOrders({ 汇总, 异常 }).filter(row =>
      keys.has(JSON.stringify([row.行id, row.工单号, row.工单行号])))
    if (!orders.length || orders.length !== keys.size) throw new Error(tt('所选工单已变化，请刷新后重选'))
    sheet('按工单查看', [...orderFields, ...otherFields], orders)
    sheet('BOM 明细', [...orderFields, '类别', '物料编码', '物料名称', '规格型号',
      ...detailFields.slice(orderFields.length)], orders.flatMap(row => row.明细))
    sheet('异常明细', issueFields, orders.flatMap(row => row.异常))
    return book
  }
  sheet('已排产汇总', ['类别', ...summaryFields], 汇总)
  sheet('来源明细', ['类别', '物料编码', '物料名称', '规格型号', ...detailFields], 汇总.flatMap(r => r.明细))
  sheet('异常明细', issueFields, 异常)
  return book
}
