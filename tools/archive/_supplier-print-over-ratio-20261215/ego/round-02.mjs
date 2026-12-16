const task = await useTaskSpace('supplier-print-over-ratio-internal-20261215')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/#/scm/supplierAccount', { timeout: 30000 })
await page.waitForTimeout(3000)
const info = await page.evaluate(() => {
  const pageEl = document.querySelector('.sa-page')
  const defaults = document.querySelector('.sa-defaults')
  const inputs = defaults ? [...defaults.querySelectorAll('input')].map((i) => ({ value: i.value, cls: i.className })) : []
  const table = document.querySelector('.sa-page .el-table')
  const headers = table ? [...table.querySelectorAll('th')].map((t) => (t.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean) : []
  return {
    hash: location.hash,
    factory: localStorage.getItem('mes_factory'),
    defaultsText: (defaults?.innerText || '').replace(/\s+/g, ' ').trim(),
    defaultsInputs: inputs,
    tableHeaders: headers,
    rows: table ? [...table.querySelectorAll('.el-table__body tbody tr')].slice(0, 5).map((tr) => (tr.innerText || '').replace(/\s+/g, ' ').trim()) : [],
  }
})
console.log(JSON.stringify(info, null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }
console.log('screenshot=', await page.screenshot({ path: 'C:/Users/Lenovo/ego/supplier-print-over-ratio-internal-20261215/01-supplier-account-testdb.png' }))
