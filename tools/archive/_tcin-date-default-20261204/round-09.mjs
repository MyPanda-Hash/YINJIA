const task = await taskSpace('tcin-date-default-20261204')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/#/panelx/list/QC_TC_IN', { timeout: 45000 })
await page.waitForTimeout(9000)
const info = await page.evaluate(() => ({
  hash: location.hash,
  title: document.title,
  inputs: [...document.querySelectorAll('input')].map((i) => i.placeholder || ''),
  selects: [...document.querySelectorAll('.el-select')].map((s) => (s.textContent || '').replace(/\s+/g, ' ').trim()),
  buttons: [...document.querySelectorAll('button')].map((b) => (b.textContent || '').replace(/\s+/g, ' ').trim()).slice(0, 8),
  railRows: [...document.querySelectorAll('.dsr-no')].map((el) => (el.textContent || '').trim()).slice(0, 5),
  total: (() => { const el = document.querySelector('.doc-select-rail'); return el ? (el.textContent || '').replace(/\s+/g, ' ').slice(0, 100) : '' })(),
}))
console.log(JSON.stringify(info, null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/vigna/ego/tcin-date-20261204/round-09-8090.png' })
