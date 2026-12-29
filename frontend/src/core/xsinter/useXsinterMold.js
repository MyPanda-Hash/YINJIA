import { computed, reactive, ref, watch } from 'vue'
import request from '@/core/request'
import {
  availableMolds, matchMold, moldPatch, toleranceKeys, toleranceLibs,
  toleranceOptions, workshopMolds, workshopPatch,
} from './moldLink.js'

function checked(result) {
  if (result?.code != null && Number(result.code) !== 200) throw Error(result.message)
  return result?.data ?? result
}

export function useXsinterMold(props, emit) {
  const active = computed(() => props.panelCode === 'RD_X_SINTER' && props.editable)
  const all = ref([])
  const libraries = reactive({})
  const loading = ref(false)
  const failed = ref(false)
  const workshop = computed(() => String(props.head?.生产车间 ?? '').trim())
  const rows = computed(() => workshopMolds(all.value, workshop.value))
  const current = computed(() => matchMold(rows.value, props.head || {}))
  let revision = 0
  let auto = {}
  let pending = null
  function fillWorkshop(fromCalculator = false) {
    if (!active.value || !props.head) return
    pending = loading.value || failed.value ? { fromCalculator } : null
    if (pending) return
    const patch = workshopPatch(props.head, rows.value, libraries, auto, fromCalculator)
    auto = { ...auto, ...patch }
    if (Object.keys(patch).length) {
      Object.assign(props.head, patch)
      emit('dirty')
    }
  }

  async function reload() {
    const version = ++revision
    loading.value = true
    failed.value = false
    try {
      const [result, ...options] = await Promise.all([
        request.post('/px/queryFormDataList', { panelCode: 'PROD_MOLD', condition: {}, pageNo: 1, pageSize: 500 }),
        ...toleranceKeys.map(k => request.get('/stdlib/list', { params: { lib: toleranceLibs[k], item: '默认' } })),
      ])
      if (version !== revision) return
      all.value = availableMolds(checked(result))
      toleranceKeys.forEach((key, i) => { libraries[key] = toleranceOptions(checked(options[i])) })
    } catch {
      if (version === revision) {
        failed.value = true
        all.value = []
        for (const k of toleranceKeys) libraries[k] = []
      }
    } finally {
      if (version === revision) {
        loading.value = false
        if (pending && !failed.value) fillWorkshop(pending.fromCalculator)
      }
    }
  }
  // 打开旧单只载入候选，不改纸面。车间联动从用户的 change 事件触发。
  watch([active, () => props.head, () => props.head?.单据编号], ([enabled]) => {
    ++revision
    pending = null
    auto = {}
    all.value = []
    for (const k of toleranceKeys) libraries[k] = []
    if (enabled) reload()
  }, { immediate: true })

  function pick(row) {
    if (!active.value || !rows.value.includes(row) || loading.value) return
    const patch = moldPatch(row, libraries)
    Object.assign(props.head, patch)
    auto = patch
    emit('dirty')
  }

  function edit(key, value) {
    delete auto[key]
    props.head[key] = value
    emit('dirty')
  }

  return reactive({ rows, libraries, current, loading, failed, workshop, reload, fillWorkshop, pick, edit })
}
