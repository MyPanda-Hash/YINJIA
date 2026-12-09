// round-02:看清采购订单面板的真实状态(数据/工具栏/左栏),别再瞎猜
const task = await taskSpace('po-label-batch-one-20261209')
const page = task.page('p1')

await page.goto('http://localhost:5173/#/panelx/list/PU_ORDER', { timeout: 30000 })
await page.waitForTimeout(9000)

const info = await page.evaluate(() => {
  const pick = (sel) => [...document.querySelectorAll(sel)]
  const txt = (el, n = 120) => (el ? (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, n) : '')
  const listEl = document.querySelector('.panelx-list')
  return {
    hash: location.hash,
    title: document.title,
    hasList: !!listEl,
    firstText: txt(listEl, 200),
    tbMains: pick('.tb-main .act-name').map((e) => txt(e, 20)),
    groups: pick('.tb-group').map((g) => txt(g, 40)),
    railRows: pick('.rail, .dsr, [class*="rail"] tbody tr, .dsr-row').length,
    railTexts: pick('[class*="dsr-item"], [class*="rail"] .doc-no').slice(0, 5).map((e) => txt(e, 30)),
    tableHeaders: pick('.el-table__header th').slice(0, 12).map((e) => txt(e, 12)),
    bodyRows: pick('.el-table__body tbody tr').length,
    emptyText: txt(document.querySelector('.el-table__empty-text'), 40),
    errors: pick('.el-message--error, .el-notification').map((e) => txt(e, 80)),
  }
})
console.log('PANEL ' + JSON.stringify(info, null, 1))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch {}
await page.screenshot({ path: 'C:/Users/Lenovo/ego/po-label-batch-one-20261209/round-02.png' })
