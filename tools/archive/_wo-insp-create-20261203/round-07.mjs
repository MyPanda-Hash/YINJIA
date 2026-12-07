const task = await taskSpace('wo-insp-create-20261203')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/#/prod/plan/workOrderProgress', { timeout: 60000 })
await page.waitForTimeout(5000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }
console.log(JSON.stringify(await page.evaluate(() => ({
  hash: location.hash,
  inputs: [...document.querySelectorAll('input')].map((i) => ({ ph: i.placeholder, cls: i.className.slice(0, 30) })).slice(0, 15),
  buttons: [...document.querySelectorAll('button')].map((b) => (b.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 20),
  body: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 700),
})), null, 2))
