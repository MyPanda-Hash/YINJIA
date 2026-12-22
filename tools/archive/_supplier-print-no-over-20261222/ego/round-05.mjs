const task = await useTaskSpace('supplier-print-no-over-20261222')
const page = task.page('p1')
await page.keyboard.press('Escape')
await page.waitForTimeout(800)
const opened = await page.evaluate(() => {
  const groups = [...document.querySelectorAll('.tb-group')]
  const g = groups.find((x) => (x.querySelector('.tb-main')?.textContent || '').includes('打印'))
  if (!g) return false
  const caret = g.querySelector('.tb-caret')
  if (caret) caret.click()
  return true
})
if (!opened) throw new Error('打印 group not found')
await page.waitForTimeout(500)
const picked = await page.evaluate(() => {
  const el = [...document.querySelectorAll('.ctx-item')].find((x) => (x.textContent || '').trim() === '打印材料码')
  if (!el) return false
  el.click()
  return true
})
if (!picked) throw new Error('打印材料码 item not found')
await page.waitForTimeout(3500)
const info = await page.evaluate(() => {
  const dlgs = [...document.querySelectorAll('.el-dialog')].filter((d) => d.offsetParent !== null)
  const dlg = dlgs[dlgs.length - 1]
  if (!dlg) return { noDialog: true, body: document.body.innerText.slice(0, 800) }
  const tipTexts = [...dlg.querySelectorAll('.mlq-tip')].map((x) => (x.textContent || '').trim())
  const headers = [...dlg.querySelectorAll('.el-table th')].map((t) => (t.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean)
  return {
    title: (dlg.querySelector('.el-dialog__title')?.textContent || '').trim(),
    barText: (dlg.querySelector('.mlq-bar')?.innerText || '').replace(/\s+/g, ' ').trim(),
    tipTexts,
    headers: headers.slice(0, 16),
    hasOverRatioRatio: (dlg.innerText || '').includes('最高超额比例'),
    hasNoOverText: (dlg.innerText || '').includes('不允许超送'),
  }
})
console.log(JSON.stringify(info, null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }
console.log('screenshot=', await page.screenshot({ path: 'C:/Users/Lenovo/ego/supplier-print-no-over-20261222/round-05-material-label-dialog.png' }))
