const task = await taskSpace('sdn-print-dialog-20261215')
const page = await task.page('p1')
await page.goto('http://127.0.0.1:8090/?v=' + Date.now() + '#/scm/supplierDeliveryNotes', { timeout: 90000 })
await page.waitForTimeout(6000)
try { const w = await page.cdp('Browser.getWindowForTarget', {}); if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } }) } catch {}
console.log('LIST ' + JSON.stringify(await page.evaluate(() => ({
  links: document.querySelectorAll('.sdn-link').length,
  cols: [...document.querySelectorAll('.sdn-page .el-table__header th')].map((th) => (th.textContent || '').trim()),
  total: (document.body.innerText.match(/共 \d+ 张送货单/) || [''])[0],
}))))
const r = await page.evaluate(() => {
  const tr = document.querySelector('.sdn-page .el-table__body tbody tr')
  if (!tr) return { ok: false }
  const ev = new MouseEvent('dblclick', { bubbles: true })
  tr.dispatchEvent(ev)
  return { ok: true }
})
console.log('DBLCLICK ' + JSON.stringify(r))
await page.waitForTimeout(2500)
console.log('DIALOG ' + JSON.stringify(await page.evaluate(() => ({
  open: !!document.querySelector('.sdl-table'),
  head: (document.querySelector('.sdl-head') || {}).innerText || '',
  batch: (document.querySelector('.sdl-table .el-input__inner') || {}).value || '',
}))))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/sdn-print-dialog-20261215/d4-dblclick.png' })
