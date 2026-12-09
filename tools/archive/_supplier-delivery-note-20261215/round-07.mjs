// round-07:点「打印材料码」→ 落记录 → 记录表出现 + 按钮置灰;再用接口复核
const task = await taskSpace('supplier-delivery-note-20261215')
const page = task.page('p1')
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.sdn-printbar .el-button')].pop()
  if (b) b.click()
})
await page.waitForTimeout(9000)
console.log(JSON.stringify(await page.evaluate(async () => {
  const tk = localStorage.getItem('mes_token')
  const headers = { Authorization: 'Bearer ' + tk }
  const r = await fetch('/api/supplier/portal/deliveryNote?docNo=MP-2026-12-0002', { headers })
  const j = await r.json()
  const d = j.data || {}
  return {
    canPrint: d.canPrint,
    head: d.head && { docNo: d.head.docNo, totalQty: d.head.totalQty },
    labels: (d.labels || []).map((l) => ({ no: l.单据编号, batch: l.批次号, qty: l.数量合计, rows: l.行数 })),
    ui: {
      btn: (() => { const b = [...document.querySelectorAll('.sdn-printbar .el-button')].pop(); return b ? { text: (b.textContent || '').trim(), disabled: !!b.disabled } : null })(),
      labelRows: [...document.querySelectorAll('.sdn-detail .el-table__body tbody tr')].map((tr) => [...tr.querySelectorAll('td')].map((td) => (td.textContent || '').replace(/\s+/g, ' ').trim())).slice(-2),
      msg: [...document.querySelectorAll('.el-message')].map((m) => (m.textContent || '').trim()),
    },
  }
}), null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/supplier-delivery-note-20261215/round-07-printed.png' })
