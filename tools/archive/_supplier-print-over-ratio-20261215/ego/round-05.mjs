const task = await useTaskSpace('supplier-print-over-ratio-internal-20261215')
const page = task.page('p1')
await page.waitForFunction(() => {
  const dlgs = [...document.querySelectorAll('.el-dialog')].filter((d) => d.offsetParent !== null)
  const dlg = dlgs[dlgs.length - 1]
  if (!dlg) return false
  const masks = [...dlg.querySelectorAll('.el-loading-mask')].filter((m) => m.offsetParent !== null)
  return masks.length === 0
}, undefined, { timeout: 15000 })
await page.waitForTimeout(800)
const info = await page.evaluate(() => {
  const dlgs = [...document.querySelectorAll('.el-dialog')].filter((d) => d.offsetParent !== null)
  const dlg = dlgs[dlgs.length - 1]
  if (!dlg) return { noDialog: true }
  const rows = [...dlg.querySelectorAll('.el-table__body tbody tr')]
  return {
    title: (dlg.querySelector('.el-dialog__title')?.textContent || '').trim(),
    quotaTip: [...dlg.querySelectorAll('.pup-quota-tip')].map((x) => (x.textContent || '').trim()),
    radios: [...dlg.querySelectorAll('.el-radio')].map((x) => ({ text: (x.textContent || '').trim(), checked: !!x.querySelector('input:checked') || x.className.includes('is-checked') })),
    rowCount: rows.length,
    rows: rows.slice(0, 3).map((tr) => (tr.innerText || '').replace(/\s+/g, ' ').trim()),
    inputs: [...dlg.querySelectorAll('input.el-input__inner')].map((i) => ({ value: i.value, placeholder: i.placeholder, cls: i.className })),
    foot: (dlg.querySelector('.pup-foot')?.innerText || '').replace(/\s+/g, ' ').trim(),
  }
})
console.log(JSON.stringify(info, null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch (e) { console.log('restore skip: ' + e.message) }
console.log('screenshot=', await page.screenshot({ path: 'C:/Users/Lenovo/ego/supplier-print-over-ratio-internal-20261215/02-internal-delivery-note-dialog.png' }))
