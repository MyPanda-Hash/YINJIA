// round-05:点「打印订单无金额」→ 读弹窗表头与备注格
const task = await taskSpace(16)
const page = task.page('p1')
const clicked = await page.evaluate(() => {
  const it = [...document.querySelectorAll('.tb-menu .ctx-item')].find((i) => (i.textContent || '').trim() === '打印订单无金额')
  if (!it) return false
  it.click()
  return true
})
await page.waitForTimeout(4000)
console.log(JSON.stringify(await page.evaluate(() => {
  const dlg = document.querySelector('.pup')
  if (!dlg) return { clicked: 'no-dialog' }
  const table = dlg.querySelector('.el-table')
  const headers = table ? [...table.querySelectorAll('thead th .cell')].map((c) => (c.textContent || '').trim()) : []
  const rows = table ? [...table.querySelectorAll('.el-table__body tbody tr')].slice(0, 3) : []
  const cells = rows.map((tr) => [...tr.querySelectorAll('td')].map((td) => (td.textContent || '').replace(/\s+/g, ' ').trim()))
  return {
    title: (document.querySelector('.el-dialog__title') || {}).textContent || '',
    headers,
    foot: (dlg.querySelector('.pup-foot') || {}).textContent || '',
    tip: (dlg.querySelector('.pup-tip') || {}).textContent || '',
    firstRows: cells,
    remarkCells: [...dlg.querySelectorAll('.pup-remark')].map((s) => (s.textContent || '').trim()),
  }
}), null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/po-print-remark-20261215/round-05-dialog.png' })
console.log(JSON.stringify({ clicked }))
