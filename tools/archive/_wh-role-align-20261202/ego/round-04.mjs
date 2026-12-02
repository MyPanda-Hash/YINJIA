// round-04.mjs —— 诊断组织架构页:角色表行、点击后状态
const task = await taskSpace('wh-role-align-20261202')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/sys/org', { timeout: 30000 })
await page.waitForTimeout(4000)
const before = await page.evaluate(() => ({
  hash: location.hash,
  roleTableRows: [...document.querySelectorAll('.org-col.roles .el-table__body tr')].length,
  rowTexts: [...document.querySelectorAll('.org-col.roles .el-table__body tr')].map((r) => (r.textContent || '').replace(/\s+/g, ' ').trim()),
  permBox: !!document.querySelector('.perm-box'),
  permTable: document.querySelectorAll('.perm-table').length,
  bodyStart: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 200),
}))
console.log('BEFORE', JSON.stringify(before, null, 2))
await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.org-col.roles .el-table__body tr')]
  const tr = rows.find((r) => (r.textContent || '').includes('仓库管理'))
  if (tr) {
    const cells = [...tr.querySelectorAll('td')]
    const target = cells[0] || tr
    target.click()
    return { clicked: true, cells: cells.length }
  }
  return { clicked: false }
})
await page.waitForTimeout(3000)
const after = await page.evaluate(() => ({
  permBox: !!document.querySelector('.perm-box'),
  permTable: document.querySelectorAll('.perm-table').length,
  permHead: (document.querySelector('.perm-head')?.textContent || '').replace(/\s+/g, ' ').trim(),
  rowsInMatrix: document.querySelectorAll('.perm-table tbody tr').length,
  bodyStart: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 300),
}))
console.log('AFTER', JSON.stringify(after, null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
} catch (e) {}
await page.screenshot({ path: 'C:/YINJIA-main/tools/archive/_wh-role-align-20261202/_diag-org.png' })
