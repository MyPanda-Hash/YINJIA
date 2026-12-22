const task = await useTaskSpace('supplier-label-by-delivery-20261222')
const page = task.page('p1')
await page.keyboard.press('Escape')
await page.waitForTimeout(800)
await page.evaluate(() => {
  const groups = [...document.querySelectorAll('.tb-group')]
  const g = groups.find((x) => (x.querySelector('.tb-main')?.textContent || '').includes('打印'))
  if (g) g.querySelector('.tb-caret')?.click()
})
await page.waitForTimeout(500)
const picked = await page.evaluate(() => {
  const el = [...document.querySelectorAll('.ctx-item')].find((x) => (x.textContent || '').trim() === '打印订单无金额')
  if (!el) return false
  el.click()
  return true
})
if (!picked) throw new Error('打印订单无金额 item not found')
await page.waitForTimeout(4000)
const before = await page.evaluate(() => {
  const dlgs = [...document.querySelectorAll('.el-dialog')].filter((d) => d.offsetParent !== null)
  const dlg = dlgs[dlgs.length - 1]
  return {
    title: (dlg?.querySelector('.el-dialog__title')?.textContent || '').trim(),
    hasRecord: (dlg?.innerText || '').includes('MP-TEST-LABEL-20261222-01'),
    text: (dlg?.innerText || '').split('\n').map((s) => s.trim()).filter(Boolean).filter((s) => s.includes('已打印') || s.includes('MP-TEST-LABEL')).slice(0, 12),
  }
})
console.log('before=', JSON.stringify(before, null, 2))
const clicked = await page.evaluate(() => {
  const dlgs = [...document.querySelectorAll('.el-dialog')].filter((d) => d.offsetParent !== null)
  const dlg = dlgs[dlgs.length - 1]
  if (!dlg) return false
  const row = [...dlg.querySelectorAll('.el-table__body-wrapper tbody tr')].find((tr) => (tr.innerText || '').includes('MP-TEST-LABEL-20261222-01'))
  const btn = row ? [...row.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === '重打') : null
  if (!btn) return false
  btn.click()
  return true
})
if (!clicked) throw new Error('reprint button not found')
await page.waitForTimeout(800)
const prompt = await page.evaluate(() => {
  const boxes = [...document.querySelectorAll('.el-message-box')].filter((b) => b.offsetParent !== null)
  const b = boxes[boxes.length - 1]
  return {
    title: (b?.querySelector('.el-message-box__title')?.textContent || '').trim(),
    message: (b?.querySelector('.el-message-box__message')?.textContent || '').trim(),
    inputValue: b?.querySelector('input')?.value,
  }
})
console.log('prompt=', JSON.stringify(prompt, null, 2))
await page.evaluate(() => {
  const boxes = [...document.querySelectorAll('.el-message-box')].filter((b) => b.offsetParent !== null)
  const b = boxes[boxes.length - 1]
  const btn = b ? [...b.querySelectorAll('button')].find((x) => (x.textContent || '').trim() === '取消') : null
  if (btn) btn.click()
})
await page.waitForTimeout(500)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }
console.log('screenshot=', await page.screenshot({ path: 'C:/Users/Lenovo/ego/supplier-label-by-delivery-20261222/round-14-reprint-copies-prompt.png' }))
