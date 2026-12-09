// 第四轮:列表只选单 → 点按钮进弹窗(填每箱数量/批次号 → 打印;下面列打印记录 + 重打/作废)
const task = await taskSpace('sdn-print-dialog-20261215')
const page = await task.page('p1')
await page.goto('http://127.0.0.1:8090/?v=' + Date.now() + '#/scm/supplierDeliveryNotes', { timeout: 90000 })
await page.waitForTimeout(6000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
} catch {}
console.log('LIST ' + JSON.stringify(await page.evaluate(() => ({
  cols: [...document.querySelectorAll('.sdn-page .el-table__header th')].map((th) => (th.textContent || '').trim()),
  total: (document.body.innerText.match(/共 \d+ 张送货单/) || [''])[0],
}))))
// 选第一张(点 radio 那一列的单元格)
await page.evaluate(() => {
  const tr = document.querySelector('.sdn-page .el-table__body tbody tr')
  if (tr) [...tr.querySelectorAll('td')][1].click()
})
await page.waitForTimeout(1200)
console.log('BAR ' + JSON.stringify(await page.evaluate(() => ({
  chips: [...document.querySelectorAll('.sdn-printbar .sdn-chip')].map((c) => (c.textContent || '').replace(/\s+/g, ' ').trim()),
  btn: (document.querySelector('.sdn-printbar .el-button') || {}).textContent || '',
}))))
await page.evaluate(() => {
  const b = document.querySelector('.sdn-printbar .el-button')
  if (b) b.click()
})
await page.waitForTimeout(2500)
console.log('DIALOG ' + JSON.stringify(await page.evaluate(() => {
  const dlg = document.querySelector('.sdl-dialog, .el-dialog')
  const rows = [...document.querySelectorAll('.sdl-table .el-table__body tbody tr')]
  return {
    open: !!dlg,
    head: (document.querySelector('.sdl-head') || {}).innerText || '',
    cols: [...document.querySelectorAll('.sdl-table .el-table__header th')].map((th) => (th.textContent || '').trim()),
    rowCount: rows.length,
    firstRow: rows[0] ? [...rows[0].querySelectorAll('td')].map((td) => (td.textContent || '').trim()).slice(0, 6) : [],
    batchInput: (document.querySelector('.sdl-table .el-input__inner') || {}).value || '',
    foot: (document.querySelector('.sdl-foot') || {}).innerText || '',
    recTitle: (document.querySelector('.sdl-rec-title') || {}).innerText || '',
  }
})))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/sdn-print-dialog-20261215/d1-dialog.png' })
