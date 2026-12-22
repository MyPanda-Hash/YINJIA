import { filterReportRows } from './reportColumnSettings.js'

// 现役报工数量来自 scjl.sl。与 QueryService.reportQuantitySums 一样，每笔先保留六位小数。
const scale = 1e6
function units(value) {
  const amount = Number(value ?? 0)
  const n = Math.sign(amount) * Math.round(Math.abs(amount) * scale)
  if (!Number.isSafeInteger(n)) throw new Error('Invalid report quantity')
  return n
}

const clean = value => String(value ?? '').trim()

/** 与报工记录共用权限、查询条件和表头筛选。每次只保留一页明细，分组跨页累计。 */
export async function loadWorkSummary(queryPage, params, filters = {}, cancelled = () => false) {
  const groups = new Map()
  const seen = new Set()
  const pageSize = 1000
  let expected, sum = 0, filteredSum = 0, count = 0
  for (let pageNo = 1; ; pageNo++) {
    const { list, totalSize, sums } = await queryPage({ ...params, pageNo, pageSize })
    if (cancelled()) return null
    if (pageNo === 1) expected = Number(totalSize)
    if (!Number.isSafeInteger(expected) || expected !== Number(totalSize)
        || list.length !== Math.min(pageSize, expected - seen.size)) {
      throw new Error('Incomplete report page')
    }
    for (const row of list) {
      if (row.id == null || seen.has(row.id)) throw new Error('Unstable report pagination')
      seen.add(row.id)
      sum += units(row.报工数量)
    }
    for (const row of filterReportRows(list, filters)) {
      const date = clean(row.单据日期).slice(0, 10)
      const product = clean(row.产品编码)
      const person = clean(row.报工人)
      const key = JSON.stringify([date, product])
      if (!groups.has(key)) groups.set(key, { key, date, product, people: new Map(), total: 0 })
      const group = groups.get(key)
      const qty = units(row.报工数量)
      group.people.set(person, (group.people.get(person) ?? 0) + qty)
      group.total += qty
      filteredSum += qty
      count++
    }
    if (seen.size === expected) {
      if (!Number.isSafeInteger(sum) || (sums?.报工数量 != null && units(sums.报工数量) !== sum)) {
        throw new Error('Report total changed')
      }
      break
    }
  }
  const rows = [...groups.values()]
    .sort((a, b) => b.date.localeCompare(a.date) || a.product.localeCompare(b.product, 'zh-CN', { numeric: true }))
    .map(({ key, date, product, people, total }) => ({
      key, date, product, total: total / scale,
      people: Array.from(people, ([name, qty]) => ({ name, qty: qty / scale })),
    }))
  return { rows, count, total: filteredSum / scale }
}
