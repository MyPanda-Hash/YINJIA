import { reactive } from 'vue'

/** 明细表头单列包含、多列取交集。 */
export function useColumnFilters() {
  const filters = reactive({
    text: {},
    open: null,
    toggle(prop) {
      filters.open = filters.open === prop ? null : prop
      filters.text[prop] ??= ''
    },
    clear(prop) {
      delete filters.text[prop]
      filters.open = null
    },
    has(prop) {
      return !!filters.text[prop]?.trim()
    },
    apply(rows, columns) {
      let result = rows
      for (const { prop } of columns) {
        if (!filters.has(prop)) continue
        const keyword = filters.text[prop].toLowerCase()
        result = result.filter(row => String(row[prop] ?? '').toLowerCase().includes(keyword))
      }
      return result
    },
  })
  return filters
}
