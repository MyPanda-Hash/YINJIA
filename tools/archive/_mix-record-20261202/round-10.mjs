// round-10: 全新 task space + 新窗口,先截图再读值(排除上一轮遗留的挂起导航)
const task = await taskSpace('mix-record-20261202-shots')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/WO_MIXING_LIST', { timeout: 60000 })
await page.waitForTimeout(6000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(800)
} catch (e) { console.log('restore skip: ' + e.message.split('\n')[0]) }
console.log('hash: ' + await page.evaluate(() => location.hash))
console.log('rows: ' + await page.evaluate(() => document.querySelectorAll('.mr-table .el-table__body tbody tr').length))
try {
  await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-record-20261202/round-10.png' })
  console.log('screenshot ok')
} catch (e) { console.log('screenshot failed: ' + e.message.split('\n')[0]) }
await task.finish({ keep: [] })
