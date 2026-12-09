// round-08:刷新列表复核——原单显示已结案、补工单行带「补产」标与来源;结案体检查不到该行
const task = await taskSpace('replenish-wo-20261209')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/prod/plan/workOrderList', { timeout: 30000 })
await page.waitForTimeout(4500)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
} catch {}

const out = await page.evaluate(async () => {
  const txt = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim()
  const token = localStorage.getItem('mes_token') || ''
  const r = await fetch('/api/px/workOrderList/closeAudit', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token }, body: '{}',
  })
  const audit = await r.json().catch(() => ({}))
  const trs = [...document.querySelectorAll('.wol-table .el-table__body tr')].slice(0, 3)
  return {
    rows: trs.map((tr) => txt(tr).slice(0, 200)),
    auditCount: Array.isArray(audit?.data) ? audit.data.length : audit?.data?.length,
    auditHas0017: JSON.stringify(audit).includes('GD-2026-12-0017'),
  }
})
console.log(JSON.stringify(out, null, 2))
await page.screenshot({ path: 'D:/workspace/yinjia/tools/archive/_replenish-20261209/ego/round-08-list.png' })
