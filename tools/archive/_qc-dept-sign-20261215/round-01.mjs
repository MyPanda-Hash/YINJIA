const task = await createTaskSpace('qc-dept-sign-20261215')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/QC_SCP', { timeout: 30000 })
try {
  await page.waitForSelector('.approval-sheet', { timeout: 8000 })
} catch (e) {
  console.log('no approval-sheet yet: ' + e.message)
}
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
} catch (e) { console.log('restore skip: ' + e.message) }
console.log(JSON.stringify(await page.evaluate(() => ({
  hash: location.hash,
  title: document.title,
  hasLogin: !!document.querySelector('input[placeholder*="密码"]'),
  panels: [...document.querySelectorAll('.el-tab-pane, .el-tabs__item')].map(e => (e.textContent || '').trim()).slice(0, 12),
  bodyText: (document.body.innerText || '').slice(0, 500),
})), null, 2))
await page.screenshot({ path: 'D:/YINJIA-main/_scratch/ego-qc-dept-sign-20261215/round-01.png' })
console.log('shot saved')
