const task = await taskSpace('tcin-date-default-20261204')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/QC_TC_IN', { timeout: 40000 })
await page.waitForTimeout(4000)
const info = await page.evaluate(() => ({
  hash: location.hash,
  inputs: [...document.querySelectorAll('input')].map((i) => ({ ph: i.placeholder || '', val: i.value })),
  selects: [...document.querySelectorAll('.el-select')].map((s) => (s.textContent || '').replace(/\s+/g, ' ').trim()),
  buttons: [...document.querySelectorAll('button')].map((b) => (b.textContent || '').replace(/\s+/g, ' ').trim()).slice(0, 12),
  bodyHead: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 300),
}))
console.log(JSON.stringify(info, null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/vigna/ego/tcin-date-20261204/round-01.png' })
