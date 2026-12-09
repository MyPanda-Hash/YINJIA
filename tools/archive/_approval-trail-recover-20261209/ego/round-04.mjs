const task = await taskSpace('yinjia-prod-approval-fix-20261209')
const page = task.page('p1')
await page.goto('http://36.140.66.163:8090/#/panelx/list/QC_INSP_REC', { timeout: 60000 })
await page.waitForTimeout(8000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }
console.log(JSON.stringify(await page.evaluate(() => ({
  url: location.href,
  head: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 200),
  rows: [...document.querySelectorAll('.el-table__body tr')].slice(0, 8).map((tr) => (tr.innerText || '').replace(/\s+/g, ' ').trim()),
})), null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/yinjia-prod-approval-fix-20261209/round-04.png' })
