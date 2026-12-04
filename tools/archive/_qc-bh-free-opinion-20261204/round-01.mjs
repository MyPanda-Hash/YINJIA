const task = await taskSpace('qc-bh-note-20261204')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/QC_BHC', { timeout: 30000 })
await page.waitForTimeout(6000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }
const info = await page.evaluate(() => ({
  hash: location.hash,
  title: document.title,
  hasLogin: !!document.querySelector('input[placeholder*="账号"]'),
  body: (document.body.innerText || '').slice(0, 400),
}))
console.log(JSON.stringify(info, null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/qc-bh-note-20261204/round-01.png' })
