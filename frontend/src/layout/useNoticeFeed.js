import { onBeforeUnmount, reactive, ref } from 'vue'
import { captureSession, isCurrentSession } from '@core/auth/session'
import { apiGetBadge, apiGetNotices, apiGetMessages, apiReadMessage, apiReadAllMessages } from '@/business/api'
import { notifyPortalRefresh } from '@/business/portalRefresh.js'
import { accessDenied, usePortalPolling } from '@/business/usePortalPolling'

const categories = ['todo', 'msg', 'dev', 'alarm']
const count = n => Number.isInteger(n) && n >= 0

export function useNoticeFeed(user, { mapMsg, mapTask, close, success, failure }) {
  const visible = ref(null)
  const badge = ref({})
  const listMap = reactive(Object.fromEntries(categories.map(type => [type, []])))
  const loadingMap = reactive({})
  const errors = reactive({})
  const lists = new Map()
  const marking = new Set()
  const versions = {}
  let sequence = 0
  let lastWrite = 0
  let changed = 0
  let disposed = false

  function setCount(type, n, ticket) {
    if (ticket < (versions[type] || 0)) return
    versions[type] = ticket
    badge.value[type] = n
  }

  async function read({ signal, current }) {
    const ticket = ++sequence
    if (visible.value) load(visible.value)
    const result = await apiGetBadge(signal)
    if (!current()) return
    if (!categories.every(key => count(result?.[key]))) throw new Error('invalid badge response')
    for (const key of categories) setCount(key, result[key], ticket)
  }

  function cancelLists() {
    for (const request of lists.values()) request.abort()
    lists.clear()
    marking.clear()
  }

  function reset() {
    changed++
    cancelLists()
    visible.value = null
    badge.value = {}
    for (const type of categories) {
      listMap[type] = []
      errors[type] = loadingMap[type] = false
    }
    close()
  }

  const poll = usePortalPolling(user, {
    interval: 60_000, read, reset,
    accepts() { changed++; return true },
  })

  async function load(type) {
    if (!poll.foreground.value || !isCurrentSession(user) || lists.has(type)) return
    const request = new AbortController()
    const session = captureSession(user)
    const ticket = ++sequence
    const start = changed
    const current = () => lists.get(type) === request && session() && start === changed
    lists.set(type, request)
    loadingMap[type] = true
    try {
      const rows = type === 'msg'
        ? await apiGetMessages({ limit: 100, signal: request.signal })
        : await apiGetNotices(type, request.signal)
      if (!current()) return
      listMap[type] = rows.map(type === 'msg' ? mapMsg : mapTask)
      // 消息只取前 100 条，未读角标只能取服务端全量统计。
      if (type !== 'msg') setCount(type, rows.length, ticket)
      errors[type] = false
    } catch (error) {
      if (current()) {
        errors[type] = true
        if (accessDenied(error)) {
          listMap[type] = []
          delete badge.value[type]
          versions[type] = ++sequence
          close()
        }
      }
    } finally {
      if (lists.get(type) === request) {
        lists.delete(type)
        loadingMap[type] = false
        if (start !== changed && visible.value === type) load(type)
      }
    }
  }

  // 已读操作不走轮询重试，成功后才改本地状态。不同写请求倒序返回时由新一轮读取校准。
  async function markRead(row) {
    const key = row ? row.rawId : 'all'
    if (marking.has(key) || !isCurrentSession(user)) return
    const session = captureSession(user)
    const ticket = ++sequence
    marking.add(key)
    try {
      const result = row ? await apiReadMessage(key) : await apiReadAllMessages()
      if (disposed || !session()) return
      if (!count(result?.unread)) throw new Error('invalid unread response')
      for (const item of listMap.msg) if (!row || key === item.rawId) item.read = true
      if (ticket > lastWrite) {
        lastWrite = ticket
        setCount('msg', result.unread, ++sequence)
      }
      notifyPortalRefresh('message')
      if (!row) success()
    } catch {
      if (!disposed && session()) failure()
    } finally {
      if (session()) marking.delete(key)
    }
  }

  onBeforeUnmount(() => { disposed = true; cancelLists() })
  return { visible, badge, listMap, loadingMap, errors, load, markRead, retry: poll.refresh, failed: poll.failed }
}
