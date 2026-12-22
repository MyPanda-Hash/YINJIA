const task = await useTaskSpace('supplier-label-by-delivery-20261222')
const page = task.page('p1')
const opened = await page.evaluate(() => {
  const groups = [...document.querySelectorAll('.tb-group')]
  const g = groups.find((x) => (x.querySelector('.tb-main')?.textContent || '').includes('打印'))
  if (!g) return false
  const caret = g.querySelector('.tb-caret')
  if (caret) caret.click()
  return true
})
if (!opened) throw new Error('打印 group not found')
await page.waitForTimeout(500)
const items = await page.evaluate(() => [...document.querySelectorAll('.ctx-item')].map((x) => (x.textContent || '').trim()))
console.log('items=', JSON.stringify(items))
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
  const poBlock = dlg.querySelector('.el-collapse-item:last-child')
  const tableRows = [...dlg.querySelectorAll('.el-table__body-wrapper tbody tr')].slice(0, 3).map((tr) => (tr.innerText || '').replace(/\s+/g, ' ').trim())
  return {
    title: (dlg.querySelector('.el-dialog__title')?.textContent || '').trim(),
    hasSupplierHint: bodyText.includes('供应商打印材料码必须按送货单打印'),
    hasDeliveryNoteTitle: bodyText.includes('已打印送货单（可据此打材料码）'),
    hasOrderRecordTitle: bodyText.includes('打印采购订单记录（可据此打材料码）'),
    hasLockedByDelivery: bodyText.includes('已按送货单带入'),
    lockNo: (dlg.querySelector('.mlq-lock-no')?.textContent || '').trim(),
    topRow: tableRows[0] || '',
    inputs: [...dlg.querySelectorAll('input.el-input__inner')].slice(0, 8).map((i) => ({ value: i.value, placeholder: i.placeholder })),
    collapseTitles: [...dlg.querySelectorAll('.el-collapse-item__header')].map((x) => (x.innerText || '').replace(/\s+/g, ' ').trim()),
    deliveryNoteText: poBlock ? (poBlock.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 400) : '',
  }
})
console.log(JSON.stringify(info, null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }
console.log('screenshot=', await page.screenshot({ path: 'C:/Users/Lenovo/ego/supplier-label-by-delivery-20261222/round-02-material-label-by-delivery.png' }))
