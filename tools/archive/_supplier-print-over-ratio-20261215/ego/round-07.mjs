const task = await useTaskSpace('supplier-print-over-ratio-internal-20261215')
const page = task.page('p1')
await page.keyboard.press('Escape')
await page.waitForTimeout(600)
const opened = await page.evaluate(() => {
  const groups = [...document.querySelectorAll('.tb-group')]
  const g = groups.find((x) => (x.querySelector('.tb-main')?.textContent || '').includes('打印'))
  g?.querySelector('.tb-caret')?.click()
  return !!g
})
if (!opened) throw new Error('打印 group not found')
await page.waitForTimeout(400)
const items = await page.evaluate(() => [...document.querySelectorAll('.ctx-item')].map((x) => (x.textContent || '').trim()))
console.log('items=', JSON.stringify(items))
const picked = await page.evaluate(() => {
  const el = [...document.querySelectorAll('.ctx-item')].find((x) => (x.textContent || '').includes('打印材料码'))
  if (!el) return false
  el.click()
  return true
})
if (!picked) throw new Error('打印材料码 item not found')
await page.waitForTimeout(1000)
await page.waitForFunction(() => {
  const dlgs = [...document.querySelectorAll('.el-dialog')].filter((d) => d.offsetParent !== null)
  const dlg = dlgs[dlgs.length - 1]
  if (!dlg) return false
  const masks = [...dlg.querySelectorAll('.el-loading-mask')].filter((m) => m.offsetParent !== null)
  return masks.length === 0
}, undefined, { timeout: 15000 })
await page.waitForTimeout(800)
const info = await page.evaluate(() => {
  const dlgs = [...document.querySelectorAll('.el-dialog')].filter((d) => d.offsetParent !== null)
  const dlg = dlgs[dlgs.length - 1]
  if (!dlg) return { noDialog: true, body: document.body.innerText.slice(0, 600) }
  const rows = [...dlg.querySelectorAll('.el-table__body tbody tr')]
  return {
    title: (dlg.querySelector('.el-dialog__title')?.textContent || '').trim(),
    text: (dlg.innerText || '').split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 80),
    rows: rows.slice(0, 5).map((tr) => (tr.innerText || '').replace(/\s+/g, ' ').trim()),
    numbers: [...dlg.querySelectorAll('input.el-input__inner')].map((i) => i.value),
    tipChips: [...dlg.querySelectorAll('.mlq-chip')].map((x) => (x.textContent || '').replace(/\s+/g, ' ').trim()),
  }
})
console.log(JSON.stringify(info, null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch (e) { console.log('restore skip: ' + e.message) }
console.log('screenshot=', await page.screenshot({ path: 'C:/Users/Lenovo/ego/supplier-print-over-ratio-internal-20261215/04-internal-material-label-dialog.png' }))
