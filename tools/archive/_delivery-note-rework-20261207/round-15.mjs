const task = await taskSpace('pick-main-material-20261104')
const page = task.page('p1')
await page.goto('http://36.140.66.163:8090/?_r=' + Date.now() + '#/panelx/list/PU_ORDER', { timeout: 30000 })
await page.waitForTimeout(6000)
// 打印 caret → 合单送货单
await page.evaluate(() => {
  const g = [...document.querySelectorAll('.tb-group')].find((x) => (x.textContent || '').includes('打印'))
  g?.querySelector('.tb-caret')?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
})
await page.waitForTimeout(700)
await page.evaluate(() => {
  const it = [...document.querySelectorAll('.ctx-item')].find((x) => (x.textContent || '').trim() === '合单送货单')
  it?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
})
await page.waitForTimeout(2200)
const pickHeaders = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => d.offsetParent && (d.querySelector('.el-dialog__title')?.textContent || '').includes('合单送货单'))
  return { headers: dlg ? [...dlg.querySelectorAll('.el-table__header th')].map((th) => (th.textContent || '').replace(/\s+/g, ' ').trim()) : [], text: (dlg?.innerText || '').slice(0, 200) }
})
console.log('pickHeaders', JSON.stringify(pickHeaders))
// 选第一张单 → 确定
await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => d.offsetParent && (d.querySelector('.el-dialog__title')?.textContent || '').includes('合单送货单'))
  dlg?.querySelector('.el-table__body .el-checkbox input')?.click()
})
await page.waitForTimeout(400)
await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => d.offsetParent && (d.querySelector('.el-dialog__title')?.textContent || '').includes('合单送货单'))
  const btn = dlg ? [...dlg.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === '确定') : null
  if (btn) btn.click()
})
await page.waitForTimeout(5000)
const merged = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => d.offsetParent && (d.querySelector('.el-dialog__title')?.textContent || '').trim() === '合单送货单')
  return {
    headers: dlg ? [...dlg.querySelectorAll('.mdn-doc .el-table__header th')].map((th) => (th.textContent || '').trim()) : [],
    text: (dlg?.innerText || '').slice(0, 220),
  }
})
console.log('merged', JSON.stringify(merged))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/pick-main-material-20261104/delivery-round-15.png' })
await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => d.offsetParent && (d.querySelector('.el-dialog__title')?.textContent || '').trim() === '合单送货单')
  dlg?.querySelector('.el-dialog__headerbtn')?.click()
})
