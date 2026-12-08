/**
 * 决定性验证(2026-12-15):两个物料的号**不同**时,
 *   暂收单头必须为空、明细行各自己的号,且下游入库单逐行继承同样的号。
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
  const H = { Authorization: 'Bearer ' + login.data.token, 'Content-Type': 'application/json' }
  const pre = await j('/px/batchFlow/lines', {
    method: 'POST', headers: H,
    body: JSON.stringify({ sourcePanel: 'PU_ORDER', targetPanel: 'QC_RECV', sourceNo: ORDER }),
  })
  const rows = (pre?.data?.lines || []).filter((r) => r.rowKind === 'order' && Number(r.剩余数量) > 0)
  const a = rows.find((r) => r.物料编码 === 'YJ-JPL-04')
  const b = rows.find((r) => r.物料编码 === 'YJ-JPL-25')
  // 先给 A 物料单独打一张材料码,让两支料的号错开(不是同一个字符串)
  const pr = await j('/px/puLabel/print', {
    method: 'POST', headers: H,
    body: JSON.stringify({ orderNo: ORDER, batchNo: '', prodDate: '', lines: [{ 采购订单行id: a.id, 打印数量: 3, 每箱数量: 3 }] }),
  })
  console.log('材料码(MQ) =', pr?.data?.['单据编号'], '批次号 =', pr?.data?.['批次号'])
  const gen = await j('/px/batchFlow/generate', {
    method: 'POST', headers: H,
    body: JSON.stringify({
      sourcePanel: 'PU_ORDER', targetPanel: 'QC_RECV', sourceNo: ORDER,
      lines: [{ lineKey: a.lineKey, qty: 4 }, { lineKey: b.lineKey, qty: 4 }],
    }),
  })
  const recv = gen?.data?.['编号']
  console.log('暂收单 =', recv, ' 单头批次号 =', JSON.stringify(gen?.data?.['批次号']), ' 列表 =', JSON.stringify(gen?.data?.['批次号列表']))
  await j('/px/callButton', {
    method: 'POST', headers: H,
    body: JSON.stringify({ panelCode: 'QC_RECV', buttonName: '审核', formData: { 编号: recv } }),
  })
  const push = await j('/px/push/generate', {
    method: 'POST', headers: H,
    body: JSON.stringify({ panelCode: 'QC_RECV', action: '生成检验或入库单', docs: [{ sourceNo: recv, lines: [] }] }),
  })
  const made = push?.data?.['生成'] || []
  console.log('下游 =', JSON.stringify(made).slice(0, 300))
  console.log('CLEANUP=' + JSON.stringify({
    mq: pr?.data?.['单据编号'], recv, targets: made.map((m) => ({ panel: m['面板'], no: m['编号'] })),
  }))
}
main().catch((e) => { console.error('[ERR]', e.message); process.exit(1) })
