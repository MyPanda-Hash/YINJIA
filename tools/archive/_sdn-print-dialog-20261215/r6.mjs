const task = await taskSpace('sdn-print-dialog-20261215')
const page = await task.page('p1')
await page.goto('http://127.0.0.1:8090/?v=' + Date.now() + '#/scm/supplierDeliveryNotes', { timeout: 90000 })
await page.waitForTimeout(6000)
try { const w = await page.cdp('Browser.getWindowForTarget', {}); if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } }) } catch {}
await page.evaluate(() => { const tr = document.querySelector('.sdn-page .el-table__body tbody tr'); if (tr) tr.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })) })
await page.waitForTimeout(2500)
console.log('DLG ' + JSON.stringify(await page.evaluate(() => ({
  unify: (document.querySelector('.sdl-unify') || {}).innerText || '',
  inputs: [...document.querySelectorAll('.sdl-unify .el-input__inner')].map((i) => i.value),
  rowCells: [...document.querySelectorAll('.sdl-table .el-table__body tbody tr')].map((tr) => [...tr.querySelectorAll('td')].map((td) => (td.textContent || '').trim()).slice(0, 4)),
  foot: (document.querySelector('.sdl-foot') || {}).innerText || '',
  hasOptional: (document.body.innerText || '').includes('可不填'),
}))))
// 改统一批次号,看行是否跟着变
await page.evaluate(() => {
  const inp = document.querySelector('.sdl-unify .el-input__inner')
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  setter.call(inp, '20261209-99'); inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true })); inp.blur()
})
await page.waitForTimeout(800)
console.log('AFTER ' + JSON.stringify(await page.evaluate(() => ({
  rowBatch: [...document.querySelectorAll('.sdl-table .el-table__body tbody tr')].map((tr) => [...tr.querySelectorAll('td')].map((td) => (td.textContent || '').trim())[2]),
}))))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/sdn-print-dialog-20261215/d5-unified.png' })
