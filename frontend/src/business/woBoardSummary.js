import { MAX_TOTAL_SCALE, sumColumn, sumKeepScale } from '../core/panel/sumTotals.js'

// 与 el-table 的 property 一致，使用行数据键。工单行号、紧迫度、打印次数等不属于生产数量。
const quantityKeys = new Set([
  '需求数量', '入库数量', '当前工序计划量', '当前工序完工量', '上道完工量',
  '当前工序可加工量', '当前工序待报量', '当前工序待流入量', '未交量',
  '7天需交付', '15天需交付', '大于15天需交付', '7天已排', '15天已排', '大于15天已排',
])

const numberFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: MAX_TOTAL_SCALE })
const quantityText = (value) => value == null ? '' : numberFormat.format(value)

export function scheduledQty(row) {
  return row.本线排产数量 ?? row.当前工序计划量
}

/** 只合计表内明细。列顺序、固定端和隐藏列以表格实际传入的 columns 为准。 */
export function boardSummary({ columns, data }, cell, totalLabel) {
  return columns.map(({ property, columnKey }) => {
    if (property === '加工单号') return totalLabel
    if (columnKey) {
      // 日期格与明细共用显示口径，原计划/报工分列相加。空值不占位，历史未报的 0 要保留。
      const cells = data.map(row => cell(row, columnKey))
      const plan = quantityText(sumColumn(cells, 'planText'))
      const actual = quantityText(sumColumn(cells, 'actualText'))
      return [plan, actual].filter(Boolean).join('/')
    }
    if (property === '本线排产数量') return quantityText(sumKeepScale(data.map(scheduledQty)))
    return quantityKeys.has(property) ? quantityText(sumColumn(data, property)) : ''
  })
}

/** 老接口缺「本线未完工量」才用计划减已报，不能用成品未交量代替。 */
export function lineUndone(line) {
  const value = line.本线未完工量
  if (value != null && value !== '') return Number(value) || 0
  const plan = Number(scheduledQty(line)) || 0
  const done = Number(line.本线已报完工量 ?? line.当前工序完工量) || 0
  return Math.max(plan - done, 0)
}

export function lineQty(line) {
  const value = line.本线排产数量
  return value == null || value === '' ? line.未交量 : value
}

/** 左栏勾选只影响跨车间统计，没选中任何生产线时概览全部车间。 */
export function workshopSummary(lines, picked) {
  const byName = new Map(lines.map(line => [String(line.生产线 || '').trim(), line]))
  const selected = picked.length ? picked.map(name => byName.get(name)).filter(Boolean) : lines
  return {
    plan: sumKeepScale(selected.map(lineQty)) ?? 0,
    done: sumKeepScale(selected.map(line => line.本线已报完工量 ?? line.当前工序完工量)) ?? 0,
    remaining: sumKeepScale(selected.map(lineUndone)) ?? 0,
    selected,
  }
}
