// round-11:标签「订单编号」改成 工单号#工单行号(2026-12-06 用户口径)
const OUT = 'D:/YINJIA-main/tools/archive/_semi-print-pick-photo-20261205/ego'
const task = await taskSpace('semi-print-pick-photo-20261205')
const page = task.page('p1')
await page.goto('file:///D:/YINJIA-main/_scratch/semi-label-preview/labels.html', { timeout: 60000 })
await page.waitForTimeout(700)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch (e) { console.log('window skip: ' + e.message) }
const rows = await page.evaluate(() => {
  const lbl = document.querySelector('.lbl')
  return lbl ? [...lbl.querySelectorAll('.row')].map((r) => (r.textContent || '').replace(/\s+/g, ' ').trim()) : null
})
console.log('label rows =', JSON.stringify(rows))
console.log('shot =', await page.screenshot({ path: `${OUT}/46-semi-label-order-no-wo-line.png` }))
await task.finish({ keep: [] })
