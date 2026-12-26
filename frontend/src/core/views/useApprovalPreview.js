import { computed, ref, shallowRef } from 'vue'
import { approvalStatusTree, filterApprovalPreview } from '../panel/docPreview.js'

const fieldKey = f => typeof f === 'string' ? f : f?.dataName || f?.code || f?.label

/** 研发预览统一用综合搜索，按面板保留日期和等级筛选。 */
export function previewSearchConfig(panelCode, fields) {
  const byName = new Map(fields.map(f => [fieldKey(f), f]))
  const dateField = panelCode === 'RD_APPROVAL' && byName.has('申请立项日期')
    ? '申请立项日期' : byName.has('单据日期') ? '单据日期' : ''
  const gradeOptions = (byName.get('项目等级')?.options || [])
    .map(o => typeof o === 'object' ? o?.value ?? o?.label : o)
    .filter(v => v != null && v !== '').map(String)
  return { dateField, gradeOptions }
}

// 旧服务不返回分类统计，按原查询分批取表头，再在本地按条件分页。
function legacyPage(rows, request, me, grade) {
  const { panelCode, preview, pageNo, pageSize, keyword } = request
  const opts = { ...preview, panelCode, keyword, grade, me, status: '' }
  const all = filterApprovalPreview(rows, { ...opts, scope: 'all' })
  const mine = filterApprovalPreview(all, { me, ownerKey: preview.ownerKey, scope: 'mine' })
  const scope = preview.scope === 'auto' ? (mine.length ? 'mine' : 'all') : preview.scope
  const scoped = scope === 'mine' ? mine : all
  const statusCounts = Object.fromEntries(approvalStatusTree(scoped).map(n => [n.label, n.count]))
  const hits = preview.status ? scoped.filter(row => row.单据状态 === preview.status) : scoped
  return {
    scope, statusCounts, scopeCounts: { 全部: all.length, 我的: mine.length },
    totalSize: hits.length, list: hits.slice((pageNo - 1) * pageSize, pageNo * pageSize),
  }
}

const emptyResult = () => ({ list: [], totalSize: 0, scopeCounts: { 全部: 0, 我的: 0 }, statusCounts: { 全部: 0 } })
const blank = () => ({ keyword: '', grade: '', dateRange: [] })

export function useApprovalPreview(props, onError) {
  const config = computed(() => previewSearchConfig(props.panelCode, props.fields || []))
  const result = shallowRef(emptyResult())
  const pageNo = ref(1)
  const pageSize = ref(20)
  const loading = ref(false)
  const draft = ref(blank())
  const scope = ref('auto')
  const status = ref('')
  const legacy = shallowRef(null)
  let applied = blank()
  let base = {}
  let sequence = 0

  const treeNodes = computed(() => {
    const counts = result.value.statusCounts
    const keys = new Set(Object.keys(counts).filter(key => key !== '全部' && counts[key] > 0))
    if (status.value) keys.add(status.value)
    // 只借用已有的业务顺序，数量直接读后端分组结果。
    return approvalStatusTree([...keys].map(单据状态 => ({ 单据状态 })))
      .map(node => ({ ...node, count: counts[node.label] || 0 }))
  })

  async function load(page = 1) {
    const id = ++sequence
    loading.value = true
    const panelCode = props.panelCode
    const { dateField } = config.value
    const request = {
      ...base, panelCode, pageNo: page, pageSize: pageSize.value, keyword: applied.keyword.trim(),
      advFilters: [...(base.advFilters || [])],
      preview: {
        scope: scope.value, status: status.value, ownerKey: props.ownerKey, dateField,
        dateFrom: applied.dateRange?.[0] || '', dateTo: applied.dateRange?.[1] || '',
      },
    }
    if (applied.grade) request.advFilters.push({ field: '项目等级', op: 'eq', value: applied.grade })
    try {
      let response
      if (!legacy.value) {
        response = await props.queryPreview(request)
        if (id !== sequence) return
        if (!response?.statusCounts || !response?.scopeCounts) {
          const headers = []
          for (let number = 1; ; number++) {
            const old = await props.queryPreview({ ...base, panelCode, pageNo: number, pageSize: 200 })
            if (id !== sequence) return
            for (const { detail, ...header } of old.list || []) headers.push(header)
            if (!old.list?.length || !(number * 200 < old.totalSize)) break
          }
          legacy.value = headers
        }
      }
      if (legacy.value) response = legacyPage(legacy.value, request, props.me, applied.grade)
      const last = Math.max(1, Math.ceil(response.totalSize / pageSize.value))
      if (page > last) return load(last)
      pageNo.value = page
      scope.value = response.scope
      result.value = response
    } catch (error) {
      if (id !== sequence) return
      result.value = emptyResult()
      pageNo.value = 1
      onError(error)
    } finally {
      if (id === sequence) loading.value = false
    }
  }

  // 翻页和切换状态使用已提交条件，输入框里尚未提交的内容不影响当前结果。
  function search() {
    applied = { ...draft.value, dateRange: [...(draft.value.dateRange || [])] }
    return load()
  }
  function resetFilter() {
    draft.value = blank()
    status.value = ''
    return search()
  }
  function open() {
    base = { ...props.baseQuery }
    draft.value = { ...blank(), keyword: base.keyword || '' }
    scope.value = 'auto'
    pageNo.value = 1
    pageSize.value = 20
    status.value = ''
    legacy.value = null
    result.value = emptyResult()
    return search()
  }
  function close() {
    sequence++
    loading.value = false
    legacy.value = null
    result.value = emptyResult()
  }
  function setScope(key) { scope.value = key; return load() }
  function pickTree(key) { status.value = key; return load() }
  function setSize(size) { pageNo.value = 1; pageSize.value = size; return load() }
  return {
    config, result, treeNodes, draft, scope, status, loading, legacy, pageNo, pageSize,
    open, close, search, resetFilter, setScope, pickTree, setSize, load,
  }
}
