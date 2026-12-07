const task = await taskSpace('wo-insp-create-20261203')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/#/prod/plan/workOrderProgress', { timeout: 60000 })
await page.waitForTimeout(6000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }
const info = await page.evaluate(() => {
  const row = [...document.querySelectorAll('.wpb-grid-row')].find((e) => (e.textContent || '').includes('GD-2026-12-0002'))
  if (!row) return { found: false }
  row.scrollIntoView({ block: 'center' })
  return { found: true, text: (row.textContent || '').replace(/\s+/g, ' ').slice(0, 500) }
})
console.log(JSON.stringify(info, null, 2))
await page.waitForTimeout(800)
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-wo-insp-create-20261203/r11-kanban-after-report.png' })
