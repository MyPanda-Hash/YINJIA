import { filterReportRows } from './reportColumnSettings.js'

// 现役报工数量来自 scjl.sl。与 QueryService.reportQuantitySums 一样，每笔先保留六位小数。
export const scale = 1e6
export function units(value) {
  const amount = Number(value ?? 0)
  const n = Math.sign(amount) * Math.round(Math.abs(amount) * scale)
  if (!Number.isSafeInteger(n)) throw new Error('Invalid report quantity')
  return n
}

const clean = value => String(value ?? '').trim()
const byName = new Intl.Collator('zh-CN', { numeric: true }).compare

export function addUnits(a, b) {
  const result = a + b
  if (!Number.isSafeInteger(result)) throw new Error('Invalid report quantity')
  return result
}

/** 明细筛选、汇总和日报共用相同的跨页校验。完成校验前不发布结果。 */
export async function scanWorkRows(queryPage, params, filters, cancelled, visit) {
  const seen = new Set()
  const pageSize = 1000
  let expected, expectedSum, sum = 0
  for (let pageNo = 1; ; pageNo++) {
    const { list, totalSize, sums } = await queryPage({ ...params, pageNo, pageSize })
    if (cancelled()) return null
    if (pageNo === 1) expected = Number(totalSize)
    if (sums?.报工数量 != null) {
      const pageSum = units(sums.报工数量)
      expectedSum ??= pageSum
      if (expectedSum !== pageSum) throw new Error('Report total changed')
    }
    if (!Number.isSafeInteger(expected) || expected !== Number(totalSize)
        || list.length !== Math.min(pageSize, expected - seen.size)) {
      throw new Error('Incomplete report page')
    }
    for (const row of list) {
      if (row.id == null || seen.has(row.id)) throw new Error('Unstable report pagination')
      seen.add(row.id)
      sum = addUnits(sum, units(row.报工数量))
    }
    for (const row of filterReportRows(list, filters)) visit(row)
    if (seen.size === expected) {
      if (expectedSum != null && expectedSum !== sum) throw new Error('Report total changed')
      return true
    }
  }
}

/** 与报工记录共用权限、查询条件和表头筛选。每次只保留一页明细，分组跨页累计。 */
export async function loadWorkSummary(queryPage, params, filters = {}, cancelled = () => false) {
  const groups = new Map()
  let count = 0
  const complete = await scanWorkRows(queryPage, params, filters, cancelled, row => {
    const date = clean(row.单据日期).slice(0, 10)
    const product = clean(row.产品编码)
    const person = clean(row.报工人)
    const key = JSON.stringify([date, product])
    // 同日同产品同人只记一行，工单、工序、批次均不拆组。
    if (!groups.has(key)) groups.set(key, { key, date, product, people: new Map() })
    const { people } = groups.get(key)
    people.set(person, addUnits(people.get(person) ?? 0, units(row.报工数量)))
    count++
  })
  if (!complete) return null
  // 先合计个人，再从个人合计推导当天产品总量，最后汇总整个查询范围。
  let filteredSum = 0
  const rows = Array.from(groups.values(), ({ key, date, product, people }) => {
    const total = [...people.values()].reduce(addUnits, 0)
    filteredSum = addUnits(filteredSum, total)
    return {
      key, date, product, total: total / scale,
      people: Array.from(people, ([name, qty]) => ({ name, qty: qty / scale }))
        .sort((a, b) => Number(!a.name) - Number(!b.name) || byName(a.name, b.name)),
    }
  })
  rows.sort((a, b) => b.date.localeCompare(a.date) || byName(a.product, b.product))
  return { rows, count, total: filteredSum / scale }
}
