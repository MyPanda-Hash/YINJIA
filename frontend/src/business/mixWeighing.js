import { round4 } from './mixScan.js'

// 只翻译固定反馈，单据号、批次和帐号不发给翻译服务。
const weightErrors = new Set([
  '本锅已完成复称，请刷新查看成品',
  '本锅复称记录已变动，请刷新后核对',
  '本锅已有复称记录，请刷新页面后按累计重量提交',
  '请先确认至少一秤净重',
  '请刷新页面后重新称重',
  '这次复称已经处理，请刷新核对',
  '只能撤回本人在本锅的最后一秤',
  '物料计量单位已变更，请刷新核对后再称',
  '累计实投已变动，请刷新核对本锅称量明细',
  '本锅仍在复称，请先完成称重提交',
  '复称合计超过可记录范围',
])
export function weighError(message, tt) {
  const limit = '累计实投超出允许范围，请补称或撤回上一秤'
  if (message?.startsWith(limit)) return tt(limit) + message.slice(limit.length)
  return weightErrors.has(message) ? tt(message) : message
}

// 秤每秒上报，空秤或不同净重出现后才能再记。相同重量的两份料可通过中间的卸秤读数区分。
export function changedLoad(previous, reading) {
  if (!previous) return true
  if (!reading || !Number.isFinite(reading.value) || reading.value < 0 || reading.invalid) return false
  return new Date(reading.at).getTime() > new Date(previous.at).getTime()
    && (reading.value === 0 || Math.abs(reading.value - previous.value) > 0.001)
}

// 最大锅重仍不落库。刷新后只允许有实投的同一账套、同一工单行、同一锅恢复该上限。
export function mixDraftKey(factory, order) {
  if (!factory || !order?.工单号 || order.已混批次 == null) return ''
  return JSON.stringify(['mix.maxWeight', factory, order.工单号, Number(order.工单行号) || 0, Number(order.已混批次) + 1])
}

export function draftLimit(storage, key, lines, change) {
  if (!key) return ''
  try {
    if (!lines?.some(l => Number(l.实投) > 0) || change === '') {
      storage.removeItem(key)
      return ''
    }
    if (Number(change) > 0) storage.setItem(key, String(change))
    const value = Number(storage.getItem(key))
    return Number.isFinite(value) && value > 0 ? String(value) : ''
  } catch { return '' } // 无本页缓存时仍可重新填写锅重
}

/** 记录一秤不生成成品。最终确认送最后一行的版本，重量合计由后端在事务中复核。 */
export function reweighState(doc) {
  const rows = Array.isArray(doc?.复称明细) ? doc.复称明细 : []
  const last = rows.at(-1)
  const total = round4(doc?.复称合计)
  const entered = round4(rows.reduce((sum, row) => sum + Number(row.重量), 0))
  return {
    rows, last, total,
    ready: !!last?.行id && total > 0 && total === entered && !doc?.明细?.length,
    difference: round4(Number(doc?.投料合计) - total),
  }
}
