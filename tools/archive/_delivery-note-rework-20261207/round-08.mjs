const task = await taskSpace('pick-main-material-20261104')
const page = task.page('p1')
const clickCtx = await page.evaluate(() => {
  const it = [...document.querySelectorAll('.ctx-item')].find((e) => (e.textContent || '').trim() === '合单送货单')
  if (!it) return 'no-item'
  it.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  return 'clicked'
})
await page.waitForTimeout(2500)
const pick = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => d.offsetParent && (d.querySelector('.el-dialog__title')?.textContent || '').includes('合单送货单'))
  const cbs = dlg ? [...dlg.querySelectorAll('.el-table__body .el-checkbox')].filter((e) => e.offsetParent) : []
  return {
    dialogs: [...document.querySelectorAll('.el-dialog')].filter((d) => d.offsetParent).map((d) => (d.querySelector('.el-dialog__title')?.textContent || '').trim()),
    hasFilterDone: !!(dlg && (dlg.textContent || '').includes('过滤已完成单据')),
    checkboxCount: cbs.length,
    text: dlg ? (dlg.innerText || '').slice(0, 400) : '',
  }
})
console.log('pick', JSON.stringify(pick, null, 1))
// 勾前两张单
const picked = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => d.offsetParent && (d.querySelector('.el-dialog__title')?.textContent || '').includes('合单送货单'))
  if (!dlg) return 0
  const cbs = [...dlg.querySelectorAll('.el-table__body .el-checkbox')].filter((e) => e.offsetParent)
  for (const cb of cbs.slice(0, 2)) {
    const input = cb.querySelector('input')
    if (input) input.click()
    else cb.click()
  }
  return cbs.length
})
await page.waitForTimeout(500)
const confirmed = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => d.offsetParent && (d.querySelector('.el-dialog__title')?.textContent || '').includes('合单送货单'))
  if (!dlg) return 'no-dialog'
  const btn = [...dlg.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === '确定')
  if (!btn) return 'no-btn'
  btn.click()
  return 'ok'
})
await page.waitForTimeout(5000)
const merged = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => d.offsetParent && (d.querySelector('.el-dialog__title')?.textContent || '').trim() === '合单送货单')
  return {
    dialogs: [...document.querySelectorAll('.el-dialog')].filter((d) => d.offsetParent).map((d) => (d.querySelector('.el-dialog__title')?.textContent || '').trim()),
    docGroups: dlg ? dlg.querySelectorAll('.mdn-doc').length : 0,
    lineX: dlg ? dlg.querySelectorAll('.mdn-x').length : 0,
    buttons: dlg ? [...dlg.querySelectorAll('button')].map((b) => (b.textContent || '').trim()).filter(Boolean) : [],
    hasGiftTip: !!(dlg && (dlg.textContent || '').includes('赠品在纸上单独占一行')),
    hasSelect: !!(dlg && (dlg.textContent || '').includes('选择单据')),
    text: dlg ? (dlg.innerText || '').slice(0, 600) : '',
  }
})
console.log('picked', picked, 'confirmed', confirmed)
console.log('merged', JSON.stringify(merged, null, 1))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/pick-main-material-20261104/delivery-round-08.png' })
