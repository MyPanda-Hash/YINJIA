/**
 * 生单(generateBatch)按物料逐行取号 —— 端到端探针(2026-12-15)
 * 打 8091(新代码)测试账套 YJ_TEST:
 *   ① /px/batchFlow/lines 预告:每行各自的号(按物料)
 *   ② /px/batchFlow/generate 选 3 行不同物料 → 每行自己的号,单头为空(多物料)
 *   ③ 收尾:把这张暂收单连同明细/状态/链路删干净
 */
const BASE = 'http://127.0.0.1:8091/api'
const ORDER = process.env.YJ_ORDER || 'YJ-20260901-03'

const j = async (path, init) => {
  const r = await fetch(BASE + path, init)
  const t = await r.text()
  try { return JSON.parse(t) } catch { return { raw: t, status: r.status } }
}

const main = async () => {
  const login = await j('/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userName: 'admin', password: '123456', factory: 'YJ_TEST' }),
  })
  const token = login?.data?.token
  if (!token) throw new Error('登录失败: ' + JSON.stringify(login).slice(0, 300))
  const H = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }

  const pre = await j('/px/batchFlow/lines', {
    method: 'POST', headers: H,
    body: JSON.stringify({ sourcePanel: 'PU_ORDER', targetPanel: 'QC_RECV', sourceNo: ORDER }),
  })
  const d = pre?.data || {}
  const rows = (d.lines || []).filter((r) => r.rowKind === 'order')
  console.log('【生单预告】nextBatchNo=', JSON.stringify(d.nextBatchNo))
  console.table(rows.slice(0, 6).map((r) => ({ lineKey: r.lineKey, 行号: r.行号, 物料编码: r.物料编码, 剩余: r.剩余数量, 批次号: r['批次号'] })))

  const pick = rows.filter((r) => Number(r.剩余数量) > 0).slice(0, 3)
  const qtyByLineKey = {}
  for (const r of pick) qtyByLineKey[r.lineKey] = 5
  const gen = await j('/px/batchFlow/generate', {
    method: 'POST', headers: H,
    body: JSON.stringify({ sourcePanel: 'PU_ORDER', targetPanel: 'QC_RECV', sourceNo: ORDER, qtyByLineKey }),
  })
  console.log('【生单结果】', JSON.stringify(gen?.data || gen).slice(0, 400))
  const no = gen?.data?.['编号']
  if (!no) throw new Error('生单失败')

  // 回查这张暂收单的头/行批次号
  const doc = await j(`/px/doc?panelCode=QC_RECV&code=${encodeURIComponent(no)}`, { headers: H })
  const head = doc?.data?.data || {}
  const detail = Object.values(doc?.data?.detailData || {})[0] || []
  console.log('【暂收单】', no, ' 单头批次号=', JSON.stringify(head['批次号']))
  console.table(detail.map((l) => ({ 行号: l.行号, 物料编码: l.物料编码, 批次号: l['批次号'] })))

  const lineNos = detail.map((l) => String(l['批次号'] || ''))
  const ok = (c, m) => console.log((c ? '[PASS] ' : '[FAIL] ') + m)
  ok(lineNos.length === pick.length, `明细行数 ${lineNos.length} = 勾选 ${pick.length}`)
  ok(lineNos.every(Boolean), '每行都有自己的批次号')
  ok(new Set(lineNos).size === lineNos.length, `三行三个不同的号(各物料各算):${lineNos.join('、')}`)
  ok(!head['批次号'], '多物料单的**单头不带号**(用户口径「明细行带批次号,单头不带」)')
  console.log('CLEANUP_DOC=' + no)
}

main().catch((e) => { console.error('[ERR]', e.message); process.exit(1) })
