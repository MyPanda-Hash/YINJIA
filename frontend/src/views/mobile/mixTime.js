import { todayStr } from '../../core/dashboard/dateRange.js'
import { normDateTime } from '../../business/mixScan.js'

// 操作员点按的时刻以手机当地时间为准，不能用 toISOString() 转成 UTC。
export function localMinute(now = new Date()) {
  const two = n => String(n).padStart(2, '0')
  return `${todayStr(now)} ${two(now.getHours())}:${two(now.getMinutes())}`
}

export function mixTimeKey(factory, account, order) {
  if (!order?.工单号 || order.已混批次 == null) return ''
  return JSON.stringify(['mix.times', factory, account, order.工单号, Number(order.工单行号) || 0, Number(order.已混批次) + 1])
}

// 只记手动取时/调整过的格子。即便点按时恰好和默认值同一分钟，也要保留这次选择。
export function mixTimeDraft(storage = () => sessionStorage) {
  let activeKey = ''
  let openedAt = ''
  let edits = {}

  function load(key, firstScan, now) {
    if (activeKey !== key) {
      activeKey = key
      openedAt = now ?? localMinute()
      edits = {}
      try {
        const saved = JSON.parse(storage().getItem(key))
        for (const name of ['开始时间', '结束时间']) {
          const value = saved?.[name]
          if (typeof value === 'string' && (!value || /^\d{4}-\d{2}-\d{2} (?:[01]\d|2[0-3]):[0-5]\d$/.test(value))) {
            edits[name] = value
          }
        }
      } catch { /* 浏览器禁用缓存时仍可在本页编辑 */ }
    }
    return {
      开始时间: edits.开始时间 ?? (normDateTime(firstScan) || openedAt),
      结束时间: edits.结束时间 ?? '',
    }
  }

  function edit(name, value) {
    if (!activeKey) return
    edits[name] = value
    try { storage().setItem(activeKey, JSON.stringify(edits)) } catch { /* 仅本页保留 */ }
  }

  function complete() {
    try { storage().removeItem(activeKey) } catch { /* 换锅后不再读旧键 */ }
    activeKey = ''
    edits = {}
  }

  return { load, edit, complete }
}
