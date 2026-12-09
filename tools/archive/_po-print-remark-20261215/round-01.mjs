// round-01:5673 采购订单面板,带 ?docNo= 定位到有行备注的单
const task = await taskSpace('po-print-remark-20261215')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/PU_ORDER?docNo=YJ-20261119-01', { timeout: 60000 })
await page.waitForTimeout(5000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }
console.log(JSON.stringify(await page.evaluate(() => ({
  hash: location.hash,
  title: document.title,
  docChip: (document.querySelector('.doc-chip') || {}).textContent || '',
  atLogin: !!document.querySelector('input[placeholder*="账号"]'),
  toolButtons: [...document.querySelectorAll('.tb-main, .toolbar-query-btn')].map((b) => (b.textContent || '').replace(/\s+/g, ' ').trim()),
  detailRows: document.querySelectorAll('.el-table__row').length,
})), null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/po-print-remark-20261215/round-01-panel.png' })
console.log({ taskSpaceId: task.spaceId })
