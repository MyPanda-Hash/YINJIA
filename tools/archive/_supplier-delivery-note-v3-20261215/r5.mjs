// 收网络取证:合并组选中 + 已打单的打印记录(两张截图)
const task = await taskSpace('supplier-delivery-note-v3-20261215')
const page = await task.page('p1')
await page.goto('http://127.0.0.1:8090/#/scm/supplierDeliveryNotes', { timeout: 90000 })
await page.waitForTimeout(5200)
try { const w = await page.cdp('Browser.getWindowForTarget', {}); if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } }); await page.waitForTimeout(300) } catch {}
// 先截默认(未选)
await page.screenshot({ path: 'C:/Users/Lenovo/ego/supplier-delivery-note-v3-20261215/f1-list.png' })
// 选合并组
await page.evaluate(() => {
  const hit = [...document.querySelectorAll('.sdn-page .el-table__body tbody tr')].find((tr) => tr.querySelector('.sdn-tag'))
  if (hit) [...hit.querySelectorAll('td')][1].click()
})
await page.waitForTimeout(1500)
await page.evaluate(() => {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  for (const tr of document.querySelectorAll('.sdn-page .el-table__body tbody tr')) {
    const inp = tr.querySelector('.el-input-number input')
    if (!inp || inp.disabled) continue
    setter.call(inp, '100')
    inp.dispatchEvent(new Event('input', { bubbles: true }))
    inp.dispatchEvent(new Event('change', { bubbles: true }))
    inp.blur()
  }
})
await page.waitForTimeout(1200)
console.log('MERGED ' + JSON.stringify(await page.evaluate(() => ({
  chips: [...document.querySelectorAll('.sdn-printbar .sdn-chip')].map((c) => (c.textContent || '').replace(/\s+/g, ' ').trim()),
  cols: [...document.querySelectorAll('.sdn-page .el-table__header th')].map((th) => (th.textContent || '').trim()),
})), null, 1))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/supplier-delivery-note-v3-20261215/f2-merged-ready.png' })
// 选已打那张)
await page.evaluate(() => {
  const hit = [...document.querySelectorAll('.sdn-page .el-table__body tbody tr')].find((tr) => (tr.textContent || '').includes('MP-T26-0003'))
  if (hit) [...hit.querySelectorAll('td')][1].click()
})
await page.waitForTimeout(1600)
console.log('REC ' + JSON.stringify(await page.evaluate(() => ({
  recVisible: !!document.querySelector('.sdn-rec'),
  title: (document.querySelector('.sdn-rec-title') || {}).textContent || '',
  rows: [...document.querySelectorAll('.sdn-rec .el-table__body tbody tr')].map((tr) => [...tr.querySelectorAll('td')].map((td) => (td.textContent || '').trim()).slice(0, 6)),
})), null, 1))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/supplier-delivery-note-v3-20261215/f3-records.png' })
