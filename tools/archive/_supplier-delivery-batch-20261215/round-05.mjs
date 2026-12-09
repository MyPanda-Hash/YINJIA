// UI 验收(8090 新包):①工具栏按钮跳转 ②列表勾一批 ③右栏合并明细
const task = await taskSpace('supplier-delivery-batch-20261215')
const page = await task.page('p1')
await page.goto('http://127.0.0.1:8090/#/scm/supplierPrint', { timeout: 60000 })
await page.waitForTimeout(5000)
const before = await page.evaluate(() => ({
  hasBtn: [...document.querySelectorAll('.toolbar-query-btn')].map((b) => (b.textContent || '').trim()).filter(Boolean),
}))
console.log('toolbar buttons:', JSON.stringify(before))
// 点「历史送货单打印」
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.toolbar-query-btn')].find((x) => (x.textContent || '').includes('历史送货单打印'))
  if (b) b.click()
})
await page.waitForTimeout(4000)
console.log('after jump:', JSON.stringify(await page.evaluate(() => ({
  hash: location.hash,
  title: (document.querySelector('.sdn-title') || {}).textContent || '',
  back: (document.querySelector('.sdn-back') || {}).textContent || '',
  rows: document.querySelectorAll('.sdn-list .el-table__body tbody tr').length,
}))))
// 勾选全部(合并批次相同)→ 看右栏是否合并两张单
await page.evaluate(() => {
  document.querySelectorAll('.sdn-list .el-table__body .el-checkbox__inner').forEach((c) => c.click())
})
await page.waitForTimeout(5000)
const after = await page.evaluate(() => ({
  chips: [...document.querySelectorAll('.sdn-docbar .sdn-chip')].map((c) => (c.textContent || '').replace(/\s+/g, ' ').trim()),
  lineDocs: [...new Set([...document.querySelectorAll('.sdn-detail .el-table__body tbody tr')].map((tr) => (tr.querySelectorAll('td')[0] || {}).textContent || '').map((s) => s.trim()).filter(Boolean))],
  btn: (() => { const b = [...document.querySelectorAll('.sdn-printbar .el-button')].pop(); return b ? (b.textContent || '').trim() : '' })(),
  batchCells: [...document.querySelectorAll('.sdn-batch')].map((b) => (b.textContent || '').replace(/\s+/g, ' ').trim()),
}))
console.log('selected:', JSON.stringify(after))
try { const w = await page.cdp('Browser.getWindowForTarget', {}); if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } }); await page.waitForTimeout(300) } catch {}
await page.screenshot({ path: 'C:/Users/Lenovo/ego/supplier-delivery-batch-20261215/round-05-batch-ui.png' })
