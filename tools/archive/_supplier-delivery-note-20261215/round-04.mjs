// round-04:在**测试库**造一张送货单(直接调 puPrint/print 落无金额快照)→ 刷新历史送货单页
const task = await taskSpace('supplier-delivery-note-20261215')
const page = task.page('p1')
const out = await page.evaluate(async () => {
  const tk = localStorage.getItem('mes_token')
  const headers = { Authorization: 'Bearer ' + tk, 'Content-Type': 'application/json' }
  const r = await fetch('/api/px/puPrint/print', {
    method: 'POST', headers,
    body: JSON.stringify({ orderNo: 'YJ-20261013-01', format: '无金额', lines: [{ 采购订单行id: 4826, 打印数量: 500, 赠品数量: 0, 备注: '' }] }),
  })
  const t = await r.text()
  let j = null
  try { j = JSON.parse(t) } catch (e) { /* html */ }
  return { status: r.status, body: j ? JSON.stringify(j).slice(0, 400) : t.slice(0, 200) }
})
console.log(JSON.stringify(out, null, 2))
// 刷新页面看清单
await page.goto('http://127.0.0.1:8090/#/scm/supplierDeliveryNotes', { timeout: 60000 })
await page.waitForTimeout(6000)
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
await page.screenshot({ path: 'C:/Users/Lenovo/ego/supplier-delivery-note-20261215/round-04-list-with-doc.png' })
