const task = await taskSpace('label-diag-20261210')
const page = task.page('p1')
await page.goto('file:///D:/workspace/yinjia/_scratch/label-diag/card.html', { timeout: 30000 })
await page.waitForTimeout(800)
await page.cdp('Emulation.setDeviceMetricsOverride', { width: 283, height: 378, deviceScaleFactor: 2, mobile: false })
await page.waitForTimeout(400)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }
const info = await page.evaluate(() => {
  const c = document.querySelector('.card')
  const q = document.querySelector('.card .qr')
  const r = (el) => el ? (({x,y,width,height}) => [Math.round(x),Math.round(y),Math.round(width),Math.round(height)])(el.getBoundingClientRect()) : null
  return { card: r(c), qr: r(q), rows: [...document.querySelectorAll('.card .f')].map((el) => (el.textContent||'').replace(/\s+/g,' ').trim()), scrollH: document.documentElement.scrollHeight }
})
console.log(JSON.stringify(info, null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/label-diag-20261210/card-75x100.png' })
console.log('shot ok')
