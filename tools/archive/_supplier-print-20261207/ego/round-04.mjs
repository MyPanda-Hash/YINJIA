const task = await taskSpace('pick-main-material-20261104')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8091/#/panelx/list/SUPPLIER_PU_ORDER', { timeout: 30000 })
await page.waitForTimeout(6000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }
console.log(JSON.stringify(await page.evaluate(() => ({
  hash: location.hash,
  dateInputs: [...document.querySelectorAll('.dsr-date input')].map((i) => i.value),
  rail: (document.querySelector('.doc-select-rail')?.innerText || '').replace(/\s+/g, ' ').slice(0, 260),
})), null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/_supplier-print-20261207/round-04.png' })
