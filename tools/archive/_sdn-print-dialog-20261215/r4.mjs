// 重新打开弹窗:看已打印行状态 + 打印记录(重打/作废)
const task = await taskSpace('sdn-print-dialog-20261215')
const page = await task.page('p1')
await page.goto('http://127.0.0.1:8090/?v=' + Date.now() + '#/scm/supplierDeliveryNotes', { timeout: 90000 })
await page.waitForTimeout(6000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
} catch {}
await page.evaluate(() => {
  const trs = [...document.querySelectorAll('.sdn-page .el-table__body tbody tr')]
  const hit = trs.find((tr) => (tr.textContent || '').includes('MP-T26-0003'))
  if (hit) [...hit.querySelectorAll('td')][1].click()
})
await page.waitForTimeout(1200)
await page.evaluate(() => document.querySelector('.sdn-printbar .el-button')?.click())
await page.waitForTimeout(2500)
console.log('REOPEN ' + JSON.stringify(await page.evaluate(() => ({
  btn: (document.querySelector('.sdn-printbar .el-button') || {}).textContent || '',
  head: (document.querySelector('.sdl-head') || {}).innerText || '',
  rows: [...document.querySelectorAll('.sdl-table .el-table__body tbody tr')].map((tr) => (tr.textContent || '').replace(/\s+/g, ' ').trim()),
  rec: [...document.querySelectorAll('.sdl-rec .el-table__body tbody tr')].map((tr) =>
    [...tr.querySelectorAll('td')].map((td) => (td.textContent || '').trim())),
})))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/sdn-print-dialog-20261215/d3-reopen.png' })
