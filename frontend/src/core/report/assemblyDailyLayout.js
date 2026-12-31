import { addUnits, scale, units } from './workReportSummary.js'

const collator = new Intl.Collator('zh-CN', { numeric: true })
const productColumns = {
  date: ['单据日期', '产品编码', '产品名称', '产品规格', '工序'],
  line: ['产品编码', '产品名称', '产品规格', '工序', '日期范围'],
  product: ['产品编码', '产品名称', '产品规格', '工序', '日期范围'],
}

export function orderChoices(tt) {
  return { date: tt('按日期排列'), line: tt('按产线排列'), product: tt('按产品编码排列') }
}

// 比较器只负责显示顺序。分组用原始字符串，保留 001 与 1 的差异；没有编码的记录逐笔保留。
function groupsBy(rows, field) {
  const groups = new Map()
  for (const row of rows) {
    const name = row[field]
    const key = field === '产品编码' && !name ? row : name
    if (!groups.has(key)) groups.set(key, { name, rows: [], sum: 0 })
    const group = groups.get(key)
    group.rows.push(row)
    group.sum = addUnits(group.sum, units(row.报工数量))
  }
  return [...groups.values()].sort((a, b) =>
    Number(!a.name) - Number(!b.name) || collator.compare(a.name, b.name))
    .map(({ name, rows, sum }) => ({ name, rows, count: rows.length, total: sum / scale }))
}

function productEntry(group, columns, display) {
  const values = columns.map(field => {
    if (field === '日期范围') {
      const dates = group.rows.map(row => row.单据日期).sort()
      return dates[0] === dates.at(-1) ? dates[0] : dates[0] + ' – ' + dates.at(-1)
    }
    // 同一编码可能有不同规格或来源产线，不能用第一笔代替整组。
    return [...new Set(group.rows.map(row => display(row[field])))].join(', ')
  })
  return { kind: 'product', rows: group.rows, values: [...values, group.count, group.total] }
}

// 排列只作用于已筛选的报工，保留原始 days 顺序，供“最近有数据的单日”和逐笔导出使用。
export function dailyLayout(report, detailFields, allDates, tt, { order = 'date', byProduct = false } = {}) {
  const display = value => value === '' ? tt('未填写') : value
  const columns = productColumns[order]
  const fields = byProduct ? [...columns, '记录数', '报工数量'] : detailFields
  const entries = []
  function subtotal(kind, label, group) {
    entries.push({ kind, label, count: group.count, total: group.total })
  }
  function appendRows(rows) {
    if (byProduct) {
      for (const product of groupsBy(rows, '产品编码')) {
        for (const process of groupsBy(product.rows, '工序')) {
          entries.push(productEntry(process, columns, display))
        }
      }
    } else {
      for (const row of rows) entries.push({
        kind: 'detail', id: row.id, values: detailFields.map(field => display(row[field])),
      })
    }
  }
  function appendLine(name, group) {
    appendRows(group.rows)
    subtotal('line', display(name) + ' · ' + tt('生产线小计'), group)
  }

  const { days, count, from, to } = report
  if (order === 'date') {
    for (const day of days) {
      for (const group of day.lines) appendLine(group.line, group)
      subtotal('day', day.date + ' · ' + tt('当日合计'), day)
    }
  } else {
    const rows = days.flatMap(day => day.lines.flatMap(group => group.rows))
    if (order === 'line') {
      for (const group of groupsBy(rows, '生产线')) appendLine(group.name, group)
    } else if (byProduct) {
      appendRows(rows)
    } else {
      for (const group of groupsBy(rows, '产品编码')) {
        appendRows(group.rows)
        subtotal('code', display(group.name) + ' · ' + tt('产品编码小计'), group)
      }
    }
    if (count && from === to) subtotal('day', from + ' · ' + tt('当日合计'), report)
  }
  if (count && (from !== to || allDates)) subtotal('range', tt('查询范围合计'), report)

  const layoutText = orderChoices(tt)[order] + ' · ' + (byProduct ? tt('按产品编码汇总') : tt('逐笔明细'))
  const scopeText = byProduct ? {
    date: tt('按日期、产线、产品编码和工序汇总'),
    line: tt('所选期间内按产线、产品编码和工序汇总'),
    product: tt('所选期间内按产品编码和工序跨产线汇总'),
  }[order] : ''
  const summaryCount = byProduct ? entries.filter(entry => entry.kind === 'product').length : 0
  return { order, byProduct, fields: fields.map(key => tt(key)), entries, layoutText, scopeText, summaryCount }
}
