// round-10.mjs —— 诊断:截图能力是否只在组织架构页失效
const task = await taskSpace('wh-role-align-20261202')
const page = await task.newPage()
const out = {}
await page.goto('http://127.0.0.1:8090/#/login', { timeout: 40000 })
await page.waitForTimeout(2500)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
} catch (e) { out.bounds = e.message }
try {
  await page.screenshot({ path: 'C:/YINJIA-main/tools/archive/_wh-role-align-20261202/_diag-login.png' })
  out.shotLogin = 'ok'
} catch (e) { out.shotLogin = 'fail: ' + e.message.slice(0, 100) }
out.url = await page.url()
console.log(JSON.stringify(out, null, 2))
