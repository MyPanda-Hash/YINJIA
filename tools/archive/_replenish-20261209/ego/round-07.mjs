// round-07:用页面会话直调 /api/px/workOrderList/close,复核「补产计入结案口径」
const task = await taskSpace('replenish-wo-20261209')
const page = task.page('p1')
const out = await page.evaluate(async () => {
  const token = localStorage.getItem('mes_token') || ''
  const call = async (url, body) => {
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },
      body: JSON.stringify(body),
    })
    let text = ''
    try { text = await r.text() } catch {}
    return { status: r.status, text: text.slice(0, 300) }
  }
  // 先探补工单预览(顺带验证接口用测试库会话可达)
  const preview = await call('/api/px/workOrderList/replenishPreview', { 行id: 5232 })
  const close = await call('/api/px/workOrderList/close', {
    结案: true,
    rows: [{ 公司代码: '0', 工单号: 'GD-2026-12-0017', 工单行号: 1, 批次号: '' }],
  })
  return { preview, close }
})
console.log(JSON.stringify(out, null, 2))
