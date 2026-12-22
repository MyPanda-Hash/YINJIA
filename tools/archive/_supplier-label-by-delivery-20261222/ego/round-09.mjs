const task = await useTaskSpace('supplier-label-by-delivery-20261222')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/#/panelx/list/SUPPLIER_PU_ORDER', { timeout: 30000 })
await page.waitForTimeout(4000)
await page.evaluate(() => {
  const groups = [...document.querySelectorAll('.tb-group')]
  const g = groups.find((x) => (x.querySelector('.tb-main')?.textContent || '').includes('打印'))
  if (g) g.querySelector('.tb-caret')?.click()
})
await page.waitForTimeout(500)
const picked = await page.evaluate(() => {
  const el = [...document.querySelectorAll('.ctx-item')].find((x) => (x.textContent || '').trim() === '打印材料码')
  if (!el) return false
  el.click()
  return true
})
if (!picked) throw new Error('打印材料码 item not found')
await page.waitForTimeout(4000)
const info = await page.evaluate(() => {
  const dlgs = [...document.querySelectorAll('.el-dialog')].filter((d) => d.offsetParent !== null)
  const dlg = dlgs[dlgs.length - 1]
  if (!dlg) return { noDialog: true, body: document.body.innerText.slice(0, 1000) }
  const bodyText = (dlg.innerText || '')
  const rows = [...dlg.querySelectorAll('.el-table__body-wrapper tbody tr')].slice(0, 1).map((tr) => (tr.innerText || '').replace(/\s+/g, ' ').trim())
  return {
    title: (dlg.querySelector('.el-dialog__title')?.textContent || '').trim(),
    hasDeliveryNoteTitle: bodyText.includes('已打印送货单（可据此打材料码）'),
    hasLockedByDelivery: bodyText.includes('已按送货单带入'),
    lockNo: (dlg.querySelector('.mlq-lock-no')?.textContent || '').trim(),
    topRow: rows[0] || '',
    inputs: [...dlg.querySelectorAll('input.el-input__inner')].slice(0, 8).map((i) => ({ value: i.value, placeholder: i.placeholder })),
    collapseTitles: [...dlg.querySelectorAll('.el-collapse-item__header')].map((x) => (x.innerText || '').replace(/\s+/g, ' ').trim()),
    bodyHasDeliveryNoteNo: bodyText.includes('MP-TEST-LABEL-20261222-01'),
  }
})
console.log(JSON.stringify(info, null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }
console.log('screenshot=', await page.screenshot({ path: 'C:/Users/Lenovo/ego/supplier-label-by-delivery-20261222/round-09-material-label-delivery-qty40.png' }))
