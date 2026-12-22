import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from 'vue'
import request from '@core/request'
import { tt } from '@/i18n'
import { checkScaleReading, scaleDeviceIdOf, scaleReadingOf } from '@/business/mixScan'
import { changedLoad } from '@/business/mixWeighing'

// 投料、复称共用同一取数和防重规则。只接受目标设备的数据，不拿其它机器的默认点位充当重量。
export function useMixScale(enabled) {
  const scaleVal = ref(0)
  const scaleOk = ref(false)
  const consumed = ref(null)
  const scaleDeviceId = ref(null)
  let prev = null
  let version = 0
  let timer = null
  let reading = false
  let active = false

  function applyReading(payload) {
    const next = scaleReadingOf(payload)
    const valid = checkScaleReading(next, prev)
    if (changedLoad(consumed.value, next) && (valid.ok || valid.reason === 'negative')) consumed.value = null
    prev = next
    scaleVal.value = next?.value > 0 ? next.value : 0
    scaleOk.value = valid.ok && !consumed.value
  }

  async function readScale() {
    if (scaleOk.value && !isFresh()) scaleOk.value = false
    if (reading) return
    reading = true
    const current = version
    try {
      if (!scaleDeviceId.value) {
        const first = (await request.get('/dc/monitor')).data
        if (current !== version) return
        const body = first?.data || first
        const id = scaleDeviceIdOf(body)
        if (!id) return applyReading(null)
        scaleDeviceId.value = id
        if (Number(body?.deviceId) === id) return applyReading(body)
      }
      const res = (await request.get('/dc/monitor', { params: { deviceId: scaleDeviceId.value } })).data
      if (current === version) applyReading(res?.data || res)
    } catch {
      if (current === version) applyReading(null)
    } finally {
      if (current === version) reading = false
    }
  }

  function isFresh() {
    return scaleOk.value && checkScaleReading(prev, prev).ok
  }

  // 先拍下点击时的样本，成功后标记。网络往返中若已卸秤，不应丢掉下一份净重。
  function sample() {
    if (!isFresh()) { scaleOk.value = false; return null }
    return prev
  }

  function markUsed(snapshot) {
    if (changedLoad(snapshot, prev)) return
    consumed.value = snapshot
    scaleOk.value = false
  }

  function startScalePolling() {
    if (timer || !active || !enabled.value) return
    readScale()
    timer = setInterval(readScale, 1000)
  }

  function stopScalePolling() {
    version++
    clearInterval(timer)
    timer = null
    reading = false
    scaleDeviceId.value = null
    applyReading(null)
  }

  function activate() { active = true; startScalePolling() }
  function deactivate() { active = false; stopScalePolling() }
  onMounted(activate)
  onActivated(activate)
  onDeactivated(deactivate)
  onBeforeUnmount(deactivate)
  watch(enabled, value => value ? startScalePolling() : stopScalePolling())

  const scaleHint = computed(() => {
    if (consumed.value) return tt('请移走上一份，等读数变化后再放下一份。')
    if (scaleOk.value) return tt('读数稳定，可取值')
    return scaleVal.value > 0 ? tt('读数跳动中') : tt('等待称重')
  })
  return { scaleVal, scaleOk, scaleHint, consumed, sample, markUsed }
}
