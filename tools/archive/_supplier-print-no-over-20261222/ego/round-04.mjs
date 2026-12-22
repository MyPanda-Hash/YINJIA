const task = await useTaskSpace('supplier-print-no-over-20261222')
const page = task.page('p1')
const clicked = await page.evaluate(() => {
  const groups = [...document.querySelectorAll('.tb-group')]
  const g = groups.find((x) => (x.querySelector('.tb-main')?.textContent || '').includes('打印'))
  if (!g) return { ok: false, groups: groups.map((x) => (x.textContent || '').trim()) }
  const caret = g.querySelector('.tb-caret')
  if (caret) caret.click()
  return { ok: true, groupText: (g.textContent || '').trim() }
})
console.log('open print group=', JSON.stringify(clicked))
await page.waitForTimeout(500)
const items = await page.evaluate(() => [...document.querySelectorAll('.ctx-item')].map((x) => (x.textContent || '').trim()))
console.log('items=', JSON.stringify(items))
const picked = await page.evaluate(() => {
  const el = [...document.querySelectorAll('.ctx-item')].find((x) => (x.textContent || '').includes('打印订单无金额'))
  if (!el) return false
  el.click()
  return true
})
if (!picked) throw new Error('打印订单无金额 item not found')
await page.waitForTimeout(3000)
const info = await page.evaluate(() => {
  const dlgs = [...document.querySelectorAll('.el-dialog')].filter((d) => d.offsetParent !== null)
  const dlg = dlgs[dlgs.length - 1]
  if (!dlg) return { noDialog: true, body: document.body.innerText.slice(0, 800) }
  const headers = [...dlg.querySelectorAll('.el-table th')].map((t) => (t.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean)
  return {
    title: (dlg.querySelector('.el-dialog__title')?.textContent || '').trim(),
    quotaTip: [...dlg.querySelectorAll('.pup-quota-tip')].map((x) => (x.textContent || '').trim()),
    headers,
    hasGiftColumn: headers.includes('赠品数量'),
    oldOverRatioText: (dlg.innerText || '').includes('最高可超额'),
    text: (dlg.innerText || '').split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 50),
    inputs: [...dlg.querySelectorAll('input.el-input__inner')].slice(0, 12).map((i) => ({ value: i.value, placeholder: i.placeholder })),
  }
})
console.log(JSON.stringify(info, null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }
console.log('screenshot=', await page.screenshot({ path: 'C:/Users/Lenovo/ego/supplier-print-no-over-20261222/round-04-delivery-note-dialog.png' }))
