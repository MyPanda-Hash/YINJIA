// round-13:同一个接口的另一处消费者 —— 送料暂收单「选单」弹窗(SelectVoucherDialog)的页数是否也活了
const task = await taskSpace('merge-pick-paging-20261202')
const page = task.page('p1')

await page.evaluate(() => {
  [...document.querySelectorAll('.el-dialog__headerbtn')].filter((b) => b.offsetParent !== null).forEach((b) => b.click())
})
await page.waitForTimeout(1000)
await page.goto('http://localhost:5173/#/panelx/list/QC_RECV', { timeout: 30000 })
await page.waitForTimeout(4500)

const opened = await page.evaluate(() => {
  const spans = [...document.querySelectorAll('.tb-group .tb-main, .tb-main')]
  const sel = spans.find((s) => (s.textContent || '').trim() === '选单')
  if (!sel) return { ok: false, toolbar: [...document.querySelectorAll('.tb-main')].map((s) => (s.textContent || '').trim()) }
  sel.click()
  return { ok: true, cls: sel.className }
})
await page.waitForTimeout(6000)

const state = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => d.offsetParent !== null && d.querySelector('.el-pagination'))
  if (!dlg) {
    return {
      dialog: false,
      titles: [...document.querySelectorAll('.el-dialog')].filter((d) => d.offsetParent !== null).map((d) => (d.querySelector('.el-dialog__title') || {}).textContent || ''),
      msg: [...document.querySelectorAll('.el-message')].map((m) => (m.textContent || '').trim()),
    }
  }
  const pag = dlg.querySelector('.el-pagination')
  const next = pag.querySelector('.btn-next')
  return {
    dialog: true,
    title: (dlg.querySelector('.el-dialog__title') || {}).textContent || '',
    totalText: ((pag.querySelector('.el-pagination__total') || {}).textContent || '').trim(),
    pagerNums: [...pag.querySelectorAll('.el-pager li')].map((li) => (li.textContent || '').trim()).filter(Boolean),
    nextDisabled: next ? (next.classList.contains('is-disabled') || next.disabled) : null,
    rows: dlg.querySelectorAll('.el-table__body tbody tr').length,
  }
})
console.log(JSON.stringify({ opened, state }, null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/merge-pick-paging-20261202/round-13.png' })
