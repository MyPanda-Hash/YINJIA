const task = await taskSpace('pick-main-material-20261104')
const page = task.page('p1')
const opened = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => d.offsetParent && (d.querySelector('.el-dialog__title')?.textContent || '').trim() === '合单送货单')
  if (!dlg) return 'no-merged'
  const btn = [...dlg.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === '选择单据')
  if (!btn) return 'no-btn'
  btn.click()
  return 'clicked'
})
await page.waitForTimeout(2500)
const state = await page.evaluate(() => ({
  dialogs: [...document.querySelectorAll('.el-dialog')].filter((d) => d.offsetParent).map((d) => (d.querySelector('.el-dialog__title')?.textContent || '').trim()),
  pickerHasFilter: [...document.querySelectorAll('.el-dialog')].some((d) => d.offsetParent && (d.querySelector('.el-dialog__title')?.textContent || '').includes('合单送货单') && (d.textContent || '').includes('过滤已完成单据')),
}))
console.log('opened', opened, 'state', JSON.stringify(state))
// 取消选单窗,再关合单打印窗(不点确定并打印,避免落打印记录)
await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => d.offsetParent && (d.querySelector('.el-dialog__title')?.textContent || '').includes('选择采购订单'))
  if (!dlg) return
  const cancel = [...dlg.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === '取消')
  if (cancel) cancel.click()
})
await page.waitForTimeout(600)
await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => d.offsetParent && (d.querySelector('.el-dialog__title')?.textContent || '').trim() === '合单送货单')
  if (!dlg) return
  const x = dlg.querySelector('.el-dialog__headerbtn')
  if (x) x.click()
})
await page.waitForTimeout(600)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/pick-main-material-20261104/delivery-round-09.png' })
console.log('closed')
