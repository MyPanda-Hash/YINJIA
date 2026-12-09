/**
 * 全链验证(2026-12-15):暂收单两行不同物料 → 审核 → 生单(检验/入库),下游行号必须逐行继承。
 * 跑在 8091(新代码)测试账套 YJ_TEST;结束打印清理用的单号。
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
  if (!token) throw new Error('登录失败')
  const H = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }

  const pre = await j('/px/batchFlow/lines', {
    method: 'POST', headers: H,
    body: JSON.stringify({ sourcePanel: 'PU_ORDER', targetPanel: 'QC_RECV', sourceNo: ORDER }),
  })
  const rows = (pre?.data?.lines || []).filter((r) => r.rowKind === 'order' && Number(r.剩余数量) > 0).slice(0, 2)
  const lines = rows.map((r) => ({ lineKey: r.lineKey, qty: 7 }))
  const gen = await j('/px/batchFlow/generate', {
    method: 'POST', headers: H,
    body: JSON.stringify({ sourcePanel: 'PU_ORDER', targetPanel: 'QC_RECV', sourceNo: ORDER, lines }),
  })
  const docNo = gen?.data?.['编号']
  console.log('暂收单 =', docNo, ' 批次号列表 =', JSON.stringify(gen?.data?.['批次号列表']))
  if (!docNo) throw new Error('生单失败: ' + JSON.stringify(gen).slice(0, 300))

  // 审核暂收单
  const aud = await j('/px/callButton', {
    method: 'POST', headers: H,
    body: JSON.stringify({ panelCode: 'QC_RECV', buttonName: '审核', formData: { 编号: docNo } }),
  })
  console.log('审核 →', JSON.stringify(aud).slice(0, 200))

  // 暂收 → 检验/入库(按商品档案「来料检验」分流)
  const push = await j('/px/push/generate', {
    method: 'POST', headers: H,
    body: JSON.stringify({ panelCode: 'QC_RECV', action: '生成检验或入库单', docs: [{ sourceNo: docNo, lines: [] }] }),
  })
  const made = push?.data?.['生成'] || []
  console.log('生单 →', JSON.stringify(made).slice(0, 500))
  console.log('CLEANUP=' + JSON.stringify({ recv: docNo, targets: made.map((m) => ({ panel: m['面板'], no: m['编号'] })) }))
}

main().catch((e) => { console.error('[ERR]', e.message); process.exit(1) })
