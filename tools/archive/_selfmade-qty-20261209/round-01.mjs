const task = await taskSpace('selfmade-qty-20261209')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/rd/selfmadeEntry', { timeout: 45000 })
await page.waitForTimeout(3500)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }
console.log(JSON.stringify(await page.evaluate(() => ({
  hash: location.hash,
  title: document.title,
  body: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 600),
})), null, 2))
await page.screenshot({ path: 'D:/workspace/yinjia/tools/archive/_selfmade-qty-20261209/round-01.png' })
