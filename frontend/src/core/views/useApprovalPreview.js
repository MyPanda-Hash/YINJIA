import { computed, ref, shallowRef } from 'vue'
import { approvalStatusTree, filterApprovalPreview } from '../panel/docPreview.js'

const fieldKey = f => typeof f === 'string' ? f : f?.dataName || f?.code || f?.label

// 仅旧接口的本地分页需要转换，和 RdPreviewPage.completion 保持一致。
function legacyCompletion(state) {
  if (['已审核', '已归档', '已生效', '已完成'].includes(state)) return '已完成'
  if (['已作废', '已中止', '已终止', '金蝶已删除', '金蝶已作废'].includes(state)) return state
  return '未完成'
}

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
  const stateOf = row => preview.statusGroup === 'completion' ? legacyCompletion(row.单据状态) : row.单据状态
  const groups = scoped.map(row => ({ 单据状态: stateOf(row) }))
  const statusCounts = Object.fromEntries(approvalStatusTree(groups).map(n => [n.label, n.count]))
  const hits = preview.status ? scoped.filter(row => stateOf(row) === preview.status) : scoped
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
  const byCompletion = computed(() => props.panelCode === 'RD_INSP_PLAN')
  const legacy = shallowRef(null)
  let applied = blank()
  let base = {}
  let previewKey
  let sequence = 0

  const treeNodes = computed(() => {
    const counts = result.value.statusCounts
    if (byCompletion.value) {
      return ['未完成', '已完成', '全部'].map(label => ({
        key: label === '全部' ? '' : label, label, count: counts[label] || 0,
      }))
    }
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
        ...(byCompletion.value ? { statusGroup: 'completion' } : {}),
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
        // 已支持状态分页、尚不识别完成分组的旧服务会返回「草稿 / 已归档」等原始统计。
        const rawCounts = byCompletion.value && Object.keys(response?.statusCounts || {})
          .some(key => key !== '全部' && key !== '未完成' && legacyCompletion(key) !== key)
        if (rawCounts || !response?.statusCounts || !response?.scopeCounts) {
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
    status.value = byCompletion.value ? '未完成' : ''
    return search()
  }
  function open() {
    base = { ...props.baseQuery }
    // 预览跳转后保留已提交的条件和页码，仍按最新数据取数。
    // 出货检验计划约定每次打开默认未完成，主查询或目标单号变化也需重新开始。
    const key = byCompletion.value ? undefined : JSON.stringify([props.panelCode, base])
    if (key && key === previewKey) {
      draft.value = { ...applied, dateRange: [...applied.dateRange] }
      return load(pageNo.value)
    }
    previewKey = key
    draft.value = { ...blank(), keyword: base.keyword || '' }
    scope.value = 'auto'
    pageNo.value = 1
    pageSize.value = 20
    status.value = byCompletion.value ? '未完成' : ''
    legacy.value = null
    result.value = emptyResult()
    return search()
  }
  function close() {
    sequence++
    if (!props.panelCode) previewKey = undefined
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
