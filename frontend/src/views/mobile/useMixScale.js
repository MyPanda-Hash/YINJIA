import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from 'vue'
import request from '@core/request'
import { tt } from '@/i18n'
import { releasedSince, scaleFailure, scaleResponse } from '@/business/scaleReading'

// 混料、复称共用个人选秤设置。只取称重接口，取不到时不回退到可能包含旧值的监控页。
export function useMixScale(enabled) {
  const reading = ref({ status: 'waiting' })
  const consumed = ref(null)
  const scaleVal = computed(() => reading.value.value ?? null)
  const scaleOk = computed(() => reading.value.status === 'stable' && !consumed.value)
  let deviceCode = ''
  let active = false
  let timer = null
  let pending = null
  let zeroGeneration = 0

  function expire() {
    const { status, expires, sampleId } = reading.value
    if (status !== 'stale' && performance.now() >= expires) {
      reading.value = { status: 'stale', expires, sampleId }
    }
  }

  async function readScale() {
    expire()
    if (pending || !deviceCode) return
    const controller = new AbortController()
    pending = controller
    const started = performance.now()
    try {
      const res = await request.get('/dc/scale', { params: { deviceCode }, signal: controller.signal, timeout: 5000 })
      if (pending !== controller) return
      const next = scaleResponse(res, started, performance.now(), reading.value, deviceCode)
      if (next.status === 'zero') zeroGeneration++
      if (releasedSince(consumed.value, next)) consumed.value = null
      reading.value = next
    } catch (e) {
      if (pending === controller) reading.value = scaleFailure(e)
    } finally {
      if (pending === controller) pending = null
    }
  }

  // 按下按钮时复查，不能使用轮询后、下次定时检查前已过期的读数。
  function sample() {
    expire()
    return scaleOk.value ? { ...reading.value, zeroGeneration } : null
  }

  function markUsed(snapshot) {
    if (snapshot.zeroGeneration !== zeroGeneration || releasedSince(snapshot, reading.value)) return
    consumed.value = snapshot
  }

  function startScalePolling() {
    if (!deviceCode || timer || !active || !enabled.value || document.hidden) return
    readScale()
    timer = setInterval(readScale, 1000)
  }

  function stopScalePolling() {
    clearInterval(timer)
    timer = null
    pending?.abort()
    pending = null
    reading.value = { status: 'waiting' }
  }

  function selectScale(code) {
    stopScalePolling()
    consumed.value = null
    zeroGeneration++
    deviceCode = code
    startScalePolling()
  }

  // 安卓休眠期间单调时钟可能暂停。切后台时撤销读数，恢复后等待新响应。
  function visibility() { document.hidden ? stopScalePolling() : startScalePolling() }
  function activate() {
    active = true
    document.addEventListener('visibilitychange', visibility)
    startScalePolling()
  }
  function deactivate() {
    active = false
    document.removeEventListener('visibilitychange', visibility)
    stopScalePolling()
  }
  onMounted(activate)
  onActivated(activate)
  onDeactivated(deactivate)
  onBeforeUnmount(deactivate)
  watch(enabled, value => value ? startScalePolling() : stopScalePolling())

  const scaleHint = computed(() => {
    const status = reading.value.status
    if (consumed.value && (status === 'stable' || status === 'moving')) {
      return tt('本秤已记入，请移走物料并等秤归零。')
    }
    switch (status) {
      case 'used': return tt('本秤已记入，请移走物料并等秤归零。')
      case 'stable': return tt('读数稳定，可取值')
      case 'moving': return tt('正在称重，请等待稳定。')
      case 'zero': return tt('已归零，请放上物料。')
      case 'negative': return tt('读数为负，请检查归零和去皮。')
      case 'alarm': return tt('秤读数超限，请检查秤面。')
      case 'stale': return tt('秤读数已过期，正在重新读取。')
      case 'offline': return tt('电子秤离线，请检查秤和网关。')
      case 'missing': return tt('未找到电子秤读数，请检查采集配置。')
      case 'timeout': return tt('读秤超时，正在重试。')
      case 'network': return tt('网络连接失败，请检查手机网络。')
      case 'denied': return tt('无读秤权限，请联系管理员。')
      case 'failed': return tt('读秤服务异常，正在重试。')
      default: return tt('等待称重')
    }
  })
  return { selectScale, scaleVal, scaleOk, scaleHint, sample, markUsed, consumed }
}
