// round-01:打开生产工单页,确认「补工单」按钮/两列/弹窗入口都在
const task = await taskSpace('replenish-wo-20261209')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/prod/plan/workOrderList', { timeout: 30000 })
await page.waitForTimeout(4000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }

const info = await page.evaluate(() => {
  const txt = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim()
  const btns = [...document.querySelectorAll('.wol-btns button, .wol-btns .el-dropdown')].map(txt)
  const heads = [...document.querySelectorAll('.wol-table th')].map(txt)
  const rows = [...document.querySelectorAll('.wol-table .el-table__body tr')].slice(0, 3)
  return {
    hash: location.hash,
    login: !!document.querySelector('input[placeholder*="账号"]'),
    btns,
    hasReplenishCol: heads.some((h) => h.includes('是否补工单')),
    hasSourceCol: heads.some((h) => h.includes('补工单来源')),
    rowCount: document.querySelectorAll('.wol-table .el-table__body tr').length,
    firstRows: rows.map((tr) => txt(tr).slice(0, 80)),
  }
})
console.log(JSON.stringify(info, null, 2))
await page.screenshot({ path: 'D:/workspace/yinjia/tools/archive/_replenish-20261209/ego/round-01-list.png' })
