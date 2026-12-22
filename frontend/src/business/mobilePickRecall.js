// 服务端已按原提交账号筛选。只在本机记录确认过的轮次，不保存工单资料或令牌。
const memory = new Map()
const maxAge = 8 * 24 * 60 * 60 * 1000 // 服务端只返回最近七天

export function recallScope(origin, factory, account) {
  if (!account || !factory) return ''
  return 'mes_pick_recall:' + JSON.stringify([origin, factory, account])
}

function read(scope) {
  const recent = Date.now() - maxAge
  const seen = memory.get(scope) || new Map()
  try {
    const saved = JSON.parse(localStorage.getItem(scope) || '[]')
    for (const [id, time] of saved) if (time > recent) seen.set(id, time)
  } catch { /* 部分手持终端禁用持久存储，当前会话内仍可去重。 */ }
  for (const [id, time] of seen) if (time <= recent) seen.delete(id)
  return seen
}

/** 列表跨申请合并弹窗，明细只显示当前申请。按轮次 id 去重，同一申请再次撤回仍需通知。 */
export function pendingRecalls(rows, scope, docId = 0) {
  if (!scope || !Array.isArray(rows)) return []
  const skip = new Set(read(scope).keys())
  const groups = new Map()
  for (const row of rows) {
    const id = Number(row?.台账id)
    const roundId = String(row?.轮次id ?? '').trim()
    if (!Number.isSafeInteger(id) || id <= 0 || (docId && id !== docId)) continue
    if (!roundId || skip.has(roundId) || !row.领料单号) continue
    skip.add(roundId)
    if (!groups.has(id)) groups.set(id, { ...row, id, rounds: [] })
    groups.get(id).rounds.push(row)
  }
  return [...groups.values()]
}

export function acknowledgeRecalls(groups, scope) {
  if (!scope || !groups.length) return
  const seen = read(scope)
  for (const g of groups) for (const item of g.rounds) seen.set(String(item.轮次id).trim(), Date.now())
  memory.set(scope, seen)
  try { localStorage.setItem(scope, JSON.stringify([...seen])) } catch { /* 内存已保存 */ }
}
