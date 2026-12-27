import { computed, onScopeDispose, shallowRef, toRaw, watch } from 'vue'
import { addUnits, scale, scanWorkRows, units } from './workReportSummary.js'
import { filterReportRows, sortReportRows } from './reportColumnSettings.js'

// 跨页快照保留原始行，表格勾选可能返回 Vue 代理。只匹配同一批对象，刷新后不沿用旧勾选。
export function checkedWorkRows(page, checked) {
  const selected = new Set(checked.map(toRaw))
  return page.filter(row => row && !row._placeholder && selected.has(toRaw(row)))
}

// 普通翻页仍由服务端完成。首次打开表头筛选时才拉取本次查询的完整结果，
// 保证多选候选、排序、页数和数量合计以同一批数据计算。重新查询/刷新时废弃旧快照。
export function useWorkReportRows(queryPage, pageRows, pager, panelCode) {
  const snapshot = shallowRef(null)
  const all = shallowRef(null)
  const rows = computed(() => all.value ?? pageRows.value)
  let request = 0

  function reset() {
    request++
    snapshot.value = null
    all.value = null
  }
  watch(panelCode, reset)
  onScopeDispose(reset)

  async function fetchAll(params, id) {
    const result = []
    const complete = await scanWorkRows(queryPage, params, {}, () => request !== id, row => result.push(row))
    return complete ? result : null
  }

  async function prepare() {
    if (!snapshot.value) return false
    if (all.value) return true
    const id = ++request
    const result = await fetchAll(snapshot.value, id)
    if (request !== id || !result) return false
    all.value = result
    return true
  }

  async function load(params, filtered) {
    const id = ++request
    const batch = filtered ? await fetchAll(params, id) : null
    const result = filtered ? { list: batch, totalSize: batch?.length } : await queryPage(params)
    if (request !== id) return null
    all.value = batch
    snapshot.value = params
    return result
  }

  // 即使从未打开过表头筛选，「全部当前结果」也必须跨页。导出不替换页面行对象或勾选状态。
  async function exportRows(columns) {
    if (!snapshot.value) throw new Error('Missing report query')
    if (all.value) return columns.sortedRows.value
    const id = request
    const result = await fetchAll(snapshot.value, id)
    if (!result || id !== request) return null
    return sortReportRows(filterReportRows(result, columns.headerFilters), columns.sort)
  }

  function paginate(columns, total) {
    const sorted = columns.sortedRows
    const count = computed(() => all.value ? sorted.value.length : total.value)
    const quantity = computed(() => all.value
      ? sorted.value.reduce((sum, row) => addUnits(sum, units(row.报工数量)), 0) / scale
      : null)
    const page = computed(() => {
      if (!all.value) return sorted.value
      const start = (pager.pageNo - 1) * pager.pageSize
      return sorted.value.slice(start, start + pager.pageSize)
    })
    const filtered = computed(() => Object.values(columns.headerFilters).some(values => values?.length))
    watch(() => JSON.stringify(Object.entries(columns.headerFilters).filter(([, values]) => values.length)), () => {
      if (all.value) pager.pageNo = 1
    }, { flush: 'sync' })
    return { page, count, quantity, filtered }
  }

  return { snapshot, all, rows, prepare, load, paginate, exportRows }
}
