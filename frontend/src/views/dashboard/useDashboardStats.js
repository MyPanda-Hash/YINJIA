import { ref, computed, watch, onBeforeUnmount } from 'vue'
import request from '@core/request'
import { captureSession } from '@core/auth/session'
import { rangeQuery } from '@core/dashboard/dateRange'
import { unwrapStrict } from '@core/panel-engine'
import { usePortalPolling } from '@/business/usePortalPolling'

const emptyRd = () => ({ modifyRequests: [], newDocs: [], panels: [] })

export function useDashboardStats(user, range, mod, closePrivateViews) {
  const stats = ref({ kpis: {} })
  const lastUpdated = ref(null)
  const rdData = ref(emptyRd())
  const flowData = ref(null)
  const extraError = ref('')
  const pending = new Map()
  let rdRange

  async function read({ signal, current }) {
    const data = unwrapStrict(await request.get('/dashboard/stats', { params: rangeQuery(range.value), signal }))
    if (!current()) return
    if (!data?.kpis || !Array.isArray(data.todos)) throw new Error('invalid dashboard response')
    stats.value = data
    lastUpdated.value = new Date()
  }

  function clearRange() {
    stats.value = { kpis: {} }
    lastUpdated.value = null
    rdData.value = emptyRd()
    rdRange = null
  }

  function cancelExtras() {
    for (const request of pending.values()) request.abort()
    pending.clear()
  }

  const poll = usePortalPolling(user, {
    interval: 300_000, read, accepts: reason => reason !== 'message',
    reset(denied) {
      cancelExtras()
      clearRange()
      flowData.value = null
      extraError.value = ''
      closePrivateViews()
      // 当前模块可能没变，权限变化后也须重新取数。
      if (!denied && poll.foreground.value) loadExtra()
    },
  })

  // 研发、流程只在用户查看对应页签时读取。切换范围时不拼接两个区间的数据。
  async function loadExtra() {
    const type = mod.value
    const selected = range.value
    if (!poll.foreground.value || poll.denied.value || pending.has(type)) return
    if (type !== 'rd' && type !== 'flow') return
    if (type === 'rd' ? rdRange === selected : flowData.value) return
    const session = captureSession(user)
    if (!session()) return
    const requestId = new AbortController()
    pending.set(type, requestId)
    const current = () => pending.get(type) === requestId && session() && (type !== 'rd' || range.value === selected)
    try {
      const data = unwrapStrict(await request.get('/dashboard/' + type, {
        params: type === 'rd' ? rangeQuery(selected) : undefined, signal: requestId.signal,
      }))
      if (!current()) return
      if (type === 'rd') {
        if (!Array.isArray(data?.panels) || !Array.isArray(data.modifyRequests)) throw new Error('invalid rd response')
        rdData.value = data
        rdRange = selected
      } else flowData.value = data
      if (extraError.value === type) extraError.value = ''
    } catch {
      if (current()) extraError.value = type
    } finally {
      if (pending.get(type) === requestId) {
        pending.delete(type)
        if (type === 'rd' && selected !== range.value) loadExtra()
      }
    }
  }

  watch(range, (next, old) => {
    if (next.from === old.from && next.to === old.to) {
      rdRange = rdRange === old ? next : rdRange
      return
    }
    clearRange()
    poll.refresh()
  }, { flush: 'sync' })
  watch([mod, range, poll.foreground, poll.denied], loadExtra)
  onBeforeUnmount(cancelExtras)
  return {
    stats, lastUpdated, rdData, flowData, nextAt: poll.nextAt, foreground: poll.foreground, denied: poll.denied,
    loadingStats: poll.loading, loadError: computed(() => poll.failed.value || extraError.value === mod.value),
    load() { poll.refresh(); loadExtra() },
  }
}
