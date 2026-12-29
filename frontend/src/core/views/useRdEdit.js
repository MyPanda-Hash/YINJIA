import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import request from '@core/request'
import { captureStoredLogin } from '../auth/session.js'
import { editTarget, ownsEdit } from './productDraft.js'

// 每个面板实例独立持有令牌。同一账号的另一个窗口也必须重新向服务器申请。
export function useRdEdit({ panelCode, cur, active, canEdit, saving, dirty, refresh }) {
  const sameLogin = captureStoredLogin()
  const token = localStorage.getItem('mes_token')
  const target = computed(() => editTarget(panelCode.value, cur.value))
  const lease = shallowRef(null)
  const editor = ref('')
  const phase = ref('')
  const blocked = computed(() => !!target.value && (!canEdit.value || !active.value ||
    phase.value !== 'editing' || !ownsEdit(target.value, lease.value)))
  let generation = 0
  let timer, expiry
  const identity = t => t && JSON.stringify([t.panelCode, t.docNo])
  const matches = (a, b) => identity(a) === identity(b)
  function release(lock, closing = false) {
    if (!lock?.leaseId || !sameLogin()) return
    const { panelCode, docNo, leaseId } = lock
    const payload = { panelCode, docNo, leaseId, action: 'release' }
    if (closing) {
      // pagehide 不等 axios 完成；网络已断则由服务端 60 秒租期兜底。
      if (token) fetch(request.defaults.baseURL + '/px/docEdit', {
        method: 'POST', keepalive: true, body: JSON.stringify(payload),
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      }).catch(() => {})
    } else request.post('/px/docEdit', payload).catch(() => {})
  }
  function cancel() {
    ++generation
    clearTimeout(timer)
    clearTimeout(expiry)
  }
  function stop(closing = false) {
    cancel()
    release(lease.value, closing)
    lease.value = null
    editor.value = phase.value = ''
  }
  function held(lock, since) {
    lease.value = lock
    editor.value = ''
    phase.value = 'editing'
    clearTimeout(expiry)
    expiry = setTimeout(() => {
      if (lease.value === lock) phase.value = 'offline'
    }, Math.max(0, since + 60000 - Date.now()))
  }
  function schedule() {
    clearTimeout(timer)
    timer = setTimeout(poll, 10000)
  }
  async function poll() {
    clearTimeout(timer)
    const t = target.value
    if (!t || !active.value || !sameLogin()) return
    if (saving.value) return schedule()
    const lock = lease.value
    const seq = ++generation
    const start = Date.now()
    try {
      if (!Number.isSafeInteger(t.revision)) throw new Error('Missing edit revision')
      const res = await request.post('/px/docEdit', {
        panelCode: t.panelCode, docNo: t.docNo, revision: t.revision,
        action: !canEdit.value ? 'status' : lock ? 'renew' : 'acquire', leaseId: lock?.leaseId,
      }, { timeout: 8000 })
      const data = res?.data
      if (res?.code !== 200 || !data?.status) throw new Error('Edit check failed')
      const granted = data.granted && { ...t, leaseId: data.leaseId || lock?.leaseId }
      // 换单之后迟到的响应绝不能让新单可写，也不释放已经续给当前实例的同一个令牌。
      if (seq !== generation || !matches(t, target.value)) {
        if (granted && granted.leaseId !== lease.value?.leaseId) release(granted)
        return
      }
      if (saving.value) return
      if (data.revision !== t.revision || data.status !== t.status) {
        release(granted || lock)
        lease.value = null
        phase.value = 'stale'
        if (!dirty()) await refresh(t)
        return
      }
      if (granted?.leaseId) held(granted, start)
      else {
        lease.value = null
        editor.value = data.editor || ''
        phase.value = editor.value ? 'busy' : 'offline'
      }
    } catch {
      if (seq === generation) phase.value = 'offline'
    } finally {
      if (seq === generation && phase.value !== 'stale') schedule()
    }
  }
  function start() {
    const t = target.value
    if (!active.value || !t) return stop()
    if (canEdit.value && ownsEdit(t, lease.value)) return
    stop()
    phase.value = 'checking'
    poll()
  }
  watch(() => [active.value, canEdit.value, identity(target.value), target.value?.revision, target.value?.status],
    (v, prev) => { if (!prev || v.some((val, i) => val !== prev[i])) start() }, { flush: 'post' })

  function saved(panel, no, data) {
    if (!data?.__editLease) return
    const lock = { panelCode: panel, docNo: no, leaseId: data.__editLease,
      revision: data.__editRevision, status: data.单据状态 || '草稿' }
    if (!active.value || !matches(lock, target.value)) return release(lock)
    cancel()
    held(lock, Date.now())
    schedule()
  }
  function headers(panel, no) {
    const t = target.value
    if (!sameLogin() || !t || blocked.value || panel !== t.panelCode || String(no) !== t.docNo) return {}
    return { 'X-Edit-Lease': lease.value.leaseId, 'X-Edit-Revision': String(t.revision) }
  }
  function conflict() {
    stop()
    phase.value = 'stale'
  }
  function hide() { stop(true) }
  function show() { if (target.value && !lease.value && !phase.value) start() }
  onMounted(() => {
    window.addEventListener('pagehide', hide)
    window.addEventListener('pageshow', show)
  })
  onUnmounted(() => {
    stop()
    window.removeEventListener('pagehide', hide)
    window.removeEventListener('pageshow', show)
  })
  return { editor, phase, blocked, headers, saved, conflict, retry: poll }
}
