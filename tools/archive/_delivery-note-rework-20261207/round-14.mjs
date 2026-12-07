const task = await taskSpace('pick-main-material-20261104')
const page = task.page('p1')
const setKw = async (kw) => {
  await page.evaluate((v) => {
    const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => d.offsetParent && (d.querySelector('.el-dialog__title')?.textContent || '').includes('合单送货单'))
    const input = dlg?.querySelector('input[placeholder*="关键字"]')
    if (!input) return
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(input, v); input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true }))
    const btn = [...dlg.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === '查询')
    if (btn) btn.click()
  }, kw)
  await page.waitForTimeout(2000)
}
const pickFirst = async () => {
  await page.evaluate(() => {
    const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => d.offsetParent && (d.querySelector('.el-dialog__title')?.textContent || '').includes('合单送货单'))
    const cb = dlg?.querySelector('.el-table__body .el-checkbox input')
    if (cb) cb.click()
  })
  await page.waitForTimeout(2000)
}
await setKw('YJ-20261126-04')
await pickFirst()
await setKw('YJ-20261120-06')
await pickFirst()
const confirmed = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => d.offsetParent && (d.querySelector('.el-dialog__title')?.textContent || '').includes('合单送货单'))
  const btn = dlg ? [...dlg.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === '确定') : null
  if (btn) btn.click()
  return !!btn
})
await page.waitForTimeout(5000)
const merged = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => d.offsetParent && (d.querySelector('.el-dialog__title')?.textContent || '').trim() === '合单送货单')
  const rows = dlg ? [...dlg.querySelectorAll('.mdn-doc .el-table__body tr')] : []
  const firstRow = rows[0]
  return {
    docGroups: dlg?.querySelectorAll('.mdn-doc').length || 0,
    warn: dlg?.querySelector('.mdn-warn')?.textContent?.replace(/\s+/g, ' ').trim() || '',
    headers: dlg ? [...dlg.querySelectorAll('.mdn-doc .el-table__header th')].map((th) => (th.textContent || '').trim()) : [],
    firstRowText: firstRow ? (firstRow.innerText || '').replace(/\s+/g, ' ').trim() : '',
    disabledChecks: dlg ? [...dlg.querySelectorAll('.mdn-doc .el-table__body .el-checkbox input')].filter((i) => i.disabled).length : 0,
    text: (dlg?.innerText || '').slice(0, 500),
  }
})
console.log('confirmed', confirmed, 'merged', JSON.stringify(merged, null, 1))
// 双击第一行 → 添加备注
await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => d.offsetParent && (d.querySelector('.el-dialog__title')?.textContent || '').trim() === '合单送货单')
  const row = dlg?.querySelector('.mdn-doc .el-table__body tr')
  row?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }))
})
await page.waitForTimeout(800)
const prompt = await page.evaluate(() => ({
  title: document.querySelector('.el-message-box__title')?.textContent?.trim(),
  msg: document.querySelector('.el-message-box__message')?.textContent?.trim(),
  input: !!document.querySelector('.el-message-box__input input'),
}))
console.log('prompt', JSON.stringify(prompt))
await page.evaluate(() => {
  const input = document.querySelector('.el-message-box__input input')
  if (input) {
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(input, '测试备注'); input.dispatchEvent(new Event('input', { bubbles: true }))
  }
  const btn = [...document.querySelectorAll('.el-message-box__btns .el-button')].find((b) => (b.textContent || '').trim() === '确定')
  if (btn) btn.click()
})
await page.waitForTimeout(800)
const remark = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => d.offsetParent && (d.querySelector('.el-dialog__title')?.textContent || '').trim() === '合单送货单')
  const row = dlg?.querySelector('.mdn-doc .el-table__body tr')
  return { rowText: row ? (row.innerText || '').replace(/\s+/g, ' ').trim() : '' }
})
console.log('remark', JSON.stringify(remark))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/pick-main-material-20261104/delivery-round-14.png' })
// 关闭，不打印
await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => d.offsetParent && (d.querySelector('.el-dialog__title')?.textContent || '').trim() === '合单送货单')
  dlg?.querySelector('.el-dialog__headerbtn')?.click()
})
