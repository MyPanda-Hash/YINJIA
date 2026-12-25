import { canDo, canViewPanel } from '../core/auth/panelAccess.js'
import { filterReportRows } from '../core/report/reportColumnSettings.js'

const panel = 'WO_BOM_SHEET'
export const canQueryScheduled = user => canViewPanel(user, panel) && canDo(user, panel, 'query')
export const canExportScheduled = user => canQueryScheduled(user) && canDo(user, panel, 'export')

export function scheduledFilters(query = {}) {
  return { 关键字: query.keyword || '', 生产线: query.line || '', 生产状态: query.status || '',
    生产车间: '', 开始日期: '', 结束日期: '' }
}

// 表头和关键字一起决定表格数据，行数、全选和导出均以这些工单行为准。
export function filterBomOrders(orders, keyword, selectedLines) {
  const rows = filterReportRows(orders, { 生产线: selectedLines })
  const q = keyword.trim().toLowerCase()
  return q ? rows.filter(row => [row.工单号, row.批次号, row.产品编码, row.产品名称]
    .some(value => String(value ?? '').toLowerCase().includes(q))) : rows
}

const orderFields = ['工单号', '工单行号', '批次号', '产品编码', '产品名称', '排产数量']
const sourceFields = ['清单来源', '组装清单号', '组装版本', '组装行序', '混料清单号', '混料版本', '清单行序']
const otherFields = ['生产车间', '生产线', '预开工日', '生产状态', '行id']
const materialFields = ['物料编码', '物料名称', '规格型号', '单耗', '原单位', '行需求', '单位']

// 页面和 Excel 以同一类别拆表。导出额外保留版本、来源行序，便于从混料追溯到组装清单。
export const materialTables = [
  {
    kind: '组装子件',
    columns: [...materialFields, '损耗量', '清单来源', '组装清单号'],
    trace: ['组装版本', '清单行序'],
  },
  {
    kind: '混料原料',
    columns: [...materialFields, '半成品编码', '半成品单耗', '混料清单号'],
    trace: ['混料版本', '清单行序', '清单来源', '组装清单号', '组装版本', '组装行序'],
  },
]

// 同一工单行可能同时出现在多条用料和异常中。只投影工单字段，避免把子件规格当成成品规格。
export function scheduledOrders(payload) {
  const orders = new Map()
  function collect(row) {
    if (!orders.has(row.行id)) {
      const order = Object.fromEntries([...orderFields, ...otherFields].map(key => [key, row[key]]))
      const 明细 = Object.fromEntries(materialTables.map(({ kind }) => [kind, []]))
      orders.set(row.行id, { ...order, 明细, 异常: [] })
    }
    const order = orders.get(row.行id)
    if (row.异常原因) order.异常.push(row)
    else order.明细[row.类别].push(row)
  }
  for (const group of payload.汇总) group.明细.forEach(collect)
  payload.异常.forEach(collect)
  for (const order of orders.values()) {
    for (const rows of Object.values(order.明细)) {
      rows.sort((a, b) => (a.组装行序 ?? 0) - (b.组装行序 ?? 0) || a.清单行序 - b.清单行序)
    }
  }
  return [...orders.values()].sort((a, b) => b.工单号.localeCompare(a.工单号) || a.工单行号 - b.工单行号)
}
export const issueFields = ['异常原因', '类别', ...orderFields, '半成品编码', '物料编码', '物料名称',
  '单耗', '原单位', ...sourceFields, ...otherFields]

const translatable = new Set(['清单来源', '类别', '生产状态', '异常原因'])
export function displayField(row, key, tt) {
  const value = row[key] ?? ''
  return translatable.has(key) && value ? tt(value) : value
}

// 服务端以 BOM 原编码返回；无结存记录返回 0，未取得库存不能显示为零。
export function stockLabel(stock, row) {
  const code = String(row.物料编码 || row.半成品编码 || '').trim()
  const entry = stock[code]
  if (entry?.当前库存 == null) return '—'
  return [entry.当前库存, entry.库存单位].join(' ').trim()
}

// 各工作表始终从同一份完整结果生成，数字保留为数值，编码、批号、版本保留原文。
export function scheduledWorkbook(payload, xlsx, tt, selection = []) {
  const identity = row => JSON.stringify([row.行id, row.工单号, row.工单行号])
  const keys = new Set(selection.map(identity))
  const orders = scheduledOrders(payload).filter(row => keys.has(identity(row)))
  if (!orders.length || orders.length !== keys.size) throw new Error(tt('所选工单已变化，请刷新后重选'))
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
  sheet('按工单查看', [...orderFields, ...otherFields], orders)
  for (const { kind, columns, trace } of materialTables) {
    sheet(kind, [...orderFields, ...columns, ...trace, ...otherFields], orders.flatMap(row => row.明细[kind]))
  }
  sheet('异常明细', issueFields, orders.flatMap(row => row.异常))
  return book
}
