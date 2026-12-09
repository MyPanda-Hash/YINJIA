// round-05:接口直查 + 点页面「刷新」
const task = await taskSpace('supplier-delivery-note-20261215')
const page = task.page('p1')
const api = await page.evaluate(async () => {
  const tk = localStorage.getItem('mes_token')
  const headers = { Authorization: 'Bearer ' + tk }
  const r = await fetch('/api/supplier/portal/deliveryNotes?pageNo=1&pageSize=20', { headers })
  const j = await r.json()
  return { status: r.status, data: JSON.stringify(j.data).slice(0, 500) }
})
console.log('api:', JSON.stringify(api, null, 2))
// 点「刷新」
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.sdn-head-tools .el-button')].find((x) => (x.textContent || '').includes('刷新'))
  if (b) b.click()
})
await page.waitForTimeout(4000)
console.log(JSON.stringify(await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.sdn-list .el-table__body tbody tr')]
  return {
    total: (document.querySelector('.sdn-total') || {}).textContent || '',
    rows: rows.slice(0, 3).map((tr) => [...tr.querySelectorAll('td')].map((td) => (td.textContent || '').replace(/\s+/g, ' ').trim())),
  }
}), null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/supplier-delivery-note-20261215/round-05-refresh.png' })
