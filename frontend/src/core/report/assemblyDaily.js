import { addUnits, scale, scanWorkRows, units } from './workReportSummary.js'
import { normalizeDateRange } from './reportQuery.js'
import { dailyLayout } from './assemblyDailyLayout.js'

const clean = value => String(value ?? '').trim()
const compare = new Intl.Collator('zh-CN', { numeric: true }).compare
export const dailyFields = ['单据日期', '生产线', '工序', '工单号', '工单行号', '产品编码', '产品名称', '产品规格', '批次号', '报工人', '报工数量']
export const textFilters = ['工单号', '产品编码/名称', '批次号', '报工人']

export function emptyCriteria() {
  return { range: [], 生产线: [], 工序: [], ...Object.fromEntries(textFilters.map(key => [key, ''])) }
}

// 清空日报条件时保留运行时的权限范围，绝不修改列表本身的查询快照。
export function clearDailyScope(params) {
  const condition = Object.fromEntries(Object.entries(params.condition || {})
    .filter(([key]) => key.startsWith('_') && key !== '_fuzzy'))
  return { ...params, condition, keyword: '', advFilters: [] }
}

// 沿用列表的作废过滤和工厂权限。与 AsmInspEntry.isAsmOp 一致，按工序识别组装段。
// 每条记录保留原始 id；同一人同日同工单的多笔补报也分别列出。
export async function loadAssemblyRows(queryPage, params, filters = {}, cancelled = () => false) {
  const rows = []
  const query = { ...params, advFilters: [
    ...(params.advFilters || []), { field: '完工状态', op: 'eq', value: 'Y' },
  ] }
  const complete = await scanWorkRows(queryPage, query, filters, cancelled, row => {
    if (clean(row.完工状态) !== 'Y' || !/组装|装箱/.test(clean(row.工序))) return
    const date = clean(row.单据日期).slice(0, 10)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return
    const item = Object.fromEntries(dailyFields.map(field => [field, clean(row[field])]))
    const line = item.工单行号
    if (/^\d+$/.test(line) && Number.isSafeInteger(Number(line))) item.工单行号 = Number(line)
    rows.push({ ...item, id: row.id, 单据日期: date, 报工数量: units(row.报工数量) / scale })
  })
  if (!complete) return null
  return rows.sort((a, b) => b.单据日期.localeCompare(a.单据日期) || compare(a.生产线, b.生产线)
    || compare(a.工单号, b.工单号) || compare(a.工单行号, b.工单行号) || compare(a.id, b.id))
}

export function assemblyOptions(rows) {
  const distinct = field => [...new Set(rows.map(row => row[field]))]
  return { dates: distinct('单据日期').sort().reverse(), 生产线: distinct('生产线').sort(compare), 工序: distinct('工序').sort(compare) }
}

// 日期范围含首尾日。先跨页过滤，后按日、产线累计，数量沿用报工查询的六位精度。
export function assemblyReport(rows, criteria) {
  const [from, to] = normalizeDateRange(criteria.range)
  const terms = textFilters.map(field => [field, clean(criteria[field]).toLowerCase()]).filter(([, value]) => value)
  const days = new Map()
  let count = 0, sum = 0
  for (const row of rows) {
    const { 单据日期: date, 生产线: line } = row
    if (from && (date < from || date > to)) continue
    if (criteria.生产线.length && !criteria.生产线.includes(line)) continue
    if (criteria.工序.length && !criteria.工序.includes(row.工序)) continue
    if (!terms.every(([field, value]) => field === '产品编码/名称'
      ? [row.产品编码, row.产品名称].some(v => v.toLowerCase().includes(value))
      : row[field].toLowerCase().includes(value))) continue
    if (!days.has(date)) days.set(date, { date, count: 0, sum: 0, lines: new Map() })
    const day = days.get(date)
    if (!day.lines.has(line)) day.lines.set(line, { line, sum: 0, rows: [] })
    const group = day.lines.get(line)
    group.rows.push(row)
    const amount = units(row.报工数量)
    group.sum = addUnits(group.sum, amount)
    day.sum = addUnits(day.sum, amount)
    sum = addUnits(sum, amount)
    day.count++
    count++
  }
  const dates = [...days.keys()].sort()
  return {
    count, total: sum / scale, from: from || dates[0], to: to || dates.at(-1),
    days: [...days.values()].map(day => ({
      date: day.date, count: day.count, total: day.sum / scale,
      lines: [...day.lines.values()].map(group => ({
        line: group.line, count: group.rows.length, total: group.sum / scale, rows: group.rows,
      })),
    })),
  }
}

export function inheritedConditions(params, filters, tt) {
  const parts = []
  const display = v => v === '' ? tt('未填写') : String(v)
  for (const group of [params.condition || {}, filters]) {
    for (const [field, value] of Object.entries(group)) {
      if (field.startsWith('_') || value == null || String(value) === '' && !Array.isArray(value)) continue
      const values = Array.isArray(value) ? value : [value]
      if (values.length) parts.push(tt(field) + ' ' + values.map(display).join(', '))
    }
  }
  if (params.keyword) parts.push(tt('模糊搜索') + ' ' + params.keyword)
  const ops = { contains: tt('包含'), eq: '=', ne: '≠', gt: '>', ge: '≥', lt: '<', le: '≤', empty: tt('为空'), notEmpty: tt('不为空') }
  for (const { field, op, value } of params.advFilters || []) {
    parts.push([tt(field), ops[op] || op, value].join(' ').trim())
  }
  return parts.join(' · ')
}

// 页面、文件名、Excel 的筛选说明和汇总行使用同一个结果。
export function dailyView(report, criteria, inherited, factory, tt, options) {
  const { from, to, days, count, total } = report
  const period = from === to ? from : from + ' – ' + to
  const dateText = criteria.range.length ? period : [tt('全部日期'), period].filter(Boolean).join(' · ')
  const lines = [...new Set(days.flatMap(day => day.lines.map(group => group.line)))]
  const selected = criteria.生产线.length ? criteria.生产线 : lines
  const lineText = selected.map(line => line || tt('未填写')).join(', ') || tt('全部生产线')
  const conditions = [inherited && tt('报工记录') + ' · ' + inherited]
  for (const field of ['生产线', '工序', ...textFilters]) {
    const value = criteria[field]
    const label = Array.isArray(value) ? value.map(v => v || tt('未填写')).join(', ') : clean(value)
    if (label) conditions.push(tt(field) + ' ' + label)
  }
  const conditionText = conditions.filter(Boolean).join('  |  ') || tt('全部')
  const allDates = !criteria.range.length
  const layout = dailyLayout(report, dailyFields, allDates, tt, options)
  return {
    ...layout, title: tt('组装日报表'), factory, dateText, lineText,
    detailLayout: layout.byProduct ? dailyLayout(report, dailyFields, allDates, tt) : null,
    count, total, conditionText, from, to,
    note: tt('仅统计已完工的组装、装箱及合并工序，各工序分别计量。补报或弃审后请刷新。'),
  }
}
