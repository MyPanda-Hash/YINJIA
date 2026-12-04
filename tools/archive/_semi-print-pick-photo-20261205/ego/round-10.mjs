// round-10:补打印标签版式截图(12-20 补打,纸上仍是 12-04 那套批次/生产日期/重量)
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
console.log('shot =', await page.screenshot({ path: `${OUT}/45-semi-label-reprint-same-batch.png` }))
await task.finish({ keep: [] })
