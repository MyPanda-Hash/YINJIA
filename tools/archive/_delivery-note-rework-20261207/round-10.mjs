const task = await taskSpace('pick-main-material-20261104')
const page = task.page('p1')
await page.goto('http://36.140.66.163:8090/?_r=' + Date.now() + '#/panelx/list/PU_ORDER', { timeout: 30000 })
await page.waitForTimeout(5000)
// 打开打印菜单 → 合单送货单
await page.evaluate(() => {
  const g = [...document.querySelectorAll('.tb-group')].find((x) => (x.textContent || '').includes('打印'))
  const caret = g?.querySelector('.tb-caret')
  if (caret) caret.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
})
await page.waitForTimeout(700)
await page.evaluate(() => {
  const it = [...document.querySelectorAll('.ctx-item')].find((x) => (x.textContent || '').trim() === '合单送货单')
  if (it) it.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
})
await page.waitForTimeout(2200)
await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => d.offsetParent && (d.querySelector('.el-dialog__title')?.textContent || '').includes('合单送货单'))
  const cb = dlg?.querySelector('.el-table__body .el-checkbox input')
  if (cb) cb.click()
})
await page.waitForTimeout(400)
await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => d.offsetParent && (d.querySelector('.el-dialog__title')?.textContent || '').includes('合单送货单'))
  const btn = dlg ? [...dlg.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === '确定') : null
  if (btn) btn.click()
})
await page.waitForTimeout(5000)
const before = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => d.offsetParent && (d.querySelector('.el-dialog__title')?.textContent || '').trim() === '合单送货单')
  return { docs: dlg?.querySelectorAll('.mdn-doc').length || 0, text: (dlg?.innerText || '').slice(0, 200) }
})
// 清空 → 全选,验证数量被补回
await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => d.offsetParent && (d.querySelector('.el-dialog__title')?.textContent || '').trim() === '合单送货单')
  const btn = dlg ? [...dlg.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === '清空') : null
  if (btn) btn.click()
})
await page.waitForTimeout(400)
await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => d.offsetParent && (d.querySelector('.el-dialog__title')?.textContent || '').trim() === '合单送货单')
  const btn = dlg ? [...dlg.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === '全选') : null
  if (btn) btn.click()
})
await page.waitForTimeout(500)
const after = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => d.offsetParent && (d.querySelector('.el-dialog__title')?.textContent || '').trim() === '合单送货单')
  const vals = dlg ? [...dlg.querySelectorAll('.el-input__inner')].map((i) => i.value) : []
  return { docs: dlg?.querySelectorAll('.mdn-doc').length || 0, qtyVals: vals.slice(0, 6), buttons: dlg ? [...dlg.querySelectorAll('button')].map((b) => b.textContent.trim()).filter(Boolean) : [] }
})
console.log('before', JSON.stringify(before))
console.log('after', JSON.stringify(after))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/pick-main-material-20261104/delivery-round-10.png' })
// 关闭,不出纸
await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => d.offsetParent && (d.querySelector('.el-dialog__title')?.textContent || '').trim() === '合单送货单')
  const x = dlg?.querySelector('.el-dialog__headerbtn')
  if (x) x.click()
})
