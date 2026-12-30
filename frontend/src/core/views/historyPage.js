import { shallowRef, ref, watch } from 'vue'
import { unwrapStrict } from '../panel-engine.js'

// 只翻译系统生成的固定失败原因。意见、修改原因、业务校验信息可能含姓名或单号。
export function historyOpinion(row, tt) {
  if (row.result === 'FAILED' && ['没有操作权限', '业务校验未通过', '服务异常'].includes(row.opinion)) {
    return tt(row.opinion)
  }
  return row.opinion || '—'
}

function parsed(value, fallback) {
  try {
    return (typeof value === 'string' ? JSON.parse(value) : value) ?? fallback
  } catch {
    return fallback
  }
}

// 老版修改快照没有 action，和单次操作留痕分开渲染；申请人不一定是实际修改人。
export function historyRecord(row) {
  if (row.action) return row
  const changes = parsed(row.changes, [])
  return {
    ...row, snapshot: true,
    changes: Array.isArray(changes) ? changes : [],
    changeMeta: parsed(row.changeMeta, {}),
    createTime: row.createTime || row.rearchiveAt || row.approveAt || row.applyAt,
  }
}

// 审批旧接口返回升序数组，修改记录旧接口返回降序 records；新接口带 total 时不二次分页。
export function historyPage(response, pageNo, pageSize) {
  const payload = unwrapStrict(response)
  const array = Array.isArray(payload)
  const rows = array ? payload.slice().reverse() : payload?.records
  if (!Array.isArray(rows)) throw new TypeError('Invalid history response')
  const offset = (pageNo - 1) * pageSize
  const records = payload.total == null ? rows.slice(offset, offset + pageSize) : rows
  return { records: records.map(historyRecord), total: payload.total ?? rows.length, subject: payload.编号 }
}

export function useHistoryPage(props, fetchPage) {
  const records = shallowRef([])
  const page = ref(1)
  const size = ref(10)
  const total = ref(0)
  const loading = ref(false)
  const error = shallowRef(null)
  const subject = ref('')
  let seq = 0
  let allRows

  async function load(pageNo = 1, pageSize = size.value) {
    const id = ++seq
    loading.value = true
    error.value = null
    try {
      const response = allRows ?? await fetchPage({ pageNo, pageSize })
      if (id !== seq) return
      const result = historyPage(response, pageNo, pageSize)
      if (Array.isArray(unwrapStrict(response))) allRows = response
      const last = Math.max(1, Math.ceil(result.total / pageSize))
      if (pageNo > last) return load(last, pageSize)
      records.value = result.records
      total.value = result.total
      page.value = pageNo
      size.value = pageSize
      subject.value = result.subject || props.formNo
    } catch (e) {
      if (id === seq) error.value = e
    } finally {
      if (id === seq) loading.value = false
    }
  }

  watch(() => [props.modelValue, props.panelCode, props.formNo], () => {
    ++seq
    allRows = undefined
    records.value = []
    page.value = 1
    total.value = 0
    subject.value = props.formNo
    loading.value = false
    error.value = null
    if (props.modelValue && props.panelCode && (props.formNo || props.archive)) load()
  }, { immediate: true })
  return { records, page, size, total, loading, error, subject, load }
}
