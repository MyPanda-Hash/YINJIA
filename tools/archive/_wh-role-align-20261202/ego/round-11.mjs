// round-11.mjs —— 先把标签页提到前台再截图
const task = await taskSpace('wh-role-align-20261202')
const page = task.page('p1')
const out = {}
await page.cdp('Page.bringToFront').catch((e) => { out.front = e.message })
await page.waitForTimeout(1200)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
} catch (e) { out.bounds = e.message }
try {
  await page.screenshot({ path: 'C:/YINJIA-main/tools/archive/_wh-role-align-20261202/_diag-front.png' })
  out.shot = 'ok'
} catch (e) { out.shot = 'fail: ' + e.message.slice(0, 120) }
out.url = await page.url()
out.tabs = (await task.tabs()).map((t) => ({ label: t.label, active: t.active, url: t.url }))
console.log(JSON.stringify(out, null, 2))
