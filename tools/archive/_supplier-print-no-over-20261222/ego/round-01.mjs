const task = await createTaskSpace('supplier-print-no-over-20261222')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/', { timeout: 30000 })
await page.waitForTimeout(4000)
const info = await page.evaluate(() => ({
  url: location.href,
  hash: location.hash,
  title: document.title,
  factory: localStorage.getItem('mes_factory'),
  text: (document.body.innerText || '').slice(0, 800),
}))
console.log(JSON.stringify(info, null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }
console.log('screenshot=', await page.screenshot({ path: 'C:/Users/Lenovo/ego/supplier-print-no-over-20261222/round-01.png' }))
