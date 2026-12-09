// 弹窗内:批次号自动带出 → 勾行 → 填每箱数量 → 打印 → 看记录出现
const task = await taskSpace('sdn-print-dialog-20261215')
const page = await task.page('p1')
await page.goto('http://127.0.0.1:8090/?v=' + Date.now() + '#/scm/supplierDeliveryNotes', { timeout: 90000 })
await page.waitForTimeout(6000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
} catch {}
await page.evaluate(() => {
  const tr = document.querySelector('.sdn-page .el-table__body tbody tr')
  if (tr) [...tr.querySelectorAll('td')][1].click()
})
await page.waitForTimeout(1200)
await page.evaluate(() => document.querySelector('.sdn-printbar .el-button')?.click())
await page.waitForTimeout(2500)
console.log('DIALOG ' + JSON.stringify(await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.sdl-table .el-table__body tbody tr')]
  return {
    batch: rows.map((tr) => (tr.querySelector('.el-input__inner') || {}).value || ''),
    boxes: rows.map((tr) => (tr.querySelector('.el-input-number .el-input__inner') || {}).value || ''),
  }
})))
// 全选可打的行
await page.evaluate(() => document.querySelector('.sdl-table .el-table__header .el-checkbox')?.click())
await page.waitForTimeout(800)
// 每箱数量填 100
await page.evaluate(() => {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  for (const tr of document.querySelectorAll('.sdl-table .el-table__body tbody tr')) {
    const inp = tr.querySelector('.el-input-number .el-input__inner')
    if (!inp || inp.disabled) continue
    setter.call(inp, '100')
    inp.dispatchEvent(new Event('input', { bubbles: true }))
    inp.dispatchEvent(new Event('change', { bubbles: true }))
    inp.blur()
  }
})
await page.waitForTimeout(900)
console.log('READY ' + JSON.stringify(await page.evaluate(() => ({
  foot: (document.querySelector('.sdl-foot') || {}).innerText || '',
  boxes: [...document.querySelectorAll('.sdl-table .el-table__body tbody tr')]
    .map((tr) => (tr.querySelector('.el-input-number .el-input__inner') || {}).value || ''),
}))))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/sdn-print-dialog-20261215/d2-filled.png' })
// 点打印(会弹系统打印框,JS 侧可能超时;BFF 已提交)
await page.evaluate(() => {
  const btns = [...document.querySelectorAll('.sdl-foot .el-button')]
  const go = btns.find((b) => /打印材料码/.test(b.textContent || ''))
  if (go) go.click()
})
await page.waitForTimeout(6000)
console.log('AFTER ' + JSON.stringify(await page.evaluate(() => ({
  dialogOpen: !!document.querySelector('.sdl-dialog'),
  rec: (document.querySelector('.sdl-rec-title') || {}).innerText || '',
}))))
