import { onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from 'vue'
import { captureSession, isCurrentSession } from '@core/auth/session'
import { subscribePortalRefresh } from '@/business/portalRefresh.js'

export function accessDenied(error) {
  return [401, 403].includes(error?.code) || [401, 403].includes(error?.response?.status)
}

// 角标与首页共用。路由被 KeepAlive 暂存、标签隐藏时保留到期时间，
// 不在每次切换时重新查询。只有切换身份、卸载才中止已发出的读取。
export function usePortalPolling(user, { interval, read, reset, accepts = () => true }) {
  const loading = ref(false)
  const failed = ref(false)
  const denied = ref(false)
  const foreground = ref(false)
  const nextAt = ref(0)
  let active = false
  let generation = 0
  let failures = 0
  let timer, flight, unsubscribe

  function schedule() {
    clearTimeout(timer)
    foreground.value = active && !document.hidden && isCurrentSession(user)
    if (!foreground.value || flight) return
    const delay = nextAt.value - Date.now()
    if (delay > 0) timer = setTimeout(schedule, delay)
    else poll()
  }

  async function poll() {
    const id = generation
    const session = captureSession(user)
    const request = new AbortController()
    flight = request
    loading.value = true
    const current = () => flight === request && id === generation && session()
    try {
      await read({ signal: request.signal, current })
      if (!current()) return
      failed.value = false
      denied.value = false
      failures = 0
      nextAt.value = Date.now() + interval
    } catch (error) {
      if (!current()) return
      // 临时故障保留同一会话最后成功值。明确撤权时旧值必须立即移除。
      if (accessDenied(error)) {
        denied.value = true
        reset(true)
      }
      failed.value = true
      // 角标逐步退避，首页保持约 5 分钟。失败后错峰以免同时重试。
      failures = Math.min(3, failures + 1)
      const wait = Math.min(300000, interval * 2 ** failures)
      nextAt.value = Date.now() + Math.round(wait * (0.95 + Math.random() * 0.05))
    } finally {
      if (flight === request) {
        flight = null
        loading.value = false
        schedule()
      }
    }
  }

  // 变更期间仍最多一份请求。旧结果不落地，返回时只补一次最新版本。
  function refresh() {
    generation++
    nextAt.value = 0
    schedule()
  }

  function cancel() {
    flight?.abort()
    flight = null
    loading.value = false
  }

  function changeSession() {
    cancel()
    failures = 0
    failed.value = false
    denied.value = false
    reset(false)
    refresh()
  }

  function storageChanged(e) {
    if (e.key == null || e.key === 'mes_token' || !isCurrentSession(user)) changeSession()
  }

  function activate() { active = true; schedule() }
  function deactivate() { active = false; schedule() }
  watch([() => user.token, () => user.sessionGeneration, () => user.permissionVersion], changeSession)
  onMounted(() => {
    unsubscribe = subscribePortalRefresh(reason => { if (accepts(reason)) refresh() })
    document.addEventListener('visibilitychange', schedule)
    window.addEventListener('storage', storageChanged)
    activate()
  })
  onActivated(activate)
  onDeactivated(deactivate)
  onBeforeUnmount(() => {
    deactivate()
    cancel()
    unsubscribe?.()
    document.removeEventListener('visibilitychange', schedule)
    window.removeEventListener('storage', storageChanged)
  })
  return { refresh, loading, failed, denied, foreground, nextAt }
}
